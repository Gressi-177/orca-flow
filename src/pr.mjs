import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { capturePosition, changedFiles, git, matchesAnyGlob, mergeBase, scanSecrets } from "./git.mjs";
import { checkVerdict, matchingChecklists } from "./review.mjs";
import { appendVerdictSeal, formatVerdictSeal } from "./seal.mjs";

export function evaluatePrPreflight(cwd = process.cwd(), { base } = {}) {
  const { root, config } = loadConfig(cwd);
  const baseRef = base || config.baseBranch;
  const pos = capturePosition(root);
  const mb = mergeBase(root, baseRef, "HEAD");
  const diff = git(root, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", `${mb}...HEAD`]);
  const secrets = scanSecrets(diff);
  const files = changedFiles(root, baseRef);
  const codeFiles = files.filter((f) => !matchesAnyGlob(f, config.gate.ignorePaths));
  const criticalHits = files.filter((f) => matchesAnyGlob(f, config.criticalPaths));
  const checklists = matchingChecklists(files);
  const lane = criticalHits.length > 0
    ? "critical"
    : (files.length > 0 && codeFiles.length === 0 ? "fast" : "standard");
  const verdict = checkVerdict({ cwd: root, base: baseRef });

  return {
    root,
    config,
    baseRef,
    position: pos,
    files,
    codeFiles,
    secrets,
    criticalHits,
    checklists,
    lane,
    verdict,
    dirtyCount: pos.dirty.changed.length + pos.dirty.untracked.length,
  };
}

export async function runPr(argv, { cwd = process.cwd() } = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      title: { type: "string" },
      body: { type: "string" },
      base: { type: "string" },
      closes: { type: "string" },
      "skip-review": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });

  const pre = evaluatePrPreflight(cwd, { base: values.base });
  if (pre.dirtyCount > 0) {
    throw new Error(`Working tree has ${pre.dirtyCount} uncommitted path(s). Commit or clean before opening a PR.`);
  }
  if (pre.secrets.length > 0) {
    throw new Error(`Refusing PR: diff contains potential secret (${pre.secrets.join(", ")}).`);
  }
  if (!values["skip-review"] && pre.lane !== "fast" && pre.verdict.state !== "current") {
    throw new Error(`Review verdict is "${pre.verdict.state}" (${pre.verdict.detail ?? "run oflow review first"}).`);
  }

  const branch = pre.position.branch;
  const targetBase = pre.baseRef.replace(/^origin\//, "");
  const baseFlag = targetBase && targetBase !== "HEAD" ? ` --base ${targetBase}` : "";
  const criticalLine = pre.criticalHits.length ? `yes (${pre.criticalHits.join(", ")})` : "no";
  const verdictLine = pre.lane === "fast"
    ? "fast-lane (docs only)"
    : `${pre.verdict.state} (by: ${pre.verdict.stored?.by ?? "n/a"}, patch-id: ${pre.verdict.stored?.patchId ?? "skipped"})`;
  const sealParams = {
    lane: pre.lane,
    base: pre.baseRef,
    patchId: pre.verdict.stored?.patchId ?? null,
    by: pre.verdict.stored?.by ?? null,
    skipped: values["skip-review"] && pre.verdict.state !== "current",
  };
  let rawBody = values.body || `## Lane & Critical path\nLane: ${pre.lane}\nTouches critical path: ${criticalLine}\n\n## Verdict\n${verdictLine}`;
  const issueNum = values.closes?.replace(/^#/, "") || branch.match(/(?:^|\/)(?:issue|gh)-(\d+)(?:\b|-)/i)?.[1] || null;
  if (issueNum && !/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#\d+/i.test(rawBody)) {
    rawBody = `${rawBody.trimEnd()}\n\nCloses #${issueNum}`;
  }
  const body = appendVerdictSeal(rawBody, sealParams);

  if (values["dry-run"]) {
    if (values.json) {
      console.log(JSON.stringify({
        preflight: "ok",
        lane: pre.lane,
        branch,
        closesIssue: issueNum ? Number(issueNum) : null,
        criticalHits: pre.criticalHits,
        checklists: pre.checklists,
        verdict: pre.verdict.state,
        reviewedBy: pre.verdict.stored?.by ?? null,
        seal: formatVerdictSeal(sealParams),
        body,
      }, null, 2));
      return 0;
    }
    const byTag = pre.verdict.stored?.by ? ` by=${pre.verdict.stored.by}` : "";
    console.log(`preflight=ok lane=${pre.lane} branch=${branch} critical=${criticalLine} verdict=${pre.verdict.state}${byTag}`);
    console.log(`git push -u origin ${branch}`);
    console.log(`gh pr create${baseFlag} --fill${values.title ? ` --title "${values.title}"` : ""}`);
    console.log(`orca reference add <pr-url> --worktree current`);
    return 0;
  }

  execFileSync("git", ["push", "-u", "origin", branch], { cwd: pre.root, stdio: "inherit" });
  const ghArgs = ["pr", "create", "--body", body];
  if (targetBase && targetBase !== "HEAD") ghArgs.push("--base", targetBase);
  if (values.title) ghArgs.push("--title", values.title);
  else ghArgs.push("--fill");
  const prUrl = execFileSync("gh", ghArgs, { cwd: pre.root, encoding: "utf8" }).trim();
  console.log(`PR opened: ${prUrl}`);
  try {
    execFileSync("orca", ["reference", "add", prUrl, "--worktree", "current"], { cwd: pre.root, stdio: "inherit" });
  } catch {
    console.error("Note: could not attach PR via orca reference add.");
  }
  return 0;
}

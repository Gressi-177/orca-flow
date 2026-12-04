import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { capturePosition, changedFiles, git, matchesAnyGlob, mergeBase, scanSecrets } from "./git.mjs";
import { checkVerdict } from "./review.mjs";

export function evaluatePrPreflight(cwd = process.cwd(), { base } = {}) {
  const { root, config } = loadConfig(cwd);
  const baseRef = base || config.baseBranch;
  const pos = capturePosition(root);
  const mb = mergeBase(root, baseRef, "HEAD");
  const diff = git(root, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", `${mb}...HEAD`]);
  const secrets = scanSecrets(diff);
  const files = changedFiles(root, baseRef);
  const criticalHits = files.filter((f) => matchesAnyGlob(f, config.criticalPaths));
  const verdict = checkVerdict({ cwd: root, base: baseRef });

  return {
    root,
    config,
    baseRef,
    position: pos,
    secrets,
    criticalHits,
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
      "skip-review": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
    },
  });

  const pre = evaluatePrPreflight(cwd, { base: values.base });
  if (pre.dirtyCount > 0) {
    throw new Error(`Working tree has ${pre.dirtyCount} uncommitted path(s). Commit or clean before opening a PR.`);
  }
  if (pre.secrets.length > 0) {
    throw new Error(`Refusing PR: diff contains potential secret (${pre.secrets.join(", ")}).`);
  }
  if (!values["skip-review"] && pre.verdict.state !== "current") {
    throw new Error(`Review verdict is "${pre.verdict.state}" (${pre.verdict.detail ?? "run oflow review first"}).`);
  }

  const branch = pre.position.branch;
  const criticalLine = pre.criticalHits.length ? `yes (${pre.criticalHits.join(", ")})` : "no";
  const body = values.body || `## Critical path\nTouches critical path: ${criticalLine}\n\n## Verdict\n${pre.verdict.state} (patch-id: ${pre.verdict.stored?.patchId ?? "skipped"})`;

  if (values["dry-run"]) {
    console.log(`preflight=ok branch=${branch} critical=${criticalLine} verdict=${pre.verdict.state}`);
    console.log(`git push -u origin ${branch}`);
    console.log(`gh pr create --fill${values.title ? ` --title "${values.title}"` : ""}`);
    console.log(`orca reference add <pr-url> --worktree current`);
    return 0;
  }

  execFileSync("git", ["push", "-u", "origin", branch], { cwd: pre.root, stdio: "inherit" });
  const ghArgs = ["pr", "create", "--body", body];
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

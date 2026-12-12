import { accountSessions, currentTranscript, executeReview, historyFile, readHistory } from "./review-policy.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { normalizeAgent, selectReviewerCandidates } from "./agents.mjs";
import { branchSlug, KIT_ROOT, loadConfig } from "./config.mjs";
import { changedFiles, computePatchId, currentBranch, resolveCommit, git, gitCommonDir, mergeBase, scanSecrets } from "./git.mjs";
import { withLock, writeAtomic } from "./lock.mjs";
import { verifyCiVerdict } from "./seal.mjs";

const CHECKLIST_RULES = [
  { file: "security.md", re: /(?:auth|token|oauth|session|webhook|secret|crypto|password|callback)/i },
  { file: "migrations.md", re: /(?:migration|migrations|schema|\.sql$|prisma|drizzle|pg\/)/i },
  { file: "ui-a11y.md", re: /(?:ui|web|landing|component|\.(?:tsx|jsx|css|html|vue|svelte)$)/i },
  { file: "performance.md", re: /(?:cron|queue|cache|worker|query|index)/i },
];

export function parseReviewer(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  const m = value.match(/^(agent|bot|human):(.+)$/);
  if (!m) throw new Error(`Reviewer must be agent:<id>, bot:<id>, or human:<id>; got "${value}"`);
  let id = m[2].trim();
  if (!id || /^(self|author)$/i.test(id)) {
    throw new Error("A review verdict must come from an independent reviewer (never self/author).");
  }
  if (m[1] === "agent") {
    const indep = id.match(/^(.+)-independent$/i);
    const baseId = indep ? indep[1] : id;
    try {
      const canonical = normalizeAgent(baseId);
      id = indep ? `${canonical}-independent` : canonical;
    } catch {
      // Allow custom agent IDs outside built-in vendors.
    }
  }
  return `${m[1]}:${id}`;
}

export function matchingChecklists(files) {
  const hits = [];
  for (const rule of CHECKLIST_RULES) {
    if (files.some((f) => rule.re.test(f))) {
      hits.push(join(KIT_ROOT, "references", "checklists", rule.file));
    }
  }
  return hits;
}

function verdictFile(root, branch) {
  return join(gitCommonDir(root), "orca-flow", "verdicts", `${branchSlug(branch)}.json`);
}

export async function recordVerdict({ cwd = process.cwd(), by, base, decision = "clean", notes = [], at = "HEAD" } = {}) {
  const { root, config } = loadConfig(cwd);
  const reviewer = parseReviewer(by);
  const branch = currentBranch(root);
  const baseRef = base || config.baseBranch;
  const computed = computePatchId(root, baseRef, at);
  const file = verdictFile(root, branch);

  const entry = {
    branch,
    by: reviewer,
    decision, notes,
    base: baseRef,
    mergeBase: computed.mergeBase,
    at: computed.head,
    patchId: computed.patchId,
    recordedAt: new Date().toISOString(),
  };

  await withLock(file, () => writeAtomic(file, `${JSON.stringify(entry, null, 2)}\n`));
  return entry;
}

export function checkVerdict({ cwd = process.cwd(), base } = {}) {
  const { root, config } = loadConfig(cwd);
  const branch = currentBranch(root);
  const file = verdictFile(root, branch);
  if (!existsSync(file)) {
    return { state: "missing", branch, detail: "no recorded review verdict for this branch" };
  }
  const stored = JSON.parse(readFileSync(file, "utf8"));
  const baseRef = base || stored.base || config.baseBranch;
  try {
    const current = computePatchId(root, baseRef, "HEAD");
    if (current.patchId === stored.patchId) {
      if (stored.decision === "blocked") return { state: "blocked", branch, stored, detail: "review findings" };
      return { state: "current", branch, stored, current };
    }
    return {
      state: "stale",
      branch,
      stored,
      current,
      detail: `patch changed since ${stored.by} reviewed ${stored.at.slice(0, 12)}`,
    };
  } catch (err) {
    return { state: "unverified", branch, stored, detail: err.message };
  }
}

export function planReview({ cwd = process.cwd(), author, by, base, deep = false } = {}) {
  const { root, config } = loadConfig(cwd);
  const baseRef = base || config.baseBranch;
  const candidates = selectReviewerCandidates(author || config.agents.defaultLead, config.agents, by);
  const checklists = matchingChecklists(changedFiles(root, baseRef));
  return { root, config, base: baseRef, selection: candidates[0], candidates, checklists, deep };
}

export function buildVendorReviewArgs(vendor, { prompt, diff = "", deep = false } = {}) {
  if (vendor === "claude") {
    return ["-p", "--model", deep ? "opus" : "sonnet", "--restricted", "--strict-mcp-config", "--tools", "", "--no-session-persistence", prompt];
  }
  if (vendor === "codex") {
    return ["exec", "--ephemeral", "-s", "read-only", prompt];
  }
  if (vendor === "antigravity") {
    return ["--mode", "plan", "--sandbox", "--effort", deep ? "high" : "low", "-p", `${prompt}\n\n<diff>\n${diff}\n</diff>`];
  }
  throw new Error(`Unsupported review vendor "${vendor}".`);
}

function runVendorReview(vendor, { root, diff, prompt, deep }) {
  const args = buildVendorReviewArgs(vendor, { prompt, diff, deep });
  if (vendor === "claude") return execFileSync("claude", args, { cwd: root, input: diff, encoding: "utf8" });
  if (vendor === "codex") {
    const response = spawnSync("codex", args, { cwd: root, input: diff, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    if (response.status !== 0) throw response.error || new Error(response.stderr.slice(-500));
    const total = response.stderr.match(/tokens used\s+([\d,]+)/i)?.[1];
    return { output: response.stdout, tokens: total ? Number(total.replaceAll(",", "")) : undefined };
  }
  if (vendor === "antigravity") return execFileSync("agy", args, { cwd: root, encoding: "utf8" });
  throw new Error(`Unsupported review vendor "${vendor}".`);
}

export async function runReview(argv, { cwd = process.cwd(), execVendor = runVendorReview } = {}) {
  const [sub, ...rest] = argv;
  const { root, config } = loadConfig(cwd);

  if (sub === "record") {
    const { values } = parseArgs({ args: rest, options: { by: { type: "string" }, base: { type: "string" }, at: { type: "string", default: "HEAD" } } });
    const entry = await recordVerdict({ cwd: root, by: values.by, base: values.base, at: values.at });
    console.log(`verdict=recorded branch=${entry.branch} by=${entry.by} patch-id=${entry.patchId}`);
    return 0;
  }

  if (sub === "check") {
    const { values } = parseArgs({ args: rest, options: { base: { type: "string" }, json: { type: "boolean", default: false } } });
    const res = checkVerdict({ cwd: root, base: values.base });
    if (values.json) {
      console.log(JSON.stringify(res, null, 2));
      return res.state === "current" ? 0 : 3;
    }
    if (res.state === "current") {
      console.log(`verdict=current by=${res.stored.by} patch-id=${res.stored.patchId}`);
      return 0;
    }
    console.log(`verdict=${res.state} ${res.detail ?? ""}`.trim());
    return 3;
  }

  if (sub === "verify-ci") {
    const { values } = parseArgs({
      args: rest,
      options: {
        body: { type: "string" },
        "body-file": { type: "string" },
        "event-path": { type: "string" },
        base: { type: "string" },
        head: { type: "string" },
        "allow-skip": { type: "boolean", default: false },
        mode: { type: "string", default: "strict" },
        json: { type: "boolean", default: false },
      },
    });
    const res = verifyCiVerdict({
      cwd: root,
      body: values.body,
      bodyFile: values["body-file"],
      eventPath: values["event-path"],
      base: values.base,
      head: values.head,
      allowSkip: values["allow-skip"],
      mode: values.mode,
    });
    if (values.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      const by = res.by ? ` by=${res.by}` : "";
      const pid = res.patchId ? ` patch-id=${res.patchId}` : "";
      const detail = res.detail ? ` (${res.detail})` : "";
      console.log(`verify-ci=${res.state}${by}${pid}${detail}`);
    }
    return res.exitCode;
  }

  if (sub === "checklists") {
    const { values } = parseArgs({ args: rest, options: { base: { type: "string" } } });
    const files = changedFiles(root, values.base || config.baseBranch);
    const lists = matchingChecklists(files);
    if (!lists.length) console.log("No specialized checklists triggered.");
    else for (const p of lists) console.log(p);
    return 0;
  }

  const { values } = parseArgs({
    args: sub === "run" ? rest : argv,
    options: {
      author: { type: "string" },
      ticket: { type: "string" },
      transcript: { type: "string", multiple: true },
      by: { type: "string" },
      base: { type: "string" },
      deep: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });
  const plan = planReview({ cwd: root, author: values.author, by: values.by, base: values.base, deep: values.deep });

  if (values["dry-run"]) {
    if (values.json) {
      console.log(JSON.stringify({
        mode: plan.selection.mode,
        author: plan.selection.author,
        reviewer: plan.selection.vendor,
        tag: plan.selection.reviewerTag,
        base: plan.base,
        checklists: plan.checklists,
      }, null, 2));
    } else {
      console.log(`review-plan mode=${plan.selection.mode} author=${plan.selection.author} reviewer=${plan.selection.vendor} tag=${plan.selection.reviewerTag} base=${plan.base}`);
    }
    return 0;
  }

  const branch = currentBranch(root);
  const head = resolveCommit(root, "HEAD");
  const mb = mergeBase(root, plan.base, head);
  const diff = git(root, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", mb, head]);
  if (!diff.trim()) throw new Error("Empty review diff.");
  if (scanSecrets(diff).length) {
    throw Object.assign(new Error("Refusing review: diff contains potential secret."), { exitCode: 4 });
  }
  if (values.ticket) values.ticket = resolve(cwd, values.ticket);
  const key = values.ticket ? values.ticket.replaceAll("\\", "/").split("/").slice(-3).join("/") : branch;
  const file = historyFile(root, key);
  return withLock(file, async () => {
    const history = readHistory(file);
    const paths = new Set([...(values.transcript || []), ...(values.ticket ? currentTranscript() : [])]);
    await accountSessions(history, paths, root);
    writeAtomic(file, JSON.stringify(history));
    const save = async ({ decision, notes, by }) => {
      if (currentBranch(root) !== branch || resolveCommit(root, "HEAD") !== head) {
        throw new Error("Branch or commit changed during review.");
      }
      writeAtomic(file, JSON.stringify(history));
      return recordVerdict({ cwd: root, by, base: plan.base, at: head, decision, notes });
    };
    const files = git(root, ["diff", "--name-only", "--no-renames", "-z", mb, head]).split("\0").filter(Boolean);
    return executeReview({ plan, options: values, execVendor, record: save, history, head, mb, fullDiff: diff, files });
  }, { staleMs: 3600000 });
}

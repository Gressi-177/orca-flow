import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { normalizeAgent } from "./agents.mjs";
import { loadConfig } from "./config.mjs";
import { capturePosition, gitCommonDir, gitRoot, scanSecrets } from "./git.mjs";
import { withLock, writeAtomic } from "./lock.mjs";

const SLUG_RE = /^[a-zA-Z0-9._-]+$/;

function checkpointDir(cwd) {
  return join(gitCommonDir(cwd), "orca-flow", "checkpoints");
}

function checkpointFile(cwd, slug) {
  if (!slug || !SLUG_RE.test(slug) || slug === "." || slug === "..") {
    throw new Error(`Invalid checkpoint slug "${slug}".`);
  }
  return join(checkpointDir(cwd), `${slug}.json`);
}

function resolveCheckpointAgent(cwd, rawAgent) {
  if (rawAgent) {
    try {
      return normalizeAgent(rawAgent);
    } catch {
      return rawAgent;
    }
  }
  try {
    return loadConfig(cwd).config.agents.defaultLead;
  } catch {
    return "claude";
  }
}

export async function saveCheckpoint(slug, { phase = "build", agent, next = "", patchId = null, cwd = process.cwd() } = {}) {
  const file = checkpointFile(cwd, slug);
  const pos = capturePosition(cwd);
  const resolvedAgent = resolveCheckpointAgent(cwd, agent);
  const record = {
    slug,
    phase,
    agent: resolvedAgent,
    next,
    patchId,
    branch: pos.branch,
    head: pos.head,
    worktree: pos.worktree,
    dirty: pos.dirty,
    pushed: pos.pushed,
    updatedAt: pos.capturedAt,
  };
  await withLock(file, () => writeAtomic(file, `${JSON.stringify(record, null, 2)}\n`));
  return record;
}

export function checkCheckpoint(slug, { cwd = process.cwd() } = {}) {
  const file = checkpointFile(cwd, slug);
  if (!existsSync(file)) return { ok: false, exitCode: 1, state: "missing", detail: `no checkpoint for "${slug}"` };
  const record = JSON.parse(readFileSync(file, "utf8"));
  const live = capturePosition(cwd);
  if (record.branch !== live.branch) {
    return { ok: false, exitCode: 3, state: "branch-moved", record, live, detail: `recorded branch ${record.branch}, live ${live.branch}` };
  }
  if (record.head !== live.head) {
    return { ok: false, exitCode: 3, state: "head-moved", record, live, detail: `recorded head ${record.head.slice(0, 12)}, live ${live.head.slice(0, 12)}` };
  }
  return { ok: true, exitCode: 0, state: "current", record, live };
}

function canonicalPath(target) {
  let cur = resolve(target);
  const tail = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    tail.unshift(basename(cur));
    cur = parent;
  }
  const realBase = existsSync(cur) ? realpathSync(cur) : cur;
  return join(realBase, ...tail);
}

export function exportHandoff(slug, { out, cwd = process.cwd() } = {}) {
  const file = checkpointFile(cwd, slug);
  if (!existsSync(file)) throw new Error(`No checkpoint "${slug}" to export.`);
  const record = JSON.parse(readFileSync(file, "utf8"));
  const live = capturePosition(cwd);
  const md = [
    `# Handoff: ${slug}`,
    "",
    `- Phase: ${record.phase}`,
    `- Previous agent: ${record.agent}`,
    `- Branch: ${live.branch}`,
    `- Live HEAD: ${live.head}`,
    `- Pushed: ${live.pushed}`,
    `- Dirty: ${live.dirty.changed.length} changed, ${live.dirty.untracked.length} untracked`,
    `- Next: ${record.next || "(specify next action)"}`,
    "",
    "```json",
    JSON.stringify(record, null, 2),
    "```",
    "",
  ].join("\n");

  const secrets = scanSecrets(md);
  if (secrets.length) {
    const err = new Error(`Refusing handoff export: contains potential ${secrets.join(", ")}`);
    err.exitCode = 4;
    throw err;
  }

  if (out) {
    const absOut = canonicalPath(resolve(cwd, out));
    const root = gitRoot(cwd);
    const realRoot = root ? canonicalPath(root) : null;
    if (realRoot && (absOut === realRoot || absOut.startsWith(`${realRoot}/`))) {
      const err = new Error("Refusing to write handoff inside the git repository.");
      err.exitCode = 4;
      throw err;
    }
    writeAtomic(absOut, md);
  }
  return md;
}

export async function runCheckpoint(argv, { cwd = process.cwd() } = {}) {
  const [action, slug, ...rest] = argv;
  if (action === "list" || !action) {
    const dir = checkpointDir(cwd);
    mkdirSync(dir, { recursive: true });
    const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
    for (const f of files) {
      const rec = JSON.parse(readFileSync(join(dir, f), "utf8"));
      console.log(`${basename(f, ".json")}  phase=${rec.phase}  agent=${rec.agent}  branch=${rec.branch}  head=${rec.head.slice(0, 12)}`);
    }
    if (!files.length) console.log("no checkpoints");
    return 0;
  }
  if (action === "save") {
    const { values } = parseArgs({ args: rest, options: { phase: { type: "string", default: "build" }, agent: { type: "string" }, next: { type: "string", default: "" }, "patch-id": { type: "string" } } });
    const rec = await saveCheckpoint(slug, { phase: values.phase, agent: values.agent, next: values.next, patchId: values["patch-id"] ?? null, cwd });
    console.log(`${rec.slug} saved phase=${rec.phase} agent=${rec.agent} head=${rec.head.slice(0, 12)}`);
    return 0;
  }
  if (action === "check") {
    const res = checkCheckpoint(slug, { cwd });
    console.log(`${slug} state=${res.state} ${res.detail ?? ""}`.trim());
    return res.exitCode;
  }
  if (action === "handoff") {
    const { values } = parseArgs({ args: rest, options: { out: { type: "string" } } });
    const md = exportHandoff(slug, { out: values.out, cwd });
    if (!values.out) process.stdout.write(md);
    else console.log(`handoff written to ${resolve(cwd, values.out)}`);
    return 0;
  }
  throw new Error(`Unknown checkpoint action "${action}". Use save, check, list, or handoff.`);
}

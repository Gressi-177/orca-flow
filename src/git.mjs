import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const SHA_RE = /^[0-9a-f]{7,40}$/;
const PATCH_ID_RE = /^[0-9a-f]{40}$/;

const SECRET_PATTERNS = [
  { name: "private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "GitHub token", pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
  { name: "GitHub fine-grained token", pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: "provider API key", pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: "AWS access key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Slack token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: "assigned secret", pattern: /^\s*(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*\S+/im },
];

export function git(cwd, args, { input, allowFail = false } = {}) {
  try {
    return execFileSync("git", args, {
      cwd,
      input,
      encoding: "utf8",
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err) {
    if (allowFail) return null;
    const msg = String(err.stderr || err.message).trim().split("\n")[0];
    throw new Error(`git ${args[0]} failed: ${msg}`);
  }
}

export function gitRoot(cwd = process.cwd()) {
  const out = git(cwd, ["rev-parse", "--show-toplevel"], { allowFail: true });
  return out ? out.trim() : null;
}

export function gitCommonDir(cwd = process.cwd()) {
  const out = git(cwd, ["rev-parse", "--git-common-dir"], { allowFail: true });
  if (!out) throw new Error("Not inside a git repository.");
  return resolve(cwd, out.trim());
}

export function currentBranch(cwd = process.cwd()) {
  return git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();
}

export function resolveCommit(cwd, revision) {
  if (!revision || typeof revision !== "string") {
    throw new Error("A git revision is required.");
  }
  const sha = git(cwd, ["rev-parse", "--verify", "--quiet", `${revision}^{commit}`], { allowFail: true })?.trim();
  if (!sha || !SHA_RE.test(sha)) {
    throw new Error(`Cannot resolve git revision "${revision}".`);
  }
  return sha;
}

export function mergeBase(cwd, baseRef, headRef = "HEAD") {
  const baseSha = resolveCommit(cwd, baseRef);
  const headSha = resolveCommit(cwd, headRef);
  const mb = git(cwd, ["merge-base", baseSha, headSha], { allowFail: true })?.trim();
  if (!mb || !SHA_RE.test(mb)) {
    throw new Error(`Cannot find merge-base between "${baseRef}" and "${headRef}".`);
  }
  return mb;
}

/**
 * Compute patch-id from merge-base(baseRef, headRef)..headRef so clean rebases keep the same patch-id.
 */
export function computePatchId(cwd, baseRef, headRef = "HEAD") {
  const headSha = resolveCommit(cwd, headRef);
  const mbSha = mergeBase(cwd, baseRef, headSha);
  if (mbSha === headSha) {
    throw new Error(`Diff between ${baseRef} and ${headRef} is empty.`);
  }
  const diff = git(cwd, ["-c", "core.pager=cat", "diff", "--no-color", "--no-ext-diff", "--no-textconv", `${mbSha}...${headSha}`]);
  if (!diff.trim()) {
    throw new Error(`Diff ${mbSha.slice(0, 7)}...${headSha.slice(0, 7)} is empty.`);
  }
  const output = git(cwd, ["patch-id", "--stable"], { input: diff }).trim();
  const id = output.split(/\s+/)[0];
  if (!PATCH_ID_RE.test(id) || /^0+$/.test(id)) {
    throw new Error("git patch-id failed to return a valid 40-char hash.");
  }
  return { base: baseRef, mergeBase: mbSha, head: headSha, patchId: id };
}

export function changedFiles(cwd, baseRef) {
  const mb = mergeBase(cwd, baseRef, "HEAD");
  const diffArgs = ["diff", "--name-only", "--no-renames", "-z"];
  const raw = [
    git(cwd, [...diffArgs, mb, "HEAD", "--"]),
    git(cwd, [...diffArgs, "--cached", "--"]),
    git(cwd, [...diffArgs, "--"]),
    git(cwd, ["ls-files", "--others", "--exclude-standard", "-z"]),
  ].join("");
  return [...new Set(raw.split("\0").filter(Boolean))].sort();
}

export function capturePosition(cwd = process.cwd()) {
  const branch = currentBranch(cwd);
  const head = resolveCommit(cwd, "HEAD");
  const worktree = gitRoot(cwd);
  const status = git(cwd, ["status", "--porcelain=v1", "--untracked-files=normal"]) ?? "";
  const lines = status.split("\n").filter(Boolean);
  const changed = lines.filter((l) => !l.startsWith("?? ")).map((l) => l.slice(3));
  const untracked = lines.filter((l) => l.startsWith("?? ")).map((l) => l.slice(3));
  const upstreamRef = git(cwd, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], { allowFail: true })?.trim() ?? null;
  let upstream = null;
  if (upstreamRef) {
    const remoteHead = git(cwd, ["rev-parse", "--verify", "--quiet", `${upstreamRef}^{commit}`], { allowFail: true })?.trim() ?? null;
    const counts = git(cwd, ["rev-list", "--left-right", "--count", `HEAD...${upstreamRef}`], { allowFail: true })?.trim() ?? "";
    const [ahead, behind] = counts.split(/\s+/).map(Number);
    upstream = { ref: upstreamRef, head: remoteHead, ahead: Number.isFinite(ahead) ? ahead : 0, behind: Number.isFinite(behind) ? behind : 0 };
  }
  return {
    capturedAt: new Date().toISOString(),
    branch,
    head,
    worktree,
    dirty: { changed, untracked },
    upstream,
    pushed: upstream ? upstream.ahead === 0 : false,
  };
}

export function scanSecrets(text) {
  if (!text) return [];
  return SECRET_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}

export function globToRegExp(glob) {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\//g, "__GLOBSTAR_SLASH__")
    .replace(/\*\*/g, "__GLOBSTAR__")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
    .replace(/__GLOBSTAR_SLASH__/g, "(?:.*/)?")
    .replace(/__GLOBSTAR__/g, ".*");
  return new RegExp(`^${escaped}$`);
}

export function matchesAnyGlob(filePath, patterns = []) {
  const norm = filePath.replace(/\\/g, "/");
  return patterns.some((p) => globToRegExp(p).test(norm));
}

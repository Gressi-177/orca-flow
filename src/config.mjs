import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveAgentsConfig } from "./agents.mjs";
import { git, gitCommonDir, gitRoot } from "./git.mjs";

export const KIT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const KIT_VERSION = JSON.parse(readFileSync(join(KIT_ROOT, "package.json"), "utf8")).version;

export const DEFAULT_CONFIG = {
  version: 1,
  project: "project",
  orcaRepo: "",
  baseBranch: "origin/main",
  tracker: { type: "scratch", dir: ".scratch" },
  agents: {
    defaultLead: "claude",
    allowedWorkers: ["claude", "codex", "antigravity"],
    reviewMode: "auto",
    maxConcurrentWorkers: 3,
    tokenBudget: 150000,
    maxGateRuns: 2,
    maxRepairRounds: 1,
    worktreeMode: "new-top-level",
  },
  commands: {
    bootstrap: "true",
    doctor: "",
    gate: "oflow gate",
    fullCheck: "npm test",
    verify: "",
  },
  gate: {
    preset: "auto",
    ignorePaths: ["docs/**", ".scratch/**", "*.md", "*.mdx", "LICENSE"],
    lineLimits: { code: 300, ui: 400, test: 800 },
    baselineFile: ".orca-flow-ratchet.txt",
  },
  verifyIsolation: {
    portEnv: "VERIFY_PORT",
    dbEnv: "VERIFY_DATABASE_URL",
  },
  criticalPaths: [
    "**/auth/**",
    "**/billing/**",
    "**/migrations/**",
    "**/webhooks/**",
    "**/env.*",
    "Dockerfile",
  ],
  riskTriggers: [
    "public-contract",
    "cross-module-boundary",
    "auth-or-permissions",
    "persistence-or-migration",
    "concurrency-or-retries",
    "external-webhook",
  ],
};

export function detectPreset(cwd) {
  if (existsSync(join(cwd, "ios")) || existsSync(join(cwd, "android")) || existsSync(join(cwd, "Podfile"))) {
    return "mobile";
  }
  if (existsSync(join(cwd, "pyproject.toml")) || existsSync(join(cwd, "requirements.txt"))) {
    return "python";
  }
  if (existsSync(join(cwd, "go.mod"))) return "go";
  if (existsSync(join(cwd, "Cargo.toml"))) return "rust";
  if (existsSync(join(cwd, "package.json"))) return "node-ts";
  return "custom";
}

export function detectPackageManager(cwd) {
  const dir = resolve(cwd);
  if (existsSync(join(dir, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(dir, "bun.lock")) || existsSync(join(dir, "bun.lockb"))) return "bun";
  if (existsSync(join(dir, "yarn.lock"))) return "yarn";
  return "npm";
}

export function resolveProjectName(cwd = process.cwd()) {
  const abs = resolve(cwd);
  const root = gitRoot(abs);
  if (!root) return basename(abs);
  const common = gitCommonDir(root);
  if (basename(common) === ".git") {
    return basename(dirname(common));
  }
  const remote = git(root, ["remote", "get-url", "origin"], { allowFail: true })?.trim();
  if (remote) {
    const m = remote.match(/\/([^/]+?)(?:\.git)?$/);
    if (m?.[1]) return m[1];
  }
  return basename(root);
}

export function detectBaseBranch(cwd) {
  const symRef = git(cwd, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], { allowFail: true })?.trim();
  if (symRef && git(cwd, ["rev-parse", "--verify", "--quiet", `${symRef}^{commit}`], { allowFail: true })) {
    return symRef;
  }
  for (const candidate of ["origin/main", "origin/master", "main"]) {
    if (git(cwd, ["rev-parse", "--verify", "--quiet", `${candidate}^{commit}`], { allowFail: true })) {
      return candidate;
    }
  }
  return "HEAD";
}

export function loadConfig(cwd = process.cwd()) {
  const inGit = gitRoot(cwd);
  const root = inGit ?? resolve(cwd);
  const repoConfigPath = join(root, ".orca-flow.json");
  const stealthConfigPath = inGit ? join(gitCommonDir(root), "orca-flow", "config.json") : null;
  const stealth = !existsSync(repoConfigPath) && Boolean(stealthConfigPath && existsSync(stealthConfigPath));
  const configPath = stealth ? stealthConfigPath : repoConfigPath;
  let user = {};
  if (existsSync(configPath)) {
    user = JSON.parse(readFileSync(configPath, "utf8"));
  }
  const defaultProj = resolveProjectName(root);
  const projName = user.project || defaultProj;
  const merged = {
    ...DEFAULT_CONFIG,
    ...user,
    project: projName,
    orcaRepo: user.orcaRepo || `name:${projName}`,
    baseBranch: user.baseBranch || detectBaseBranch(root),
    tracker: { ...DEFAULT_CONFIG.tracker, ...(user.tracker ?? {}) },
    agents: resolveAgentsConfig({
      ...DEFAULT_CONFIG.agents,
      ...(user.agents ?? {}),
      defaultLead: user.agents?.defaultLead,
    }),
    commands: { ...DEFAULT_CONFIG.commands, ...(user.commands ?? {}) },
    gate: {
      ...DEFAULT_CONFIG.gate,
      ...(user.gate ?? {}),
      lineLimits: { ...DEFAULT_CONFIG.gate.lineLimits, ...(user.gate?.lineLimits ?? {}) },
    },
    verifyIsolation: { ...DEFAULT_CONFIG.verifyIsolation, ...(user.verifyIsolation ?? {}) },
  };
  if (merged.gate.preset === "auto") {
    merged.gate.preset = detectPreset(root);
  }
  return { root, configPath, exists: existsSync(configPath), stealth, config: merged };
}

export function branchSlug(branch) {
  return String(branch || "detached")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "branch";
}

/**
 * Parse simple YAML frontmatter key/value pairs from a SKILL.md string.
 */
export function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const out = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    let val = kv[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val === "true") val = true;
    else if (val === "false") val = false;
    out[kv[1]] = val;
  }
  return out;
}

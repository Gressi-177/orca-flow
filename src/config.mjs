import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveAgentsConfig } from "./agents.mjs";
import { git, gitRoot } from "./git.mjs";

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
    maxRepairRounds: 3,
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

export function detectBaseBranch(cwd) {
  const remoteOriginMain = git(cwd, ["rev-parse", "--verify", "--quiet", "origin/main^{commit}"], { allowFail: true });
  if (remoteOriginMain) return "origin/main";
  const localMain = git(cwd, ["rev-parse", "--verify", "--quiet", "main^{commit}"], { allowFail: true });
  if (localMain) return "main";
  return "HEAD";
}

export function loadConfig(cwd = process.cwd()) {
  const root = gitRoot(cwd) ?? resolve(cwd);
  const configPath = join(root, ".orca-flow.json");
  let user = {};
  if (existsSync(configPath)) {
    user = JSON.parse(readFileSync(configPath, "utf8"));
  }
  const merged = {
    ...DEFAULT_CONFIG,
    ...user,
    project: user.project || basename(root),
    orcaRepo: user.orcaRepo || `name:${basename(root)}`,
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
  return { root, configPath, exists: existsSync(configPath), config: merged };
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

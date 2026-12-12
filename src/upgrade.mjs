import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import os from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { updateCommitGuidance } from "./commit-guidance.mjs";
import { KIT_VERSION } from "./config.mjs";
import { gitRoot } from "./git.mjs";
import { writeAtomic } from "./lock.mjs";

const REGISTRY_LATEST_URL = "https://registry.npmjs.org/orca-flow/latest";
const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000;
const SKIP_NOTIFY_CMDS = new Set(["upgrade", "guard", "hook", "site", "--version", "-v", "version", "--help", "-h", "help"]);

function parseVerParts(raw) {
  const clean = String(raw || "").trim().replace(/^v/i, "").split(/[-+]/)[0];
  const nums = clean.split(".").slice(0, 3).map((n) => Number.parseInt(n, 10));
  if (nums.length === 0 || nums.some((n) => Number.isNaN(n))) return null;
  while (nums.length < 3) nums.push(0);
  return nums;
}

/**
 * Compare two semver strings (1 if a > b, -1 if a < b, 0 if equal).
 */
export function compareSemver(a, b) {
  const pa = parseVerParts(a);
  const pb = parseVerParts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

function readUpdateCache(cachePath) {
  if (!existsSync(cachePath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(cachePath, "utf8"));
    return typeof parsed?.latest === "string" && typeof parsed?.checkedAt === "number" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Check npm registry for latest orca-flow version with 12h local caching and offline safety.
 */
export async function checkUpdateStatus({
  currentVersion = KIT_VERSION,
  home = os.homedir(),
  ttlMs = DEFAULT_TTL_MS,
  forceRefresh = false,
  timeoutMs = 1500,
  fetchFn = globalThis.fetch,
} = {}) {
  const cachePath = join(home, ".agents", ".orca-flow-update.json");
  const cached = readUpdateCache(cachePath);
  if (!forceRefresh && cached && Date.now() - cached.checkedAt < ttlMs && parseVerParts(cached.latest)) {
    return { current: currentVersion, latest: cached.latest, updateAvailable: compareSemver(cached.latest, currentVersion) > 0, source: "cache" };
  }
  try {
    const res = await fetchFn(REGISTRY_LATEST_URL, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
    if (res?.ok) {
      const data = await res.json();
      if (typeof data?.version === "string" && parseVerParts(data.version)) {
        try {
          mkdirSync(dirname(cachePath), { recursive: true });
          writeAtomic(cachePath, `${JSON.stringify({ checkedAt: Date.now(), latest: data.version })}\n`);
        } catch {
          // Cache write failure should never abort update check.
        }
        return { current: currentVersion, latest: data.version, updateAvailable: compareSemver(data.version, currentVersion) > 0, source: "network" };
      }
    }
  } catch {
    // Offline or registry timeout; fall back cleanly below.
  }
  if (cached && parseVerParts(cached.latest)) {
    return { current: currentVersion, latest: cached.latest, updateAvailable: compareSemver(cached.latest, currentVersion) > 0, source: "stale-cache" };
  }
  return { current: currentVersion, latest: null, updateAvailable: false, source: "offline" };
}

/**
 * Print a single-line update notice to stderr in interactive TTY terminals when a newer version is cached/published.
 */
export async function maybeNotifyUpdate(cmd, argv = [], {
  home = os.homedir(),
  isTTY = Boolean(process.stderr?.isTTY),
  env = process.env,
  fetchFn = globalThis.fetch,
} = {}) {
  if (!isTTY || env.CI || env.NODE_TEST_CONTEXT || env.OFLOW_NO_UPDATE_CHECK === "1") return null;
  if (!cmd || SKIP_NOTIFY_CMDS.has(cmd) || argv.includes("--json")) return null;
  const status = await checkUpdateStatus({ home, timeoutMs: 1200, fetchFn });
  if (status.updateAvailable) {
    console.error(`\n[orca-flow] Update available: v${status.current} -> v${status.latest} · Run "oflow upgrade" to update CLI + skills`);
  }
  return status;
}

/**
 * Plan global CLI+skills upgrade or repository lockfile update based on lockfiles in the repo root.
 */
export function buildUpgradePlan({ cwd = process.cwd(), local = false, agents = "auto" } = {}) {
  const root = gitRoot(cwd) || cwd;
  let hasLocalDep = false;
  const pkgPath = join(root, "package.json");
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
      hasLocalDep = Boolean(pkg.dependencies?.["orca-flow"] || pkg.devDependencies?.["orca-flow"]);
    } catch {
      // Ignore malformed package.json during hint detection.
    }
  }
  if (local) {
    let step = { bin: "npm", args: ["install", "-D", "orca-flow@latest"] };
    if (existsSync(join(root, "pnpm-lock.yaml"))) step = { bin: "pnpm", args: ["up", "orca-flow", "--latest"] };
    else if (existsSync(join(root, "bun.lock")) || existsSync(join(root, "bun.lockb"))) step = { bin: "bun", args: ["update", "orca-flow"] };
    else if (existsSync(join(root, "yarn.lock"))) step = { bin: "yarn", args: ["up", "orca-flow"] };
    return { scope: "local", root, steps: [step], hasLocalDep };
  }
  return {
    scope: "global",
    root,
    steps: [
      { bin: "npm", args: ["install", "-g", "orca-flow@latest"] },
      { bin: "oflow", args: ["install", "--agents", agents] },
    ],
    hasLocalDep,
  };
}

export async function runUpgrade(argv = [], { cwd = process.cwd(), home = os.homedir(), fetchFn = globalThis.fetch, execFn = execFileSync } = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      check: { type: "boolean", default: false },
      local: { type: "boolean", default: false },
      agents: { type: "string", default: "auto" },
      "dry-run": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });

  const status = await checkUpdateStatus({ home, forceRefresh: true, timeoutMs: 3500, fetchFn });
  const plan = buildUpgradePlan({ cwd, local: values.local, agents: values.agents });
  const commands = plan.steps.map((s) => `${s.bin} ${s.args.join(" ")}`);

  if (values.check || values["dry-run"]) {
    const guidance = await updateCommitGuidance(plan.root, { dryRun: true });
    if (values.json) {
      console.log(JSON.stringify({ ...status, scope: plan.scope, hasLocalDep: plan.hasLocalDep, commands, ...(guidance && { guidance }) }, null, 2));
    } else {
      const tag = status.latest ? `latest=v${status.latest}` : "latest=offline";
      console.log(`orca-flow v${status.current} (${tag}, updateAvailable=${status.updateAvailable})`);
      for (const line of commands) console.log(`  next: ${line}`);
      if (guidance) console.log(`  next: append commit guidance to ${guidance.path}`);
    }
    return 0;
  }

  if (!values.local && !values.force && status.latest && !status.updateAvailable) {
    const guidance = await updateCommitGuidance(plan.root);
    if (values.json) {
      console.log(JSON.stringify({ ...status, scope: plan.scope, upToDate: true, hasLocalDep: plan.hasLocalDep, ...(guidance && { guidance }) }, null, 2));
    } else {
      console.log(`orca-flow is already up to date (v${status.current}). Pass --force to reinstall.`);
      if (guidance) console.log(`Appended commit guidance to ${guidance.path}`);
      if (plan.hasLocalDep) {
        console.log('Tip: this repository also lists "orca-flow" in package.json; run "oflow upgrade --local" to update its lockfile.');
      }
    }
    return 0;
  }

  for (const step of plan.steps) {
    try {
      execFn(step.bin, step.args, { cwd: plan.root, stdio: "inherit" });
    } catch (err) {
      if (step.bin === "oflow" && err?.code === "ENOENT") {
        execFn("npx", ["--yes", "orca-flow@latest", ...step.args], { cwd: plan.root, stdio: "inherit" });
      } else {
        throw err;
      }
    }
  }
  const guidance = await updateCommitGuidance(plan.root);
  if (guidance && !values.json) console.log(`Appended commit guidance to ${guidance.path}`);
  if (!values.local && plan.hasLocalDep && !values.json) {
    console.log('Tip: this repository also lists "orca-flow" in package.json; run "oflow upgrade --local" to update its lockfile.');
  }
  return 0;
}

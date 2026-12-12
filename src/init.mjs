import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { normalizeAgent, parseAgentList } from "./agents.mjs";
import { DEFAULT_CONFIG, detectBaseBranch, detectPackageManager, detectPreset, resolveProjectName } from "./config.mjs";
import { gitCommonDir, gitRoot } from "./git.mjs";
import { migrateSharedConfig } from "./init-stealth.mjs";
import { writeAtomic } from "./lock.mjs";

const PRESET_COMMANDS = {
  python: { bootstrap: "uv sync || pip install -e .", doctor: "python3 --version", fullCheck: "pytest", verify: "" },
  go: { bootstrap: "go mod download", doctor: "go version", fullCheck: "go test ./...", verify: "" },
  rust: { bootstrap: "cargo fetch", doctor: "cargo --version", fullCheck: "cargo test", verify: "" },
  mobile: { bootstrap: "npm ci", doctor: "orca emulator list", fullCheck: "npm test", verify: "orca emulator list" },
  custom: { bootstrap: "true", doctor: "", fullCheck: "npm test", verify: "" },
};

const PR_TEMPLATE = `## What and why
<!-- Link the ticket in .scratch/ or issue URL -->

## Evidence
<!-- Gate output, screenshots, or real-app verification logs -->

## Independent review
- Author vendor:
- Reviewer & patch-id:
- Findings: clean / fixed P0-P1 / remaining P2

## Critical path
Touches a critical path? yes/no (wait for human review if yes)
`;

function buildNodeTsCommands(root) {
  const pm = detectPackageManager(root);
  let scripts = {};
  const pkgPath = join(root, "package.json");
  if (existsSync(pkgPath)) {
    try {
      scripts = JSON.parse(readFileSync(pkgPath, "utf8")).scripts ?? {};
    } catch {
      scripts = {};
    }
  }
  if (pm === "npm") {
    return {
      commands: { bootstrap: "npm ci", doctor: "node -v", fullCheck: "npm test", verify: "npm run verify" },
      gateCommands: [],
    };
  }
  const runCmd = pm === "pnpm" ? "pnpm run" : `${pm} run`;
  const testCmd = pm === "pnpm" ? "pnpm test" : (pm === "bun" ? "bun test" : "yarn test");
  return {
    commands: {
      bootstrap: `${pm} install --frozen-lockfile`,
      doctor: `${pm} -v && node -v`,
      fullCheck: scripts.test ? testCmd : (scripts.build ? `${runCmd} build` : testCmd),
      verify: scripts.verify ? `${runCmd} verify` : "",
    },
    gateCommands: scripts.lint ? [`${runCmd} lint`] : [],
  };
}

function buildAgentsMd(config) {
  return `# ${config.project}

Project workflow is managed by \`orca-flow\` (\`.orca-flow.json\`).

## Source of truth

- \`docs/PRD.md\` > \`docs/STACK.md\` & \`docs/adr/\` > \`${config.tracker.dir}/<effort>/spec.md\`
- \`AGENTS.md\` overrides installed skills.

## Checks & Workflow

- Local PR gate: \`oflow gate\` (cache + lint + max-lines + related tests)
- Full check: \`${config.commands.fullCheck || "oflow gate"}\`
- Real-app verify: \`${config.commands.verify || "see verify-app skill"}\`
- Active agents: \`${config.agents.allowedWorkers.join(", ")}\` (lead: \`${config.agents.defaultLead}\`)
- Dispatch 1 ticket per Orca worktree: \`oflow worker <ticket>\` (max ${config.agents.maxConcurrentWorkers} concurrent)
- Review & PR: \`oflow review run --deep\` -> \`oflow pr\` (never self-merge critical paths)

## Commits

- Use Conventional Commits with a concise English subject, for example \`fix(review): retry with the fallback reviewer\`. Use a lowercase type that reflects the change (\`feat\` for new features, \`fix\` for bug fixes). Scope is optional.
- Mark breaking changes with \`!\` before the colon or a \`BREAKING CHANGE:\` footer.
- Keep each commit focused on one purpose. Stage only task-related changes and review \`git diff --cached\` before committing.

## Critical paths

${config.criticalPaths.map((p) => `- \`${p}\``).join("\n")}
`;
}

function collectScratchItems(srcDir, baseDir = srcDir) {
  if (!existsSync(srcDir)) return [];
  const items = [];
  for (const entry of readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = join(srcDir, entry.name);
    if (entry.isDirectory()) items.push(...collectScratchItems(abs, baseDir));
    else if (entry.isFile()) items.push({ path: `.scratch/${relative(baseDir, abs).replace(/\\/g, "/")}`, content: readFileSync(abs, "utf8") });
  }
  return items;
}

function writePlannedFiles(baseDir, items, { dryRun, force, labelPrefix = "" }) {
  const results = [];
  for (const item of items) {
    const abs = join(baseDir, item.path);
    const exists = existsSync(abs);
    const displayPath = labelPrefix ? `${labelPrefix}${item.path}` : item.path;
    if (exists && !force) {
      results.push({ path: displayPath, status: "kept" });
      continue;
    }
    if (!dryRun) writeAtomic(abs, item.content);
    results.push({ path: displayPath, status: exists ? "overwritten" : "created" });
  }
  return results;
}

const VALID_CI_MODES = new Set(["advisory", "strict"]);

export function buildCiWorkflow(ciMode = "advisory") {
  if (!VALID_CI_MODES.has(ciMode)) {
    throw new Error(`Invalid CI mode "${ciMode}". Use advisory or strict.`);
  }
  const verifyCmd = ciMode === "advisory"
    ? "npx --yes orca-flow@latest review verify-ci --mode advisory"
    : "npx --yes orca-flow@latest review verify-ci";
  return `name: orca-flow Seal

on:
  pull_request:
    types: [opened, synchronize, reopened, edited]

permissions:
  contents: read

jobs:
  verify-seal:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - run: npx --yes orca-flow@latest gate --force
      - run: ${verifyCmd}
`;
}

function promoteStealthRepo(root, { dryRun = false, force = false, withCi = false, ciMode = "advisory" } = {}) {
  if (!gitRoot(root)) throw new Error("Cannot promote stealth config outside a git repository.");
  const orcaDir = join(gitCommonDir(root), "orca-flow");
  const stealthCfgPath = join(orcaDir, "config.json");
  if (!existsSync(stealthCfgPath)) {
    throw new Error(`No stealth config found at ${stealthCfgPath}. Run "oflow init --stealth" first.`);
  }
  const config = JSON.parse(readFileSync(stealthCfgPath, "utf8"));
  const trackerType = config.tracker?.type || "scratch";
  if (trackerType === "scratch") config.tracker = { type: "scratch", dir: ".scratch" };

  const stealthAgentsPath = join(orcaDir, "AGENTS.md");
  const agentsText = existsSync(stealthAgentsPath) ? readFileSync(stealthAgentsPath, "utf8") : buildAgentsMd(config);
  const planned = [
    { path: ".orca-flow.json", content: `${JSON.stringify(config, null, 2)}\n` },
    { path: "AGENTS.md", content: agentsText },
    { path: ".github/pull_request_template.md", content: PR_TEMPLATE },
    ...(withCi ? [{ path: ".github/workflows/orca-flow.yml", content: buildCiWorkflow(ciMode) }] : []),
    ...collectScratchItems(join(orcaDir, "scratch")),
  ];
  const results = writePlannedFiles(root, planned, { dryRun, force });
  const allowed = config.agents?.allowedWorkers ?? DEFAULT_CONFIG.agents.allowedWorkers;
  const claudeMd = join(root, "CLAUDE.md");
  let claudeStatus = allowed.includes("claude") ? "kept" : "skipped";
  if (allowed.includes("claude") && !existsSync(claudeMd)) {
    if (!dryRun) symlinkSync("AGENTS.md", claudeMd);
    claudeStatus = "symlinked";
  }
  results.push({ path: "CLAUDE.md", status: claudeStatus });
  if (!dryRun) {
    if (config.gate?.preset !== "custom") mkdirSync(join(root, "docs", "adr"), { recursive: true });
    rmSync(stealthCfgPath, { force: true });
    rmSync(stealthAgentsPath, { force: true });
  }
  return { root, preset: config.gate?.preset || "auto", tracker: trackerType, agents: allowed, defaultLead: config.agents?.defaultLead, promoted: true, withCi, ciMode: withCi ? ciMode : null, dryRun, files: results };
}

export function initRepo({ dir = process.cwd(), preset = "auto", tracker = "scratch", agents = "all", lead, stealth = false, cleanupShared = false, promote = false, withCi = false, ciMode = "advisory", dryRun = false, force = false } = {}) {
  const root = resolve(dir);
  if (withCi && !VALID_CI_MODES.has(ciMode)) {
    throw new Error(`Invalid CI mode "${ciMode}". Use advisory or strict.`);
  }
  if (cleanupShared && !stealth) throw new Error("--cleanup-shared requires --stealth.");
  if (stealth && promote) throw new Error("Cannot combine --stealth and --promote.");
  if (stealth && withCi) {
    throw new Error("Cannot combine --stealth and --with-ci (--stealth keeps git status clean; pass --with-ci to shared init or --promote).");
  }
  if (promote) return promoteStealthRepo(root, { dryRun, force, withCi, ciMode });
  if (stealth) {
    const repoRoot = gitRoot(root);
    if (!repoRoot) throw new Error("--stealth requires running inside a git repository.");
    if (existsSync(join(repoRoot, ".orca-flow.json"))) {
      return migrateSharedConfig(repoRoot, { dryRun, cleanupShared, buildAgentsMd });
    }
  }

  const project = resolveProjectName(root);
  const resolvedPreset = preset === "auto" ? detectPreset(root) : preset;
  if (resolvedPreset !== "node-ts" && !PRESET_COMMANDS[resolvedPreset]) {
    throw new Error(`Unknown preset "${preset}". Use auto, node-ts, python, go, rust, mobile, or custom.`);
  }
  if (!["scratch", "github", "linear", "jira"].includes(tracker)) {
    throw new Error(`Unknown tracker "${tracker}". Use scratch, github, linear, or jira.`);
  }
  const allowedWorkers = parseAgentList(agents);
  const defaultLead = lead ? normalizeAgent(lead) : allowedWorkers[0];
  if (!allowedWorkers.includes(defaultLead)) {
    throw new Error(`--lead "${defaultLead}" must be included in allowedWorkers (${allowedWorkers.join(", ")}).`);
  }

  const nodeInfo = resolvedPreset === "node-ts" ? buildNodeTsCommands(root) : null;
  const presetCmds = nodeInfo ? nodeInfo.commands : PRESET_COMMANDS[resolvedPreset];
  const orcaDir = stealth ? join(gitCommonDir(root), "orca-flow") : null;
  const stealthScratch = orcaDir ? join(orcaDir, "scratch") : null;

  const config = {
    ...DEFAULT_CONFIG,
    project,
    orcaRepo: `name:${project}`,
    baseBranch: detectBaseBranch(root),
    tracker: tracker === "scratch" ? { type: "scratch", dir: stealth ? stealthScratch : ".scratch" } : { type: tracker },
    agents: { ...DEFAULT_CONFIG.agents, defaultLead, allowedWorkers, reviewMode: "auto" },
    commands: { ...DEFAULT_CONFIG.commands, ...presetCmds, gate: "oflow gate" },
    gate: { ...DEFAULT_CONFIG.gate, preset: resolvedPreset, ...(nodeInfo?.gateCommands.length ? { commands: nodeInfo.gateCommands } : {}) },
  };

  if (stealth) {
    const stealthPlanned = [
      { path: "config.json", content: `${JSON.stringify(config, null, 2)}\n` },
      { path: "AGENTS.md", content: buildAgentsMd(config) },
    ];
    if (tracker === "scratch") {
      stealthPlanned.push(
        { path: "scratch/NOW.md", content: "# Project board\n\nMax 2 active efforts.\n\n## Active\n\n(none)\n" },
        { path: "scratch/inbox.md", content: "# Inbox\n\nOne idea per line. Only the user promotes an idea to a spec.\n\n## Ideas\n" },
      );
    }
    const files = writePlannedFiles(orcaDir, stealthPlanned, { dryRun, force, labelPrefix: ".git/orca-flow/" });
    return { root, preset: resolvedPreset, tracker, agents: allowedWorkers, defaultLead, stealth: true, dryRun, files };
  }

  const planned = [
    { path: ".orca-flow.json", content: `${JSON.stringify(config, null, 2)}\n` },
    { path: "AGENTS.md", content: buildAgentsMd(config) },
    { path: ".github/pull_request_template.md", content: PR_TEMPLATE },
    ...(withCi ? [{ path: ".github/workflows/orca-flow.yml", content: buildCiWorkflow(ciMode) }] : []),
  ];
  if (tracker === "scratch") {
    planned.push(
      { path: ".scratch/NOW.md", content: "# Project board\n\nMax 2 active efforts.\n\n## Active\n\n(none)\n" },
      { path: ".scratch/inbox.md", content: "# Inbox\n\nOne idea per line. Only the user promotes an idea to a spec.\n\n## Ideas\n" },
      { path: "docs/agents/issue-tracker.md", content: "# Issue tracker\n\nIssues live under `.scratch/<effort>/issues/NN-slug.md`.\n" },
    );
  }
  const results = writePlannedFiles(root, planned, { dryRun, force });
  const claudeMd = join(root, "CLAUDE.md");
  let claudeStatus = allowedWorkers.includes("claude") ? "kept" : "skipped";
  if (allowedWorkers.includes("claude") && !existsSync(claudeMd)) {
    if (!dryRun) symlinkSync("AGENTS.md", claudeMd);
    claudeStatus = "symlinked";
  }
  results.push({ path: "CLAUDE.md", status: claudeStatus });
  if (!dryRun && resolvedPreset !== "custom") mkdirSync(join(root, "docs", "adr"), { recursive: true });
  return { root, preset: resolvedPreset, tracker, agents: allowedWorkers, defaultLead, stealth: false, withCi, ciMode: withCi ? ciMode : null, dryRun, files: results };
}

export async function runInit(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      dir: { type: "string" },
      preset: { type: "string", default: "auto" },
      tracker: { type: "string", default: "scratch" },
      agents: { type: "string", default: "all" },
      lead: { type: "string" },
      stealth: { type: "boolean", default: false },
      "cleanup-shared": { type: "boolean" },
      promote: { type: "boolean", default: false },
      "with-ci": { type: "boolean", default: false },
      "ci-mode": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
    },
  });
  const withCi = values["with-ci"] || Boolean(values["ci-mode"]);
  const ciMode = values["ci-mode"] || "advisory";
  const res = initRepo({
    dir: values.dir ? resolve(values.dir) : process.cwd(),
    preset: values.preset,
    tracker: values.tracker,
    agents: values.agents,
    lead: values.lead,
    stealth: values.stealth,
    promote: values.promote,
    cleanupShared: values["cleanup-shared"],
    withCi,
    ciMode,
    dryRun: values["dry-run"],
    force: values.force,
  });
  const modeTag = res.promoted ? ", promoted" : (res.migrated ? ", migrated to stealth" : res.stealth ? ", stealth" : "");
  const ciTag = res.withCi ? `, ci=${res.ciMode}` : "";
  console.log(`oflow init (${res.preset}, tracker=${res.tracker}, agents=${res.agents.join(",")}${modeTag}${ciTag}${res.dryRun ? ", dry-run" : ""}) -> ${res.root}`);
  for (const f of res.files) console.log(`  ${f.status.padEnd(12)} ${f.path}`);
  return 0;
}

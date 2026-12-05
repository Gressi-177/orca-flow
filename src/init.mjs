import { existsSync, mkdirSync, symlinkSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { normalizeAgent, parseAgentList } from "./agents.mjs";
import { DEFAULT_CONFIG, detectBaseBranch, detectPreset } from "./config.mjs";
import { writeAtomic } from "./lock.mjs";

const PRESET_COMMANDS = {
  "node-ts": { bootstrap: "npm ci", doctor: "node -v", fullCheck: "npm test", verify: "npm run verify" },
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

## Critical paths

${config.criticalPaths.map((p) => `- \`${p}\``).join("\n")}
`;
}

export function initRepo({ dir = process.cwd(), preset = "auto", tracker = "scratch", agents = "all", lead, dryRun = false, force = false } = {}) {
  const root = resolve(dir);
  const project = basename(root);
  const resolvedPreset = preset === "auto" ? detectPreset(root) : preset;
  if (!PRESET_COMMANDS[resolvedPreset]) {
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

  const config = {
    ...DEFAULT_CONFIG,
    project,
    orcaRepo: `name:${project}`,
    baseBranch: detectBaseBranch(root),
    tracker: tracker === "scratch" ? { type: "scratch", dir: ".scratch" } : { type: tracker },
    agents: { ...DEFAULT_CONFIG.agents, defaultLead, allowedWorkers, reviewMode: "auto" },
    commands: { ...DEFAULT_CONFIG.commands, ...PRESET_COMMANDS[resolvedPreset], gate: "oflow gate" },
    gate: { ...DEFAULT_CONFIG.gate, preset: resolvedPreset },
  };

  const planned = [
    { path: ".orca-flow.json", content: `${JSON.stringify(config, null, 2)}\n` },
    { path: "AGENTS.md", content: buildAgentsMd(config) },
    { path: ".github/pull_request_template.md", content: PR_TEMPLATE },
  ];

  if (tracker === "scratch") {
    planned.push(
      { path: ".scratch/NOW.md", content: `# Project board\n\nMax 2 active efforts.\n\n## Active\n\n(none)\n` },
      { path: ".scratch/inbox.md", content: `# Inbox\n\nOne idea per line. Only the user promotes an idea to a spec.\n\n## Ideas\n` },
      { path: "docs/agents/issue-tracker.md", content: `# Issue tracker\n\nIssues live under \`.scratch/<effort>/issues/NN-slug.md\`.\n` },
    );
  }

  const results = [];
  for (const item of planned) {
    const abs = join(root, item.path);
    const exists = existsSync(abs);
    if (exists && !force) {
      results.push({ path: item.path, status: "kept" });
      continue;
    }
    if (!dryRun) writeAtomic(abs, item.content);
    results.push({ path: item.path, status: exists ? "overwritten" : "created" });
  }

  const claudeMd = join(root, "CLAUDE.md");
  let claudeStatus = allowedWorkers.includes("claude") ? "kept" : "skipped";
  if (allowedWorkers.includes("claude") && !existsSync(claudeMd)) {
    if (!dryRun) symlinkSync("AGENTS.md", claudeMd);
    claudeStatus = "symlinked";
  }
  results.push({ path: "CLAUDE.md", status: claudeStatus });

  if (!dryRun && resolvedPreset !== "custom") {
    mkdirSync(join(root, "docs", "adr"), { recursive: true });
  }
  return { root, preset: resolvedPreset, tracker, agents: allowedWorkers, defaultLead, dryRun, files: results };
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
      "dry-run": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
    },
  });
  const res = initRepo({
    dir: values.dir ? resolve(values.dir) : process.cwd(),
    preset: values.preset,
    tracker: values.tracker,
    agents: values.agents,
    lead: values.lead,
    dryRun: values["dry-run"],
    force: values.force,
  });
  console.log(`oflow init (${res.preset}, tracker=${res.tracker}, agents=${res.agents.join(",")}${res.dryRun ? ", dry-run" : ""}) -> ${res.root}`);
  for (const f of res.files) console.log(`  ${f.status.padEnd(12)} ${f.path}`);
  return 0;
}

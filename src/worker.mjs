import { availableWorker, getActiveWorkerCount, resolveWorkerMode, syncMerged } from "./dispatch-checks.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve, relative } from "node:path";
import { parseArgs } from "node:util";
import { normalizeAgent } from "./agents.mjs";
import { KIT_ROOT, loadConfig } from "./config.mjs";
import { scanEfforts } from "./status.mjs";
import { materializeGithubIssue, parseGithubIssueRef } from "./tracker-github.mjs";
import { checkWaveConflicts, findScopeOverlap, formatWaveReport, parseTouches } from "./wave.mjs";

import { dispatchStandaloneWorktree } from "./worktree-runner.mjs";

const CLAUDE_MODELS = {
  sonnet: "sonnet",
  opus: "opus",
};

function extractField(text, name) {
  const m = text.match(new RegExp(`^(?:\\*\\*)?${name}:(?:\\*\\*)?(.*)$`, "m"));
  return m ? m[1].trim() : null;
}

export function parseTicket(ticketPath, config, { agentOverride } = {}) {
  const text = readFileSync(ticketPath, "utf8");
  const rawAgent = agentOverride || extractField(text, "Agent");
  const allowed = config.agents.allowedWorkers;
  if (!rawAgent) {
    throw new Error(`${ticketPath}: "Agent:" must be ${allowed.join(", ")}, got "missing"`);
  }
  const agent = rawAgent.trim().toLowerCase() === "auto"
    ? config.agents.defaultLead
    : normalizeAgent(rawAgent);
  if (!allowed.includes(agent)) {
    throw new Error(
      `${ticketPath}: Agent "${agent}" is not enabled in .orca-flow.json allowedWorkers (${allowed.join(", ")}). ` +
      `Pass --agent ${allowed[0]} or run "oflow agents set ...".`,
    );
  }

  let rawModel = extractField(text, "Model") || (agent === "claude" ? "sonnet" : "default");
  if (agentOverride) {
    if (agent === "claude" && rawModel === "default") rawModel = "sonnet";
    else if (agent !== "claude" && (CLAUDE_MODELS[rawModel] || rawModel.startsWith("claude-"))) rawModel = "default";
  }
  if (agent === "claude" && !CLAUDE_MODELS[rawModel] && !rawModel.startsWith("claude-")) {
    throw new Error(`${ticketPath}: invalid Claude model "${rawModel}". Use sonnet or opus.`);
  }

  const blockers = parseBlockersList(extractField(text, "Blocked by"));
  const touches = parseTouches(extractField(text, "Touches"));
  return { agent, model: rawModel, blockers, touches, text };
}

function parseBlockersList(raw) {
  const blockers = [];
  if (raw && !/^(none|-|n\/a)$/i.test(raw)) {
    for (const token of raw.split(/[\s,]+/)) {
      const clean = token.replace(/^#/, "").trim();
      if (clean) blockers.push(clean);
    }
  }
  return blockers;
}

function findBlockerFile(files, id) {
  const padded = id.padStart(2, "0");
  return files.find((f) => f.startsWith(`${padded}-`) || f.startsWith(`${id}-`) || f === id);
}

function detectBlockerCycle(dir, startFile, files, trail = []) {
  const nextTrail = [...trail, startFile];
  const raw = extractField(readFileSync(join(dir, startFile), "utf8"), "Blocked by");
  for (const dep of parseBlockersList(raw)) {
    const depFile = findBlockerFile(files, dep);
    if (!depFile) continue;
    const hit = nextTrail.indexOf(depFile);
    if (hit !== -1) return [...nextTrail.slice(hit), depFile];
    const nested = detectBlockerCycle(dir, depFile, files, nextTrail);
    if (nested) return nested;
  }
  return null;
}

export function checkBlockers(ticketPath, blockers) {
  if (!blockers.length) return;
  const dir = dirname(ticketPath);
  const files = existsSync(dir) ? readdirSync(dir) : [];
  const rootFile = basename(ticketPath);
  const cycle = detectBlockerCycle(dir, rootFile, files);
  if (cycle) {
    throw new Error(`Circular Blocked-by dependency detected: ${cycle.join(" -> ")}`);
  }

  const unresolved = [];
  for (const id of blockers) {
    const match = findBlockerFile(files, id);
    if (!match) {
      unresolved.push(`${id} (ticket file not found in ${dir})`);
      continue;
    }
    const status = extractField(readFileSync(join(dir, match), "utf8"), "Status") || "open";
    if (!/^(done|merged|resolved)\b/i.test(status)) {
      unresolved.push(`${match} (status=${status})`);
    }
  }

  if (unresolved.length) {
    throw new Error(`Ticket is blocked by unresolved dependencies: ${unresolved.join(", ")}`);
  }
}

export function deriveWorkerIdentity(ticketPath) {
  const norm = ticketPath.replace(/\\/g, "/");
  const m = norm.match(/(?:^|\/)((?:\.scratch|.*\/orca-flow\/scratch)\/([^/_][^/]*)\/issues\/(\d+)-[^/]+\.md)$/);
  if (m) {
    return { relTicket: m[1], name: `${m[2]}-${m[3]}`, portOffset: Number.parseInt(m[3], 10) || 1 };
  }
  const ghMatch = norm.match(/(?:^|\/)issue-(\d+)\.md$/);
  if (ghMatch) {
    const num = Number.parseInt(ghMatch[1], 10) || 1;
    return { relTicket: norm, name: `issue-${num}`, portOffset: (num % 100) || 1 };
  }
  const slug = basename(norm, ".md").replace(/[^a-zA-Z0-9-]+/g, "-").toLowerCase();
  return { relTicket: norm, name: slug, portOffset: 1 };
}

export function buildWorkerPlan(ticketInput, { type = "feat", cwd = process.cwd(), agent, verifyPort: explicitPort, force = false, ghRunner } = {}) {
  if (!["feat", "fix", "chore", "docs"].includes(type)) {
    throw new Error(`--type must be feat, fix, chore, or docs; got "${type}"`);
  }
  const ghNum = parseGithubIssueRef(ticketInput);
  const materialized = ghNum !== null ? materializeGithubIssue(ghNum, { cwd, force, ghRunner }) : null;
  const ticketPath = materialized ? materialized.ticketPath : ticketInput;
  const absTicket = resolve(cwd, ticketPath);
  if (!existsSync(absTicket)) throw new Error(`Ticket not found: ${absTicket}`);

  const { root, config } = loadConfig(cwd);
  const ticket = parseTicket(absTicket, config, { agentOverride: agent });
  if (/^(done|merged|resolved)\b/i.test(extractField(ticket.text, "Status") || "")) {
    throw new Error("Ticket already completed: " + ticketPath);
  }
  checkBlockers(absTicket, ticket.blockers);

  const identity = deriveWorkerIdentity(ticketPath);
  const relTicket = materialized ? `GitHub issue #${ghNum} (${materialized.ticketPath})` : identity.relTicket;
  const { name, portOffset } = identity;
  if (!force && ticket.touches.length > 0) {
    const active = scanEfforts(root, config.tracker)
      .flatMap((e) => e.tickets)
      .filter((t) => t.state === "active" && resolve(root, t.file) !== absTicket && t.touches.length > 0);
    for (const occ of active) {
      const hit = findScopeOverlap(ticket.touches, occ.touches);
      if (hit) {
        throw new Error(
          `Ticket ${relTicket} Touches scope overlaps active ticket ${occ.file} (${hit.patternA} <-> ${hit.patternB}). ` +
          `Wait for it to finish or pass --force.`,
        );
      }
    }
  }

  const skillRef = join(KIT_ROOT, "skills", "build-ticket", "SKILL.md");
  const verifyPort = explicitPort ?? (8800 + (portOffset % 100));
  const modelFlags = ticket.agent === "claude"
    ? ["--model", CLAUDE_MODELS[ticket.model] || ticket.model, "--effort", "high"]
    : [];

  const args = [
    "orchestration", "worker-start",
    "--repo", config.orcaRepo,
    "--worktree", config.agents.worktreeMode,
    "--name", name,
    "--base-branch", config.baseBranch,
    "--setup", "run",
    "--agent", ticket.agent,
    ...modelFlags,
    "--spec-file", "-",
    "--json",
  ];

  const reviewKind = config.agents.allowedWorkers.length >= 2
    ? "cross-vendor"
    : "independent fresh-context";
  const setupNote = config.commands.bootstrap && config.commands.bootstrap !== "true" ? `Ensure deps (${config.commands.bootstrap}). ` : "";
  const scopePath = materialized || config.tracker.dir?.startsWith("/") ? absTicket : relative(root, absTicket);
  const brief = [
    `Read ${skillRef} (fallback: ~/.agents/skills/build-ticket/SKILL.md) and follow it for ${relTicket}.`,
    `${setupNote}Rename branch to ${type}/${name}. Use ${config.verifyIsolation.portEnv}=${verifyPort} when running verify.`,
    "Keep edits inside Touches. Do not spawn nested orchestrators. Run oflow gate.",
    `Run ${reviewKind} oflow review run --author ${ticket.agent} --ticket ${JSON.stringify(scopePath)} with --transcript for each available worker transcript.`,
    "On budget exhaustion report remaining findings and stop. Otherwise open the approved PR with oflow pr, then report worker_done and stop.",
  ].join(" ");

  return { root, config, ticket, ticketPath: absTicket, name, verifyPort, args, brief };
}

/**
 * Plan a conflict-free wave of ready tickets across one or all efforts.
 */
export function planReadyWave({ cwd = process.cwd(), effort, max, type = "feat", agent, activeCount = 0 } = {}) {
  const { root, config } = loadConfig(cwd);
  let efforts = scanEfforts(root, config.tracker);
  if (effort) {
    efforts = efforts.filter((e) => e.effort === effort);
    if (!efforts.length) {
      throw new Error(`Effort "${effort}" not found under ${config.tracker.dir || ".scratch"}.`);
    }
  }
  const cycles = efforts.flatMap((e) => e.cycles);
  if (cycles.length) {
    throw new Error(`Cannot dispatch wave: circular dependency detected (${cycles.join(", ")}).`);
  }

  const activeTickets = [];
  const readyTickets = [];
  for (const e of efforts) {
    for (const t of e.tickets) {
      const withPort = { ...t, portOffset: deriveWorkerIdentity(t.file).portOffset };
      if (t.state === "active") activeTickets.push(withPort);
      else if (t.state === "ready") readyTickets.push(withPort);
    }
  }

  const availableSlots = Math.max(0, config.agents.maxConcurrentWorkers - activeCount);
  const cap = Math.min(max ?? availableSlots, availableSlots);
  const wave = checkWaveConflicts(readyTickets, activeTickets, { maxSlots: cap });
  const plans = wave.selected.map((item) => ({
    ...buildWorkerPlan(item.ticket.file, { type, cwd: root, agent, verifyPort: item.verifyPort, force: true }),
    ticket: { ...item.ticket, ...parseTicket(resolve(root, item.ticket.file), config, { agentOverride: agent }) },
  }));

  return { root, config, slots: cap, plans, deferred: wave.deferred };
}

function launchPlans(plans, { root, mode, type, agent, pathEnv }) {
  if (mode === "standalone") {
    for (const plan of plans) {
      const res = dispatchStandaloneWorktree(plan, { root, type });
      console.log(`worktree=created mode=standalone branch=${res.branch} dir=${res.worktreeDir}`);
      console.log(`next: ${res.launchCmd}`);
    }
    return;
  }
  plans = plans.map(plan => {
    const chosen = availableWorker(plan.ticket.agent, plan.config.agents.allowedWorkers, pathEnv, agent);
    if (chosen === plan.ticket.agent) return plan;
    console.error("Worker executable unavailable. Using " + chosen + " for " + plan.name);
    return buildWorkerPlan(plan.ticketPath, { cwd: root, type, agent: chosen, verifyPort: plan.verifyPort });
  });
  execFileSync("git", ["fetch", "-q"], { cwd: root, stdio: "inherit" });
  for (const plan of plans) {
    execFileSync("orca", plan.args, { cwd: root, input: plan.brief, stdio: ["pipe", "inherit", "inherit"] });
  }
}

export async function runWorker(argv, { cwd = process.cwd(), ghRunner, pathEnv = process.env.PATH ?? "" } = {}) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      ready: { type: "boolean", default: false },
      effort: { type: "string" },
      max: { type: "string" },
      agent: { type: "string" },
      type: { type: "string", default: "feat" },
      mode: { type: "string", default: "auto" },
      force: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });
  const mode = resolveWorkerMode(values.mode, pathEnv);
  const launch = { mode, type: values.type, agent: values.agent, pathEnv };
  const reconcile = () => {
    if (values["dry-run"] || (values.json && values.ready) || mode === "standalone") return;
    const { root, config } = loadConfig(cwd);
    syncMerged(root, config, deriveWorkerIdentity, ghRunner, values.effort);
  };

  if (values.ready) {
    if (positionals.length) throw new Error("Cannot combine a ticket path with --ready.");
    let max;
    if (values.max !== undefined) {
      max = Number.parseInt(values.max, 10);
      if (!Number.isInteger(max) || max < 0) {
        throw new Error(`--max must be a non-negative integer; got "${values.max}".`);
      }
    }
    reconcile();
    const activeCount = values["dry-run"] || mode === "standalone" ? 0 : getActiveWorkerCount();
    const wave = planReadyWave({ cwd, effort: values.effort, max, type: values.type, agent: values.agent, activeCount });
    if (values.json || values["dry-run"]) {
      console.log(formatWaveReport(wave, { json: values.json }));
      return 0;
    }
    if (!wave.plans.length) {
      console.log("No conflict-free ready tickets to dispatch.");
      return 0;
    }
    launchPlans(wave.plans, { root: wave.root, ...launch });
    return 0;
  }

  const [ticketPath, ...extra] = positionals;
  if (!ticketPath || extra.length) {
    throw new Error("Usage: oflow worker (<ticket-path>|#<n>|gh:<n>|--ready) [--effort <e>] [--max <n>] [--agent claude|codex|agy] [--type feat|fix|chore|docs] [--mode auto|standalone|orca] [--force] [--dry-run]");
  }

  reconcile();
  const plan = buildWorkerPlan(ticketPath, { cwd, type: values.type, agent: values.agent, force: values.force, ghRunner });
  if (values["dry-run"]) {
    if (mode === "standalone") {
      const res = dispatchStandaloneWorktree(plan, { root: plan.root, type: values.type, dryRun: true });
      console.log(`mode=standalone branch=${res.branch} dir=${res.worktreeDir}\nnext: ${res.launchCmd}\n\n${plan.brief}`);
    } else {
      console.log(`orca ${plan.args.join(" ")}\n\n${plan.brief}`);
    }
    return 0;
  }

  if (mode === "orca") {
    const activeCount = getActiveWorkerCount();
    const maxWorkers = plan.config.agents.maxConcurrentWorkers;
    if (activeCount >= maxWorkers) {
      throw new Error(`Active Orca workers (${activeCount}) reached limit maxConcurrentWorkers=${maxWorkers}. Wait before starting more.`);
    }
  }
  launchPlans([plan], { root: plan.root, ...launch });
  return 0;
}

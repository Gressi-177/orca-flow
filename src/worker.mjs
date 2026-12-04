import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { KIT_ROOT, loadConfig } from "./config.mjs";

const CLAUDE_MODELS = {
  sonnet: "claude-sonnet-5-5",
  opus: "claude-opus-5-5",
};

function extractField(text, name) {
  const m = text.match(new RegExp(`^(?:\\*\\*)?${name}:(?:\\*\\*)?(.*)$`, "m"));
  return m ? m[1].trim() : null;
}

export function parseTicket(ticketPath, config) {
  const text = readFileSync(ticketPath, "utf8");
  const rawAgent = extractField(text, "Agent");
  const allowed = config.agents.allowedWorkers;
  if (!rawAgent || !allowed.includes(rawAgent)) {
    throw new Error(`${ticketPath}: "Agent:" must be ${allowed.join(", ")}, got "${rawAgent ?? "missing"}"`);
  }

  const rawModel = extractField(text, "Model") || (rawAgent === "claude" ? "sonnet" : "default");
  if (rawAgent === "claude" && !CLAUDE_MODELS[rawModel] && !rawModel.startsWith("claude-")) {
    throw new Error(`${ticketPath}: invalid Claude model "${rawModel}". Use sonnet or opus.`);
  }

  const blockedRaw = extractField(text, "Blocked by");
  const blockers = [];
  if (blockedRaw && !/^(none|-|n\/a)$/i.test(blockedRaw)) {
    for (const token of blockedRaw.split(/[\s,]+/)) {
      const clean = token.replace(/^#/, "").trim();
      if (clean) blockers.push(clean);
    }
  }

  return { agent: rawAgent, model: rawModel, blockers, text };
}

export function checkBlockers(ticketPath, blockers) {
  if (!blockers.length) return;
  const dir = dirname(ticketPath);
  const files = existsSync(dir) ? readdirSync(dir) : [];
  const unresolved = [];

  for (const id of blockers) {
    const padded = id.padStart(2, "0");
    const match = files.find((f) => f.startsWith(`${padded}-`) || f.startsWith(`${id}-`) || f === id);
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
  const m = norm.match(/(?:^|\/)(\.scratch\/([^/_][^/]*)\/issues\/(\d+)-[^/]+\.md)$/);
  if (m) {
    return { relTicket: m[1], name: `${m[2]}-${m[3]}`, portOffset: Number.parseInt(m[3], 10) || 1 };
  }
  const slug = basename(norm, ".md").replace(/[^a-zA-Z0-9-]+/g, "-").toLowerCase();
  return { relTicket: norm, name: slug, portOffset: 1 };
}

export function buildWorkerPlan(ticketPath, { type = "feat", cwd = process.cwd() } = {}) {
  if (!["feat", "fix", "chore", "docs"].includes(type)) {
    throw new Error(`--type must be feat, fix, chore, or docs; got "${type}"`);
  }
  const absTicket = resolve(cwd, ticketPath);
  if (!existsSync(absTicket)) throw new Error(`Ticket not found: ${absTicket}`);

  const { config } = loadConfig(cwd);
  const ticket = parseTicket(absTicket, config);
  checkBlockers(absTicket, ticket.blockers);

  const { relTicket, name, portOffset } = deriveWorkerIdentity(ticketPath);
  const skillRef = join(KIT_ROOT, "skills", "build-ticket", "SKILL.md");
  const verifyPort = 8800 + (portOffset % 100);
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

  const brief = [
    `Read ~/.agents/skills/build-ticket/SKILL.md (fallback: ${skillRef}) and follow it for ${relTicket}.`,
    `Rename branch to ${type}/${name}. Use ${config.verifyIsolation.portEnv}=${verifyPort} when running verify.`,
    `Do not spawn nested orchestrators. Run oflow gate, cross-vendor oflow review, open PR with oflow pr, then report worker_done and stop.`,
  ].join(" ");

  return { config, ticket, name, args, brief };
}

function checkConcurrency(maxWorkers) {
  try {
    const raw = execFileSync("orca", ["orchestration", "worker-list", "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const parsed = JSON.parse(raw);
    const list = parsed?.result?.workers ?? [];
    const active = list.filter((w) => w.liveness === "live" || !w.settled);
    if (active.length >= maxWorkers) {
      throw new Error(`Active Orca workers (${active.length}) reached limit maxConcurrentWorkers=${maxWorkers}. Wait before starting more.`);
    }
  } catch (err) {
    if (err.message.includes("maxConcurrentWorkers")) throw err;
  }
}

export async function runWorker(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      type: { type: "string", default: "feat" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const [ticketPath, ...extra] = positionals;
  if (!ticketPath || extra.length) {
    throw new Error("Usage: oflow worker <ticket-path> [--type feat|fix|chore|docs] [--dry-run]");
  }

  const plan = buildWorkerPlan(ticketPath, { type: values.type });
  if (values["dry-run"]) {
    console.log(`orca ${plan.args.join(" ")}\n\n${plan.brief}`);
    return 0;
  }

  checkConcurrency(plan.config.agents.maxConcurrentWorkers);
  execFileSync("git", ["fetch", "-q"], { stdio: "inherit" });
  execFileSync("orca", plan.args, { input: plan.brief, stdio: ["pipe", "inherit", "inherit"] });
  return 0;
}

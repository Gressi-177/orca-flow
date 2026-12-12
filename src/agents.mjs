import { accessSync, constants, existsSync, lstatSync, readFileSync, readlinkSync, symlinkSync, unlinkSync } from "node:fs";
import os from "node:os";
import { delimiter, join } from "node:path";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { writeAtomic } from "./lock.mjs";

export const ALL_AGENTS = ["claude", "codex", "antigravity"];

export const VENDORS = {
  claude: {
    id: "claude",
    label: "Claude",
    bin: "claude",
    configDir: ".claude",
    reviewPref: ["codex", "antigravity"],
  },
  codex: {
    id: "codex",
    label: "Codex",
    bin: "codex",
    configDir: ".codex",
    reviewPref: ["claude", "antigravity"],
  },
  antigravity: {
    id: "antigravity",
    label: "Antigravity (agy)",
    bin: "agy",
    configDir: ".gemini",
    reviewPref: ["codex", "claude"],
  },
};

const ALIASES = {
  claude: "claude",
  "claude-code": "claude",
  codex: "codex",
  openai: "codex",
  antigravity: "antigravity",
  agy: "antigravity",
  gemini: "antigravity",
};

const REVIEW_MODES = new Set(["auto", "cross-vendor", "independent"]);

/**
 * Normalize a vendor name or alias into a canonical agent ID.
 */
export function normalizeAgent(raw) {
  const key = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  const canonical = ALIASES[key];
  if (!canonical) {
    throw new Error(`Unknown agent "${raw}". Use claude, codex, or antigravity (alias: agy).`);
  }
  return canonical;
}

export function hasExecutable(bin, pathEnv) {
  const dirs = String(pathEnv || "").split(delimiter).filter(Boolean);
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = join(dir, `${bin}${ext}`);
      try {
        accessSync(candidate, process.platform === "win32" ? constants.F_OK : constants.X_OK);
        return true;
      } catch {
        // Check next candidate in PATH.
      }
    }
  }
  return false;
}

/**
 * Detect which supported agent CLIs or config directories exist on this host.
 */
export function detectInstalledAgents({ home = os.homedir(), pathEnv = process.env.PATH ?? "" } = {}) {
  const found = [];
  for (const id of ALL_AGENTS) {
    const vendor = VENDORS[id];
    if (hasExecutable(vendor.bin, pathEnv) || existsSync(join(home, vendor.configDir))) {
      found.push(id);
    }
  }
  return found;
}

/**
 * Parse a comma/space list, "all", or "auto" into deduplicated canonical agent IDs.
 */
export function parseAgentList(spec, { home = os.homedir(), pathEnv = process.env.PATH ?? "" } = {}) {
  if (!spec) return [...ALL_AGENTS];
  if (typeof spec === "string") {
    const trimmed = spec.trim().toLowerCase();
    if (!trimmed || trimmed === "all") return [...ALL_AGENTS];
    if (trimmed === "auto") {
      const detected = detectInstalledAgents({ home, pathEnv });
      return detected.length ? detected : [...ALL_AGENTS];
    }
  }
  const tokens = Array.isArray(spec) ? spec : String(spec).split(/[,+\s]+/).filter(Boolean);
  const out = [];
  for (const token of tokens) {
    const id = normalizeAgent(token);
    if (!out.includes(id)) out.push(id);
  }
  if (!out.length) {
    throw new Error("At least one agent must be specified (claude, codex, or antigravity).");
  }
  return out;
}

export function describeTopology(allowedWorkers) {
  if (allowedWorkers.length <= 1) return "solo";
  if (allowedWorkers.length === 2) return "duo";
  return "tri";
}

/**
 * Normalize raw agent settings and compute topology + consistent defaultLead.
 */
export function resolveAgentsConfig(rawAgents = {}) {
  const allowedWorkers = parseAgentList(rawAgents.allowedWorkers ?? ALL_AGENTS);
  let defaultLead = allowedWorkers[0];
  if (rawAgents.defaultLead) {
    const candidate = normalizeAgent(rawAgents.defaultLead);
    if (allowedWorkers.includes(candidate)) defaultLead = candidate;
  }
  const reviewMode = rawAgents.reviewMode ?? "auto";
  if (!REVIEW_MODES.has(reviewMode)) {
    throw new Error(`Invalid agents.reviewMode "${reviewMode}". Use auto, cross-vendor, or independent.`);
  }
  return {
    ...rawAgents,
    allowedWorkers,
    defaultLead,
    reviewMode,
    topology: describeTopology(allowedWorkers),
  };
}

/**
 * Build an ordered list of candidate reviewers (cross-vendor peers first, then solo fresh-context fallback).
 */
export function selectReviewerCandidates(authorRaw, agentsConfig, explicitBy = null) {
  const author = normalizeAgent(authorRaw || agentsConfig.defaultLead);
  const allowed = agentsConfig.allowedWorkers;
  const reviewMode = agentsConfig.reviewMode || "auto";

  if (explicitBy) {
    const vendor = normalizeAgent(explicitBy);
    if (vendor === author) {
      if (reviewMode === "cross-vendor") {
        throw new Error(`Cross-vendor review is enforced, so reviewer cannot match author "${author}".`);
      }
      return [{ author, vendor, mode: "independent", reviewerTag: `agent:${vendor}-independent` }];
    }
    return [{ author, vendor, mode: "cross-vendor", reviewerTag: `agent:${vendor}` }];
  }

  const list = [];
  if (reviewMode !== "independent") {
    const seen = new Set();
    for (const peer of [...VENDORS[author].reviewPref, ...allowed]) {
      if (peer !== author && allowed.includes(peer) && !seen.has(peer)) {
        seen.add(peer);
        list.push({ author, vendor: peer, mode: "cross-vendor", reviewerTag: `agent:${peer}` });
      }
    }
  }

  if (reviewMode === "cross-vendor") {
    if (!list.length) {
      throw new Error(
        `Repository requires cross-vendor review, but allowedWorkers only has [${allowed.join(", ")}]. ` +
        `Record a human verdict (oflow review record --by human:<name>) or set agents.reviewMode to "auto".`,
      );
    }
    return list;
  }

  const solo = allowed.includes(author) ? author : allowed[0];
  list.push({ author, vendor: solo, mode: "independent", reviewerTag: `agent:${solo}-independent` });
  return list;
}

/**
 * Pick an independent reviewer across 1-, 2-, or 3-agent topologies.
 */
export function selectReviewer(authorRaw, agentsConfig, explicitBy = null) {
  return selectReviewerCandidates(authorRaw, agentsConfig, explicitBy)[0];
}

function syncClaudeSymlink(root, allowedWorkers) {
  const agentsMd = join(root, "AGENTS.md");
  const claudeMd = join(root, "CLAUDE.md");
  const stat = lstatSync(claudeMd, { throwIfNoEntry: false });
  if (allowedWorkers.includes("claude")) {
    if (existsSync(agentsMd) && !stat) symlinkSync("AGENTS.md", claudeMd);
  } else if (stat?.isSymbolicLink() && readlinkSync(claudeMd) === "AGENTS.md") {
    unlinkSync(claudeMd);
  }
}

export async function runAgents(argv = [], { cwd = process.cwd(), home = os.homedir() } = {}) {
  const [sub = "status", ...rest] = argv;
  if (sub === "set") {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        lead: { type: "string" },
        "review-mode": { type: "string" },
        "max-workers": { type: "string" },
      },
    });
    const [spec, ...extra] = positionals;
    if (!spec || extra.length) {
      throw new Error("Usage: oflow agents set <agents|auto|all> [--lead <agent>] [--review-mode auto|cross-vendor|independent] [--max-workers <n>]");
    }

    const allowedWorkers = parseAgentList(spec, { home });
    const { root, configPath, exists, config } = loadConfig(cwd);
    const defaultLead = values.lead
      ? normalizeAgent(values.lead)
      : (allowedWorkers.includes(config.agents.defaultLead) ? config.agents.defaultLead : allowedWorkers[0]);
    if (!allowedWorkers.includes(defaultLead)) {
      throw new Error(`--lead "${defaultLead}" must be included in allowedWorkers (${allowedWorkers.join(", ")}).`);
    }

    const reviewMode = values["review-mode"] ?? "auto";
    if (!REVIEW_MODES.has(reviewMode)) {
      throw new Error(`Invalid --review-mode "${reviewMode}". Use auto, cross-vendor, or independent.`);
    }

    let maxConcurrentWorkers = config.agents.maxConcurrentWorkers;
    if (values["max-workers"] !== undefined) {
      const parsed = Number.parseInt(values["max-workers"], 10);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error(`--max-workers must be a positive integer; got "${values["max-workers"]}".`);
      }
      maxConcurrentWorkers = parsed;
    }

    const stored = exists ? JSON.parse(readFileSync(configPath, "utf8")) : { ...config };
    const prevAgents = { ...(stored.agents ?? config.agents) };
    delete prevAgents.topology;
    stored.agents = { ...prevAgents, defaultLead, allowedWorkers, reviewMode, maxConcurrentWorkers };
    writeAtomic(configPath, `${JSON.stringify(stored, null, 2)}\n`);
    syncClaudeSymlink(root, allowedWorkers);

    const resolved = resolveAgentsConfig(stored.agents);
    console.log(`Updated ${configPath}`);
    console.log(`  topology=${resolved.topology} allowedWorkers=${resolved.allowedWorkers.join(",")} defaultLead=${resolved.defaultLead} reviewMode=${resolved.reviewMode}`);
    return 0;
  }

  const opts = sub === "status" ? rest : argv;
  const { values } = parseArgs({ args: opts, options: { json: { type: "boolean", default: false } } });
  const { config, exists } = loadConfig(cwd);
  const installed = detectInstalledAgents({ home });
  const routing = config.agents.allowedWorkers.map((author) => {
    try {
      return selectReviewer(author, config.agents);
    } catch (err) {
      return { author, vendor: null, mode: "blocked", error: err.message };
    }
  });
  const payload = {
    configExists: exists,
    topology: config.agents.topology,
    installed,
    allowedWorkers: config.agents.allowedWorkers,
    defaultLead: config.agents.defaultLead,
    reviewMode: config.agents.reviewMode,
    routing,
  };

  if (values.json) {
    console.log(JSON.stringify(payload, null, 2));
    return 0;
  }
  console.log(`Topology: ${payload.topology} (${payload.allowedWorkers.length} active agent${payload.allowedWorkers.length > 1 ? "s" : ""})`);
  console.log(`Installed on host: ${payload.installed.join(", ") || "none detected"}`);
  console.log(`Allowed workers: ${payload.allowedWorkers.join(", ")} (lead: ${payload.defaultLead}, reviewMode: ${payload.reviewMode})`);
  for (const r of payload.routing) {
    const target = r.vendor ? `${r.vendor} (${r.mode}, tag=${r.reviewerTag})` : `blocked (${r.error})`;
    console.log(`  review ${r.author} -> ${target}`);
  }
  return 0;
}

import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { runHostStats } from "./stats-host.mjs";

const BUILTIN_COMMANDS = new Set([
  "clear", "compact", "config", "context", "cost", "doctor", "exit", "help",
  "login", "logout", "mcp", "memory", "model", "permissions", "resume", "rewind", "status", "usage",
]);

function classifyCommand(cmd, target) {
  if (!cmd) return;
  if (/\boflow\s+gate\b|\bnpm\s+run\s+check:changed\b/.test(cmd)) target.gate++;
  if (/\bnpm\s+run\s+check\b|\bpytest\b|\bgo\s+test\b|\bcargo\s+test\b/.test(cmd)) target.check++;
  if (/\boflow\s+review\b|\bnpm\s+run\s+review(?::claude(?::deep)?)?\b/.test(cmd)) target.review++;
}

function blankStats() {
  return { peak: 0, billableTokens: 0, totalInput: 0, cachedInput: 0, gate: 0, check: 0, review: 0, subagents: 0, skills: new Set() };
}

function calcCacheHitRate(stat) {
  if (!stat.totalInput) return 0;
  return Math.min(1, Math.round((stat.cachedInput / stat.totalInput) * 1000) / 1000);
}

function collectSlashSkills(content, skills) {
  const blocks = typeof content === "string"
    ? [content]
    : (Array.isArray(content) ? content : []).filter((b) => b.type === "text").map((b) => b.text ?? "");
  for (const text of blocks) {
    for (const [, name] of text.matchAll(/<command-name>\/([\w:-]+)<\/command-name>/g)) {
      if (!BUILTIN_COMMANDS.has(name)) skills.add(name);
    }
  }
}

export async function analyzeTranscript(transcriptPath, { cwd } = {}) {
  const abs = resolve(transcriptPath);
  if (!existsSync(abs)) throw new Error(`Transcript not found: ${abs}`);

  const subDir = join(dirname(abs), basename(abs, ".jsonl"), "subagents");
  const subFiles = existsSync(subDir)
    ? readdirSync(subDir).filter((f) => /^agent-.*\.jsonl$/.test(f)).map((f) => join(subDir, f))
    : [];

  const main = blankStats();
  const subagents = blankStats();
  const seenIds = new Set();
  let vendor = "unknown";

  for (const file of [abs, ...subFiles]) {
    let previousTotal = 0;
    const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.trim()) continue;
      let rec;
      try {
        rec = JSON.parse(line);
      } catch {
        continue;
      }
      const isSub = file !== abs || rec.isSidechain === true;
      const target = isSub ? subagents : main;

      if (rec.type === "PLANNER_RESPONSE") {
        vendor = "antigravity";
        const inp = rec.input_tokens ?? 0;
        const cached = rec.cache_read_tokens ?? 0;
        target.peak = Math.max(target.peak, inp);
        target.billableTokens += inp + (rec.output_tokens ?? 0);
        target.totalInput += inp;
        target.cachedInput += cached;
        for (const call of Array.isArray(rec.tool_calls) ? rec.tool_calls : []) {
          if (call.name === "invoke_subagent") target.subagents++;
          if (call.name === "run_command") classifyCommand(call.args?.CommandLine, target);
          if (call.name === "read_file" && typeof call.args?.Path === "string") {
            const m = call.args.Path.match(/skills\/([^/]+)\/SKILL\.md$/);
            if (m) target.skills.add(m[1]);
          }
        }
        continue;
      }

      if (rec.type === "event_msg" || rec.type === "response_item" || rec.type === "turn_context") {
        vendor = vendor === "unknown" ? "codex" : vendor;
        if (rec.type === "event_msg" && rec.payload?.type === "token_count") {
          const info = rec.payload?.info;
          const last = info?.last_token_usage;
          const total = info?.total_token_usage?.total_tokens;
          if (Number.isFinite(total)) {
            target.billableTokens += Math.max(0, total - previousTotal);
            previousTotal = Math.max(previousTotal, total);
          } else if (last) {
            target.billableTokens += (last.input_tokens ?? 0) + (last.output_tokens ?? 0);
          }
          const ctx = last
            ? (last.input_tokens ?? 0) + (last.cached_input_tokens ?? 0)
            : (info?.total_token_usage?.input_tokens ?? 0);
          target.peak = Math.max(target.peak, ctx);
          if (last) {
            target.totalInput += ctx;
            target.cachedInput += last.cached_input_tokens ?? 0;
          }
        } else if (rec.type === "response_item" && rec.payload?.type === "function_call") {
          let args = {};
          if (typeof rec.payload.arguments === "string") {
            try { args = JSON.parse(rec.payload.arguments); } catch { args = {}; }
          } else if (rec.payload.arguments && typeof rec.payload.arguments === "object") {
            args = rec.payload.arguments;
          }
          const name = rec.payload.name;
          if (name === "exec_command" || name === "shell" || name === "shell_command") {
            const cmd = args.cmd || (Array.isArray(args.command) ? args.command.join(" ") : args.command) || "";
            classifyCommand(cmd, target);
          } else if (name === "spawn_agent") {
            target.subagents++;
          }
        }
        continue;
      }

      if (rec.type === "user" || rec.type === "assistant") {
        vendor = vendor === "unknown" ? "claude" : vendor;
        const { content, usage } = rec.message ?? {};
        if (rec.type === "user") {
          collectSlashSkills(content, target.skills);
          continue;
        }
        const cached = usage?.cache_read_input_tokens ?? 0;
        const ctx = (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0) + cached;
        target.peak = Math.max(target.peak, ctx);
        target.billableTokens += ctx + (usage?.output_tokens ?? 0);
        target.totalInput += ctx;
        target.cachedInput += cached;
        for (const call of Array.isArray(content) ? content : []) {
          if (call.type !== "tool_use" || (call.id && seenIds.has(call.id))) continue;
          if (call.id) seenIds.add(call.id);
          if (call.name === "Agent" || call.name === "Task") target.subagents++;
          if (call.name === "Skill" && call.input?.skill) target.skills.add(call.input.skill);
          if (call.name === "Bash") classifyCommand(call.input?.command, target);
        }
      }
    }
  }

  let tokenBudget = 150000;
  let maxGateRuns = 2;
  try {
    const { config } = loadConfig(cwd ?? dirname(abs));
    tokenBudget = config.agents?.tokenBudget ?? 150000;
    maxGateRuns = config.agents?.maxGateRuns ?? 2;
  } catch {
    // Fall back to default thresholds outside a repo.
  }

  const breaches = [];
  if (main.peak > tokenBudget) breaches.push(`peak=${main.peak}>${tokenBudget}`);
  if (main.gate > maxGateRuns) breaches.push(`gate=${main.gate}>${maxGateRuns}`);
  if (main.subagents > 4) breaches.push(`subagents=${main.subagents}>4`);

  return {
    vendor,
    main: { ...main, cacheHitRate: calcCacheHitRate(main), skills: [...main.skills].sort() },
    subagents: { ...subagents, cacheHitRate: calcCacheHitRate(subagents), skills: [...subagents.skills].sort() },
    breaches,
  };
}

function collectTranscriptFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "subagents") continue;
      found.push(...collectTranscriptFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".jsonl") && entry.name !== "transcript_full.jsonl") {
      if (full.includes(".system_generated") && entry.name !== "transcript.jsonl") continue;
      found.push(full);
    }
  }
  return found;
}

/**
 * Aggregate session metrics across a transcript directory and compare ROI by vendor.
 */
export async function analyzeDirectory(dirPath, { cwd } = {}) {
  const absDir = resolve(dirPath);
  if (!existsSync(absDir) || !statSync(absDir).isDirectory()) {
    throw new Error(`Directory not found: ${absDir}`);
  }
  const files = collectTranscriptFiles(absDir);
  if (!files.length) {
    return { dir: absDir, totalSessions: 0, totalBreaches: 0, vendors: {}, sessions: [] };
  }

  const sessions = [];
  const grouped = new Map();
  let totalBreaches = 0;

  for (const file of files) {
    const res = await analyzeTranscript(file, { cwd });
    sessions.push({ file, ...res });
    if (res.breaches.length > 0) totalBreaches++;
    if (!grouped.has(res.vendor)) grouped.set(res.vendor, []);
    grouped.get(res.vendor).push(res);
  }

  const vendors = {};
  for (const [vendor, list] of [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const n = list.length;
    const peaks = list.map((s) => s.main.peak);
    const cacheSum = list.reduce((acc, s) => acc + s.main.cacheHitRate, 0);
    const gateSum = list.reduce((acc, s) => acc + s.main.gate, 0);
    const firstPass = list.filter((s) => s.main.gate <= 1).length;
    const budgetOk = list.filter((s) => s.breaches.length === 0).length;
    vendors[vendor] = {
      sessions: n,
      avgPeak: Math.round(peaks.reduce((a, b) => a + b, 0) / n),
      maxPeak: Math.max(...peaks),
      avgCacheHitPct: Math.round((cacheSum / n) * 100),
      firstPassGatePct: Math.round((firstPass / n) * 100),
      avgGates: Math.round((gateSum / n) * 10) / 10,
      budgetPassPct: Math.round((budgetOk / n) * 100),
    };
  }

  return { dir: absDir, totalSessions: sessions.length, totalBreaches, vendors, sessions };
}

export async function runStats(argv = [], { cwd = process.cwd(), home = os.homedir() } = {}) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      dir: { type: "string" },
      days: { type: "string", default: "30" },
      all: { type: "boolean", default: false },
      compare: { type: "boolean", default: false },
      strict: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });
  const target = positionals[0];
  const dirArg = values.dir || (target && existsSync(resolve(cwd, target)) && statSync(resolve(cwd, target)).isDirectory() ? target : null);
  if (!target && !dirArg) {
    const days = Number.parseInt(values.days, 10);
    if (!Number.isInteger(days) || days < 0) {
      throw new Error(`--days must be a non-negative integer; got "${values.days}".`);
    }
    return runHostStats({ cwd, home, days, all: values.all, strict: values.strict, json: values.json });
  }
  if (dirArg) {
    const report = await analyzeDirectory(resolve(cwd, dirArg), { cwd });
    if (values.json) {
      console.log(JSON.stringify(report, null, 2));
    } else if (!report.totalSessions) {
      console.log(`No .jsonl transcripts found in ${report.dir}`);
    } else {
      console.log(`Vendor ROI (${report.totalSessions} session(s), ${report.totalBreaches} breach(es))`);
      console.log("Vendor        | Sessions | Avg Peak | Cache Hit | 1st-Pass Gate | Budget OK");
      for (const [vendor, v] of Object.entries(report.vendors)) {
        console.log(`${vendor.padEnd(13)} | ${String(v.sessions).padEnd(8)} | ${String(v.avgPeak).padEnd(8)} | ${`${v.avgCacheHitPct}%`.padEnd(9)} | ${`${v.firstPassGatePct}%`.padEnd(13)} | ${v.budgetPassPct}%`);
      }
    }
    return values.strict && report.totalBreaches > 0 ? 2 : 0;
  }

  if (!target) throw new Error("Usage: oflow stats (<transcript.jsonl> | --dir <dir> [--compare]) [--strict] [--json]");
  const res = await analyzeTranscript(resolve(cwd, target), { cwd });
  if (values.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`Vendor: ${res.vendor}`);
    console.log(`Main thread  | peak=${res.main.peak} | cache=${Math.round(res.main.cacheHitRate * 100)}% | gate=${res.main.gate} | check=${res.main.check} | review=${res.main.review} | subagents=${res.main.subagents} | skills=${res.main.skills.join(",") || "none"}`);
    console.log(`Subagents    | peak=${res.subagents.peak} | gate=${res.subagents.gate} | skills=${res.subagents.skills.join(",") || "none"}`);
    console.log(res.breaches.length ? `BUDGET: breach (${res.breaches.join(", ")})` : "BUDGET: ok");
  }
  return values.strict && res.breaches.length ? 2 : 0;
}

import { createReadStream, existsSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";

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
  return { peak: 0, gate: 0, check: 0, review: 0, subagents: 0, skills: new Set() };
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

export async function analyzeTranscript(transcriptPath) {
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
    const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.trim()) continue;
      const rec = JSON.parse(line);
      const isSub = file !== abs || rec.isSidechain === true;
      const target = isSub ? subagents : main;

      if (rec.type === "PLANNER_RESPONSE") {
        vendor = "antigravity";
        target.peak = Math.max(target.peak, rec.input_tokens ?? 0);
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

      if (rec.type === "user" || rec.type === "assistant") {
        vendor = vendor === "unknown" ? "claude" : vendor;
        const { content, usage } = rec.message ?? {};
        if (rec.type === "user") {
          collectSlashSkills(content, target.skills);
          continue;
        }
        const ctx = (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0);
        target.peak = Math.max(target.peak, ctx);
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

  const breaches = [];
  if (main.peak > 150000) breaches.push(`peak=${main.peak}>150000`);
  if (main.gate > 2) breaches.push(`gate=${main.gate}>2`);
  if (main.subagents > 4) breaches.push(`subagents=${main.subagents}>4`);

  return {
    vendor,
    main: { ...main, skills: [...main.skills].sort() },
    subagents: { ...subagents, skills: [...subagents.skills].sort() },
    breaches,
  };
}

export async function runStats(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { strict: { type: "boolean", default: false }, json: { type: "boolean", default: false } },
  });
  const [target] = positionals;
  if (!target) throw new Error("Usage: oflow stats <transcript.jsonl> [--strict] [--json]");
  const res = await analyzeTranscript(target);
  if (values.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`Vendor: ${res.vendor}`);
    console.log(`Main thread  | peak=${res.main.peak} | gate=${res.main.gate} | check=${res.main.check} | review=${res.main.review} | subagents=${res.main.subagents} | skills=${res.main.skills.join(",") || "none"}`);
    console.log(`Subagents    | peak=${res.subagents.peak} | gate=${res.subagents.gate} | skills=${res.subagents.skills.join(",") || "none"}`);
    console.log(res.breaches.length ? `BUDGET: breach (${res.breaches.join(", ")})` : "BUDGET: ok");
  }
  return values.strict && res.breaches.length ? 2 : 0;
}

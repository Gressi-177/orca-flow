import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { KIT_VERSION, loadConfig } from "./config.mjs";
import { capturePosition, git, gitCommonDir } from "./git.mjs";
import { checkVerdict } from "./review.mjs";
import { findScopeOverlap, parseTouches } from "./wave.mjs";

function extractField(text, name) {
  const m = text.match(new RegExp(`^(?:\\*\\*)?${name}:(?:\\*\\*)?(.*)$`, "m"));
  return m ? m[1].trim() : null;
}

function parseBlockers(raw) {
  if (!raw || /^(none|-|n\/a)$/i.test(raw)) return [];
  const out = [];
  for (const token of raw.split(/[\s,]+/)) {
    const clean = token.replace(/^#/, "").trim();
    if (clean) out.push(clean);
  }
  return out;
}

function resolveBlockerTicket(token, tickets) {
  const padded = /^\d+$/.test(token) ? token.padStart(2, "0") : token;
  return tickets.find(
    (t) =>
      t.fileName === token ||
      t.fileName.startsWith(`${padded}-`) ||
      t.fileName.startsWith(`${token}-`) ||
      t.id === padded ||
      t.id === token,
  );
}

/**
 * Scan .scratch/<effort>/issues/*.md tickets, validate DAG dependencies, and classify states.
 */
export function scanEfforts(root, trackerConfig = { type: "scratch", dir: ".scratch" }) {
  if (trackerConfig.type !== "scratch") return [];
  const dirRel = trackerConfig.dir || ".scratch";
  const isAbs = isAbsolute(dirRel);
  const trackerDir = resolve(root, dirRel);
  if (!existsSync(trackerDir)) return [];

  const efforts = [];
  const entries = readdirSync(trackerDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
    const issuesDir = join(trackerDir, entry.name, "issues");
    if (!existsSync(issuesDir)) continue;

    const files = readdirSync(issuesDir).filter((f) => f.endsWith(".md")).sort();
    const tickets = files.map((fileName) => {
      const text = readFileSync(join(issuesDir, fileName), "utf8");
      const m = fileName.match(/^(\d+)-/);
      const status = extractField(text, "Status") || "open";
      const filePath = isAbs
        ? join(trackerDir, entry.name, "issues", fileName)
        : `${dirRel}/${entry.name}/issues/${fileName}`;
      return {
        id: m ? m[1] : basename(fileName, ".md"),
        fileName,
        file: filePath.replace(/\\/g, "/"),
        status,
        done: /^(done|merged|resolved)\b/i.test(status),
        active: /^(in[-_ ]?progress|running|active|review|in[-_ ]?review)\b/i.test(status),
        agent: extractField(text, "Agent") || "auto",
        touches: parseTouches(extractField(text, "Touches")),
        rawBlockers: parseBlockers(extractField(text, "Blocked by")),
        resolvedBlockers: [],
        missingBlockers: [],
        inCycle: false,
        state: "ready",
      };
    });

    const byFile = new Map(tickets.map((t) => [t.fileName, t]));
    for (const t of tickets) {
      for (const tok of t.rawBlockers) {
        const hit = resolveBlockerTicket(tok, tickets);
        if (hit) t.resolvedBlockers.push(hit.fileName);
        else t.missingBlockers.push(tok);
      }
    }

    const color = new Map();
    const stack = [];
    const cycles = [];
    const seenCycles = new Set();

    function dfs(fileName) {
      color.set(fileName, 1);
      stack.push(fileName);
      const node = byFile.get(fileName);
      for (const dep of node?.resolvedBlockers ?? []) {
        const c = color.get(dep) ?? 0;
        if (c === 1) {
          const idx = stack.indexOf(dep);
          const loop = [...stack.slice(idx), dep];
          const label = loop.map((f) => byFile.get(f)?.id ?? f).join(" -> ");
          if (!seenCycles.has(label)) {
            seenCycles.add(label);
            cycles.push(label);
          }
          for (const f of loop) {
            const item = byFile.get(f);
            if (item) item.inCycle = true;
          }
        } else if (c === 0) {
          dfs(dep);
        }
      }
      stack.pop();
      color.set(fileName, 2);
    }

    for (const t of tickets) {
      if ((color.get(t.fileName) ?? 0) === 0) dfs(t.fileName);
    }

    const counts = { total: tickets.length, done: 0, active: 0, ready: 0, blocked: 0, invalid: 0 };
    for (const t of tickets) {
      if (t.done) t.state = "done";
      else if (t.inCycle || t.missingBlockers.length > 0) t.state = "invalid";
      else if (t.resolvedBlockers.some((dep) => !byFile.get(dep)?.done)) t.state = "blocked";
      else if (t.active) t.state = "active";
      else t.state = "ready";
      counts[t.state]++;
    }

    const live = tickets.filter((t) => t.state === "active" || t.state === "ready");
    const touchConflicts = [];
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const hit = findScopeOverlap(live[i].touches, live[j].touches);
        if (hit) {
          touchConflicts.push({
            a: live[i].id,
            b: live[j].id,
            fileA: live[i].file,
            fileB: live[j].file,
            overlap: `${hit.patternA} <-> ${hit.patternB}`,
          });
        }
      }
    }

    efforts.push({ effort: entry.name, tickets, counts, cycles, touchConflicts });
  }
  return efforts;
}

function readCheckpointsSafe(root) {
  try {
    const dir = join(gitCommonDir(root), "orca-flow", "checkpoints");
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => {
        const rec = JSON.parse(readFileSync(join(dir, f), "utf8"));
        return { slug: basename(f, ".json"), phase: rec.phase, agent: rec.agent, branch: rec.branch, head: rec.head };
      });
  } catch {
    return [];
  }
}

/**
 * Collect read-only repository status, verdict, checkpoints, and effort ticket DAGs.
 */
export function collectStatus(cwd = process.cwd()) {
  const { root, exists, stealth, config } = loadConfig(cwd);
  let position;
  try {
    position = capturePosition(root);
  } catch {
    const branch = git(root, ["rev-parse", "--abbrev-ref", "HEAD"], { allowFail: true })?.trim() || "UNBORN";
    position = { branch, head: null, worktree: root, dirty: { changed: [], untracked: [] }, upstream: null, pushed: false };
  }

  let verdict;
  try {
    verdict = checkVerdict({ cwd: root });
  } catch (err) {
    verdict = { state: "unverified", branch: position.branch, detail: err.message };
  }

  const checkpoints = readCheckpointsSafe(root);
  const efforts = scanEfforts(root, config.tracker);

  return {
    version: KIT_VERSION,
    project: config.project,
    configExists: exists,
    stealth,
    topology: config.agents.topology,
    allowedWorkers: config.agents.allowedWorkers,
    defaultLead: config.agents.defaultLead,
    position,
    verdict,
    checkpoints,
    efforts,
  };
}

export async function runStatus(argv = [], { cwd = process.cwd() } = {}) {
  const { values } = parseArgs({ args: argv, options: { json: { type: "boolean", default: false } } });
  const res = collectStatus(cwd);
  if (values.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    const dirty = res.position.dirty.changed.length + res.position.dirty.untracked.length;
    console.log(`${res.project} (orca-flow v${res.version}${res.stealth ? ", stealth" : ""})`);
    console.log(`Branch: ${res.position.branch} (${dirty === 0 ? "clean" : `${dirty} dirty`}) | Verdict: ${res.verdict.state}${res.verdict.stored?.by ? ` (${res.verdict.stored.by})` : ""}`);
    console.log(`Agents: ${res.topology} [${res.allowedWorkers.join(", ")}] (lead: ${res.defaultLead}) | Checkpoints: ${res.checkpoints.length}`);
    if (!res.efforts.length) {
      console.log("Efforts: none");
    } else {
      for (const e of res.efforts) {
        const activeStr = e.counts.active ? `, ${e.counts.active} active` : "";
        const extra = e.counts.invalid ? `, ${e.counts.invalid} invalid` : "";
        console.log(`Effort ${e.effort}: ${e.counts.done} done${activeStr}, ${e.counts.ready} ready, ${e.counts.blocked} blocked${extra}`);
        for (const t of e.tickets.filter((item) => item.state === "ready")) {
          const scope = t.touches.length ? ` [touches: ${t.touches.join(", ")}]` : "";
          console.log(`  ready  -> oflow worker ${t.file}${scope}`);
        }
        for (const c of e.cycles) console.log(`  CYCLE  -> ${c}`);
        for (const ov of e.touchConflicts) console.log(`  OVERLAP -> ${ov.a} & ${ov.b} (${ov.overlap})`);
        for (const t of e.tickets.filter((item) => item.missingBlockers.length > 0)) {
          console.log(`  ERROR  -> ${t.file} missing blocker(s): ${t.missingBlockers.join(", ")}`);
        }
      }
    }
  }
  return res.efforts.some((e) => e.cycles.length > 0) ? 2 : 0;
}

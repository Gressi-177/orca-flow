import { existsSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { analyzeTranscript } from "./stats.mjs";

function walkJsonl(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "subagents") continue;
      walkJsonl(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".jsonl") && entry.name !== "transcript_full.jsonl") {
      out.push(full);
    }
  }
  return out;
}

/**
 * Discover Claude Code, Codex, and Antigravity JSONL session logs under a user home directory.
 */
export function discoverHostTranscripts({ home = os.homedir(), days = 30 } = {}) {
  const candidates = [];
  const claudeDir = join(home, ".claude", "projects");
  if (existsSync(claudeDir)) walkJsonl(claudeDir, candidates);

  const codexDir = join(home, ".codex", "sessions");
  if (existsSync(codexDir)) walkJsonl(codexDir, candidates);

  const agyDir = join(home, ".gemini", "antigravity-cli", "brain");
  if (existsSync(agyDir)) {
    for (const entry of readdirSync(agyDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const logFile = join(agyDir, entry.name, ".system_generated", "logs", "transcript.jsonl");
      if (existsSync(logFile)) candidates.push(logFile);
    }
  }

  const cutoff = days > 0 ? Date.now() - days * 86_400_000 : 0;
  return candidates
    .filter((file) => {
      try {
        const st = statSync(file);
        return st.size > 0 && (!cutoff || st.mtimeMs >= cutoff);
      } catch {
        return false;
      }
    })
    .sort();
}

/**
 * Aggregate per-vendor token peak, prompt cache hit rate, and budget health across host sessions.
 */
export async function analyzeHostSessions({ home = os.homedir(), cwd = process.cwd(), days = 30 } = {}) {
  const effectiveDays = days > 0 ? days : 0;
  const files = discoverHostTranscripts({ home, days: effectiveDays });
  const grouped = new Map();
  const skillCounts = new Map();
  let totalSessions = 0;
  let totalBreaches = 0;

  for (const file of files) {
    let res;
    try {
      res = await analyzeTranscript(file, { cwd });
    } catch {
      continue;
    }
    if (res.vendor === "unknown" && res.main.peak === 0) continue;
    totalSessions++;
    if (res.breaches.length > 0) totalBreaches++;
    if (!grouped.has(res.vendor)) grouped.set(res.vendor, []);
    grouped.get(res.vendor).push(res);
    for (const s of res.main.skills) skillCounts.set(s, (skillCounts.get(s) ?? 0) + 1);
  }

  const vendors = {};
  for (const [vendor, list] of [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const n = list.length;
    const peaks = list.map((s) => s.main.peak);
    const inputSum = list.reduce((acc, s) => acc + (s.main.totalInput ?? 0), 0);
    const cacheSum = list.reduce((acc, s) => acc + s.main.cacheHitRate, 0);
    const firstPass = list.filter((s) => s.main.gate <= 1).length;
    const breaches = list.filter((s) => s.breaches.length > 0).length;
    vendors[vendor] = {
      sessions: n,
      avgPeak: Math.round(peaks.reduce((a, b) => a + b, 0) / n),
      maxPeak: Math.max(...peaks),
      totalInputM: Math.round((inputSum / 1_000_000) * 10) / 10,
      avgCacheHitPct: Math.round((cacheSum / n) * 100),
      firstPassGatePct: Math.round((firstPass / n) * 100),
      budgetPassPct: Math.round(((n - breaches) / n) * 100),
      breaches,
    };
  }

  const topSkills = [...skillCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([name, count]) => ({ name, count }));

  return {
    home,
    days: effectiveDays,
    windowLabel: effectiveDays > 0 ? `last ${effectiveDays}d` : "all time",
    totalSessions,
    totalBreaches,
    vendors,
    topSkills,
  };
}

function fmtNum(n) {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}

export async function runHostStats({ cwd = process.cwd(), home = os.homedir(), days = 30, all = false, strict = false, json = false } = {}) {
  const report = await analyzeHostSessions({ home, cwd, days: all ? 0 : days });
  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return strict && report.totalBreaches > 0 ? 2 : 0;
  }
  console.log(`orca-flow stats · Host Audit (${report.windowLabel} · ${report.totalSessions} session(s), ${report.totalBreaches} breach(es))`);
  if (!report.totalSessions) {
    console.log("No Claude, Codex, or Antigravity session logs found in this window.");
    console.log("Tip: Pass --all to scan older sessions, or pass a specific <file.jsonl>.");
    return 0;
  }
  console.log("Vendor        | Sessions | Avg Peak | Max Peak | Input (M) | Cache Hit | Budget OK");
  for (const [vendor, v] of Object.entries(report.vendors)) {
    const row = [
      vendor.padEnd(13),
      String(v.sessions).padEnd(8),
      fmtNum(v.avgPeak).padEnd(8),
      fmtNum(v.maxPeak).padEnd(8),
      `${v.totalInputM}M`.padEnd(9),
      `${v.avgCacheHitPct}%`.padEnd(9),
      `${v.budgetPassPct}%`,
    ];
    console.log(row.join(" | "));
  }
  if (report.topSkills.length) {
    console.log(`Top skills: ${report.topSkills.map((s) => `${s.name} (${s.count})`).join(", ")}`);
  }
  return strict && report.totalBreaches > 0 ? 2 : 0;
}

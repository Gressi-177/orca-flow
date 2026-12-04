#!/usr/bin/env node
import { runCheckpoint } from "../src/checkpoint.mjs";
import { runGate } from "../src/gate.mjs";
import { runInit } from "../src/init.mjs";
import { runInstall } from "../src/install.mjs";
import { runPr } from "../src/pr.mjs";
import { runReview } from "../src/review.mjs";
import { runSite } from "../src/site-server.mjs";
import { runStats } from "../src/stats.mjs";
import { runWorker } from "../src/worker.mjs";

const HELP = `orca-flow (oflow) — Portable multi-agent workflow CLI for Orca

Usage:
  oflow install [--dry-run] [--force] [--home <dir>]   Symlink 11 skills to ~/.agents, ~/.claude, ~/.gemini/config
  oflow init [--preset auto|node-ts|python|go|rust|mobile|custom] [--tracker scratch|github|linear|jira]
  oflow worker <ticket> [--type feat|fix|chore|docs] [--dry-run]
  oflow gate [--base <ref>] [--force]                  Cached lint, line-ratchet & changed checks
  oflow review [run|record|check|checklists]           Cross-vendor review + merge-base patch-id seal
  oflow pr [--title <t>] [--dry-run]                   Secret scan + verdict check + gh pr + orca reference
  oflow checkpoint <save|check|list|handoff> [slug]    Atomic O_EXCL checkpoints & cross-vendor handoff
  oflow stats <transcript.jsonl> [--strict]            Token/gate budget audit (Claude & Antigravity)
  oflow site [--port 4173] [--check]                   Serve bilingual EN/VI landing page
`;

const COMMANDS = {
  install: runInstall,
  init: runInit,
  worker: runWorker,
  gate: runGate,
  review: runReview,
  pr: runPr,
  checkpoint: runCheckpoint,
  stats: runStats,
  site: runSite,
};

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(HELP.trimEnd());
    return 0;
  }
  const handler = COMMANDS[cmd];
  if (!handler) {
    console.error(`Unknown command "${cmd}". Run "oflow --help" for usage.`);
    return 2;
  }
  return (await handler(rest)) ?? 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = typeof err?.exitCode === "number" ? err.exitCode : 1;
  });

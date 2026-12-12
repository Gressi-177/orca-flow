#!/usr/bin/env node
import { runAgents } from "../src/agents.mjs";
import { runCheckpoint } from "../src/checkpoint.mjs";
import { KIT_VERSION } from "../src/config.mjs";
import { runDoctor } from "../src/doctor.mjs";
import { runGate } from "../src/gate.mjs";
import { runGuard } from "../src/guard.mjs";
import { runHook } from "../src/hook.mjs";
import { runInit } from "../src/init.mjs";
import { runInstall } from "../src/install.mjs";
import { runPr } from "../src/pr.mjs";
import { runReview } from "../src/review.mjs";
import { runSite } from "../src/site-server.mjs";
import { runStats } from "../src/stats.mjs";
import { runStatus } from "../src/status.mjs";
import { runSlice } from "../src/tracker-github.mjs";
import { maybeNotifyUpdate, runUpgrade } from "../src/upgrade.mjs";
import { runWorker } from "../src/worker.mjs";

const HELP = `orca-flow (oflow) v${KIT_VERSION} — Zero-dependency git guardrails, rebase-safe reviews & token audits

Usage:
  oflow stats [<file.jsonl>|--dir <dir>|--days <n>|--all] [--compare] [--strict] [--json]
  oflow guard <install|uninstall|status|check> [--global] [--json]  Claude Code PreToolUse boundary lock
  oflow install [--agents all|auto|<list>] [--prune] [--dry-run] [--force] [--home <dir>]
  oflow init [--agents all|auto|<list>] [--lead <agent>] [--preset auto|node-ts|python|go|rust|mobile|custom] [--tracker scratch|github|linear|jira] [--stealth|--promote] [--cleanup-shared] [--with-ci] [--ci-mode advisory|strict] [--dry-run]
    --stealth migrates an existing shared config and copies scratch data into Git metadata.
  oflow agents [status|set <agents|auto|all>] [--lead <agent>] [--review-mode auto|cross-vendor|independent]
  oflow doctor [--strict] [--json] [--offline] [--no-custom] [--home <dir>]
  oflow status [--json]
  oflow slice --sync-github [--effort <e>] [--dry-run] Sync .scratch slices to GitHub Issues
  oflow worker (<ticket>|#<n>|gh:<n>|--ready) [--effort <e>] [--max <n>] [--agent claude|codex|agy] [--mode auto|standalone|orca] [--dry-run]
  oflow gate [--base <ref>] [--force] [--update-baseline] [--auto-shrink] Cached lint, line-ratchet & changed checks
  oflow hook [status|install|uninstall|run]            Install/run non-destructive pre-push gate + secret scan
  oflow review [run|record|check|verify-ci|checklists] [--mode strict|advisory] [--dry-run] [--json] Cross-vendor or CI verdict seal
  oflow pr [--title <t>] [--closes <n>] [--update] [--dry-run] [--json] 3-lane preflight, secret scan + seal + create/update PR
  oflow checkpoint <save|check|list|handoff> [slug]    Atomic O_EXCL checkpoints & cross-vendor handoff
  oflow site [--port 4173] [--check]                   Serve bilingual EN/VI landing page
  oflow upgrade [--check] [--local] [--agents ...] [--dry-run] Update CLI & skills (or repo lockfile)
  oflow --version                                      Print installed version
`;

const COMMANDS = {
  install: runInstall,
  init: runInit,
  agents: runAgents,
  doctor: runDoctor,
  status: runStatus,
  slice: runSlice,
  worker: runWorker,
  gate: runGate,
  guard: runGuard,
  hook: runHook,
  review: runReview,
  pr: runPr,
  checkpoint: runCheckpoint,
  stats: runStats,
  site: runSite,
  upgrade: runUpgrade,
};

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(HELP.trimEnd());
    return 0;
  }
  if (cmd === "--version" || cmd === "-v" || cmd === "version") {
    console.log(`orca-flow v${KIT_VERSION}`);
    return 0;
  }
  const handler = COMMANDS[cmd];
  if (!handler) {
    console.error(`Unknown command "${cmd}". Run "oflow --help" for usage.`);
    return 2;
  }
  const code = (await handler(rest)) ?? 0;
  await maybeNotifyUpdate(cmd, rest);
  return code;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = typeof err?.exitCode === "number" ? err.exitCode : 1;
  });

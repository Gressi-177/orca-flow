import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { test } from "node:test";
import { runGate } from "../src/gate.mjs";
import { claudeGuardStatus, evaluatePreToolPayload, installClaudeGuard, runGuard, uninstallClaudeGuard } from "../src/guard.mjs";
import { analyzeHostSessions, discoverHostTranscripts } from "../src/stats-host.mjs";
import { analyzeTranscript, runStats } from "../src/stats.mjs";
import { runWorker } from "../src/worker.mjs";
import { buildStandaloneLaunchCmd } from "../src/worktree-runner.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

test("PreToolUse guard blocks cross-worktree writes, secret files, and destructive git commands", async () => {
  const base = mkdtempSync(join(tmpdir(), "oflow-guard-"));
  try {
    const mainRepo = join(base, "demo-repo");
    const siblingWt = join(base, "demo-wt");
    mkdirSync(mainRepo, { recursive: true });
    git(mainRepo, "init", "-b", "main");
    git(mainRepo, "config", "user.email", "test@example.com");
    git(mainRepo, "config", "user.name", "Test");
    mkdirSync(join(mainRepo, "src"), { recursive: true });
    writeFileSync(join(mainRepo, "src", "index.js"), "export const ok = true;\n");
    git(mainRepo, "add", ".");
    git(mainRepo, "commit", "-m", "init");
    git(mainRepo, "worktree", "add", "-b", "feat/task", siblingWt, "main");

    // Allows editing inside active worktree
    const inside = evaluatePreToolPayload({
      cwd: siblingWt,
      tool_name: "Edit",
      tool_input: { file_path: join(siblingWt, "src", "index.js") },
    });
    assert.equal(inside.allow, true);

    // Blocks writing into main checkout from sibling worktree
    const bleed = evaluatePreToolPayload({
      cwd: siblingWt,
      tool_name: "Write",
      tool_input: { file_path: join(mainRepo, "src", "index.js") },
    });
    assert.equal(bleed.allow, false);
    assert.match(bleed.reason, /Blocked cross-worktree write/);

    // Blocks .env and private key writes, allows .env.example
    assert.equal(evaluatePreToolPayload({
      cwd: siblingWt,
      tool_name: "Write",
      tool_input: { file_path: join(siblingWt, ".env.local") },
    }).allow, false);
    assert.equal(evaluatePreToolPayload({
      cwd: siblingWt,
      tool_name: "Write",
      tool_input: { file_path: join(siblingWt, "id_ed25519") },
    }).allow, false);
    assert.equal(evaluatePreToolPayload({
      cwd: siblingWt,
      tool_name: "Write",
      tool_input: { file_path: join(siblingWt, ".env.example") },
    }).allow, true);

    // Blocks force-push main, reset --hard, and hook bypass; allows regular git push / npm test
    assert.equal(evaluatePreToolPayload({ cwd: siblingWt, tool_name: "Bash", tool_input: { command: "git push --force origin main" } }).allow, false);
    assert.equal(evaluatePreToolPayload({ cwd: siblingWt, tool_name: "Bash", tool_input: { command: "git reset --hard HEAD~1" } }).allow, false);
    assert.equal(evaluatePreToolPayload({ cwd: siblingWt, tool_name: "Bash", tool_input: { command: "git push --no-verify" } }).allow, false);
    assert.equal(evaluatePreToolPayload({ cwd: siblingWt, tool_name: "Bash", tool_input: { command: "npm test && git push -u origin feat/task" } }).allow, true);

    // Non-destructive settings.json install/check/uninstall preserves existing settings
    const settingsDir = join(siblingWt, ".claude");
    mkdirSync(settingsDir, { recursive: true });
    writeFileSync(join(settingsDir, "settings.json"), JSON.stringify({
      permissions: { allow: ["Bash(npm test:*)"] },
      hooks: { PreToolUse: [{ matcher: "Read", hooks: [{ type: "command", command: "echo user-hook" }] }] },
    }, null, 2));

    const inst = installClaudeGuard({ cwd: siblingWt });
    assert.equal(inst.status, "installed");
    assert.equal(claudeGuardStatus({ cwd: siblingWt }).installed, true);
    const afterInstall = JSON.parse(readFileSync(join(settingsDir, "settings.json"), "utf8"));
    assert.deepEqual(afterInstall.permissions, { allow: ["Bash(npm test:*)"] });
    assert.equal(afterInstall.hooks.PreToolUse.length, 2);

    // runGuard check exits 2 on blocked payload and 0 on safe payload
    assert.equal(await runGuard(["check"], {
      cwd: siblingWt,
      stdinText: JSON.stringify({ cwd: siblingWt, tool_name: "Write", tool_input: { file_path: join(mainRepo, "src", "index.js") } }),
    }), 2);
    assert.equal(await runGuard(["check"], {
      cwd: siblingWt,
      stdinText: JSON.stringify({ cwd: siblingWt, tool_name: "Bash", tool_input: { command: "npm test" } }),
    }), 0);

    const rem = uninstallClaudeGuard({ cwd: siblingWt });
    assert.equal(rem.status, "removed");
    const afterRemove = JSON.parse(readFileSync(join(settingsDir, "settings.json"), "utf8"));
    assert.equal(afterRemove.hooks.PreToolUse.length, 1);
    assert.equal(afterRemove.hooks.PreToolUse[0].matcher, "Read");
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("analyzeTranscript survives truncated JSONL lines and zero-arg runStats aggregates host logs", async () => {
  const home = mkdtempSync(join(tmpdir(), "oflow-host-stats-"));
  try {
    const claudeProj = join(home, ".claude", "projects", "demo");
    const claudeSub = join(claudeProj, "sess-1", "subagents");
    const codexDir = join(home, ".codex", "sessions", "2026", "12");
    const agyLogs = join(home, ".gemini", "antigravity-cli", "brain", "conv-1", ".system_generated", "logs");
    mkdirSync(claudeSub, { recursive: true });
    mkdirSync(codexDir, { recursive: true });
    mkdirSync(agyLogs, { recursive: true });

    // Claude log with valid line + truncated partial JSON line
    writeFileSync(join(claudeProj, "sess-1.jsonl"), [
      JSON.stringify({ type: "user", message: { content: "<command-name>/grill-spec</command-name>" } }),
      JSON.stringify({
        type: "assistant",
        message: { usage: { input_tokens: 4000, cache_read_input_tokens: 36000 }, content: [] },
      }),
      '{"type":"assistant","message":{"truncated',
    ].join("\n"));

    // Subagent file must NOT be counted as standalone session
    writeFileSync(join(claudeSub, "agent-sub1.jsonl"), JSON.stringify({
      type: "assistant",
      message: { usage: { input_tokens: 2000, cache_read_input_tokens: 8000 }, content: [] },
    }));

    // Codex log
    writeFileSync(join(codexDir, "rollout-1.jsonl"), JSON.stringify({
      type: "event_msg",
      payload: { type: "token_count", info: { last_token_usage: { input_tokens: 10000, cached_input_tokens: 40000 } } },
    }) + "\n");

    // Antigravity transcript + transcript_full duplicate (full must be skipped)
    writeFileSync(join(agyLogs, "transcript.jsonl"), JSON.stringify({
      type: "PLANNER_RESPONSE",
      input_tokens: 25000,
      cache_read_tokens: 15000,
      tool_calls: [],
    }) + "\n");
    writeFileSync(join(agyLogs, "transcript_full.jsonl"), JSON.stringify({
      type: "PLANNER_RESPONSE",
      input_tokens: 99000,
      cache_read_tokens: 0,
      tool_calls: [],
    }) + "\n");

    const parsed = await analyzeTranscript(join(claudeProj, "sess-1.jsonl"));
    assert.equal(parsed.vendor, "claude");
    assert.equal(parsed.main.peak, 40000);

    const files = discoverHostTranscripts({ home, days: 30 });
    assert.equal(files.length, 3);
    const summary = await analyzeHostSessions({ home, days: 30 });
    assert.equal(summary.totalSessions, 3);
    assert.equal(summary.vendors.claude.sessions, 1);
    assert.equal(summary.vendors.codex.sessions, 1);
    assert.equal(summary.vendors.antigravity.sessions, 1);
    assert.equal(summary.vendors.antigravity.avgPeak, 25000);
    assert.equal(await runStats(["--json"], { home }), 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("standalone runWorker creates isolated git worktree without orca and runGate --auto-shrink prunes baseline", async () => {
  const base = mkdtempSync(join(tmpdir(), "oflow-standalone-"));
  const repo = join(base, "app");
  try {
    mkdirSync(repo, { recursive: true });
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      baseBranch: "main",
      agents: { allowedWorkers: ["claude", "codex"] },
      gate: { preset: "custom", ignorePaths: ["*.md", ".scratch/**"], lineLimits: { code: 4, ui: 10, test: 20 } },
    }));
    mkdirSync(join(repo, ".scratch", "auth", "issues"), { recursive: true });
    writeFileSync(join(repo, ".scratch", "auth", "issues", "01-login.md"), "# 01\nAgent: claude\nModel: sonnet\nStatus: open\n");
    writeFileSync(join(repo, "legacy.js"), "a();\nb();\nc();\nd();\ne();\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    // --mode standalone succeeds even with empty PATH (no orca binary)
    assert.equal(await runWorker([".scratch/auth/issues/01-login.md", "--mode", "standalone"], { cwd: repo, pathEnv: "" }), 0);
    const wtDir = resolve(repo, "..", `${basename(repo)}-worktrees`, "auth-01");
    assert.equal(existsSync(join(wtDir, ".orca-flow-brief.md")), true);
    assert.equal(git(wtDir, "status", "--porcelain").trim(), "");

    const agyCmd = buildStandaloneLaunchCmd(
      { name: "auth-02", verifyPort: 8802, config: {}, ticket: { agent: "antigravity", model: "default" } },
      wtDir,
    );
    assert.match(agyCmd, /VERIFY_PORT=8802 agy -i "Read \.orca-flow-brief\.md and execute it\."/);

    // Create baseline for legacy.js (5 lines > limit 4), shrink legacy.js, and verify --auto-shrink clears it
    assert.equal(await runGate(["--update-baseline"], { cwd: repo }), 0);
    assert.equal(existsSync(join(repo, ".orca-flow-ratchet.txt")), true);
    writeFileSync(join(repo, "legacy.js"), "a();\n");
    assert.equal(await runGate(["--force"], { cwd: repo }), 1);
    assert.equal(await runGate(["--force", "--auto-shrink"], { cwd: repo }), 0);
    assert.equal(existsSync(join(repo, ".orca-flow-ratchet.txt")), false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

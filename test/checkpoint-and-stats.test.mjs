import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkCheckpoint, exportHandoff, saveCheckpoint } from "../src/checkpoint.mjs";
import { evaluatePrPreflight } from "../src/pr.mjs";
import { analyzeTranscript } from "../src/stats.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

test("checkpoint tracks HEAD drift and exportHandoff blocks secrets and in-repo output", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-ckpt-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, "f.txt"), "hello\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    await saveCheckpoint("auth-01", { phase: "build", agent: "codex", next: "run gate", cwd: repo });
    assert.equal(checkCheckpoint("auth-01", { cwd: repo }).exitCode, 0);

    assert.throws(() => exportHandoff("auth-01", { out: join(repo, "leak.md"), cwd: repo }), /inside the git repository/);

    writeFileSync(join(repo, "f.txt"), "hello world\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "advance");
    const drifted = checkCheckpoint("auth-01", { cwd: repo });
    assert.equal(drifted.exitCode, 3);
    assert.equal(drifted.state, "head-moved");

    await saveCheckpoint("bad-01", { phase: "build", agent: "codex", next: "ghp_12345678901234567890123456", cwd: repo });
    assert.throws(() => exportHandoff("bad-01", { cwd: repo }), /GitHub token/);

    // Secret scanner on PR preflight
    git(repo, "checkout", "-b", "feat/sec");
    writeFileSync(join(repo, "secret.js"), "const k = \"AKIAIOSFODNN7EXAMPLE\";\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "add secret");
    const pre = evaluatePrPreflight(repo, { base: "main" });
    assert.equal(pre.secrets.includes("AWS access key"), true);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("analyzeTranscript parses both Claude Code and Antigravity JSONL logs accurately", async () => {
  const dir = mkdtempSync(join(tmpdir(), "oflow-stats-"));
  try {
    const agyLog = join(dir, "agy.jsonl");
    writeFileSync(agyLog, [
      JSON.stringify({ type: "USER_INPUT", content: "hi" }),
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        input_tokens: 42000,
        cache_read_tokens: 30000,
        tool_calls: [
          { name: "read_file", args: { Path: "/kit/skills/build-ticket/SKILL.md" } },
          { name: "invoke_subagent", args: { Role: "Verifier" } },
          { name: "run_command", args: { CommandLine: "oflow gate && oflow review check" } },
        ],
      }),
    ].join("\n"));

    const agy = await analyzeTranscript(agyLog);
    assert.equal(agy.vendor, "antigravity");
    assert.equal(agy.main.peak, 42000);
    assert.equal(agy.main.subagents, 1);
    assert.equal(agy.main.gate, 1);
    assert.equal(agy.main.review, 1);
    assert.deepEqual(agy.main.skills, ["build-ticket"]);
    assert.equal(agy.breaches.length, 0);

    const claudeLog = join(dir, "claude.jsonl");
    writeFileSync(claudeLog, [
      JSON.stringify({ type: "user", message: { content: "<command-name>/slice-tickets</command-name>" } }),
      JSON.stringify({
        type: "assistant",
        message: {
          usage: { input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 150000 },
          content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "npm run check:changed" } }],
        },
      }),
    ].join("\n"));

    const cl = await analyzeTranscript(claudeLog);
    assert.equal(cl.vendor, "claude");
    assert.equal(cl.main.peak, 153000);
    assert.equal(cl.breaches.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

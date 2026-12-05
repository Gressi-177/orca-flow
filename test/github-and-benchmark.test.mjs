import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runPr } from "../src/pr.mjs";
import { recordVerdict } from "../src/review.mjs";
import { analyzeDirectory, runStats } from "../src/stats.mjs";
import { runSlice, syncSlicesToGithub } from "../src/tracker-github.mjs";
import { buildWorkerPlan } from "../src/worker.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

test("GitHub tracker materializes issues cleanly, blocks open deps, auto-links Closes #N, and syncs slices idempotently", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-gh-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      orcaRepo: "name:demo",
      baseBranch: "main",
      agents: { allowedWorkers: ["claude", "codex", "agy"] },
    }));
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    let dep41State = "OPEN";
    let nextIssueNum = 101;
    const createdBodies = [];
    const ghRunner = (args) => {
      if (args[0] === "issue" && args[1] === "view") {
        const num = Number(args[2]);
        if (num === 41) {
          return JSON.stringify({ number: 41, title: "Base Schema", body: "", state: dep41State, labels: [], url: "https://github.com/demo/repo/issues/41" });
        }
        return JSON.stringify({
          number: 42,
          title: "OAuth PKCE",
          body: "Touches: src/auth/**\nBlocked by: #41\n",
          state: "OPEN",
          labels: [{ name: "agent:agy" }],
          url: "https://github.com/demo/repo/issues/42",
        });
      }
      if (args[0] === "issue" && args[1] === "create") {
        const bodyIdx = args.indexOf("--body");
        createdBodies.push(bodyIdx >= 0 ? args[bodyIdx + 1] : "");
        return `https://github.com/demo/repo/issues/${nextIssueNum++}\n`;
      }
      throw new Error(`Unexpected gh command: ${args.join(" ")}`);
    };

    assert.throws(() => buildWorkerPlan("gh:42", { cwd: repo, ghRunner }), /blocked by open issue.*#41/);

    dep41State = "CLOSED";
    const plan = buildWorkerPlan("#42", { cwd: repo, ghRunner });
    assert.equal(plan.name, "issue-42");
    assert.equal(plan.verifyPort, 8842);
    assert.equal(plan.ticket.agent, "antigravity");
    assert.deepEqual(plan.ticket.touches, ["src/auth/**"]);
    assert.equal(git(repo, "status", "--porcelain").trim(), "");

    // Branch feat/issue-42 auto-links Closes #42 in PR preflight body
    git(repo, "checkout", "-b", "feat/issue-42");
    mkdirSync(join(repo, "src", "auth"), { recursive: true });
    writeFileSync(join(repo, "src", "auth", "pkce.js"), "export const pkce = true;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "feat: pkce");
    await recordVerdict({ cwd: repo, by: "agent:codex", base: "main" });

    let captured = "";
    const origLog = console.log;
    console.log = (line) => { captured += `${line}\n`; };
    try {
      assert.equal(await runPr(["--dry-run", "--json"], { cwd: repo }), 0);
    } finally {
      console.log = origLog;
    }
    const prJson = JSON.parse(captured);
    assert.equal(prJson.closesIssue, 42);
    assert.match(prJson.body, /Closes #42/);

    // Slice sync creates GitHub issues with rewritten #N blockers and is idempotent
    const issuesDir = join(repo, ".scratch", "auth", "issues");
    mkdirSync(issuesDir, { recursive: true });
    writeFileSync(join(issuesDir, "01-db.md"), "# DB Setup\nAgent: codex\nStatus: open\n");
    writeFileSync(join(issuesDir, "02-api.md"), "# API Route\nBlocked by: 01\nAgent: claude\nStatus: open\n");

    const synced = syncSlicesToGithub({ cwd: repo, ghRunner });
    assert.equal(synced.items.length, 2);
    assert.deepEqual(synced.items.map((i) => i.status), ["created", "created"]);
    assert.match(createdBodies[1], /Blocked by: #101/);
    assert.match(readFileSync(join(issuesDir, "01-db.md"), "utf8"), /GitHub: #101/);
    assert.match(readFileSync(join(issuesDir, "02-api.md"), "utf8"), /GitHub: #102/);

    const second = syncSlicesToGithub({ cwd: repo, ghRunner });
    assert.deepEqual(second.items.map((i) => i.status), ["already-synced", "already-synced"]);
    assert.equal(createdBodies.length, 2);
    assert.equal(await runSlice(["--sync-github", "--json"], { cwd: repo, ghRunner }), 0);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("analyzeDirectory and oflow stats --dir --compare aggregate multi-vendor ROI metrics", async () => {
  const dir = mkdtempSync(join(tmpdir(), "oflow-bench-"));
  try {
    writeFileSync(join(dir, "s1-claude.jsonl"), [
      JSON.stringify({
        type: "assistant",
        message: {
          usage: { input_tokens: 5000, cache_creation_input_tokens: 10000, cache_read_input_tokens: 45000 },
          content: [{ type: "tool_use", id: "c1", name: "Bash", input: { command: "oflow gate" } }],
        },
      }),
    ].join("\n"));

    // Sidechain file must be rolled into s1-claude subagents, NOT counted as a 5th standalone session
    mkdirSync(join(dir, "s1-claude", "subagents"), { recursive: true });
    writeFileSync(join(dir, "s1-claude", "subagents", "agent-1.jsonl"), JSON.stringify({
      type: "assistant",
      isSidechain: true,
      message: { usage: { input_tokens: 1000 }, content: [{ type: "tool_use", id: "sc1", name: "Bash", input: { command: "oflow gate" } }] },
    }));

    writeFileSync(join(dir, "s2-claude.jsonl"), [
      JSON.stringify({
        type: "assistant",
        message: {
          usage: { input_tokens: 100000, cache_creation_input_tokens: 20000, cache_read_input_tokens: 40000 },
          content: [
            { type: "tool_use", id: "b1", name: "Bash", input: { command: "oflow gate" } },
            { type: "tool_use", id: "b2", name: "Bash", input: { command: "oflow gate" } },
            { type: "tool_use", id: "b3", name: "Bash", input: { command: "oflow gate" } },
          ],
        },
      }),
    ].join("\n"));

    writeFileSync(join(dir, "s3-codex.jsonl"), [
      JSON.stringify({ type: "turn_context", payload: { cwd: dir } }),
      JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { last_token_usage: { input_tokens: 10000, cached_input_tokens: 40000 } } } }),
      JSON.stringify({ type: "response_item", payload: { type: "function_call", name: "exec_command", arguments: JSON.stringify({ cmd: "oflow gate" }) } }),
    ].join("\n"));

    writeFileSync(join(dir, "s4-agy.jsonl"), [
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        input_tokens: 40000,
        cache_read_tokens: 20000,
        tool_calls: [{ name: "run_command", args: { CommandLine: "oflow gate" } }],
      }),
    ].join("\n"));

    const report = await analyzeDirectory(dir);
    assert.equal(report.totalSessions, 4);
    assert.equal(report.totalBreaches, 1);
    assert.equal(report.vendors.claude.sessions, 2);
    assert.equal(report.vendors.claude.firstPassGatePct, 50);
    assert.equal(report.vendors.claude.budgetPassPct, 50);
    assert.equal(report.vendors.codex.sessions, 1);
    assert.equal(report.vendors.codex.avgCacheHitPct, 80);
    assert.equal(report.vendors.codex.firstPassGatePct, 100);
    assert.equal(report.vendors.antigravity.sessions, 1);
    assert.equal(report.vendors.antigravity.avgCacheHitPct, 50);

    assert.equal(await runStats(["--dir", dir, "--compare"]), 0);
    assert.equal(await runStats(["--dir", dir, "--compare", "--strict"]), 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

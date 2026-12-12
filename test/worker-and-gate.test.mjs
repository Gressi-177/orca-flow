import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { runGate } from "../src/gate.mjs";
import { buildWorkerPlan } from "../src/worker.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

test("buildWorkerPlan enforces Blocked-by and builds commands for claude, codex, and antigravity", () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-worker-"));
  try {
    git(repo, "init", "-b", "main");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({ orcaRepo: "name:demo", baseBranch: "main" }));
    const issues = join(repo, ".scratch", "auth", "issues");
    mkdirSync(issues, { recursive: true });
    writeFileSync(join(issues, "01-schema.md"), "# 01\nAgent: codex\nStatus: open\n");
    writeFileSync(join(issues, "02-ui.md"), "# 02\nBlocked by: 01\nAgent: antigravity\nModel: default\nStatus: open\n");
    writeFileSync(join(issues, "03-oauth.md"), "# 03\nAgent: claude\nModel: opus\nStatus: open\n");

    assert.throws(() => buildWorkerPlan(".scratch/auth/issues/02-ui.md", { cwd: repo }), /blocked by unresolved/);

    writeFileSync(join(issues, "01-schema.md"), "# 01\nAgent: codex\nStatus: done\n");
    const agyPlan = buildWorkerPlan(".scratch/auth/issues/02-ui.md", { cwd: repo, type: "feat" });
    assert.equal(agyPlan.ticket.agent, "antigravity");
    assert.equal(agyPlan.args.includes("--agent"), true);
    assert.equal(agyPlan.args.includes("antigravity"), true);
    assert.match(agyPlan.brief, /VERIFY_PORT=8802/);

    const claudePlan = buildWorkerPlan(".scratch/auth/issues/03-oauth.md", { cwd: repo, type: "fix" });
    assert.equal(claudePlan.args.includes("opus"), true);
    assert.equal(claudePlan.args.includes("claude-opus-5-5"), false);
    assert.equal(claudePlan.args.includes("--effort"), true);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("buildWorkerPlan supports agy/auto aliases, --agent override, and rejects disabled vendors", () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-worker-topo-"));
  try {
    git(repo, "init", "-b", "main");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      orcaRepo: "name:demo",
      baseBranch: "main",
      agents: { allowedWorkers: ["agy"] },
    }));
    const issues = join(repo, ".scratch", "feat", "issues");
    mkdirSync(issues, { recursive: true });
    writeFileSync(join(issues, "01-auto.md"), "# 01\nAgent: auto\nStatus: open\n");
    writeFileSync(join(issues, "02-agy.md"), "# 02\nAgent: agy\nStatus: open\n");
    writeFileSync(join(issues, "03-claude.md"), "# 03\nAgent: claude\nModel: opus\nStatus: open\n");

    const autoPlan = buildWorkerPlan(".scratch/feat/issues/01-auto.md", { cwd: repo });
    assert.equal(autoPlan.ticket.agent, "antigravity");
    assert.match(autoPlan.brief, /independent fresh-context oflow review run --author antigravity/);

    const agyPlan = buildWorkerPlan(".scratch/feat/issues/02-agy.md", { cwd: repo });
    assert.equal(agyPlan.ticket.agent, "antigravity");

    assert.throws(
      () => buildWorkerPlan(".scratch/feat/issues/03-claude.md", { cwd: repo }),
      /not enabled in \.orca-flow\.json allowedWorkers \(antigravity\)/,
    );

    const overridden = buildWorkerPlan(".scratch/feat/issues/03-claude.md", { cwd: repo, agent: "agy" });
    assert.equal(overridden.ticket.agent, "antigravity");
    assert.equal(overridden.ticket.model, "default");
    assert.equal(overridden.args.includes("--model"), false);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("worker capacity ignores 100 historical dispatches and counts active pages", () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-worker-capacity-"));
  try {
    git(repo, "init", "-b", "main");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      orcaRepo: "name:demo",
      baseBranch: "main",
      agents: { maxConcurrentWorkers: 3 },
    }));
    const issues = join(repo, ".scratch", "demo", "issues");
    mkdirSync(issues, { recursive: true });
    writeFileSync(join(issues, "01-demo.md"), "# Demo\nAgent: codex\nStatus: ready-for-agent\n");
    writeFileSync(join(repo, "orca"), `#!/usr/bin/env node
const args = process.argv.slice(2);
if (!args.includes("worker-list")) process.exit(1);
const active = args[args.indexOf("--terminal-state") + 1] === "active";
const secondPage = args[args.indexOf("--cursor") + 1] === "next";
const workers = !active
  ? Array.from({ length: 100 }, () => ({ liveness: "dead", terminalState: "released" }))
  : process.env.OFLOW_TEST_BUSY ? Array.from({ length: secondPage ? 1 : 2 }, () => ({})) : [];
const nextCursor = active && process.env.OFLOW_TEST_BUSY && !secondPage ? "next" : undefined;
console.log(JSON.stringify({ ok: true, result: { workers, nextCursor } }));
`, { mode: 0o755 });

    const cli = fileURLToPath(new URL("../bin/oflow.mjs", import.meta.url));
    const run = (args, busy) => execFileSync(process.execPath, [cli, "worker", "--mode", "orca", ...args], {
      cwd: repo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PATH: repo + delimiter + process.env.PATH, OFLOW_TEST_BUSY: busy ? "1" : "" },
    });
    const wave = ["--ready", "--effort", "demo", "--json"];
    const free = JSON.parse(run(wave, false));
    assert.equal(free.slots, 3);
    assert.equal(free.selected.length, 1);
    const full = JSON.parse(run([...wave, "--max", "3"], true));
    assert.equal(full.slots, 0);
    assert.deepEqual(full.selected, []);
    assert.throws(() => run([".scratch/demo/issues/01-demo.md"], true), /Active Orca workers \(3\) reached limit/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("runGate fast-skips docs, fails on oversized file, and caches passing diff by SHA-256", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-gate-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      baseBranch: "main",
      gate: { preset: "custom", ignorePaths: ["*.md"], lineLimits: { code: 5, ui: 10, test: 20 } },
    }));
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    writeFileSync(join(repo, "notes.md"), "only docs\n");
    assert.equal(await runGate([], { cwd: repo }), 0);

    writeFileSync(join(repo, "app.js"), "const a=1;\nconst b=2;\nconst c=3;\nconst d=4;\nconst e=5;\nconst f=6;\n");
    assert.equal(await runGate([], { cwd: repo }), 1);

    writeFileSync(join(repo, "app.js"), "const a = 1;\nconst b = 2;\n");
    assert.equal(await runGate([], { cwd: repo }), 0);
    assert.equal(await runGate([], { cwd: repo }), 0);

    // --update-baseline snapshots oversized files and removes the baseline file when cleared
    writeFileSync(join(repo, "legacy.js"), "const a=1;\nconst b=2;\nconst c=3;\nconst d=4;\nconst e=5;\nconst f=6;\n");
    assert.equal(await runGate(["--force"], { cwd: repo }), 1);
    assert.equal(await runGate(["--update-baseline"], { cwd: repo }), 0);
    assert.equal(readFileSync(join(repo, ".orca-flow-ratchet.txt"), "utf8").trim(), "legacy.js");
    assert.equal(await runGate(["--force"], { cwd: repo }), 0);

    writeFileSync(join(repo, "legacy.js"), "const a = 1;\n");
    assert.equal(await runGate(["--update-baseline"], { cwd: repo }), 0);
    assert.equal(existsSync(join(repo, ".orca-flow-ratchet.txt")), false);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

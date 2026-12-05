import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { diagnoseEnvironment, runDoctor } from "../src/doctor.mjs";
import { initRepo } from "../src/init.mjs";
import { installKit } from "../src/install.mjs";
import { collectStatus, runStatus, scanEfforts } from "../src/status.mjs";
import { buildWorkerPlan } from "../src/worker.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

test("diagnoseEnvironment and runDoctor validate skills, agents, baseBranch, and recursion guard", async () => {
  const home = mkdtempSync(join(tmpdir(), "oflow-doc-home-"));
  const repo = mkdtempSync(join(tmpdir(), "oflow-doc-repo-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, "README.md"), "# Demo\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    initRepo({ dir: repo, preset: "custom", agents: "agy" });

    // Before installKit: skills check warns, agents check warns (no .gemini / agy in isolated home/PATH)
    const before = diagnoseEnvironment({ cwd: repo, home, pathEnv: "" });
    assert.equal(before.checks.find((c) => c.id === "skills")?.status, "warn");
    assert.equal(before.checks.find((c) => c.id === "agents")?.status, "warn");
    assert.equal(await runDoctor(["--strict", "--no-custom"], { cwd: repo, home }), 1);

    // Sync skills for agy and provide ~/.gemini config dir -> skills & agents turn ok
    installKit({ home, agents: "agy", skipOrca: true });
    mkdirSync(join(home, ".gemini"), { recursive: true });
    const after = diagnoseEnvironment({ cwd: repo, home, pathEnv: "" });
    assert.equal(after.checks.find((c) => c.id === "skills")?.status, "ok");
    assert.equal(after.checks.find((c) => c.id === "agents")?.status, "ok");
    assert.equal(after.checks.find((c) => c.id === "base-branch")?.status, "ok");
    assert.equal(after.checks.find((c) => c.id === "agents-md")?.status, "ok");
    assert.equal(after.ok, true);

    // Custom doctor recursion guard respects OFLOW_IN_DOCTOR=1
    const cfg = JSON.parse(execFileSync("cat", [join(repo, ".orca-flow.json")], { encoding: "utf8" }));
    cfg.commands.doctor = "node -e 'process.exit(1)'";
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify(cfg, null, 2));
    assert.equal(await runDoctor(["--home", home], { cwd: repo, home }), 1);

    process.env.OFLOW_IN_DOCTOR = "1";
    try {
      const guarded = diagnoseEnvironment({ cwd: repo, home, pathEnv: "" });
      assert.equal(guarded.checks.find((c) => c.id === "custom-doctor"), undefined);
    } finally {
      delete process.env.OFLOW_IN_DOCTOR;
    }

    // Broken baseBranch -> fail
    cfg.baseBranch = "missing-branch";
    cfg.commands.doctor = "";
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify(cfg, null, 2));
    const badBase = diagnoseEnvironment({ cwd: repo, home, pathEnv: "" });
    assert.equal(badBase.ok, false);
    assert.equal(badBase.checks.find((c) => c.id === "base-branch")?.status, "fail");
    assert.equal(existsSync(join(home, ".claude")), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test("scanEfforts, collectStatus, runStatus, and buildWorkerPlan classify tickets and detect DAG cycles", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-status-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      orcaRepo: "name:demo",
      baseBranch: "main",
      agents: { allowedWorkers: ["claude", "agy"] },
    }));
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    const issues = join(repo, ".scratch", "auth", "issues");
    mkdirSync(issues, { recursive: true });
    writeFileSync(join(issues, "01-schema.md"), "# 01\nAgent: agy\nStatus: open\n");
    writeFileSync(join(issues, "02-ui.md"), "# 02\nBlocked by: 01\nAgent: claude\nStatus: open\n");
    writeFileSync(join(issues, "03-seed.md"), "# 03\nAgent: agy\nStatus: done\n");

    const efforts = scanEfforts(repo, { type: "scratch", dir: ".scratch" });
    assert.equal(efforts.length, 1);
    assert.deepEqual(efforts[0].counts, { total: 3, done: 1, active: 0, ready: 1, blocked: 1, invalid: 0 });
    assert.equal(efforts[0].tickets.find((t) => t.id === "01")?.state, "ready");
    assert.equal(efforts[0].tickets.find((t) => t.id === "02")?.state, "blocked");
    assert.equal(efforts[0].tickets.find((t) => t.id === "03")?.state, "done");

    const summary = collectStatus(repo);
    assert.equal(summary.topology, "duo");
    assert.equal(await runStatus(["--json"], { cwd: repo }), 0);

    // Introduce a cycle 01 -> 02 -> 01
    writeFileSync(join(issues, "01-schema.md"), "# 01\nBlocked by: 02\nAgent: agy\nStatus: open\n");
    const cyclic = scanEfforts(repo, { type: "scratch", dir: ".scratch" });
    assert.equal(cyclic[0].cycles.length, 1);
    assert.equal(cyclic[0].counts.invalid, 2);
    assert.equal(await runStatus([], { cwd: repo }), 2);
    assert.throws(() => buildWorkerPlan(".scratch/auth/issues/01-schema.md", { cwd: repo }), /Circular Blocked-by/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

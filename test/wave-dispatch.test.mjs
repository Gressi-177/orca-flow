import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { scanEfforts } from "../src/status.mjs";
import { parseTouches, patternsOverlap } from "../src/wave.mjs";
import { buildWorkerPlan, planReadyWave, runWorker } from "../src/worker.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

test("parseTouches and patternsOverlap normalize globs and detect file-scope conflicts accurately", () => {
  assert.deepEqual(parseTouches("`src/auth/`, `test/auth*.mjs`"), ["src/auth/**", "test/auth*.mjs"]);
  assert.deepEqual(parseTouches("none"), []);

  assert.equal(patternsOverlap("src/auth/**", "src/billing/**"), false);
  assert.equal(patternsOverlap("src/**/*.ts", "src/api/*.js"), false);
  assert.equal(patternsOverlap("src/**/*.ts", "src/api/user.ts"), true);
  assert.equal(patternsOverlap("src/auth/*.js", "src/*/login.js"), true);
});

test("planReadyWave and runWorker --ready prevent Touches overlap, allocate distinct ports, and guard active tickets", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-wave-"));
  try {
    git(repo, "init", "-b", "main");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      orcaRepo: "name:demo",
      baseBranch: "main",
      agents: { allowedWorkers: ["claude", "codex", "agy"], maxConcurrentWorkers: 3 },
    }));

    const authIssues = join(repo, ".scratch", "auth", "issues");
    const billIssues = join(repo, ".scratch", "billing", "issues");
    mkdirSync(authIssues, { recursive: true });
    mkdirSync(billIssues, { recursive: true });

    writeFileSync(join(authIssues, "01-oauth.md"), "# 01\nAgent: claude\nTouches: src/auth/**, src/shared/env.js\nStatus: open\n");
    writeFileSync(join(authIssues, "02-session.md"), "# 02\nAgent: codex\nTouches: src/auth/session.js\nStatus: open\n");
    writeFileSync(join(authIssues, "03-docs.md"), "# 03\nAgent: agy\nTouches: docs/auth.md\nStatus: open\n");
    writeFileSync(join(billIssues, "01-stripe.md"), "# 01\nAgent: codex\nTouches: src/billing/**\nStatus: open\n");

    const effortsBefore = scanEfforts(repo, { type: "scratch", dir: ".scratch" });
    assert.equal(effortsBefore.find((e) => e.effort === "auth")?.touchConflicts.length, 1);

    const wave = planReadyWave({ cwd: repo, max: 3 });
    assert.deepEqual(wave.plans.map((p) => p.name), ["auth-01", "auth-03", "billing-01"]);
    assert.deepEqual(wave.plans.map((p) => p.verifyPort), [8801, 8803, 8802]);
    assert.equal(wave.deferred.length, 1);
    assert.equal(wave.deferred[0].reason, "touches-conflict");
    assert.equal(wave.deferred[0].conflictWith, ".scratch/auth/issues/01-oauth.md");

    // Mark 01-oauth active (in-progress) and verify overlapping single/wave dispatch stays protected
    writeFileSync(join(authIssues, "01-oauth.md"), "# 01\nAgent: claude\nTouches: src/auth/**, src/shared/env.js\nStatus: in-progress\n");
    const effortsActive = scanEfforts(repo, { type: "scratch", dir: ".scratch" });
    assert.equal(effortsActive.find((e) => e.effort === "auth")?.tickets.find((t) => t.id === "01")?.state, "active");

    assert.throws(
      () => buildWorkerPlan(".scratch/auth/issues/02-session.md", { cwd: repo }),
      /overlaps active ticket/,
    );
    assert.equal(buildWorkerPlan(".scratch/auth/issues/02-session.md", { cwd: repo, force: true }).name, "auth-02");

    const activeWave = planReadyWave({ cwd: repo });
    assert.deepEqual(activeWave.plans.map((p) => p.name), ["auth-03", "billing-01"]);
    assert.equal(activeWave.deferred[0].reason, "touches-conflict");
    assert.equal(await runWorker(["--ready", "--dry-run", "--json"], { cwd: repo }), 0);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

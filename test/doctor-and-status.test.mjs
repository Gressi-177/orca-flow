import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { KIT_VERSION } from "../src/config.mjs";
import { diagnoseEnvironment, runDoctor } from "../src/doctor.mjs";
import { initRepo } from "../src/init.mjs";
import { installKit } from "../src/install.mjs";
import { collectStatus, runStatus, scanEfforts } from "../src/status.mjs";
import { buildUpgradePlan, checkUpdateStatus, compareSemver, maybeNotifyUpdate, runUpgrade } from "../src/upgrade.mjs";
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

test("compareSemver, checkUpdateStatus caching/offline, doctor version warn, TTY notify, and runUpgrade work cleanly", async () => {
  assert.equal(compareSemver("1.6.0", "1.5.1"), 1);
  assert.equal(compareSemver("v1.5.1", "1.5.1"), 0);
  assert.equal(compareSemver("1.5.1", "2.0.0"), -1);

  const home = mkdtempSync(join(tmpdir(), "oflow-up-home-"));
  const repo = mkdtempSync(join(tmpdir(), "oflow-up-repo-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, "package.json"), JSON.stringify({ devDependencies: { "orca-flow": "^1.5.0" } }));
    writeFileSync(join(repo, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    initRepo({ dir: repo, preset: "custom", agents: "agy" });
    installKit({ home, agents: "agy", skipOrca: true });
    mkdirSync(join(home, ".gemini"), { recursive: true });

    let fetchCount = 0;
    const mockFetch = async () => {
      fetchCount++;
      return { ok: true, json: async () => ({ version: "9.9.0" }) };
    };
    const first = await checkUpdateStatus({ currentVersion: "1.6.0", home, fetchFn: mockFetch });
    assert.equal(first.source, "network");
    assert.equal(first.updateAvailable, true);
    assert.equal(first.latest, "9.9.0");
    assert.equal(fetchCount, 1);
    assert.equal(existsSync(join(home, ".agents", ".orca-flow-update.json")), true);

    // Within TTL: served from cache without calling fetchFn again
    const cached = await checkUpdateStatus({ currentVersion: "1.6.0", home, fetchFn: mockFetch });
    assert.equal(cached.source, "cache");
    assert.equal(cached.updateAvailable, true);
    assert.equal(fetchCount, 1);

    // Offline with expired TTL falls back gracefully to stale-cache (or offline when no cache)
    const stale = await checkUpdateStatus({
      currentVersion: "1.6.0",
      home,
      ttlMs: -1,
      fetchFn: async () => { throw new Error("ENOTFOUND"); },
    });
    assert.equal(stale.source, "stale-cache");
    const noCacheHome = mkdtempSync(join(tmpdir(), "oflow-up-empty-"));
    try {
      const offline = await checkUpdateStatus({ currentVersion: "1.6.0", home: noCacheHome, fetchFn: async () => { throw new Error("offline"); } });
      assert.equal(offline.source, "offline");
      assert.equal(offline.updateAvailable, false);
    } finally {
      rmSync(noCacheHome, { recursive: true, force: true });
    }

    // runDoctor reports version warn when latest > current
    const docLogs = [];
    const origLog = console.log;
    console.log = (s) => docLogs.push(String(s));
    try {
      await runDoctor(["--no-custom", "--home", home], { cwd: repo, home, fetchFn: mockFetch });
    } finally {
      console.log = origLog;
    }
    assert.equal(docLogs.some((l) => l.includes("[WARN]") && l.includes("version") && l.includes("9.9.0")), true);

    // maybeNotifyUpdate warns in interactive TTY and skips for --json / guard
    const errs = [];
    const origErr = console.error;
    console.error = (s) => errs.push(String(s));
    try {
      await maybeNotifyUpdate("status", [], { home, isTTY: true, env: {}, fetchFn: mockFetch });
      await maybeNotifyUpdate("status", ["--json"], { home, isTTY: true, env: {}, fetchFn: mockFetch });
      await maybeNotifyUpdate("guard", [], { home, isTTY: true, env: {}, fetchFn: mockFetch });
    } finally {
      console.error = origErr;
    }
    assert.equal(errs.length, 1);
    assert.match(errs[0], /v9\.9\.0.*oflow upgrade/);

    // buildUpgradePlan & runUpgrade detect local pnpm-lock.yaml and run global steps
    const localPlan = buildUpgradePlan({ cwd: repo, local: true });
    assert.equal(localPlan.scope, "local");
    assert.equal(localPlan.steps[0].bin, "pnpm");
    assert.deepEqual(localPlan.steps[0].args, ["up", "orca-flow", "--latest"]);

    const executed = [];
    const execMock = (bin, args) => executed.push(`${bin} ${args.join(" ")}`);
    const agentsPath = join(repo, "AGENTS.md");
    const originalAgents = "# Custom guidance\r\n\r\nKeep these instructions.";
    writeFileSync(agentsPath, originalAgents);
    assert.equal(await runUpgrade(["--dry-run"], { cwd: repo, home, fetchFn: mockFetch, execFn: execMock }), 0);
    assert.equal(executed.length, 0);
    assert.equal(readFileSync(agentsPath, "utf8"), originalAgents);
    assert.equal(await runUpgrade([], { cwd: repo, home, fetchFn: mockFetch, execFn: execMock }), 0);
    assert.deepEqual(executed, ["npm install -g orca-flow@latest", "oflow install --agents auto"]);
    const updatedAgents = readFileSync(agentsPath, "utf8");
    assert.ok(updatedAgents.startsWith(`${originalAgents}\r\n\r\n## Commits\r\n`));
    assert.match(updatedAgents, /Use Conventional Commits/);
    await runUpgrade(["--local"], { cwd: repo, home, fetchFn: mockFetch, execFn: execMock });
    assert.equal(readFileSync(agentsPath, "utf8"), updatedAgents);

    // ci-seal diagnostics: ok without workflow, warn when missing fetch-depth: 0, ok when configured properly
    const noWf = diagnoseEnvironment({ cwd: repo, home, pathEnv: "", runCustomDoctor: false });
    assert.equal(noWf.checks.find((c) => c.id === "ci-seal")?.status, "ok");

    const wfDir = join(repo, ".github", "workflows");
    mkdirSync(wfDir, { recursive: true });
    const wfPath = join(wfDir, "orca-flow.yml");
    writeFileSync(wfPath, "steps:\n  - uses: actions/checkout@v4\n  - run: npx orca-flow review verify-ci\n");
    const shallowWf = diagnoseEnvironment({ cwd: repo, home, pathEnv: "", runCustomDoctor: false });
    assert.equal(shallowWf.checks.find((c) => c.id === "ci-seal")?.status, "warn");
    assert.match(shallowWf.checks.find((c) => c.id === "ci-seal")?.detail, /fetch-depth: 0/);

    writeFileSync(wfPath, "steps:\n  - uses: actions/checkout@v4\n    with:\n      fetch-depth: 0\n  - run: npx orca-flow review verify-ci --mode advisory\n");
    const validWf = diagnoseEnvironment({ cwd: repo, home, pathEnv: "", runCustomDoctor: false });
    assert.equal(validWf.checks.find((c) => c.id === "ci-seal")?.status, "ok");
    assert.match(validWf.checks.find((c) => c.id === "ci-seal")?.detail, /advisory/);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test("upgrade adds guidance to an existing stealth project even when oflow is up to date", async () => {
  const sandbox = mkdtempSync(join(tmpdir(), "oflow-up-stealth-"));
  try {
    git(sandbox, "init", "-b", "main");
    const home = join(sandbox, "home");
    const options = {
      cwd: sandbox,
      home,
      fetchFn: async () => ({ ok: true, json: async () => ({ version: KIT_VERSION }) }),
      execFn: () => assert.fail("an up-to-date CLI should not be reinstalled"),
    };
    const rootInstructions = join(sandbox, "AGENTS.md");
    const original = "# Existing project instructions\n";
    writeFileSync(rootInstructions, original);
    await runUpgrade([], options);
    assert.equal(readFileSync(rootInstructions, "utf8"), original);

    initRepo({ dir: sandbox, preset: "custom", stealth: true });
    const stealthInstructions = join(sandbox, ".git", "orca-flow", "AGENTS.md");
    const customPolicy = `${original}\n## Commit policy\n\nUse project-specific messages.\n`;
    writeFileSync(stealthInstructions, customPolicy);
    await runUpgrade([], options);
    assert.equal(readFileSync(stealthInstructions, "utf8"), customPolicy);

    writeFileSync(stealthInstructions, original);
    await runUpgrade([], options);
    assert.ok(readFileSync(stealthInstructions, "utf8").startsWith(`${original}\n## Commits\n`));
    assert.equal(readFileSync(rootInstructions, "utf8"), original);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

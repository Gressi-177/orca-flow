import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { detectInstalledAgents, parseAgentList, runAgents } from "../src/agents.mjs";
import { loadConfig } from "../src/config.mjs";
import { initRepo } from "../src/init.mjs";
import { installKit } from "../src/install.mjs";
import { collectStatus } from "../src/status.mjs";
import { buildWorkerPlan } from "../src/worker.mjs";

test("installKit links all 11 skills across universal, claude, and gemini targets without clobbering foreign skills", () => {
  const home = mkdtempSync(join(tmpdir(), "oflow-install-"));
  try {
    const foreignDir = join(home, ".agents", "skills", "build-ticket");
    mkdirSync(foreignDir, { recursive: true });
    writeFileSync(join(foreignDir, "SKILL.md"), "custom user file");

    const first = installKit({ home, skipOrca: true });
    const blocked = first.skills.find((s) => s.name === "build-ticket");
    assert.equal(blocked.universal, "blocked");
    assert.equal(readFileSync(join(foreignDir, "SKILL.md"), "utf8"), "custom user file");

    const forced = installKit({ home, force: true, skipOrca: true });
    assert.equal(forced.skills.length, 11);
    assert.equal(forced.skills.find((s) => s.name === "build-ticket").universal, "backup+install");
    assert.equal(lstatSync(join(home, ".claude", "skills", "build-ticket")).isSymbolicLink(), true);
    assert.equal(lstatSync(join(home, ".gemini", "config", "skills", "build-ticket")).isSymbolicLink(), true);

    const again = installKit({ home, skipOrca: true });
    assert.equal(again.skills.every((s) => s.universal === "up-to-date"), true);
    assert.equal(again.skills.every((s) => s.links.claude === "up-to-date" && s.links.gemini === "up-to-date"), true);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("initRepo detects node-ts and python stacks and creates AGENTS.md + CLAUDE.md symlink", () => {
  const pyRepo = mkdtempSync(join(tmpdir(), "oflow-py-"));
  const nodeRepo = mkdtempSync(join(tmpdir(), "oflow-node-"));
  try {
    writeFileSync(join(pyRepo, "pyproject.toml"), "[project]\nname = 'demo'\n");
    const pyRes = initRepo({ dir: pyRepo, tracker: "scratch" });
    assert.equal(pyRes.preset, "python");
    assert.equal(existsSync(join(pyRepo, ".orca-flow.json")), true);
    assert.equal(existsSync(join(pyRepo, ".scratch", "NOW.md")), true);
    assert.equal(lstatSync(join(pyRepo, "CLAUDE.md")).isSymbolicLink(), true);
    assert.equal(readlinkSync(join(pyRepo, "CLAUDE.md")), "AGENTS.md");
    assert.match(readFileSync(join(pyRepo, "AGENTS.md"), "utf8"), /## Commits\n\n- Use Conventional Commits/);

    writeFileSync(join(nodeRepo, "package.json"), "{\"name\":\"web-demo\"}\n");
    const nodeRes = initRepo({ dir: nodeRepo, tracker: "github" });
    assert.equal(nodeRes.preset, "node-ts");
    const cfg = JSON.parse(readFileSync(join(nodeRepo, ".orca-flow.json"), "utf8"));
    assert.equal(cfg.tracker.type, "github");
    assert.equal(existsSync(join(nodeRepo, ".scratch", "NOW.md")), false);
  } finally {
    rmSync(pyRepo, { recursive: true, force: true });
    rmSync(nodeRepo, { recursive: true, force: true });
  }
});

test("installKit supports 1-agent and 2-agent topologies plus --prune without touching foreign files", () => {
  const codexHome = mkdtempSync(join(tmpdir(), "oflow-codex-"));
  const agyHome = mkdtempSync(join(tmpdir(), "oflow-agy-"));
  const claudeHome = mkdtempSync(join(tmpdir(), "oflow-claude-"));
  const duoHome = mkdtempSync(join(tmpdir(), "oflow-duo-"));
  try {
    const codexOnly = installKit({ home: codexHome, agents: "codex", skipOrca: true });
    assert.deepEqual(codexOnly.agents, ["codex"]);
    assert.equal(existsSync(join(codexHome, ".agents", "skills", "build-ticket", "SKILL.md")), true);
    assert.equal(existsSync(join(codexHome, ".claude")), false);
    assert.equal(existsSync(join(codexHome, ".gemini")), false);
    assert.equal(codexOnly.skills.every((s) => s.links.claude === "disabled" && s.links.gemini === "disabled"), true);

    const agyOnly = installKit({ home: agyHome, agents: "agy", skipOrca: true });
    assert.deepEqual(agyOnly.agents, ["antigravity"]);
    assert.equal(existsSync(join(agyHome, ".claude")), false);
    assert.equal(agyOnly.skills.every((s) => s.links.gemini === "linked" && s.links.claude === "disabled"), true);

    const claudeOnly = installKit({ home: claudeHome, agents: "claude", skipOrca: true });
    assert.deepEqual(claudeOnly.agents, ["claude"]);
    assert.equal(existsSync(join(claudeHome, ".gemini")), false);
    assert.equal(claudeOnly.skills.every((s) => s.links.claude === "linked" && s.links.gemini === "disabled"), true);

    const duo = installKit({ home: duoHome, agents: "claude,agy", skipOrca: true });
    assert.deepEqual(duo.agents, ["claude", "antigravity"]);
    assert.equal(duo.skills.every((s) => s.links.claude === "linked" && s.links.gemini === "linked"), true);

    // Add a custom foreign directory inside ~/.claude/skills and verify prune only removes kit symlinks.
    const foreignClaudeSkill = join(duoHome, ".claude", "skills", "custom-user-skill");
    mkdirSync(foreignClaudeSkill, { recursive: true });
    writeFileSync(join(foreignClaudeSkill, "SKILL.md"), "keep me");

    const pruned = installKit({ home: duoHome, agents: "agy", prune: true, skipOrca: true });
    assert.equal(pruned.skills.every((s) => s.links.claude === "pruned" && s.links.gemini === "up-to-date"), true);
    assert.equal(existsSync(join(duoHome, ".claude", "skills", "build-ticket")), false);
    assert.equal(readFileSync(join(foreignClaudeSkill, "SKILL.md"), "utf8"), "keep me");
  } finally {
    rmSync(codexHome, { recursive: true, force: true });
    rmSync(agyHome, { recursive: true, force: true });
    rmSync(claudeHome, { recursive: true, force: true });
    rmSync(duoHome, { recursive: true, force: true });
  }
});

test("initRepo, parseAgentList('auto'), and runAgents support 1/2/3 agent rosters and CLAUDE.md sync", async () => {
  const repoAgy = mkdtempSync(join(tmpdir(), "oflow-init-agy-"));
  const repoDuo = mkdtempSync(join(tmpdir(), "oflow-init-duo-"));
  const fakeHome = mkdtempSync(join(tmpdir(), "oflow-detect-"));
  try {
    mkdirSync(join(fakeHome, ".gemini"), { recursive: true });
    assert.deepEqual(detectInstalledAgents({ home: fakeHome, pathEnv: "" }), ["antigravity"]);
    assert.deepEqual(parseAgentList("auto", { home: fakeHome, pathEnv: "" }), ["antigravity"]);

    const resAgy = initRepo({ dir: repoAgy, preset: "custom", agents: "agy" });
    assert.deepEqual(resAgy.agents, ["antigravity"]);
    assert.equal(resAgy.defaultLead, "antigravity");
    assert.equal(resAgy.files.find((f) => f.path === "CLAUDE.md")?.status, "skipped");
    assert.equal(existsSync(join(repoAgy, "CLAUDE.md")), false);

    const resDuo = initRepo({ dir: repoDuo, preset: "custom", agents: "codex,agy" });
    assert.deepEqual(resDuo.agents, ["codex", "antigravity"]);
    assert.equal(resDuo.defaultLead, "codex");
    assert.equal(existsSync(join(repoDuo, "CLAUDE.md")), false);

    await runAgents(["set", "claude,agy", "--lead", "claude"], { cwd: repoDuo, home: fakeHome });
    assert.equal(lstatSync(join(repoDuo, "CLAUDE.md")).isSymbolicLink(), true);
    let cfg = JSON.parse(readFileSync(join(repoDuo, ".orca-flow.json"), "utf8"));
    assert.deepEqual(cfg.agents.allowedWorkers, ["claude", "antigravity"]);
    assert.equal(cfg.agents.defaultLead, "claude");

    await runAgents(["set", "codex"], { cwd: repoDuo, home: fakeHome });
    assert.equal(existsSync(join(repoDuo, "CLAUDE.md")), false);
    cfg = JSON.parse(readFileSync(join(repoDuo, ".orca-flow.json"), "utf8"));
    assert.deepEqual(cfg.agents.allowedWorkers, ["codex"]);
    assert.equal(cfg.agents.defaultLead, "codex");
  } finally {
    rmSync(repoAgy, { recursive: true, force: true });
    rmSync(repoDuo, { recursive: true, force: true });
    rmSync(fakeHome, { recursive: true, force: true });
  }
});

test("initRepo --stealth and --promote handle linked worktrees, pnpm, origin/HEAD, and scratch tickets cleanly", () => {
  const base = mkdtempSync(join(tmpdir(), "oflow-stealth-"));
  const gitExec = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  try {
    const bareRemote = join(base, "origin.git");
    const repo = join(base, "demo-team");
    const wt = join(base, "wt-leaf");
    gitExec(base, "init", "--bare", bareRemote);
    gitExec(base, "init", "-b", "main", repo);
    gitExec(repo, "config", "user.email", "test@example.com");
    gitExec(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, "package.json"), JSON.stringify({
      name: "demo-team",
      scripts: { build: "next build", lint: "eslint", verify: "node verify.mjs" },
    }));
    writeFileSync(join(repo, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    gitExec(repo, "add", ".");
    gitExec(repo, "commit", "-m", "init");
    gitExec(repo, "remote", "add", "origin", bareRemote);
    gitExec(repo, "push", "-u", "origin", "main");
    gitExec(repo, "checkout", "-b", "dev");
    gitExec(repo, "push", "-u", "origin", "dev");
    gitExec(bareRemote, "symbolic-ref", "HEAD", "refs/heads/dev");
    gitExec(repo, "remote", "set-head", "origin", "dev");
    gitExec(repo, "worktree", "add", "-b", "feat/ui", wt, "origin/dev");

    const stealthRes = initRepo({ dir: wt, agents: "claude,codex", stealth: true });
    assert.equal(stealthRes.stealth, true);
    assert.equal(gitExec(wt, "status", "--short").trim(), "");

    const loaded = loadConfig(wt);
    assert.equal(loaded.stealth, true);
    assert.equal(loaded.config.project, "demo-team");
    assert.equal(loaded.config.orcaRepo, "name:demo-team");
    assert.equal(loaded.config.baseBranch, "origin/dev");
    assert.equal(loaded.config.commands.bootstrap, "pnpm install --frozen-lockfile");
    assert.equal(loaded.config.commands.fullCheck, "pnpm run build");
    assert.equal(loaded.config.commands.verify, "pnpm run verify");
    assert.deepEqual(loaded.config.gate.commands, ["pnpm run lint"]);

    const issuesDir = join(loaded.config.tracker.dir, "01-ui", "issues");
    mkdirSync(issuesDir, { recursive: true });
    const ticketFile = join(issuesDir, "01-history.md");
    writeFileSync(ticketFile, "# History\nAgent: codex\nTouches: src/app/history/**\nBlocked by: none\nStatus: open\n");

    const status = collectStatus(wt);
    assert.equal(status.stealth, true);
    assert.equal(status.efforts.length, 1);
    assert.equal(status.efforts[0].counts.ready, 1);
    const plan = buildWorkerPlan(ticketFile, { cwd: wt });
    assert.equal(plan.name, "01-ui-01");
    assert.equal(plan.verifyPort, 8801);

    const promoted = initRepo({ dir: wt, promote: true });
    assert.equal(promoted.promoted, true);
    assert.equal(existsSync(join(wt, ".orca-flow.json")), true);
    assert.equal(existsSync(join(wt, ".scratch", "01-ui", "issues", "01-history.md")), true);
    assert.equal(loadConfig(wt).stealth, false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("initRepo --with-ci scaffolds advisory/strict workflows, supports --promote --with-ci, and rejects --stealth --with-ci", () => {
  const base = mkdtempSync(join(tmpdir(), "oflow-with-ci-"));
  const gitExec = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  try {
    const repoAdv = join(base, "adv");
    mkdirSync(repoAdv, { recursive: true });
    const advRes = initRepo({ dir: repoAdv, preset: "custom", withCi: true });
    assert.equal(advRes.withCi, true);
    assert.equal(advRes.ciMode, "advisory");
    const advWf = readFileSync(join(repoAdv, ".github", "workflows", "orca-flow.yml"), "utf8");
    assert.match(advWf, /fetch-depth:\s*0/);
    assert.match(advWf, /edited/);
    assert.match(advWf, /review verify-ci --mode advisory/);

    const repoStrict = join(base, "strict");
    mkdirSync(repoStrict, { recursive: true });
    initRepo({ dir: repoStrict, preset: "custom", withCi: true, ciMode: "strict" });
    const strictWf = readFileSync(join(repoStrict, ".github", "workflows", "orca-flow.yml"), "utf8");
    assert.match(strictWf, /review verify-ci\b/);
    assert.doesNotMatch(strictWf, /--mode advisory/);

    const repoStealth = join(base, "stealth-ci");
    mkdirSync(repoStealth, { recursive: true });
    gitExec(repoStealth, "init", "-b", "main");
    gitExec(repoStealth, "config", "user.email", "test@example.com");
    gitExec(repoStealth, "config", "user.name", "Test");
    writeFileSync(join(repoStealth, "README.md"), "# Demo\n");
    gitExec(repoStealth, "add", ".");
    gitExec(repoStealth, "commit", "-m", "init");

    assert.throws(() => initRepo({ dir: repoStealth, stealth: true, withCi: true }), /Cannot combine --stealth and --with-ci/);
    initRepo({ dir: repoStealth, preset: "custom", stealth: true });
    assert.match(readFileSync(join(repoStealth, ".git", "orca-flow", "AGENTS.md"), "utf8"), /## Commits\n\n- Use Conventional Commits/);
    const promoted = initRepo({ dir: repoStealth, promote: true, withCi: true, ciMode: "strict" });
    assert.equal(promoted.withCi, true);
    assert.equal(existsSync(join(repoStealth, ".github", "workflows", "orca-flow.yml")), true);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("init --stealth migrates shared settings and scratch data after a dry run", () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-migration-"));
  try {
    execFileSync("git", ["init", "-q", repo]);
    initRepo({ dir: repo, agents: "codex", withCi: true });
    const sharedPath = join(repo, ".orca-flow.json");
    const localDir = join(repo, ".git", "orca-flow");
    const original = JSON.parse(readFileSync(sharedPath, "utf8"));
    original.tracker.dir = "custom-scratch";
    original.commands.fullCheck = "custom test";
    writeFileSync(sharedPath, JSON.stringify(original));
    mkdirSync(join(repo, "custom-scratch", "effort", "issues"), { recursive: true });
    const ticket = join("effort", "issues", "01-ticket.md");
    writeFileSync(join(repo, "custom-scratch", ticket), "# Ticket\n");
    writeFileSync(join(repo, "AGENTS.md"), "# Custom agent instructions\n");

    const preview = initRepo({ dir: repo, stealth: true, dryRun: true });
    assert.equal(preview.migrated, true);
    assert.equal(existsSync(localDir), false);
    assert.equal(existsSync(sharedPath), true);

    mkdirSync(localDir, { recursive: true });
    const localConfig = join(localDir, "config.json");
    writeFileSync(localConfig, "{}");
    assert.throws(() => initRepo({ dir: repo, stealth: true, force: true }), /would overwrite/);
    assert.equal(readFileSync(localConfig, "utf8"), "{}");
    assert.equal(existsSync(sharedPath), true);
    rmSync(localConfig);

    const result = initRepo({ dir: repo, stealth: true });
    assert.equal(result.migrated, true);
    assert.equal(existsSync(sharedPath), false);
    const backup = result.files.find(({ status }) => status === "backed up");
    assert.deepEqual(JSON.parse(readFileSync(join(repo, backup.path), "utf8")), original);
    const loaded = loadConfig(repo);
    assert.equal(loaded.stealth, true);
    assert.equal(loaded.config.commands.fullCheck, "custom test");
    assert.deepEqual(loaded.config.agents.allowedWorkers, ["codex"]);
    assert.equal(readFileSync(join(loaded.config.tracker.dir, ticket), "utf8"), "# Ticket\n");
    assert.equal(readFileSync(join(localDir, "AGENTS.md"), "utf8"), "# Custom agent instructions\n");
    assert.equal(existsSync(join(repo, "custom-scratch", ticket)), true);
    assert.equal(existsSync(join(repo, ".github", "workflows", "orca-flow.yml")), true);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("init --stealth --cleanup-shared backs up and removes shared files", () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-cleanup-"));
  try {
    execFileSync("git", ["init", "-q", repo]);
    initRepo({ dir: repo, agents: "claude", withCi: true });
    assert.throws(() => initRepo({ dir: repo, cleanupShared: true }), /requires --stealth/);

    const workflow = ".github/workflows/orca-flow.yml";
    const ticket = ".scratch/effort/issues/01-ticket.md";
    const unrelated = ".github/workflows/other.yml";
    mkdirSync(join(repo, ".scratch", "effort", "issues"), { recursive: true });
    writeFileSync(join(repo, ticket), "# Ticket\n");
    writeFileSync(join(repo, unrelated), "other");
    const paths = [
      ".orca-flow.json", "AGENTS.md", "CLAUDE.md", workflow, ticket,
      ".github/pull_request_template.md", "docs/agents/issue-tracker.md",
      ".scratch/NOW.md", ".scratch/inbox.md",
    ];
    const preview = initRepo({ dir: repo, stealth: true, cleanupShared: true, dryRun: true });
    assert.deepEqual(preview.files.filter(({ status }) => status === "removed").map(({ path }) => path).sort(), paths.sort());
    assert.equal(existsSync(join(repo, ".git", "orca-flow")), false);
    assert.ok(paths.every((path) => existsSync(join(repo, path))));

    const result = initRepo({ dir: repo, stealth: true, cleanupShared: true });
    const backedUpConfig = result.files.find(({ path, status }) => status === "backed up" && path.endsWith("/.orca-flow.json"));
    const backup = dirname(join(repo, backedUpConfig.path));
    assert.ok(paths.every((path) => existsSync(join(backup, path))));
    assert.equal(readlinkSync(join(backup, "CLAUDE.md")), "AGENTS.md");
    assert.ok(paths.every((path) => !existsSync(join(repo, path))));
    assert.equal(existsSync(join(repo, ".scratch")), false);
    assert.equal(readFileSync(join(repo, unrelated), "utf8"), "other");
    assert.equal(readFileSync(join(loadConfig(repo).config.tracker.dir, "effort", "issues", "01-ticket.md"), "utf8"), "# Ticket\n");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

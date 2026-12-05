import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { detectInstalledAgents, parseAgentList, runAgents } from "../src/agents.mjs";
import { initRepo } from "../src/init.mjs";
import { installKit } from "../src/install.mjs";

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

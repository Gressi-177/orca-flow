import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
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

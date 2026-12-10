import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import os from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { detectInstalledAgents } from "./agents.mjs";
import { KIT_ROOT, KIT_VERSION, loadConfig } from "./config.mjs";
import { gitCommonDir, gitRoot, resolveCommit } from "./git.mjs";
import { claudeGuardStatus } from "./guard.mjs";
import { discoverKitSkills } from "./install.mjs";
import { checkUpdateStatus, compareSemver } from "./upgrade.mjs";
import { hasOrcaCli } from "./worktree-runner.mjs";

function hashSkillDir(dir) {
  const hash = createHash("sha256");
  function walk(cur) {
    for (const entry of readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(cur, entry.name);
      hash.update(entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) hash.update(readFileSync(full));
    }
  }
  walk(dir);
  return hash.digest("hex");
}

function checkSkillsSync(home, allowedWorkers) {
  const kitSkills = discoverKitSkills(KIT_ROOT);
  const universalRoot = join(home, ".agents", "skills");
  let synced = 0;
  const linkTargets = [];
  if (allowedWorkers.includes("claude")) linkTargets.push({ id: "claude", dir: join(home, ".claude", "skills") });
  if (allowedWorkers.includes("antigravity")) linkTargets.push({ id: "antigravity", dir: join(home, ".gemini", "config", "skills") });

  const brokenTargets = new Set();
  for (const skill of kitSkills) {
    const destDir = join(universalRoot, skill.name);
    if (!existsSync(destDir) || hashSkillDir(destDir) !== skill.hash) continue;
    synced++;
    for (const target of linkTargets) {
      const linkPath = join(target.dir, skill.name);
      const st = lstatSync(linkPath, { throwIfNoEntry: false });
      const valid = Boolean(
        st &&
        existsSync(linkPath) &&
        (!st.isSymbolicLink() || resolve(dirname(linkPath), readlinkSync(linkPath)) === resolve(destDir)),
      );
      if (!valid) brokenTargets.add(target.id);
    }
  }

  if (synced < kitSkills.length) {
    return {
      id: "skills",
      status: "warn",
      detail: `${synced}/${kitSkills.length} skills synced; run "oflow install"`,
    };
  }
  if (brokenTargets.size > 0) {
    return {
      id: "skills",
      status: "warn",
      detail: `missing agent skill links for ${[...brokenTargets].join(", ")}; run "oflow install --agents ${allowedWorkers.join(",")}"`,
    };
  }
  return { id: "skills", status: "ok", detail: `${kitSkills.length}/${kitSkills.length} skills synced` };
}

function checkCiSeal(root) {
  const wfDir = join(root, ".github", "workflows");
  if (!existsSync(wfDir)) {
    return { id: "ci-seal", status: "ok", detail: 'local patch-id active (optional GitHub CI: run "oflow init --with-ci")' };
  }
  const files = readdirSync(wfDir).filter((f) => /\.ya?ml$/i.test(f)).sort();
  for (const file of files) {
    const content = readFileSync(join(wfDir, file), "utf8");
    if (!/\bverify-ci\b/.test(content)) continue;
    if (!/fetch-depth:\s*0\b/.test(content)) {
      return { id: "ci-seal", status: "warn", detail: `${file} runs verify-ci without fetch-depth: 0 (merge-base requires git history)` };
    }
    const isAdvisory = /verify-ci[^\n]*--mode(?:=|\s+)advisory\b/.test(content);
    return { id: "ci-seal", status: "ok", detail: `GitHub CI seal active (${file}, ${isAdvisory ? "advisory" : "strict"})` };
  }
  return { id: "ci-seal", status: "ok", detail: 'local patch-id active (optional GitHub CI: run "oflow init --with-ci")' };
}

/**
 * Read-only health check across Node runtime, git repo, skill sync, and active agents.
 */
export function diagnoseEnvironment({
  cwd = process.cwd(),
  home = os.homedir(),
  pathEnv = process.env.PATH ?? "",
  runCustomDoctor = true,
  latestVersion = null,
} = {}) {
  const checks = [];
  const [major, minor] = process.versions.node.split(".").map(Number);
  const nodeOk = major > 20 || (major === 20 && minor >= 12);
  checks.push(
    nodeOk
      ? { id: "node", status: "ok", detail: `Node v${process.versions.node} (>= 20.12)` }
      : { id: "node", status: "fail", detail: `Node v${process.versions.node} (< 20.12 required)` },
  );

  if (latestVersion) {
    checks.push(
      compareSemver(latestVersion, KIT_VERSION) > 0
        ? { id: "version", status: "warn", detail: `update available: v${KIT_VERSION} -> v${latestVersion} (run "oflow upgrade")` }
        : { id: "version", status: "ok", detail: `v${KIT_VERSION} (up to date)` },
    );
  }

  const root = gitRoot(cwd);
  checks.push(
    root
      ? { id: "git", status: "ok", detail: `repo ${root}` }
      : { id: "git", status: "warn", detail: "not inside a git repository" },
  );

  const { config, stealth } = loadConfig(cwd);
  const allowed = config.agents.allowedWorkers;
  checks.push(checkSkillsSync(home, allowed));

  const installed = detectInstalledAgents({ home, pathEnv });
  const missingAgents = allowed.filter((id) => !installed.includes(id));
  checks.push(
    missingAgents.length === 0
      ? { id: "agents", status: "ok", detail: `active: ${allowed.join(", ")}` }
      : { id: "agents", status: "warn", detail: `missing CLI/config on host for: ${missingAgents.join(", ")}` },
  );

  if (root) {
    let hasHead = false;
    try {
      resolveCommit(root, "HEAD");
      hasHead = true;
    } catch {
      hasHead = false;
    }
    if (hasHead) {
      try {
        resolveCommit(root, config.baseBranch);
        checks.push({ id: "base-branch", status: "ok", detail: `baseBranch=${config.baseBranch}` });
      } catch {
        checks.push({ id: "base-branch", status: "fail", detail: `baseBranch "${config.baseBranch}" not found` });
      }
    } else {
      checks.push({ id: "base-branch", status: "warn", detail: "repository has no commits yet" });
    }

    const agentsMd = stealth ? join(gitCommonDir(root), "orca-flow", "AGENTS.md") : join(root, "AGENTS.md");
    if (!existsSync(agentsMd)) {
      checks.push({ id: "agents-md", status: "warn", detail: 'AGENTS.md not found; run "oflow init"' });
    } else {
      const lines = readFileSync(agentsMd, "utf8").trimEnd().split(/\r?\n/).length;
      checks.push(
        lines <= 60
          ? { id: "agents-md", status: "ok", detail: `AGENTS.md (${lines} lines <= 60${stealth ? ", stealth" : ""})` }
          : { id: "agents-md", status: "warn", detail: `AGENTS.md has ${lines} lines (> 60 limit)` },
      );
      if (allowed.includes("claude")) {
        if (!stealth) {
          checks.push(
            existsSync(join(root, "CLAUDE.md"))
              ? { id: "claude-md", status: "ok", detail: "CLAUDE.md present" }
              : { id: "claude-md", status: "warn", detail: "missing CLAUDE.md symlink" },
          );
        }
        const projGuard = claudeGuardStatus({ cwd: root, home, global: false });
        const globGuard = claudeGuardStatus({ cwd: root, home, global: true });
        const guardActive = projGuard.installed || globGuard.installed;
        checks.push({
          id: "claude-guard",
          status: "ok",
          detail: guardActive
            ? `PreToolUse guard active (${projGuard.installed ? "project" : "global"})`
            : 'optional PreToolUse guard off (run "oflow guard install")',
        });
      }
      if (!stealth) checks.push(checkCiSeal(root));
    }

    if (runCustomDoctor && hasOrcaCli(pathEnv) && process.env.OFLOW_IN_DOCTOR !== "1" && config.commands?.bootstrap && config.commands.bootstrap !== "true") {
      try {
        const rawRepos = execFileSync("orca", ["repo", "list", "--json"], { cwd: root, encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "pipe"] });
        const hit = JSON.parse(rawRepos)?.result?.repos?.find((r) => r.displayName === config.project || `name:${r.displayName}` === config.orcaRepo);
        if (hit) {
          const setup = hit.hookSettings?.scripts?.setup?.trim();
          checks.push(
            setup
              ? { id: "orca-setup", status: "ok", detail: `Orca setup script="${setup}"` }
              : { id: "orca-setup", status: "warn", detail: `Orca repo setup script empty; set "${config.commands.bootstrap}" in Orca Repo Settings` },
          );
        }
      } catch {
        // Orca app not running or unreachable; skip non-critical Orca setup check.
      }
    }

    const custom = config.commands?.doctor?.trim();
    if (runCustomDoctor && custom && custom !== "true" && process.env.OFLOW_IN_DOCTOR !== "1") {
      try {
        execFileSync("sh", ["-c", custom], {
          cwd: root,
          env: { ...process.env, OFLOW_IN_DOCTOR: "1" },
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        });
        checks.push({ id: "custom-doctor", status: "ok", detail: `custom doctor passed (${custom})` });
      } catch (err) {
        const msg = String(err.stderr || err.message).trim().split("\n")[0];
        checks.push({ id: "custom-doctor", status: "fail", detail: `custom doctor failed (${custom}): ${msg}` });
      }
    }
  }

  const errors = checks.filter((c) => c.status === "fail");
  const warnings = checks.filter((c) => c.status === "warn");
  return { version: KIT_VERSION, ok: errors.length === 0, warnings, errors, checks };
}

export async function runDoctor(argv = [], { cwd = process.cwd(), home = os.homedir(), fetchFn = globalThis.fetch } = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      json: { type: "boolean", default: false },
      strict: { type: "boolean", default: false },
      offline: { type: "boolean", default: false },
      home: { type: "string" },
      "no-custom": { type: "boolean", default: false },
    },
  });
  const resolvedHome = values.home ? resolve(values.home) : home;
  const skipUpdateCheck = values.offline || process.env.OFLOW_NO_UPDATE_CHECK === "1" || (Boolean(process.env.NODE_TEST_CONTEXT) && fetchFn === globalThis.fetch);
  const up = skipUpdateCheck ? null : await checkUpdateStatus({ home: resolvedHome, timeoutMs: 1500, fetchFn });
  const res = diagnoseEnvironment({
    cwd,
    home: resolvedHome,
    runCustomDoctor: !values["no-custom"],
    latestVersion: up?.latest ?? null,
  });
  if (values.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`orca-flow doctor v${res.version}`);
    for (const c of res.checks) {
      const tag = c.status === "ok" ? "[OK]" : c.status === "warn" ? "[WARN]" : "[FAIL]";
      console.log(`  ${tag.padEnd(6)} ${c.id.padEnd(14)} ${c.detail}`);
    }
    console.log(`Summary: ${res.errors.length} error(s), ${res.warnings.length} warning(s)`);
  }
  return !res.ok || (values.strict && res.warnings.length > 0) ? 1 : 0;
}

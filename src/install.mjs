import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import os from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseAgentList } from "./agents.mjs";
import { KIT_ROOT, parseFrontmatter } from "./config.mjs";
import { writeAtomic } from "./lock.mjs";

function hashDir(dir) {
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

export function discoverKitSkills(kitRoot = KIT_ROOT) {
  const skillsDir = join(kitRoot, "skills");
  const skills = [];
  for (const entry of readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const dir = join(skillsDir, entry.name);
    const mdPath = join(dir, "SKILL.md");
    if (!existsSync(mdPath)) continue;
    const fm = parseFrontmatter(readFileSync(mdPath, "utf8"));
    skills.push({
      name: fm.name || entry.name,
      dir,
      hash: hashDir(dir),
      modelInvoked: fm["disable-model-invocation"] !== true,
    });
  }
  return skills;
}

function readManifest(manifestPath) {
  if (!existsSync(manifestPath)) return { version: 1, skills: {} };
  try {
    return JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    return { version: 1, skills: {} };
  }
}

function ensureAgentLink(sourceDir, linkPath, { force, dryRun, backupRoot }) {
  const stat = lstatSync(linkPath, { throwIfNoEntry: false });
  if (stat) {
    if (stat.isSymbolicLink()) {
      const dest = resolve(dirname(linkPath), readlinkSync(linkPath));
      if (dest === resolve(sourceDir)) return "up-to-date";
      if (!force) return "blocked";
      if (!dryRun) unlinkSync(linkPath);
    } else {
      if (!force) return "blocked";
      if (!dryRun) {
        mkdirSync(backupRoot, { recursive: true });
        renameSync(linkPath, join(backupRoot, `${Date.now()}-${linkPath.split("/").slice(-2).join("_")}`));
      }
    }
  }
  if (!dryRun) {
    mkdirSync(dirname(linkPath), { recursive: true });
    symlinkSync(sourceDir, linkPath, "dir");
  }
  return stat ? "replaced" : "linked";
}

export function installKit({ home = os.homedir(), kitRoot = KIT_ROOT, dryRun = false, force = false, skipOrca = false, agents = "all", prune = false } = {}) {
  const selectedAgents = parseAgentList(agents, { home });
  const universalRoot = join(home, ".agents", "skills");
  const backupRoot = join(home, ".agents", ".orca-flow-backup");
  const manifestPath = join(universalRoot, ".orca-flow-manifest.json");
  const agentTargets = [
    { id: "claude", enabled: selectedAgents.includes("claude"), dir: join(home, ".claude", "skills") },
    { id: "gemini", enabled: selectedAgents.includes("antigravity"), dir: join(home, ".gemini", "config", "skills") },
  ];

  const manifest = readManifest(manifestPath);
  const skills = discoverKitSkills(kitRoot);
  const report = [];

  for (const skill of skills) {
    const destDir = join(universalRoot, skill.name);
    const stat = lstatSync(destDir, { throwIfNoEntry: false });
    const known = manifest.skills?.[skill.name]?.hash;
    let universalStatus = "install";

    if (stat) {
      if (stat.isSymbolicLink()) {
        universalStatus = force ? "backup+install" : "blocked";
      } else {
        const curHash = hashDir(destDir);
        if (curHash === skill.hash && known === skill.hash) universalStatus = "up-to-date";
        else if (known && curHash === known) universalStatus = "update";
        else universalStatus = force ? "backup+install" : "blocked";
      }
    }

    if (!dryRun && (universalStatus === "install" || universalStatus === "update" || universalStatus === "backup+install")) {
      mkdirSync(universalRoot, { recursive: true });
      if (universalStatus === "backup+install" && stat) {
        mkdirSync(backupRoot, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        renameSync(destDir, join(backupRoot, `${skill.name}-${stamp}`));
      }
      const tmp = `${destDir}.tmp-${process.pid}`;
      rmSync(tmp, { recursive: true, force: true });
      cpSync(skill.dir, tmp, { recursive: true });
      rmSync(destDir, { recursive: true, force: true });
      renameSync(tmp, destDir);
      manifest.skills[skill.name] = { hash: skill.hash, installedAt: new Date().toISOString() };
    }

    const links = {};
    for (const target of agentTargets) {
      const linkPath = join(target.dir, skill.name);
      if (!target.enabled) {
        if (prune) {
          const linkStat = lstatSync(linkPath, { throwIfNoEntry: false });
          if (linkStat?.isSymbolicLink() && resolve(dirname(linkPath), readlinkSync(linkPath)) === resolve(destDir)) {
            if (!dryRun) unlinkSync(linkPath);
            links[target.id] = "pruned";
            continue;
          }
        }
        links[target.id] = "disabled";
        continue;
      }
      links[target.id] = universalStatus === "blocked"
        ? "skipped"
        : ensureAgentLink(destDir, linkPath, { force, dryRun, backupRoot });
    }
    report.push({ name: skill.name, universal: universalStatus, links });
  }

  if (!dryRun) {
    manifest.agents = selectedAgents;
    writeAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  let orcaNote = "skipped";
  if (!skipOrca && !dryRun && home === os.homedir()) {
    try {
      execFileSync("orca", ["skills", "install", "--skill", "orca-cli", "--skill", "orchestration", "--skill", "orca-emulator", "--agent", selectedAgents.join(",")], { stdio: "pipe" });
      orcaNote = "synced";
    } catch {
      orcaNote = "orca CLI unavailable or skipped";
    }
  }
  return { dryRun, home, agents: selectedAgents, skills: report, orcaNote };
}

export async function runInstall(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      "dry-run": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      "skip-orca": { type: "boolean", default: false },
      prune: { type: "boolean", default: false },
      agents: { type: "string", default: "all" },
      home: { type: "string" },
      json: { type: "boolean", default: false },
    },
  });
  const res = installKit({
    home: values.home ? resolve(values.home) : os.homedir(),
    dryRun: values["dry-run"],
    force: values.force,
    skipOrca: values["skip-orca"],
    agents: values.agents,
    prune: values.prune,
  });
  if (values.json) {
    console.log(JSON.stringify(res, null, 2));
    return 0;
  }
  const mode = res.dryRun ? " (dry-run)" : "";
  console.log(`oflow install${mode} (agents=${res.agents.join(",")}) -> ${res.home}`);
  for (const row of res.skills) {
    console.log(`  ${row.name.padEnd(18)} universal=${row.universal.padEnd(14)} claude=${row.links.claude.padEnd(10)} gemini=${row.links.gemini}`);
  }
  return 0;
}

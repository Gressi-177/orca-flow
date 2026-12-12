import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { loadConfig } from "./config.mjs";
import { gitCommonDir } from "./git.mjs";
import { writeAtomic } from "./lock.mjs";

function scratchFiles(dir, prefix, directories) {
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return [];
  if (!stat.isDirectory()) throw new Error(`Expected a scratch directory at ${dir}.`);
  const files = readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const source = join(dir, entry.name);
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) return scratchFiles(source, path, directories);
    if (!entry.isFile()) throw new Error(`Cannot migrate non-regular scratch file ${source}.`);
    return [{ path, content: readFileSync(source) }];
  });
  directories.push(dir);
  return files;
}

function needsWrite(orcaDir, { path, content }) {
  const destination = join(orcaDir, path);
  const stat = lstatSync(destination, { throwIfNoEntry: false });
  if (!stat) return true;
  if (stat.isFile() && readFileSync(destination).equals(Buffer.from(content))) return false;
  throw new Error(`Stealth migration would overwrite ${destination}. Move the conflicting data aside and retry.`);
}

export function migrateSharedConfig(root, options) {
  const { dryRun } = options;
  const orcaDir = join(gitCommonDir(root), "orca-flow");
  if (dryRun) return migrate(root, orcaDir, options);

  mkdirSync(orcaDir, { recursive: true });
  const lockDir = join(orcaDir, "stealth-migration.lock");
  try {
    mkdirSync(lockDir);
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
    throw new Error(`Stealth migration is already locked at ${lockDir}.`);
  }

  try {
    return migrate(root, orcaDir, options);
  } finally {
    rmdirSync(lockDir);
  }
}

const SHARED_FILES = [
  ".github/pull_request_template.md",
  ".github/workflows/orca-flow.yml",
  "docs/agents/issue-tracker.md",
  "CLAUDE.md",
  "AGENTS.md",
];

function sharedFile(root, path) {
  for (let parent = dirname(path); parent !== "."; parent = dirname(parent)) {
    if (!lstatSync(join(root, parent), { throwIfNoEntry: false })?.isDirectory()) return null;
  }
  const source = join(root, path);
  const stat = lstatSync(source, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) {
    const link = readlinkSync(source);
    if (path !== "CLAUDE.md" || link === "AGENTS.md") return { path, link };
  }
  if (stat?.isFile() && path !== "CLAUDE.md") return { path, content: readFileSync(source) };
  return null;
}

function backupAndRemove(root, orcaDir, removals) {
  const backup = mkdtempSync(join(orcaDir, "shared-backup-"));
  for (const { path, content, link } of removals) {
    const destination = join(backup, path);
    if (link === undefined) {
      writeAtomic(destination, content);
    } else {
      mkdirSync(dirname(destination), { recursive: true });
      symlinkSync(link, destination);
    }
  }
  for (const { path, content, link } of removals) {
    const current = sharedFile(root, path);
    if (!current || current.link !== link || (content && !current.content?.equals(content))) {
      throw new Error(`Shared file changed during migration: ${path}. Backup: ${backup}`);
    }
  }
  for (const { path } of removals) unlinkSync(join(root, path));
  return backup;
}

function migrate(root, orcaDir, { dryRun, cleanupShared, buildAgentsMd }) {
  const sharedPath = join(root, ".orca-flow.json");
  if (!lstatSync(sharedPath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error("Expected a regular shared .orca-flow.json file.");
  }
  const original = readFileSync(sharedPath);
  const raw = JSON.parse(original);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Expected a JSON object in .orca-flow.json.");
  }

  const { config } = loadConfig(root);
  const tracker = config.tracker.type;
  const scratchDir = join(orcaDir, "scratch");
  const localConfig = tracker === "scratch" ? { ...raw, tracker: { ...config.tracker, dir: scratchDir } } : raw;
  const agentsPath = join(root, "AGENTS.md");
  const localAgents = join(orcaDir, "AGENTS.md");
  const agentsSource = lstatSync(agentsPath, { throwIfNoEntry: false }) ? agentsPath : localAgents;
  const agents = lstatSync(agentsSource, { throwIfNoEntry: false })?.isFile() || agentsSource === agentsPath
    ? readFileSync(agentsSource)
    : buildAgentsMd({ ...config, tracker: localConfig.tracker ?? config.tracker });
  const sourceScratch = resolve(root, config.tracker.dir ?? ".scratch");
  const scratchDirectories = [];
  const scratch = tracker === "scratch" ? scratchFiles(sourceScratch, "scratch", scratchDirectories) : [];
  const cleanScratch = cleanupShared && tracker === "scratch" && sourceScratch === join(root, ".scratch");
  const removals = [{ path: ".orca-flow.json", content: original }];
  if (cleanupShared) {
    const shared = SHARED_FILES.map((path) => sharedFile(root, path)).filter(Boolean);
    const scratchRemovals = cleanScratch
      ? scratch.map(({ path, content }) => ({ path: join(".scratch", relative("scratch", path)), content }))
      : [];
    removals.unshift(...scratchRemovals, ...shared);
  }
  const items = [
    { path: "AGENTS.md", content: agents },
    ...scratch,
    { path: "config.json", content: `${JSON.stringify(localConfig, null, 2)}\n` },
  ];

  const writes = items.map((item) => needsWrite(orcaDir, item));
  const files = items.map(({ path }, index) => ({
    path: relative(root, join(orcaDir, path)),
    status: writes[index] ? "created" : "kept",
  }));
  if (!dryRun) {
    for (const [index, item] of items.entries()) {
      if (writes[index]) writeAtomic(join(orcaDir, item.path), item.content);
    }
    const backup = backupAndRemove(root, orcaDir, removals);
    files.push(...removals.map(({ path }) => ({ path: relative(root, join(backup, path)), status: "backed up" })));
    if (cleanScratch) {
      for (const dir of scratchDirectories) {
        try {
          rmdirSync(dir);
        } catch (err) {
          if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(err.code)) throw err;
        }
      }
    }
  }
  files.push(...removals.map(({ path }) => ({ path, status: "removed" })));
  return {
    root, preset: config.gate.preset, tracker, agents: config.agents.allowedWorkers,
    defaultLead: config.agents.defaultLead, stealth: true, migrated: true, dryRun, files,
  };
}

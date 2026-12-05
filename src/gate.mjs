import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { changedFiles, git, gitCommonDir, matchesAnyGlob } from "./git.mjs";
import { writeAtomic } from "./lock.mjs";

const CODE_EXT_RE = /\.(?:[cm]?[jt]sx?|py|go|rs|vue|svelte)$/i;
const TEST_FILE_RE = /(?:^|\/)(?:test[/_][^/]*|[^/]*\.(?:test|spec)\.[^.]+|[^/]*_test\.go)$/i;
const UI_FILE_RE = /\.(?:tsx|jsx|vue|svelte)$/i;

export function countCodeLines(filePath) {
  const text = readFileSync(filePath, "utf8");
  let count = 0;
  let inBlock = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (inBlock) {
      if (line.includes("*/")) inBlock = false;
      continue;
    }
    if (line.startsWith("/*")) {
      if (!line.includes("*/")) inBlock = true;
      continue;
    }
    if (line.startsWith("//") || line.startsWith("#") || line.startsWith("*")) continue;
    count++;
  }
  return count;
}

function findOversizedFiles(root, gateConfig) {
  const raw = git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { allowFail: true }) ?? "";
  const files = [...new Set(raw.split("\0").filter((f) => f && CODE_EXT_RE.test(f) && existsSync(join(root, f))))].sort();
  const entries = [];

  for (const rel of files) {
    const budget = TEST_FILE_RE.test(rel)
      ? gateConfig.lineLimits.test
      : UI_FILE_RE.test(rel)
        ? gateConfig.lineLimits.ui
        : gateConfig.lineLimits.code;
    const count = countCodeLines(join(root, rel));
    if (count > budget) entries.push({ rel, count, budget });
  }
  return entries;
}

export function runRatchet(root, gateConfig, { autoShrink = false } = {}) {
  const baselinePath = join(root, gateConfig.baselineFile || ".orca-flow-ratchet.txt");
  const baseline = existsSync(baselinePath)
    ? new Set(readFileSync(baselinePath, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean))
    : new Set();

  const entries = findOversizedFiles(root, gateConfig);
  const oversized = new Set(entries.map((e) => e.rel));
  const errors = [];

  for (const { rel, count, budget } of entries) {
    if (!baseline.has(rel)) {
      errors.push(`${rel}: ${count} code lines (limit: ${budget})`);
    }
  }

  const stale = [...baseline].filter((entry) => !oversized.has(entry));
  let shrunkCount = 0;
  if (stale.length > 0) {
    if (autoShrink) {
      const kept = [...baseline].filter((entry) => oversized.has(entry)).sort();
      if (kept.length > 0) writeAtomic(baselinePath, `${kept.join("\n")}\n`);
      else rmSync(baselinePath, { force: true });
      shrunkCount = stale.length;
    } else {
      for (const entry of stale) {
        errors.push(`${entry}: no longer over limit or missing; remove from ${gateConfig.baselineFile}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, oversizedCount: oversized.size, shrunkCount };
}

/**
 * Write or remove the ratchet baseline file to match current oversized legacy files.
 */
export function updateRatchetBaseline(root, gateConfig) {
  const baselinePath = join(root, gateConfig.baselineFile || ".orca-flow-ratchet.txt");
  const files = findOversizedFiles(root, gateConfig).map((e) => e.rel);
  if (files.length > 0) writeAtomic(baselinePath, `${files.join("\n")}\n`);
  else if (existsSync(baselinePath)) rmSync(baselinePath, { force: true });
  return { baselinePath, count: files.length, files };
}

function buildSteps(root, checkedFiles, preset) {
  const steps = [];
  const jsFiles = checkedFiles.filter((f) => /\.(?:[cm]?js)$/i.test(f) && existsSync(join(root, f)));
  const tsFiles = checkedFiles.filter((f) => /\.(?:[cm]?ts|[jt]sx)$/i.test(f) && existsSync(join(root, f)));
  const pyFiles = checkedFiles.filter((f) => /\.py$/i.test(f) && existsSync(join(root, f)));

  if (preset === "node-ts") {
    const lintTargets = [...tsFiles, ...jsFiles];
    if (existsSync(join(root, "node_modules/.bin/oxlint")) && lintTargets.length) {
      steps.push({ name: "oxlint", cmd: "npx", args: ["oxlint", "--deny-warnings", ...lintTargets] });
    } else if (jsFiles.length) {
      for (const f of jsFiles) steps.push({ name: `syntax ${f}`, cmd: "node", args: ["--check", f] });
    }
    if (existsSync(join(root, "tsconfig.json")) && existsSync(join(root, "node_modules/.bin/tsc"))) {
      steps.push({ name: "typecheck", cmd: "npx", args: ["tsc", "--noEmit"] });
    }
  } else if (preset === "python" && pyFiles.length) {
    steps.push({ name: "py compile", cmd: "python3", args: ["-m", "py_compile", ...pyFiles] });
  } else if (preset === "go" && checkedFiles.some((f) => f.endsWith(".go"))) {
    steps.push({ name: "go vet", cmd: "go", args: ["vet", "./..."] });
  } else if (preset === "rust" && checkedFiles.some((f) => f.endsWith(".rs"))) {
    steps.push({ name: "cargo check", cmd: "cargo", args: ["check"] });
  } else if (jsFiles.length) {
    for (const f of jsFiles) steps.push({ name: `syntax ${f}`, cmd: "node", args: ["--check", f] });
  }
  return steps;
}

function runStep(root, step) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(step.cmd, step.args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    const tail = [];
    const pushLine = (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (!line) continue;
        tail.push(line);
        if (tail.length > 40) tail.shift();
      }
    };
    child.stdout.on("data", pushLine);
    child.stderr.on("data", pushLine);
    child.on("error", (err) => pushLine(err.message));
    child.on("close", (code) => {
      const sec = Math.round((Date.now() - start) / 1000);
      if (code === 0) console.log(`pass ${step.name} (${sec}s)`);
      else console.error(`fail ${step.name} (${code}, ${sec}s)\n${tail.join("\n")}`);
      resolve(code === 0);
    });
  });
}

function fingerprint(root, base, head, files, steps) {
  const hash = createHash("sha256").update(JSON.stringify([base, head, steps]));
  for (const rel of files) {
    const full = join(root, rel);
    const st = lstatSync(full, { throwIfNoEntry: false });
    hash.update(JSON.stringify([rel, st?.mode ?? null]));
    if (st?.isFile()) hash.update(readFileSync(full));
    else if (st?.isSymbolicLink()) hash.update(readlinkSync(full));
  }
  return hash.digest("hex");
}

export async function runGate(argv = [], { cwd = process.cwd() } = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      base: { type: "string" },
      force: { type: "boolean", default: false },
      "update-baseline": { type: "boolean", default: false },
      "auto-shrink": { type: "boolean", default: false },
    },
  });
  const { root, config } = loadConfig(cwd);
  if (values["update-baseline"]) {
    const res = updateRatchetBaseline(root, config.gate);
    console.log(`ratchet baseline updated (${res.count} oversized)`);
    return 0;
  }
  const base = values.base || config.baseBranch;
  const head = git(root, ["rev-parse", "HEAD"], { allowFail: true })?.trim() || "UNBORN";
  const allChanged = head === "UNBORN" || values.force
    ? (git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { allowFail: true }) ?? "").split("\0").filter(Boolean)
    : changedFiles(root, base);

  const checked = allChanged.filter((f) => !matchesAnyGlob(f, config.gate.ignorePaths));
  if (!checked.length) {
    console.log("pass (no code changes)");
    return 0;
  }

  const steps = buildSteps(root, checked, config.gate.preset);
  const cacheDir = join(gitCommonDir(root), "orca-flow", "gate-cache");
  const key = fingerprint(root, base, head, allChanged, steps);
  const cacheEntry = join(cacheDir, key);

  if (!values.force && existsSync(cacheEntry)) {
    console.log("pass (cached)");
    return 0;
  }

  const ratchet = runRatchet(root, config.gate, { autoShrink: values["auto-shrink"] });
  if (!ratchet.ok) {
    console.error(`fail ratchet\n${ratchet.errors.join("\n")}`);
    return 1;
  }
  if (ratchet.shrunkCount > 0) {
    console.log(`ratchet auto-shrunk (${ratchet.shrunkCount} file(s) below limit)`);
  }
  console.log(`pass ratchet (${ratchet.oversizedCount} baseline)`);

  const results = await Promise.all(steps.map((s) => runStep(root, s)));
  if (results.includes(false)) return 1;

  for (const cmd of config.gate.commands ?? []) {
    try {
      execFileSync("sh", ["-c", cmd], { cwd: root, stdio: "inherit" });
    } catch {
      return 1;
    }
  }

  writeAtomic(cacheEntry, `${new Date().toISOString()}\n`);
  return 0;
}

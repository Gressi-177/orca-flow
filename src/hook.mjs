import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { KIT_ROOT, loadConfig } from "./config.mjs";
import { runGate } from "./gate.mjs";
import { git, gitRoot, mergeBase, resolveCommit, scanSecrets } from "./git.mjs";
import { writeAtomic } from "./lock.mjs";

const MARKER = "# orca-flow-managed-hook v1";
const HOOK_NAME = "pre-push";

function resolveHooksDir(cwd) {
  const root = gitRoot(cwd);
  if (!root) throw new Error("Not inside a git repository.");
  const rel = git(root, ["rev-parse", "--git-path", "hooks"]).trim();
  return { root, hooksDir: resolve(root, rel) };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

/**
 * Inspect whether the orca-flow pre-push hook is installed and whether a prior hook is chained.
 */
export function hookStatus(cwd = process.cwd()) {
  const { root, hooksDir } = resolveHooksDir(cwd);
  const hookPath = join(hooksDir, HOOK_NAME);
  const prevPath = join(hooksDir, `${HOOK_NAME}.orca-flow-prev`);
  const exists = existsSync(hookPath);
  const managed = exists ? readFileSync(hookPath, "utf8").includes(MARKER) : false;
  return {
    root,
    hooksDir,
    hookPath,
    installed: managed,
    foreignHook: exists && !managed,
    chainedPrev: existsSync(prevPath),
  };
}

/**
 * Install a non-destructive pre-push hook, preserving and chaining any existing user hook.
 */
export function installHook({ cwd = process.cwd(), kitRoot = KIT_ROOT } = {}) {
  const { root, hooksDir } = resolveHooksDir(cwd);
  const hookPath = join(hooksDir, HOOK_NAME);
  const prevPath = join(hooksDir, `${HOOK_NAME}.orca-flow-prev`);
  mkdirSync(hooksDir, { recursive: true });

  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, "utf8");
    if (!existing.includes(MARKER) && !existsSync(prevPath)) {
      renameSync(hookPath, prevPath);
    }
  }

  const fallbackBin = resolve(kitRoot, "bin", "oflow.mjs");
  const script = [
    "#!/bin/sh",
    MARKER,
    'if [ "${OFLOW_SKIP_HOOK:-0}" = "1" ]; then',
    '  echo "[orca-flow] pre-push bypassed via OFLOW_SKIP_HOOK=1"',
    "  exit 0",
    "fi",
    'HOOK_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)',
    'if [ -x "$HOOK_DIR/pre-push.orca-flow-prev" ]; then',
    '  "$HOOK_DIR/pre-push.orca-flow-prev" "$@"',
    "  status=$?",
    '  if [ "$status" -ne 0 ]; then',
    '    exit "$status"',
    "  fi",
    "fi",
    `if command -v oflow >/dev/null 2>&1; then`,
    `  oflow hook run pre-push`,
    `elif [ -x "./node_modules/.bin/oflow" ]; then`,
    `  ./node_modules/.bin/oflow hook run pre-push`,
    `elif [ -f ${shellQuote(fallbackBin)} ]; then`,
    `  ${shellQuote(process.execPath)} ${shellQuote(fallbackBin)} hook run pre-push`,
    `elif [ "\${OFLOW_STRICT_HOOK:-0}" = "1" ]; then`,
    `  echo "[orca-flow] oflow CLI not found; install globally or bypass with OFLOW_SKIP_HOOK=1" >&2`,
    `  exit 1`,
    `else`,
    `  echo "[orca-flow] oflow CLI not found; skipping pre-push check"`,
    `  exit 0`,
    `fi`,
    "",
  ].join("\n");

  writeAtomic(hookPath, script);
  chmodSync(hookPath, 0o755);
  return { root, hookPath, chainedPrev: existsSync(prevPath), status: "installed" };
}

/**
 * Uninstall the orca-flow pre-push hook and restore any chained user hook.
 */
export function uninstallHook({ cwd = process.cwd() } = {}) {
  const { root, hooksDir } = resolveHooksDir(cwd);
  const hookPath = join(hooksDir, HOOK_NAME);
  const prevPath = join(hooksDir, `${HOOK_NAME}.orca-flow-prev`);
  if (!existsSync(hookPath)) {
    return { root, hookPath, status: "not-installed" };
  }
  const text = readFileSync(hookPath, "utf8");
  if (!text.includes(MARKER)) {
    return { root, hookPath, status: "kept-foreign" };
  }
  rmSync(hookPath, { force: true });
  if (existsSync(prevPath)) {
    renameSync(prevPath, hookPath);
    return { root, hookPath, status: "restored-previous" };
  }
  return { root, hookPath, status: "removed" };
}

/**
 * Execute pre-push checks: oflow gate plus secret scanning on the outgoing diff.
 */
export async function runPrePushHook({ cwd = process.cwd() } = {}) {
  if (process.env.OFLOW_SKIP_HOOK === "1") {
    console.log("[orca-flow] pre-push bypassed via OFLOW_SKIP_HOOK=1");
    return 0;
  }
  const gateCode = await runGate([], { cwd });
  if (gateCode !== 0) return gateCode;

  const { root, config } = loadConfig(cwd);
  try {
    const headSha = resolveCommit(root, "HEAD");
    const mb = mergeBase(root, config.baseBranch, headSha);
    if (mb !== headSha) {
      const diff = git(root, ["-c", "core.pager=cat", "diff", "--no-color", "--no-ext-diff", "--no-textconv", `${mb}...${headSha}`]);
      const secrets = scanSecrets(diff);
      if (secrets.length > 0) {
        console.error(`fail secret-scan: Refusing push (${secrets.join(", ")})`);
        return 4;
      }
    }
  } catch {
    // Unborn or unreachable baseBranch already handled safely during gate.
  }
  return 0;
}

export async function runHook(argv = [], { cwd = process.cwd() } = {}) {
  const [sub = "status", ...rest] = argv;
  if (sub === "install") {
    const res = installHook({ cwd });
    console.log(`hook=${res.status} path=${res.hookPath} chainedPrev=${res.chainedPrev}`);
    return 0;
  }
  if (sub === "uninstall") {
    const res = uninstallHook({ cwd });
    console.log(`hook=${res.status} path=${res.hookPath}`);
    return 0;
  }
  if (sub === "run") {
    const [target = HOOK_NAME] = rest;
    if (target !== HOOK_NAME) {
      throw new Error(`Unsupported hook "${target}". Only "${HOOK_NAME}" is supported.`);
    }
    return runPrePushHook({ cwd });
  }
  if (sub === "status") {
    const { values } = parseArgs({ args: rest, options: { json: { type: "boolean", default: false } } });
    const st = hookStatus(cwd);
    if (values.json) console.log(JSON.stringify(st, null, 2));
    else console.log(`pre-push: ${st.installed ? "installed" : st.foreignHook ? "foreign-hook" : "not-installed"} (chainedPrev=${st.chainedPrev}) -> ${st.hookPath}`);
    return 0;
  }
  throw new Error(`Unknown hook action "${sub}". Use status, install, uninstall, or run.`);
}

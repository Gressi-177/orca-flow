import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import os from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { KIT_ROOT } from "./config.mjs";
import { gitRoot } from "./git.mjs";
import { writeAtomic } from "./lock.mjs";

const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const SAFE_ENV_RE = /^\.env\.(?:example|sample|template|test\.example)$/i;
const SENSITIVE_KEY_RE = /\.(?:pem|key|p12|pfx)$|^(?:id_rsa|id_ed25519|id_dsa)$/i;
const GUARD_MATCHER = "Write|Edit|MultiEdit|NotebookEdit|Bash";

function canonicalPath(target) {
  let cur = resolve(target);
  const tail = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    tail.unshift(basename(cur));
    cur = parent;
  }
  const realBase = existsSync(cur) ? realpathSync(cur) : cur;
  return join(realBase, ...tail);
}

function existingDir(dirPath) {
  let cur = resolve(dirPath);
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return existsSync(cur) ? cur : resolve(dirPath);
}

function isInsideDir(target, root) {
  return target === root || target.startsWith(`${root}${sep}`);
}

function checkSensitiveFile(targetPath) {
  const baseName = basename(targetPath);
  const isSecretEnv = baseName.toLowerCase() === ".env" || (/^\.env\./i.test(baseName) && !SAFE_ENV_RE.test(baseName));
  if (isSecretEnv || SENSITIVE_KEY_RE.test(baseName)) {
    return {
      allow: false,
      reason: `Blocked write to sensitive file "${baseName}". Manage secrets manually outside agent tool calls.`,
    };
  }
  return null;
}

function checkBashCommand(command) {
  const cmd = String(command || "");
  if (!cmd.trim()) return { allow: true };
  if (/\bgit\b(?:\s+\S+)*\s+push\b[^\n]*(?:--force(?:-with-lease)?|\s-f\b)[^\n]*\b(?:main|master)\b/i.test(cmd) ||
      /\bgit\b(?:\s+\S+)*\s+push\b[^\n]*\b(?:main|master)\b[^\n]*(?:--force(?:-with-lease)?|\s-f\b)/i.test(cmd)) {
    return { allow: false, reason: "Blocked dangerous git command in Bash tool call (force-push to main/master)." };
  }
  if (/\bgit\b(?:\s+\S+)*\s+reset\b[^\n]*\s--hard\b/i.test(cmd)) {
    return { allow: false, reason: "Blocked dangerous git command in Bash tool call (git reset --hard)." };
  }
  if (/\bOFLOW_SKIP_HOOK=1\b|\bgit\b[^\n]*\s--no-verify\b/i.test(cmd)) {
    return { allow: false, reason: "Blocked dangerous git command in Bash tool call (hook bypass --no-verify / OFLOW_SKIP_HOOK=1)." };
  }
  return { allow: true };
}

/**
 * Evaluate a Claude Code PreToolUse JSON payload against worktree, secret-file, and destructive-git rules.
 */
export function evaluatePreToolPayload(payload, { cwd = process.cwd() } = {}) {
  if (!payload || typeof payload !== "object") return { allow: true };
  const toolName = String(payload.tool_name || "");
  const input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {};

  if (toolName === "Bash") {
    return checkBashCommand(input.command);
  }
  if (!WRITE_TOOLS.has(toolName)) return { allow: true };

  const targetPath = input.file_path || input.notebook_path;
  if (!targetPath || typeof targetPath !== "string") return { allow: true };

  const secretBlock = checkSensitiveFile(targetPath);
  if (secretBlock) return secretBlock;

  const sessionCwd = typeof payload.cwd === "string" && payload.cwd ? payload.cwd : cwd;
  const rawActiveRoot = gitRoot(sessionCwd);
  if (!rawActiveRoot) return { allow: true };

  const activeWorktreeRoot = canonicalPath(rawActiveRoot);
  const resolvedTarget = canonicalPath(resolve(sessionCwd, targetPath));
  if (!isInsideDir(resolvedTarget, activeWorktreeRoot)) {
    const targetRepoRaw = gitRoot(existingDir(dirname(resolvedTarget)));
    if (targetRepoRaw && canonicalPath(targetRepoRaw) !== activeWorktreeRoot) {
      return {
        allow: false,
        reason: `Blocked cross-worktree write: "${targetPath}" is outside active worktree "${activeWorktreeRoot}". Edit files inside the current worktree only.`,
      };
    }
  }
  return { allow: true };
}

function resolveSettingsPath({ cwd = process.cwd(), home = os.homedir(), global = false } = {}) {
  return global
    ? join(home, ".claude", "settings.json")
    : join(gitRoot(cwd) ?? resolve(cwd), ".claude", "settings.json");
}

function isOrcaGuardEntry(entry) {
  return Array.isArray(entry?.hooks) && entry.hooks.some(
    (h) => typeof h?.command === "string" && /\boflow\b[^\n]*guard\s+check\b|bin\/oflow\.mjs['"]?\s+guard\s+check\b/.test(h.command),
  );
}

function readSettings(path) {
  if (!existsSync(path)) return {};
  return JSON.parse(readFileSync(path, "utf8"));
}

/**
 * Install or update the non-destructive Claude Code PreToolUse guard hook in settings.json.
 */
export function installClaudeGuard({ cwd = process.cwd(), home = os.homedir(), global = false, kitRoot = KIT_ROOT } = {}) {
  const settingsPath = resolveSettingsPath({ cwd, home, global });
  mkdirSync(dirname(settingsPath), { recursive: true });
  const settings = readSettings(settingsPath);
  const fallbackBin = resolve(kitRoot, "bin", "oflow.mjs").replace(/'/g, `'\\''`);
  const command = global
    ? `command -v oflow >/dev/null 2>&1 && oflow guard check || node '${fallbackBin}' guard check`
    : `command -v oflow >/dev/null 2>&1 && oflow guard check || ([ -x ./node_modules/.bin/oflow ] && ./node_modules/.bin/oflow guard check || exit 0)`;
  const entry = {
    matcher: GUARD_MATCHER,
    hooks: [{ type: "command", command, timeout: 10 }],
  };

  const hooks = settings.hooks && typeof settings.hooks === "object" ? { ...settings.hooks } : {};
  const list = Array.isArray(hooks.PreToolUse) ? hooks.PreToolUse.filter((item) => !isOrcaGuardEntry(item)) : [];
  list.push(entry);
  hooks.PreToolUse = list;
  settings.hooks = hooks;
  writeAtomic(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
  return { status: "installed", scope: global ? "global" : "project", path: settingsPath };
}

/**
 * Remove only the orca-flow PreToolUse guard entry from settings.json without clobbering user hooks.
 */
export function uninstallClaudeGuard({ cwd = process.cwd(), home = os.homedir(), global = false } = {}) {
  const settingsPath = resolveSettingsPath({ cwd, home, global });
  if (!existsSync(settingsPath)) {
    return { status: "not-installed", scope: global ? "global" : "project", path: settingsPath };
  }
  const settings = readSettings(settingsPath);
  const pre = settings.hooks?.PreToolUse;
  if (!Array.isArray(pre) || !pre.some(isOrcaGuardEntry)) {
    return { status: "not-installed", scope: global ? "global" : "project", path: settingsPath };
  }
  const remaining = pre.filter((item) => !isOrcaGuardEntry(item));
  if (remaining.length) settings.hooks.PreToolUse = remaining;
  else {
    delete settings.hooks.PreToolUse;
    if (Object.keys(settings.hooks).length === 0) delete settings.hooks;
  }
  writeAtomic(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
  return { status: "removed", scope: global ? "global" : "project", path: settingsPath };
}

/**
 * Inspect whether the orca-flow PreToolUse guard hook is installed.
 */
export function claudeGuardStatus({ cwd = process.cwd(), home = os.homedir(), global = false } = {}) {
  const settingsPath = resolveSettingsPath({ cwd, home, global });
  let installed = false;
  if (existsSync(settingsPath)) {
    try {
      const settings = readSettings(settingsPath);
      installed = Array.isArray(settings.hooks?.PreToolUse) && settings.hooks.PreToolUse.some(isOrcaGuardEntry);
    } catch {
      installed = false;
    }
  }
  return { installed, scope: global ? "global" : "project", path: settingsPath };
}

export async function runGuard(argv = [], { cwd = process.cwd(), home = os.homedir(), stdinText } = {}) {
  const [sub = "status", ...rest] = argv;
  if (sub === "check") {
    let raw = stdinText;
    if (raw === undefined) {
      try {
        raw = readFileSync(0, "utf8");
      } catch {
        return 0;
      }
    }
    let payload;
    try {
      payload = raw && raw.trim() ? JSON.parse(raw) : null;
    } catch {
      return 0;
    }
    const res = evaluatePreToolPayload(payload, { cwd });
    if (!res.allow) {
      process.stderr.write(`[orca-flow guard] ${res.reason}\n`);
      return 2;
    }
    return 0;
  }

  const { values } = parseArgs({
    args: rest,
    options: { global: { type: "boolean", default: false }, json: { type: "boolean", default: false } },
  });
  const opts = { cwd, home, global: values.global };
  const result = sub === "install"
    ? installClaudeGuard(opts)
    : sub === "uninstall"
      ? uninstallClaudeGuard(opts)
      : sub === "status"
        ? claudeGuardStatus(opts)
        : null;
  if (!result) {
    throw new Error(`Unknown guard action "${sub}". Use check, install, uninstall, or status.`);
  }
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else if (sub === "status") console.log(`claude-guard: ${result.installed ? "installed" : "not-installed"} (${result.scope}) -> ${result.path}`);
  else console.log(`claude-guard=${result.status} scope=${result.scope} path=${result.path}`);
  return 0;
}

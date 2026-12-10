import { accessSync, constants, existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { git } from "./git.mjs";
import { writeAtomic } from "./lock.mjs";

/**
 * Check whether the Orca desktop CLI is available on PATH.
 */
export function hasOrcaCli(pathEnv = process.env.PATH ?? "") {
  const dirs = String(pathEnv || "").split(delimiter).filter(Boolean);
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = join(dir, `orca${ext}`);
      try {
        accessSync(candidate, process.platform === "win32" ? constants.F_OK : constants.X_OK);
        return true;
      } catch {
        // Try next directory on PATH.
      }
    }
  }
  return false;
}

function ensureWorktreeGitExclude(wtDir, entry) {
  const rel = git(wtDir, ["rev-parse", "--git-path", "info/exclude"], { allowFail: true })?.trim();
  if (!rel) return;
  const excludePath = resolve(wtDir, rel);
  mkdirSync(dirname(excludePath), { recursive: true });
  const current = existsSync(excludePath) ? readFileSync(excludePath, "utf8") : "";
  const lines = current.split(/\r?\n/).map((l) => l.trim());
  if (!lines.includes(entry)) {
    const prefix = current && !current.endsWith("\n") ? `${current}\n` : current;
    writeAtomic(excludePath, `${prefix}${entry}\n`);
  }
}

export function buildStandaloneLaunchCmd(plan, wtDir) {
  const portEnv = plan.config.verifyIsolation?.portEnv || "VERIFY_PORT";
  const agentBin = plan.ticket.agent === "antigravity" ? "agy" : plan.ticket.agent;
  const modelFlag = plan.ticket.agent === "claude" ? ` --model ${plan.ticket.model}` : "";
  const promptFlag = plan.ticket.agent === "antigravity" ? " -i" : "";
  const escapedDir = wtDir.replace(/"/g, '\\"');
  return `cd "${escapedDir}" && ${portEnv}=${plan.verifyPort} ${agentBin}${modelFlag}${promptFlag} "Read .orca-flow-brief.md and execute it."`;
}

/**
 * Create a standard isolated git worktree with a clean .orca-flow-brief.md when running standalone.
 */
export function dispatchStandaloneWorktree(plan, { root, type = "feat", dryRun = false } = {}) {
  const branchName = `${type}/${plan.name}`;
  const wtDir = resolve(root, "..", `${basename(root)}-worktrees`, plan.name);
  const portEnv = plan.config.verifyIsolation?.portEnv || "VERIFY_PORT";

  if (!dryRun && !existsSync(wtDir)) {
    mkdirSync(dirname(wtDir), { recursive: true });
    const branchExists = Boolean(git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${branchName}`], { allowFail: true }));
    if (branchExists) {
      git(root, ["worktree", "add", wtDir, branchName]);
    } else {
      git(root, ["worktree", "add", "-b", branchName, wtDir, plan.config.baseBranch]);
    }
  }

  if (!dryRun) {
    const briefDoc = [
      `# Worktree Brief: ${plan.name}`,
      "",
      `- Branch: \`${branchName}\``,
      `- Base: \`${plan.config.baseBranch}\``,
      `- Agent: \`${plan.ticket.agent}\``,
      `- ${portEnv}: \`${plan.verifyPort}\``,
      "",
      "## Instructions",
      "",
      plan.brief,
      "",
    ].join("\n");
    writeAtomic(join(wtDir, ".orca-flow-brief.md"), briefDoc);
    ensureWorktreeGitExclude(wtDir, ".orca-flow-brief.md");
  }

  return {
    mode: "standalone",
    name: plan.name,
    branch: branchName,
    worktreeDir: wtDir,
    verifyPort: plan.verifyPort,
    agent: plan.ticket.agent,
    launchCmd: buildStandaloneLaunchCmd(plan, wtDir),
  };
}

import { appendFileSync, constants, existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gitCommonDir, gitRoot } from "./git.mjs";
import { withLock } from "./lock.mjs";

export const COMMIT_GUIDANCE = `## Commits

- Use Conventional Commits with a concise English subject, for example \`fix(review): retry with the fallback reviewer\`. Use a lowercase type that reflects the change (\`feat\` for new features, \`fix\` for bug fixes). Scope is optional.
- Mark breaking changes with \`!\` before the colon or a \`BREAKING CHANGE:\` footer.
- Keep each commit focused on one purpose. Stage only task-related changes and review \`git diff --cached\` before committing.`;

export async function updateCommitGuidance(root, { dryRun = false } = {}) {
  const shared = existsSync(join(root, ".orca-flow.json"));
  const gitDir = !shared && gitRoot(root) ? gitCommonDir(root) : null;
  const dir = shared ? root : gitDir && join(gitDir, "orca-flow");
  if (!dir || (!shared && !existsSync(join(dir, "config.json")))) return null;

  const path = join(dir, "AGENTS.md");
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return null;

  function update() {
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return null;
    const current = readFileSync(path, "utf8");
    if (/\bConventional Commits\b|^#{1,6}[ \t]+(?:commits?|(?:git )?commit (?:messages?|conventions?|rules?|policy))[ \t#]*\r?$/im.test(current)) return null;
    if (dryRun) return { path, status: "planned" };

    const eol = current.includes("\r\n") ? "\r\n" : "\n";
    const separator = !current || current.endsWith(eol.repeat(2)) ? "" : eol.repeat(current.endsWith(eol) ? 1 : 2);
    appendFileSync(path, separator + COMMIT_GUIDANCE.replaceAll("\n", eol) + eol, {
      flag: constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW,
    });
    return { path, status: "updated" };
  }

  return dryRun ? update() : withLock(path, update);
}

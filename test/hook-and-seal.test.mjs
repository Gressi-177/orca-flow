import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeGuardStatus, installClaudeGuard } from "../src/guard.mjs";
import { hookStatus, installHook, runPrePushHook, uninstallHook } from "../src/hook.mjs";
import { recordVerdict, runReview } from "../src/review.mjs";
import { appendVerdictSeal, parseVerdictSeal, verifyCiVerdict } from "../src/seal.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

test("oflow hook installs non-destructively, chains prior pre-push, blocks secrets, and restores on uninstall", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-hook-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      baseBranch: "main",
      gate: { preset: "custom", ignorePaths: ["*.md"], lineLimits: { code: 300, ui: 400, test: 800 } },
    }));
    writeFileSync(join(repo, "app.js"), "export const ok = true;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    const hooksDir = join(repo, ".git", "hooks");
    mkdirSync(hooksDir, { recursive: true });
    const prevMarker = join(repo, "chained-ran.txt");
    const userHook = `#!/bin/sh\necho "ran" > "${prevMarker}"\n`;
    const hookFile = join(hooksDir, "pre-push");
    writeFileSync(hookFile, userHook);
    chmodSync(hookFile, 0o755);

    const installed = installHook({ cwd: repo });
    assert.equal(installed.chainedPrev, true);
    assert.equal(hookStatus(repo).installed, true);

    execFileSync(hookFile, ["origin", "https://example.com"], { cwd: repo, stdio: "pipe" });
    assert.equal(existsSync(prevMarker), true);

    // Outgoing secret blocks pre-push hook unless explicitly skipped
    git(repo, "checkout", "-b", "feat/secret");
    writeFileSync(join(repo, "leak.js"), `export const key = "AKIA${"IOSFODNN7EXAMPLE"}";\n`);
    git(repo, "add", ".");
    git(repo, "commit", "-m", "add secret");
    assert.equal(await runPrePushHook({ cwd: repo }), 4);

    process.env.OFLOW_SKIP_HOOK = "1";
    try {
      assert.equal(await runPrePushHook({ cwd: repo }), 0);
    } finally {
      delete process.env.OFLOW_SKIP_HOOK;
    }

    const removed = uninstallHook({ cwd: repo });
    assert.equal(removed.status, "restored-previous");
    assert.equal(readFileSync(hookFile, "utf8"), userHook);
    assert.equal(uninstallHook({ cwd: repo }).status, "kept-foreign");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("seal and oflow review verify-ci survive clean rebase, reject post-review edits, and allow docs fast-lane", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-seal-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      baseBranch: "main",
      gate: { ignorePaths: ["*.md"] },
      criticalPaths: ["src/auth/**"],
    }));
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    git(repo, "checkout", "-b", "feat/api");
    mkdirSync(join(repo, "src"), { recursive: true });
    writeFileSync(join(repo, "src", "api.js"), "export const v = 1;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "feat: api");

    const rec = await recordVerdict({ cwd: repo, by: "agent:codex", base: "main" });
    const body = appendVerdictSeal("## Summary\nAdd API.", {
      lane: "standard",
      base: "main",
      patchId: rec.patchId,
      by: rec.by,
    });
    assert.equal(parseVerdictSeal(body)?.patchId, rec.patchId);
    assert.equal(verifyCiVerdict({ cwd: repo, body }).state, "verified");

    const headSha = git(repo, "rev-parse", "HEAD").trim();
    const prEvent = join(repo, ".git", "pr-event.json");
    writeFileSync(prEvent, JSON.stringify({ pull_request: { body, base: { ref: "main" }, head: { sha: headSha } } }));
    assert.equal(await runReview(["verify-ci", "--event-path", prEvent], { cwd: repo }), 0);

    const pushEvent = join(repo, ".git", "push-event.json");
    writeFileSync(pushEvent, JSON.stringify({ ref: "refs/heads/main" }));
    assert.equal(await runReview(["verify-ci", "--event-path", pushEvent], { cwd: repo }), 0);

    // Clean rebase keeps patch-id valid in CI verification
    git(repo, "checkout", "main");
    writeFileSync(join(repo, "README.md"), "# Main advanced\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "docs: advance main");

    git(repo, "checkout", "feat/api");
    git(repo, "rebase", "main");
    assert.equal(verifyCiVerdict({ cwd: repo, body }).state, "verified");

    // Any 1-line edit post-review fails verify-ci immediately
    writeFileSync(join(repo, "src", "api.js"), "export const v = 2;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "unreviewed edit");
    const mismatch = verifyCiVerdict({ cwd: repo, body });
    assert.equal(mismatch.state, "patch-id-mismatch");
    assert.equal(mismatch.exitCode, 3);

    // Docs-only branch passes without a review seal via fast-lane
    git(repo, "checkout", "-b", "docs/only", "main");
    writeFileSync(join(repo, "GUIDE.md"), "# Guide\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "docs: guide");
    assert.equal(verifyCiVerdict({ cwd: repo, body: "", base: "main" }).state, "fast-lane");

    // Advisory mode allows unsealed human PRs, still enforces patch-id on sealed PRs & blocks secrets
    git(repo, "checkout", "-b", "feat/advisory", "main");
    mkdirSync(join(repo, "src"), { recursive: true });
    writeFileSync(join(repo, "src", "human.js"), "export const h = 1;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "feat: human pr");
    const advUnsealed = verifyCiVerdict({ cwd: repo, body: "", base: "main", mode: "advisory" });
    assert.equal(advUnsealed.state, "advisory-unsealed");
    assert.equal(advUnsealed.exitCode, 0);
    assert.equal(await runReview(["verify-ci", "--mode", "advisory", "--body", "", "--base", "main"], { cwd: repo }), 0);

    const badBody = appendVerdictSeal("PR", { lane: "standard", base: "main", patchId: "a".repeat(40), by: "agent:codex" });
    assert.equal(verifyCiVerdict({ cwd: repo, body: badBody, base: "main", mode: "advisory" }).state, "patch-id-mismatch");

    writeFileSync(join(repo, "src", "leak.js"), `export const k = "AKIA${"IOSFODNN7EXAMPLE"}";\n`);
    git(repo, "add", ".");
    git(repo, "commit", "-m", "feat: leak");
    assert.equal(verifyCiVerdict({ cwd: repo, body: "", base: "main", mode: "advisory" }).exitCode, 4);

    // Project-scoped Claude guard contains no hardcoded machine paths
    installClaudeGuard({ cwd: repo, global: false });
    assert.equal(claudeGuardStatus({ cwd: repo, global: false }).installed, true);
    const guardCmd = JSON.parse(readFileSync(join(repo, ".claude", "settings.json"), "utf8")).hooks.PreToolUse[0].hooks[0].command;
    assert.doesNotMatch(guardCmd, /\/Users\/|\/tmp\/|\/private\//);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

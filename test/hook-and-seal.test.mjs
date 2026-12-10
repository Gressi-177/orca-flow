import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeGuardStatus, installClaudeGuard } from "../src/guard.mjs";
import { hookStatus, installHook, runPrePushHook, uninstallHook } from "../src/hook.mjs";
import { runPr } from "../src/pr.mjs";
import { recordVerdict, runReview } from "../src/review.mjs";
import { appendVerdictSeal, parseVerdictSeal, upsertVerdictSeal, verifyCiVerdict } from "../src/seal.mjs";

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

test("upsertVerdictSeal replaces existing PR seal cleanly and runPr updates an open PR seal via gh pr edit", async () => {
  const initial = appendVerdictSeal("## Summary\nPreserve custom notes.", {
    lane: "standard",
    base: "main",
    patchId: "1".repeat(40),
    by: "agent:codex",
  });
  const replaced = upsertVerdictSeal(initial, {
    lane: "standard",
    base: "main",
    patchId: "2".repeat(40),
    by: "agent:codex",
  });
  assert.match(replaced, /Preserve custom notes\./);
  assert.equal(parseVerdictSeal(replaced)?.patchId, "2".repeat(40));
  assert.equal((replaced.match(/orca-flow-verdict:/g) || []).length, 1);

  const repo = mkdtempSync(join(tmpdir(), "oflow-pr-reseal-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({ baseBranch: "main" }));
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    git(repo, "checkout", "-b", "feat/reseal");
    writeFileSync(join(repo, "feature.js"), "export const v = 2;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "feat: reseal");
    const rec = await recordVerdict({ cwd: repo, by: "agent:codex", base: "main" });

    const gitCalls = [];
    const ghCalls = [];
    const gitRunner = (args) => gitCalls.push(args);

    // 1. Open PR exists -> gh pr edit preserves body text and replaces seal in-place
    const editGh = (args) => {
      ghCalls.push(args);
      if (args[0] === "pr" && args[1] === "view") {
        return JSON.stringify({
          state: "OPEN",
          url: "https://github.com/demo/repo/pull/7",
          body: `## Context\nKeep me\n\n<!-- orca-flow-verdict: lane=standard patch-id=${"0".repeat(40)} by=agent:codex base=main -->`,
        });
      }
      return "";
    };
    assert.equal(await runPr([], { cwd: repo, gitRunner, ghRunner: editGh }), 0);
    assert.equal(gitCalls[0][0], "push");
    const editCall = ghCalls.find((c) => c[1] === "edit");
    assert.ok(editCall);
    const editedBody = editCall[editCall.indexOf("--body") + 1];
    assert.match(editedBody, /Keep me/);
    assert.equal(parseVerdictSeal(editedBody)?.patchId, rec.patchId);

    // 2. No open PR -> falls back to gh pr create
    const createCalls = [];
    const createGh = (args) => {
      createCalls.push(args);
      if (args[0] === "pr" && args[1] === "view") throw new Error("no pull requests found");
      return "https://github.com/demo/repo/pull/8\n";
    };
    assert.equal(await runPr(["--title", "Add reseal"], { cwd: repo, gitRunner, ghRunner: createGh, orcaRunner: () => {} }), 0);
    assert.ok(createCalls.some((c) => c[1] === "create"));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

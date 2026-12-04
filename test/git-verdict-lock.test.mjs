import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { withLock } from "../src/lock.mjs";
import { checkVerdict, parseReviewer, recordVerdict } from "../src/review.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

test("rebase-safe merge-base patch-id stays current on clean rebase and turns stale on any code edit", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-rebase-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, "base.txt"), "v1\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    git(repo, "checkout", "-b", "feat/login");
    writeFileSync(join(repo, "login.js"), "export const ok = true;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "feat: login");

    const rec = await recordVerdict({ cwd: repo, by: "agent:codex", base: "main", at: "HEAD" });
    assert.equal(rec.patchId.length, 40);

    // Advance main independently, then rebase feat/login onto new main.
    git(repo, "checkout", "main");
    writeFileSync(join(repo, "unrelated.txt"), "main moved\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "chore: advance main");

    git(repo, "checkout", "feat/login");
    git(repo, "rebase", "main");

    const afterRebase = checkVerdict({ cwd: repo, base: "main" });
    assert.equal(afterRebase.state, "current");

    // Any real change invalidates the patch-id immediately.
    writeFileSync(join(repo, "login.js"), "export const ok = true;\n// extra line\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "tweak");

    const afterEdit = checkVerdict({ cwd: repo, base: "main" });
    assert.equal(afterEdit.state, "stale");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("parseReviewer rejects self/author and withLock serializes concurrent writers", async () => {
  assert.throws(() => parseReviewer("agent:self"), /independent reviewer/);
  assert.throws(() => parseReviewer("agent:author"), /independent reviewer/);
  assert.equal(parseReviewer("agent:antigravity"), "agent:antigravity");

  const dir = mkdtempSync(join(tmpdir(), "oflow-lock-"));
  try {
    const target = join(dir, "state.json");
    const order = [];
    await Promise.all([
      withLock(target, async () => {
        order.push("start-1");
        await delay(40);
        order.push("end-1");
      }),
      withLock(target, async () => {
        order.push("start-2");
        await delay(10);
        order.push("end-2");
      }),
    ]);
    assert.deepEqual(order, ["start-1", "end-1", "start-2", "end-2"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

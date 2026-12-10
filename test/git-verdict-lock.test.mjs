import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { selectReviewerCandidates } from "../src/agents.mjs";
import { withLock } from "../src/lock.mjs";
import { buildVendorReviewArgs, checkVerdict, parseReviewer, planReview, recordVerdict, runReview } from "../src/review.mjs";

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
  assert.equal(parseReviewer("agent:agy"), "agent:antigravity");
  assert.equal(parseReviewer("agent:agy-independent"), "agent:antigravity-independent");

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

test("planReview and runReview --dry-run route solo (1), duo (2), and strict cross-vendor policies cleanly", async () => {
  const repo = mkdtempSync(join(tmpdir(), "oflow-review-topo-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, "index.js"), "export const x = 1;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    // Solo 1-agent cases: claude, codex, antigravity
    for (const solo of ["claude", "codex", "antigravity"]) {
      writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
        baseBranch: "main",
        agents: { allowedWorkers: [solo], reviewMode: "auto" },
      }));
      const plan = planReview({ cwd: repo });
      assert.equal(plan.selection.mode, "independent");
      assert.equal(plan.selection.vendor, solo);
      assert.equal(plan.selection.reviewerTag, `agent:${solo}-independent`);
      assert.equal(await runReview(["run", "--dry-run"], { cwd: repo }), 0);
    }

    // Duo 2-agent: claude <-> antigravity
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      baseBranch: "main",
      agents: { allowedWorkers: ["claude", "agy"], reviewMode: "auto" },
    }));
    const claudeAuthored = planReview({ cwd: repo, author: "claude" });
    assert.equal(claudeAuthored.selection.mode, "cross-vendor");
    assert.equal(claudeAuthored.selection.vendor, "antigravity");
    assert.equal(claudeAuthored.selection.reviewerTag, "agent:antigravity");

    const agyAuthored = planReview({ cwd: repo, author: "agy" });
    assert.equal(agyAuthored.selection.mode, "cross-vendor");
    assert.equal(agyAuthored.selection.vendor, "claude");

    // Duo 2-agent: codex <-> antigravity
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      baseBranch: "main",
      agents: { allowedWorkers: ["codex", "antigravity"], reviewMode: "auto" },
    }));
    assert.equal(planReview({ cwd: repo, author: "codex" }).selection.vendor, "antigravity");
    assert.equal(planReview({ cwd: repo, author: "antigravity" }).selection.vendor, "codex");

    // Strict cross-vendor in solo mode rejects
    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      baseBranch: "main",
      agents: { allowedWorkers: ["codex"], reviewMode: "cross-vendor" },
    }));
    assert.throws(() => planReview({ cwd: repo }), /requires cross-vendor review/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("buildVendorReviewArgs fixes agy -p ordering and runReview fails over cleanly across unavailable peers", async () => {
  const agyArgs = buildVendorReviewArgs("antigravity", { prompt: "Review", diff: "+x", deep: false });
  assert.equal(agyArgs.includes("--disable-slash-commands"), false);
  const pIdx = agyArgs.indexOf("-p");
  assert.ok(pIdx > 0);
  assert.equal(agyArgs.slice(0, pIdx).includes("--mode"), true);
  assert.equal(agyArgs.slice(0, pIdx).includes("plan"), true);
  assert.equal(agyArgs.slice(0, pIdx).includes("--sandbox"), true);
  assert.equal(agyArgs.slice(0, pIdx).includes("--effort"), true);
  assert.equal(agyArgs.slice(0, pIdx).includes("low"), true);
  assert.match(agyArgs[pIdx + 1], /^Review[\s\S]*<diff>\n\+x\n<\/diff>$/);

  const repo = mkdtempSync(join(tmpdir(), "oflow-failover-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "Test");
    writeFileSync(join(repo, "index.js"), "export const x = 1;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "init");

    writeFileSync(join(repo, ".orca-flow.json"), JSON.stringify({
      baseBranch: "main",
      agents: { allowedWorkers: ["claude", "codex", "agy"], reviewMode: "auto" },
    }));
    git(repo, "checkout", "-b", "feat/failover");
    writeFileSync(join(repo, "index.js"), "export const x = 2;\n");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "feat");

    const crossOnly = selectReviewerCandidates("agy", { allowedWorkers: ["claude", "codex", "antigravity"], defaultLead: "claude", reviewMode: "cross-vendor" });
    assert.equal(crossOnly.some((c) => c.mode === "independent"), false);

    const tried = [];
    const code = await runReview(["run", "--author", "agy"], {
      cwd: repo,
      execVendor: (vendor) => {
        tried.push(vendor);
        if (vendor === "codex") throw new Error("401 token_revoked");
        if (vendor === "claude") throw new Error("billing past due");
        return "Looks clean.\nVERDICT: clean\n";
      },
    });
    assert.equal(code, 0);
    assert.deepEqual(tried, ["codex", "claude", "antigravity"]);
    assert.equal(checkVerdict({ cwd: repo }).stored.by, "agent:antigravity-independent");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { availableWorker, syncMerged } from "../src/dispatch-checks.mjs";
import { loadConfig } from "../src/config.mjs";
import { runPr } from "../src/pr.mjs";
import { runReview, checkVerdict } from "../src/review.mjs";
import { currentTranscript, parseOutcome, accountSessions, usedTokens, reviewInput, ticketScope, withReviewNotes } from "../src/review-policy.mjs";
import { deriveWorkerIdentity } from "../src/worker.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "flow-review-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.org");
  writeFileSync(join(root, ".orca-flow.json"), JSON.stringify({ baseBranch: "main" }));
  const edit = (file, text) => {
    writeFileSync(join(root, file), text);
    git("add", file);
    git("commit", "-m", "edit");
  };
  edit(".orca-flow.json", JSON.stringify({ baseBranch: "main" }));
  git("checkout", "-b", "feat/demo-01");
  return { root, git, edit };
}

test("blocking verdict exits 3, targeted repair carries findings, P2 permits PR", async t => {
  const { root, edit } = fixture(t);
  edit("first.js", "original change");
  const review = execVendor => runReview(["run"], { cwd: root, execVendor });
  assert.equal(await review(() => "P1: broken\nVERDICT: blocked"), 3);
  assert.equal(checkVerdict({ cwd: root }).state, "blocked");
  await assert.rejects(review(() => assert.fail()), /already blocked/);
  edit("repair.js", "repair");
  assert.equal(await review((_, { diff, prompt }) => {
    assert.match(prompt, /P1: broken/);
    assert.doesNotMatch(diff, /original change/);
    return "P2: optional\nVERDICT: approved-with-notes";
  }), 0);
  const verdict = checkVerdict({ cwd: root });
  assert.equal(verdict.state, "current");
  assert.deepEqual(verdict.stored.notes, ["P2: optional"]);
  const body = withReviewNotes("description", verdict.stored.notes);
  assert.equal(withReviewNotes(body, verdict.stored.notes), body);
  let existing;
  const runners = {
    cwd: root, gitRunner: () => {}, orcaRunner: () => {},
    ghRunner: args => {
      if (args[1] === "view") return JSON.stringify(existing || {});
      const body = args[args.indexOf("--body") + 1];
      assert.equal((body.match(/P2: optional/g) || []).length, 1);
      existing = { body, state: "OPEN", url: "https://github.com/example/demo/pull/1" };
      return existing.url;
    },
  };
  assert.equal(await runPr([], runners), 0);
  assert.equal(await runPr(["--update"], runners), 0);
  edit("another.js", "another change");
  await assert.rejects(review(() => assert.fail()), /Repair limit/);
});

test("ambiguous, incomplete or contradictory reviewer output fails closed", () => {
  for (const text of ["", "VERDICT: clean\nVERDICT: findings", "P1: bad\nVERDICT: clean", "VERDICT: approved-with-notes"]) {
    assert.equal(parseOutcome(text).decision, "blocked");
  }
});

test("ticket budget counts sessions once, includes reviewer and clamps retry limit", async t => {
  const { root } = fixture(t);
  const paths = ["one", "two"].map(file => join(root, file));
  for (const path of paths) writeFileSync(path, JSON.stringify({ type: "PLANNER_RESPONSE", input_tokens: 50 }));
  const history = { sessions: {}, reviews: [], tokens: 25 };
  await accountSessions(history, [...paths, paths[0]], root);
  assert.equal(usedTokens(history), 125);
  const plan = { config: { agents: { tokenBudget: 125, maxRepairRounds: 9 } } };
  assert.throws(() => reviewInput(plan, history), /budget/);
  history.reviews = [{}, {}, {}];
  assert.throws(() => reviewInput(plan, history), /Repair limit/);
});

test("merged PR reconciliation checks repository, branch and base, including grouped tickets", t => {
  const { root, git } = fixture(t);
  git("remote", "add", "origin", "https://github.com/example/demo.git");
  const folder = join(root, ".scratch/demo/issues");
  mkdirSync(folder, { recursive: true });
  const url = "https://github.com/example/demo/pull/343";
  for (const id of ["01", "02", "03"]) {
    writeFileSync(join(folder, id + "-test.md"), "Status: ready-for-agent\n" + (id === "02" ? "PR: " + url : ""));
  }
  const pr = { url, state: "MERGED", baseRefName: "main", headRefName: "feat/demo-01" };
  const sync = rows => syncMerged(root, loadConfig(root).config, deriveWorkerIdentity, () => JSON.stringify(rows));
  const status = id => readFileSync(join(folder, id + "-test.md"), "utf8");
  sync([{ ...pr, baseRefName: "other" }]);
  assert.match(status("01"), /ready/);
  sync([pr]);
  assert.match(status("01"), /done/);
  assert.match(status("02"), /done/);
  assert.match(status("03"), /ready/);
});

test("worker fallback respects explicit vendor and ticket scope", t => {
  const { root } = fixture(t);
  writeFileSync(join(root, "codex"), "", { mode: 0o755 });
  assert.equal(availableWorker("claude", ["claude", "codex"], root), "codex");
  assert.throws(() => availableWorker("claude", ["claude", "codex"], root, true), /No enabled/);
  const path = join(root, "ticket.md");
  writeFileSync(path, "Touches: src/ui/**\n");
  ticketScope(path, ["src/ui/a.ts"]);
  assert.throws(() => ticketScope(path, ["src/auth.ts"]), /Outside ticket/);
});


test("Codex usage comes from the bound session and duplicate cumulative samples count once", async t => {
  const { root } = fixture(t);
  const thread = "aaaa1111-1234-1234-1234-000000000000";
  const dir = join(root, "sessions", "2026", "12", "12");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "rollout-2026-" + thread + ".jsonl");
  const records = [90, 90, 150].map(total => JSON.stringify({
    type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { total_tokens: total } } },
  }));
  writeFileSync(file, records.join("\n"));
  const paths = currentTranscript({ CODEX_HOME: root, CODEX_THREAD_ID: thread });
  assert.deepEqual(paths, [file]);
  const history = { sessions: {}, tokens: 10 };
  await accountSessions(history, paths, root);
  assert.equal(usedTokens(history), 160);
});

test("critical edits force full review even on the repair pass", async t => {
  const { root, edit } = fixture(t);
  edit("original.js", "original change");
  await runReview(["run"], { cwd: root, execVendor: () => "P1: issue\nVERDICT: blocked" });
  edit("auth.js", "sensitive change");
  const code = await runReview(["run"], { cwd: root, execVendor: (_, { diff }) => {
    assert.match(diff, /original change/);
    return "VERDICT: clean";
  } });
  assert.equal(code, 0);
});

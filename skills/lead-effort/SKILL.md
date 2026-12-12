---
name: lead-effort
version: 1.7.0
description: Coordinate one effort end-to-end as the Orca Lead across enabled workers (1, 2, or 3 vendors), waking on worker_done and gating merges safely.
disable-model-invocation: true
---

# Lead Effort

Own orchestration, review verification, and safe integration for one active effort.

## Choose the workflow

- For a small UI change or isolated bug, use one branch and PR. Implement, gate, verify the user flow, review once and open the PR.
- For larger features, run disjoint tickets together. Block a ticket only on code it requires. Keep shared prerequisites small.
- For critical changes use full review with `--deep`, independent verification and human approval before merge.
- Keep the same ticket path across retries. Include worker transcripts in review accounting. On exhaustion, consolidate remaining blockers and stop automatic repair. Preserve any unrelated P2s in the PR.
- For merged PRs that cover several tickets, put the same `PR: https://github.com/owner/repo/pull/123` on each ticket before the next dispatch.

## Loop

1. Inspect effort ticket DAGs, ready slices, scope overlaps, checkpoints, and verdicts with `oflow status`, then launch a conflict-free parallel wave with `oflow worker --ready --effort <effort>` (or a single ticket with `oflow worker <ticket> [--agent claude|codex|agy]`). Keep concurrent workers within `.orca-flow.json` (`maxConcurrentWorkers`, default `3` on a single MacBook). Use `--agent` to override the ticket vendor for quota failover across active agents.
2. End your turn and wait for Orca to wake you (`worker_done`, `question`, `escalation`). Never poll terminals.
3. On `worker_done`:
   - Read the PR, diff, real-app evidence, and `oflow stats <transcript>` (report any budget breach).
   - Verify `oflow review check` returns `verdict=current` for the final `HEAD` (`agent:<peer>` in multi-vendor or `agent:<vendor>-independent` in solo fresh-context mode — never blindly trust a passing worker status if review findings exist).
   - Ensure full checks (`commands.fullCheck`) pass against the rebased target branch.
4. Merge discipline:
   - If changed files touch `criticalPaths`, report the summary (<= 10 lines) and wait for human approval (notifying via Orca Mobile if away from desk).
   - Otherwise squash-merge, clean up the worktree (`orca worktree rm --worktree name:<name>`), update `.scratch/NOW.md`, and dispatch newly unblocked tickets.

## Recovery safety

- On `escalation` (`lost` / `unverifiable`), inspect `orca orchestration worker-show` before sending mail or retrying. Never spawn a duplicate worker on `unverifiable` liveness.

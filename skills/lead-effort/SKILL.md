---
name: lead-effort
version: 1.4.0
description: Coordinate one effort end-to-end as the Orca Lead across enabled workers (1, 2, or 3 vendors), waking on worker_done and gating merges safely.
disable-model-invocation: true
---

# Lead Effort

Own orchestration, review verification, and safe integration for one active effort.

## Loop

1. Inspect effort ticket DAGs, ready slices, scope overlaps, checkpoints, and verdicts with `oflow status`, then launch a conflict-free parallel wave with `oflow worker --ready` (or a single ticket with `oflow worker <ticket> [--agent claude|codex|agy]`). Keep concurrent workers within `.orca-flow.json` (`maxConcurrentWorkers`, default `3` on a single MacBook). Use `--agent` to override the ticket vendor for quota failover across active agents.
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

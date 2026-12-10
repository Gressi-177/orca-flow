---
name: resume
version: 1.5.1
description: Resume an interrupted ticket or hand off work across Claude, Codex, and Antigravity after re-proving real repository state.
disable-model-invocation: true
---

# Resume

Pick up paused or quota-exhausted work without trusting stale chat claims.

## Steps

1. Inspect repo state, effort DAG, checkpoints, and live Orca state:
   ```sh
   oflow status
   oflow checkpoint list
   oflow checkpoint check <slug>
   git status -sb && git log -n 5 --oneline
   ```
2. Re-prove claims against the repository:
   - If `oflow checkpoint check <slug>` exits `3` (`head-moved` or `branch-moved`), inspect `git log <recorded-head>..HEAD` before continuing.
   - Run `oflow gate` to verify the current head is actually green.
   - Check `oflow review check` to see whether a prior review `patch-id` still holds.
3. If switching vendors due to a 5-hour quota limit (or starting a fresh context in solo-vendor mode), export a sanitized handoff (`oflow checkpoint handoff <slug>`) and dispatch the remaining steps in a fresh Orca worker (`oflow worker <ticket> --agent <available-vendor>`).
4. Resume at the verified phase with `build-ticket` or `lead-effort`.

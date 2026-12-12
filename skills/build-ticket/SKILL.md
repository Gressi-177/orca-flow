---
name: build-ticket
version: 1.7.0
description: Execute one scoped ticket end-to-end inside an Orca worker across Claude, Codex, or Antigravity, prove it with real-app checks, run cross-vendor review, open the PR, and report worker_done.
---

# Build Ticket

Execute exactly one ticket inside an isolated Orca worktree under the `< 150,000` token budget.

## Hard rules

- Never spawn nested orchestrators or extra worktrees. Keep direct read-only subagents `<= 4`.
- Read source files in bounded ranges, never whole large files.
- Never self-merge or push straight to `main`.
- Stop and report via `orca orchestration ask` or `worker_done --outcome failed` after **3 failed repair rounds** (bounded repair) or **2 identical gate failures**.

## Execution sequence

1. **Read & Checkpoint**: Read the ticket, `AGENTS.md`, and `.orca-flow.json`. Save initial checkpoint: `oflow checkpoint save <slug> --phase build --agent <your-agent>`.
2. **Design check**: If the change adds or reshapes a module boundary, apply `architecture` first. If debugging an unknown failure, apply `debug` first.
3. **Implement cleanly**: Write focused, minimal code and behavior tests (that fail without your change).
4. **Gate (`<= 2` runs)**: Run `oflow gate` after edits. Fix failures at the root cause rather than rerunning blindly.
5. **Real-app verify**: For UI or flow changes, follow `verify-app` (`commands.verify` with isolated `VERIFY_PORT`). Save screenshots/logs.
6. **Independent review & Patch-id**:
   - Check triggered checklists: `oflow review checklists`.
   - Run review: `oflow review run --author <your-agent>` (automatically picks a cross-vendor peer in 2–3 agent repos, or fresh-context independent review in 1-agent repos; or record a peer verdict with `oflow review record --by agent:<reviewer>`).
   - Include `--ticket <ticket-path>` and repeat `--transcript <path>` for available worker sessions. Reuse the same ticket on retries. Keep edits inside Touches. Record unrelated findings as backlog items.
   - A blocked decision exits 3. Fix P0/P1 or broken acceptance criteria together and request one repair review by default. At the ticket budget or repair limit, report remaining findings to the Lead and stop. Optional P2s from approved-with-notes go into the PR automatically. Verify the current patch before opening the PR.
7. **Open or Re-Seal PR & Report**: Run `oflow pr` (which runs secret scan, verifies `patch-id`, pushes, opens the PR or updates an existing open PR's `orca-flow-verdict` seal in-place after re-review, and links it via `orca reference add`), then call `orca orchestration worker_done --outcome succeeded` and stop.

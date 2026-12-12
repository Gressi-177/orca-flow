---
name: slice-tickets
version: 1.7.2
description: Break an approved spec into dependency-ordered vertical slices sized under 150k tokens and assigned across enabled agents.
disable-model-invocation: true
---

# Slice Tickets

Split `.scratch/<effort>/spec.md` into independent, verifiable vertical tickets (one ticket = one Orca worktree = one PR).

Use one ticket and PR for a small coherent UI change. Split only independently verifiable work. Use Blocked by only for a required code dependency. Keep shared UI primitives separate from unrelated behavioral changes.

## Sizing & Risk beats size

- Each ticket must fit comfortably inside one session (`< 150,000` tokens, `<= 4` subagents, `<= 2` `oflow gate` runs).
- Small diffs (< 50 lines) with zero `riskTriggers` may stay inline for the Lead. Any change touching a public contract, cross-module boundary, auth/permissions, persistence/migration, concurrency/retries, or external webhooks must be a full ticket with independent review according to the enabled topology.

## Vendor assignment

Read `agents.allowedWorkers` and `agents.defaultLead` from `.orca-flow.json` (`oflow agents status`) first. Assign `Agent:` only from enabled vendors (or use `Agent: auto` for `defaultLead`); in 1-agent setups, assign all parallel worktrees to that active agent:

- `Agent: codex` — well-specified backend logic, reproducing bug tests, docs sync, data pipelines.
- `Agent: claude` — UI/UX fidelity, ambiguous flows, urgent fixes, or critical paths (`Model: opus` for design/critical, `sonnet` by default).
- `Agent: antigravity` (alias `agy`) — cross-module refactors, browser QA, or quota balancing when Claude/Codex hit rate limits.

## Ticket format (`.scratch/<effort>/issues/NN-slug.md` or `.git/orca-flow/scratch/<effort>/issues/NN-slug.md` in `--stealth` mode)

Include: `## Goal`, `## Constraints`, `## Definition of done` (naming exact checks and `verify-app` flow), `Touches:` (comma-separated globs/paths the ticket may edit to avoid parallel merge conflicts), `Blocked by:`, `Agent:`, `Model:`, and `Status: ready-for-agent`.

## Done when

- Tickets are written, committed to the tracker/main per repo policy, and the Lead compacts context (`< 150k` baseline) before dispatching workers.

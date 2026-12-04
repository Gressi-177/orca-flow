---
name: slice-tickets
version: 0.1.0
description: Break an approved spec into dependency-ordered vertical slices sized under 150k tokens and assigned across Claude, Codex, and Antigravity.
disable-model-invocation: true
---

# Slice Tickets

Split `.scratch/<effort>/spec.md` into independent, verifiable vertical tickets (one ticket = one Orca worktree = one PR).

## Sizing & Risk beats size

- Each ticket must fit comfortably inside one session (`< 150,000` tokens, `<= 4` subagents, `<= 2` `oflow gate` runs).
- Small diffs (< 50 lines) with zero `riskTriggers` may stay inline for the Lead. Any change touching a public contract, cross-module boundary, auth/permissions, persistence/migration, concurrency/retries, or external webhooks must be a full ticket with cross-vendor review.

## Vendor assignment

- `Agent: codex` — well-specified backend logic, reproducing bug tests, docs sync, data pipelines.
- `Agent: claude` — UI/UX fidelity, ambiguous flows, urgent fixes, or critical paths (`Model: opus` for design/critical, `sonnet` by default).
- `Agent: antigravity` — cross-module refactors, browser QA, or quota balancing when Claude/Codex hit rate limits.

## Ticket format (`.scratch/<effort>/issues/NN-slug.md`)

Include: `## Goal`, `## Constraints`, `## Definition of done` (naming exact checks and `verify-app` flow), `Blocked by:`, `Agent:`, `Model:`, and `Status: ready-for-agent`.

## Done when

- Tickets are written, committed to the tracker/main per repo policy, and the Lead compacts context (`< 150k` baseline) before dispatching workers.

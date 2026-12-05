---
name: retro-guardrail
version: 1.4.0
description: Audit completed effort sessions with oflow stats and encode repeated mistakes into gates, ratchets, lint rules, or tests instead of prose.
disable-model-invocation: true
---

# Retro to Guardrail

Turn recurring session waste or review findings into automated checks.

## Steps

1. Collect metrics for each completed ticket session (or compare vendors across the whole effort) using `oflow stats <transcript.jsonl>` or `oflow stats --dir <logs-dir> --compare`.
2. List breaches (`peak > 150,000`, `gate > 2`, `subagents > 4`) and recurring P0/P1/P2 review findings across the effort.
3. Drop one-offs. For every repeated mistake (2+ occurrences):
   - Encode it as an automated check in `oflow gate` (`ratchet`, lint rule, layering check, contract test, or checklist trigger).
   - Add prose to `AGENTS.md` only if no mechanical check can catch it.
4. Update `.scratch/NOW.md` and close the effort cleanly.

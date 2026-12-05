---
name: proto-spike
version: 1.3.0
description: Build a throwaway prototype spike to settle an empirical UI or logic fork before locking the spec or production code.
disable-model-invocation: true
---

# Proto Spike

Answer a concrete design question by running code instead of guessing.

## Rules

1. Name the single question the spike must answer (UX interaction, API behavior, performance budget, or state machine).
2. Build the smallest runnable spike isolated from production modules (scratch script or temporary route).
3. Run it and capture observed behavior (timing, output, or browser screenshots).
4. Record the settled choice in `spec.md` or an ADR, then delete the throwaway spike before feature implementation begins.

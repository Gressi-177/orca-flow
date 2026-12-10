---
name: debug
version: 1.5.0
description: Diagnose an unknown bug or test failure by writing a minimal failing reproduction first, tracing the root cause, and verifying the fix.
---

# Debug

Fix root causes, never symptoms.

## Steps

1. **Reproduce red first**: Write a failing test or standalone command that deterministically triggers the reported bug. Never guess before seeing a red reproduction.
2. **Trace backwards**: Follow the failing state back to the first boundary where invalid data or wrong behavior entered.
3. **Attack the premise**: If **two consecutive fixes fail** the same check, stop patching. State your underlying assumption, inspect the real runtime/DB/DOM state directly, and form a new hypothesis.
4. **Fix & Verify**: Apply the minimal root-cause fix, confirm the reproduction turns green, then run `oflow gate`.
5. **Escalate cleanly**: After **3 failed repair rounds**, stop and report the exact reproduction command, observed output, and ruled-out hypotheses.

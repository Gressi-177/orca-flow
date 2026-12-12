---
name: grill-spec
version: 1.7.0
description: Search multi-vendor session history with Orca, resolve design and product choices through focused questioning, update domain docs, and write spec.md.
disable-model-invocation: true
---

# Grill and Spec

Turn an accepted idea into a tight, unambiguous spec grounded in repository truth.

## Steps

1. Check `.orca-flow.json` for `tracker`, `criticalPaths`, and source-of-truth docs.
2. Search prior cross-vendor history on this host before touching existing subsystems:
   ```sh
   orca search "<subsystem or feature>" --limit 20
   ```
3. Inspect the target code in bounded ranges. Resolve observable facts from code yourself; ask the user only product, preference, or irreversible design questions (present options A–D with a clear recommendation).
4. For hard-to-reverse boundaries or data models, apply the `architecture` skill (or `/proto-spike` if an empirical question needs runnable numbers). Update `GLOSSARY.md` and `docs/adr/` when terms or irreversible decisions settle.
5. Write the spec at `.scratch/<effort>/spec.md` (or tracker equivalent) with: Problem, User Stories, Chosen Design & Seams, Testing Plan, and Out of Scope.

## Done when

- Every open product or boundary question is resolved.
- Domain terms and ADRs match the spec, with no duplicate truth docs.

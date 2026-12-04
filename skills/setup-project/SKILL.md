---
name: setup-project
version: 0.1.0
description: Scaffold .orca-flow.json, minimal AGENTS.md, tracker layout, and a first real-app verification harness for any repository.
disable-model-invocation: true
---

# Setup Project

Initialize `orca-flow` in the current repository without adding bloat.

## Steps

1. Inspect the repo root for stack markers (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `ios/`/`android/`), existing `AGENTS.md` / `CLAUDE.md`, and `git remote -v`.
2. Ask the user only for what exploration cannot settle:
   - Tracker type (`scratch` local markdown vs `github` / `linear` / `jira`).
   - Critical paths that must wait for human approval before merge.
3. Run `oflow init --preset <auto|node-ts|python|go|rust|mobile|custom> --tracker <type>`.
4. Verify Orca settings (`orca repo show`) match `commands.bootstrap` and check `commands.doctor`.
5. If no real-surface verification exists yet, use the `verify-app` skill pattern to add a single smoke check command and wire it into `.orca-flow.json` under `commands.verify`.

## Done when

- `.orca-flow.json` and `AGENTS.md` (<= 60 lines) exist.
- `oflow gate` passes on the repo.

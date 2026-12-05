---
name: setup-project
version: 1.3.0
description: Scaffold .orca-flow.json, minimal AGENTS.md, tracker layout, and a first real-app verification harness for any repository.
disable-model-invocation: true
---

# Setup Project

Initialize `orca-flow` in the current repository without adding bloat.

## Steps

1. Inspect the repo root for stack markers (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `ios/`/`android/`), existing `AGENTS.md` / `CLAUDE.md`, and `git remote -v`.
2. Ask the user only for what exploration cannot settle:
   - Active agents (`claude`, `codex`, `agy` — 1, 2, or all 3, or `auto`).
   - Tracker type (`scratch` local markdown vs `github` / `linear` / `jira`).
   - Critical paths that must wait for human approval before merge.
3. Run `oflow init --preset <auto|node-ts|python|go|rust|mobile|custom> --tracker <type> --agents <spec>`.
4. Verify host setup with `oflow doctor` and ensure Orca settings (`orca repo show`) match `commands.bootstrap` and `commands.doctor`.
5. If no real-surface verification exists yet, use the `verify-app` skill pattern to add a single smoke check command and wire it into `.orca-flow.json` under `commands.verify`.

## Done when

- `.orca-flow.json` and `AGENTS.md` (<= 60 lines) exist.
- `oflow gate` passes on the repo.

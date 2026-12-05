# Contributing to `orca-flow`

Thank you for helping improve `orca-flow` (`oflow`).

## Prerequisites

- **Node.js `>= 20.12.0`** (uses built-in `node:test`, ESM, and standard library modules only)
- **Git**

## Local Setup & Verification

```sh
git clone https://github.com/Gressi-177/orca-flow.git
cd orca-flow
npm test
npm run gate
node bin/oflow.mjs site --check
```

## Engineering Rules

1. **Zero external npm dependencies**: Every runtime and test module must rely exclusively on Node `>= 20.12` built-ins.
2. **Small, focused modules**: Keep each file under `src/` below **300 code lines** (`oflow gate` enforces this automatically).
3. **Portable skill definitions**: Never commit hardcoded `/Users/...` or `/home/...` paths inside `skills/`.
4. **Safe host isolation in tests**: Automated tests must never mutate real `~/.agents/`, `~/.claude/`, or `~/.gemini/` directories — always pass `--home <tmpDir>` or `--dry-run`.

## Critical Paths (Human Maintainer Review Required)

Pull requests touching any of the following modules require explicit maintainer review before merge:

- `src/install.mjs` — host skill directory symlinks and backups
- `src/lock.mjs` — atomic file writes and `O_EXCL` locking
- `src/git.mjs` — `merge-base` `patch-id` verification and secret scanning

## Submitting a Pull Request

1. Create a feature or fix branch from `main`.
2. Add or update unit/integration tests under `test/*.test.mjs`.
3. Run `npm run prepack` locally and ensure all checks pass.
4. Open a Pull Request describing the problem, design choice, and test coverage.

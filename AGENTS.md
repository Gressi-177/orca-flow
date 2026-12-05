# orca-flow

Portable multi-agent workflow CLI (`oflow`), 11 skills, and static bilingual landing page for Orca (`claude`, `codex`, `antigravity`).

## Rules

- Keep source modules in `src/` under 300 code lines with zero external npm dependencies (Node >= 20.12 built-ins only).
- `AGENTS.md` overrides installed skills.
- Never write absolute `/Users/` or `/home/` paths inside `skills/`.
- Local gate: `npm run gate` (`node bin/oflow.mjs gate`). Full suite: `npm test`.
- Never install or mutate `~/.agents/`, `~/.claude/`, or `~/.gemini/` during automated tests; pass `--home <tmpDir>` or `--dry-run`.

## Critical paths

Changes to these files require human review before merge:

- `src/install.mjs` (host skill symlinks & backups)
- `src/lock.mjs` (atomic writes & `O_EXCL` locking)
- `src/git.mjs` (`patch-id` verification & secret scanning)

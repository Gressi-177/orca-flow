# orca-flow (`oflow`)

> **One portable multi-agent engineering workflow CLI + 11 surgical skills for Orca (`Claude` · `Codex` · `Antigravity`).**
>
> Live interactive docs & playbook: https://gressi-177.github.io/orca-flow/

`orca-flow` extracts the high-leverage engineering practices of **Matt Pocock** (grill, ADR/glossary, vertical slices), **Addy Osmani** (machine gates & domain checklists), **Lauren Tan** (real-artifact verification), and **Vskills** (`patch-id` verdicts, `Risk beats size`, `bounded-repair`) into a **zero-dependency Node CLI** built natively for **Orca `v1.4.285+`**.

## Why `orca-flow`?

- **11 surgical skills instead of 95+**: Zero skill-name collisions, zero context bloat, split cleanly between `user-invoked` (`disable-model-invocation: true`) and `model-invoked` worker skills.
- **First-class 3-vendor support**: Syncs skills across `~/.agents/skills`, `~/.claude/skills`, and `~/.gemini/config/skills`, dispatches `claude`, `codex`, and `antigravity`, and rotates cross-vendor reviews (`Claude ↔ Codex ↔ Agy`) when 5-hour quotas hit.
- **Single-MacBook + Phone ergonomics**: Caps concurrent workers (default `3`), relies on Orca Mobile relay (`worker_done` / Critical Path alerts) instead of terminal polling, and runs isolated browser verification (`VERIFY_PORT` / `VERIFY_DATABASE_URL`).
- **Rebase-safe `patch-id` verdicts**: Computes `git patch-id --stable` from `git merge-base <base> HEAD` so clean rebases preserve review validity while any 1-line edit invalidates it immediately.
- **Works in any project**: A single `.orca-flow.json` adapts `oflow gate` and `verify-app` to Node/TS, Python, Go, Rust, or Mobile (`orca emulator`).

## Quickstart

### macOS / Linux

```sh
git clone https://github.com/Gressi-177/orca-flow ~/.orca-flow
npm --prefix ~/.orca-flow link && oflow install
```

### Windows (PowerShell)

```powershell
git clone https://github.com/Gressi-177/orca-flow "$HOME\.orca-flow"
npm --prefix "$HOME\.orca-flow" link; oflow install
```

### Initialize in Any Repository

```sh
cd your-project
oflow init --preset auto --tracker scratch
oflow gate
```

## CLI Reference (`oflow`)

| Command | Purpose |
|---|---|
| `oflow install [--dry-run] [--force] [--home <dir>]` | Sync 11 skills across Universal/Codex, Claude, and Antigravity dirs + trigger `orca skills install` |
| `oflow init [--preset ...] [--tracker ...]` | Scaffold `.orca-flow.json`, `AGENTS.md` (<=60 lines), `CLAUDE.md` symlink, `.scratch/`, PR template |
| `oflow worker <ticket> [--type ...] [--dry-run]` | Enforce `Blocked by` & `maxConcurrentWorkers`, dispatch isolated Orca worktree (`claude`/`codex`/`antigravity`) |
| `oflow gate [--base <ref>] [--force]` | Fast-skip docs, SHA-256 cached gate, multi-language line-count ratchet, preset checks |
| `oflow review [run\|record\|check\|checklists]` | Trigger context checklists, run cross-vendor review, record/verify `merge-base` `patch-id` |
| `oflow pr [--title ...] [--dry-run]` | Scan diff for secrets, enforce current verdict, flag critical paths, `gh pr create` + `orca reference add` |
| `oflow checkpoint <save\|check\|list\|handoff>` | Atomic `O_EXCL`-locked git checkpoints & secret-safe cross-vendor handoffs |
| `oflow stats <transcript.jsonl> [--strict]` | Audit `<150k` tokens / `<=2` gates / `<=4` subagents for both Claude and Antigravity JSONL logs |
| `oflow site [--port 4173] [--check]` | Serve the static bilingual (`EN` / `VI`) landing page in `site/` |

## License

MIT — see [LICENSE](LICENSE).

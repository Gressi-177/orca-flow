# orca-flow (`oflow`)

[![npm version](https://img.shields.io/npm/v/orca-flow?color=2563eb)](https://www.npmjs.com/package/orca-flow)
[![npm downloads](https://img.shields.io/npm/dm/orca-flow?color=16a34a)](https://www.npmjs.com/package/orca-flow)
[![CI](https://github.com/Gressi-177/orca-flow/actions/workflows/ci.yml/badge.svg)](https://github.com/Gressi-177/orca-flow/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.0.0-339933)](https://github.com/Gressi-177/orca-flow/blob/main/package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/Gressi-177/orca-flow/blob/main/LICENSE)

> **One portable multi-agent engineering workflow CLI + 11 surgical skills for Orca (`Claude` · `Codex` · `Antigravity`).**
>
> Live interactive docs & playbook: https://gressi-177.github.io/orca-flow/

`orca-flow` extracts the high-leverage engineering practices of **Matt Pocock** (grill, ADR/glossary, vertical slices), **Addy Osmani** (machine gates & domain checklists), **Lauren Tan** (real-artifact verification), and **Vskills** (`patch-id` verdicts, `Risk beats size`, `bounded-repair`) into a **zero-dependency Node CLI** built natively for **Orca `v1.4.285+`**.

## Why `orca-flow`?

- **11 surgical skills instead of 95+**: Zero skill-name collisions, zero context bloat, split cleanly between `user-invoked` (`disable-model-invocation: true`) and `model-invoked` worker skills.
- **Flexible 1, 2, or 3-vendor topologies (Solo / Duo / Tri)**: Install and run only `claude`, `codex`, or `antigravity` (`agy`), any pair (e.g. `claude,agy`), or all 3 (`--agents auto|all`). `oflow review` automatically picks a cross-vendor peer when 2–3 agents are enabled, or a fresh-context independent reviewer (`agent:<vendor>-independent`) when running solo.
- **Single-MacBook + Phone ergonomics**: Caps concurrent workers (default `3`), relies on Orca Mobile relay (`worker_done` / Critical Path alerts) instead of terminal polling, and runs isolated browser verification (`VERIFY_PORT` / `VERIFY_DATABASE_URL`).
- **Diagnostics & DAG readiness (`v1.0.0`)**: Run `oflow doctor` to verify host/skill/repo health, `oflow status` to inspect effort ticket DAGs (detecting cycles & ready slices), and `oflow gate --update-baseline` for brownfield line-limit adoption.
- **3-lane PR preflight & secret shield**: `oflow pr` routes diffs into `fast` (docs-only bypass), `standard`, or `critical`, while `oflow review` blocks diffs containing leaked secrets before calling external CLIs.
- **Rebase-safe `patch-id` verdicts**: Computes `git patch-id --stable` from `git merge-base <base> HEAD` so clean rebases preserve review validity while any 1-line edit invalidates it immediately.
- **Works in any project**: A single `.orca-flow.json` adapts `oflow gate` and `verify-app` to Node/TS, Python, Go, Rust, or Mobile (`orca emulator`).

## Quickstart

### Install via `npx` or `npm`

```sh
npx orca-flow@latest install --agents auto
# or install `oflow` globally:
npm install -g orca-flow && oflow install --agents auto
```

### macOS / Linux (From Source)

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
oflow init --preset auto --tracker scratch            # all 3 agents (default)
oflow init --agents agy --preset auto                # 1 agent (solo Antigravity)
oflow init --agents claude,agy --lead claude         # 2 agents (duo Claude + AGY)
oflow agents set codex,agy                           # switch roster anytime
oflow gate
```

## 1, 2, or 3 Agents (`Solo` / `Duo` / `Tri`)

| Setup | Install & Init | Review Routing | Failover & Overrides |
|---|---|---|---|
| **Solo (1 agent)** | `oflow install --agents agy` / `oflow init --agents agy` | Fresh-context `independent` review (`agent:antigravity-independent`) | `oflow checkpoint handoff <slug>` -> fresh worker |
| **Duo (2 agents)** | `oflow install --agents claude,agy` / `oflow init --agents claude,agy` | Automatic `cross-vendor` (`claude ↔ antigravity`) | `oflow worker <ticket> --agent agy` |
| **Tri (3 agents)** | `oflow install --agents all` (or `--agents auto` host detect) | Automatic `cross-vendor` (`claude ↔ codex`, `agy -> codex`) | `oflow agents set <list>` updates `.orca-flow.json` + `CLAUDE.md` |

## CLI Reference (`oflow`)

| Command | Purpose |
|---|---|
| `oflow install [--agents all\|auto\|<list>] [--prune] [--dry-run] [--force] [--home <dir>]` | Sync 11 skills to selected agent dirs + trigger `orca skills install` |
| `oflow init [--agents all\|auto\|<list>] [--lead <agent>] [--preset ...] [--tracker ...]` | Scaffold `.orca-flow.json`, `AGENTS.md` (<=60 lines), conditional `CLAUDE.md` symlink, `.scratch/` |
| `oflow agents [status\|set <agents\|auto\|all>] [--lead ...] [--review-mode ...]` | Inspect host agents, switch 1/2/3-agent topology, and show review routing |
| `oflow doctor [--strict] [--json] [--no-custom]` | Read-only check of Node >= 22, skills sync, installed agents, `baseBranch`, and `AGENTS.md` |
| `oflow status [--json]` | Inspect branch state, review verdict, checkpoints, and `.scratch` ticket DAG readiness & cycles |
| `oflow slice --sync-github [--effort <e>] [--dry-run]` | Sync local `.scratch` vertical slices to GitHub Issues with `#N` dependency rewriting |
| `oflow worker (<ticket>\|#<n>\|gh:<n>\|--ready)` | Enforce `Blocked by` DAG, `Touches:` overlap lock & `maxConcurrentWorkers`, dispatch local/GitHub issue or parallel wave |
| `oflow gate [--base <ref>] [--force] [--update-baseline]` | Fast-skip docs, SHA-256 cached gate, multi-language line-count ratchet + baseline update |
| `oflow hook [status\|install\|uninstall\|run]` | Install/run non-destructive git `pre-push` hook (`oflow gate` + secret scan, chains existing hook) |
| `oflow review [run\|record\|check\|verify-ci\|checklists] [--dry-run] [--json]` | Trigger checklists, scan diff for secrets, run review (`claude`/`codex`/`agy`), verify PR seal in CI |
| `oflow pr [--title ...] [--closes <n>] [--dry-run] [--json]` | Classify `fast`/`standard`/`critical` lane, auto-link `Closes #N`, embed `orca-flow-verdict` seal |
| `oflow checkpoint <save\|check\|list\|handoff>` | Atomic `O_EXCL`-locked git checkpoints & secret-safe cross-vendor handoffs |
| `oflow stats (<file.jsonl> \| --dir <dir> [--compare]) [--strict]` | Audit `<150k` tokens & compare vendor ROI (cache hit, 1st-pass gate) across Claude, Codex, AGY |
| `oflow site [--port 4173] [--check]` | Serve the static bilingual (`EN` / `VI`) landing page in `site/` |
| `oflow --version` | Print installed `orca-flow` version (`v1.3.0`) |

## Roadmap & Changelog

- Product & engineering roadmap (`v1.0` → `v2.0`): see [ROADMAP.md](ROADMAP.md).
- Release history: see [CHANGELOG.md](CHANGELOG.md).

## License

MIT — see [LICENSE](LICENSE).

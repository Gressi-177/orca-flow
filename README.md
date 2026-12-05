# orca-flow (`oflow`)

[![npm version](https://img.shields.io/npm/v/orca-flow?color=2563eb)](https://www.npmjs.com/package/orca-flow)
[![npm downloads](https://img.shields.io/npm/dm/orca-flow?color=16a34a)](https://www.npmjs.com/package/orca-flow)
[![CI](https://github.com/Gressi-177/orca-flow/actions/workflows/ci.yml/badge.svg)](https://github.com/Gressi-177/orca-flow/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20.12.0-339933)](https://github.com/Gressi-177/orca-flow/blob/main/package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/Gressi-177/orca-flow/blob/main/LICENSE)

> **Zero-dependency git guardrails, `PreToolUse` boundary locks, rebase-safe `patch-id` CI seals & session telemetry for Claude Code, Codex, and multi-agent worktrees.**
>
> Live interactive docs & simulator: https://gressi-177.github.io/orca-flow/

`orca-flow` (`oflow`) replaces fragile prompt-only rules with **deterministic Node.js `>= 20.12` built-in guardrails** (zero third-party runtime npm dependencies). Works standalone in any terminal, IDE, or GitHub Actions runner — with first-class support for **Claude Code**, **OpenAI Codex**, **Antigravity (`agy`)**, and optional **Orca** worktree orchestration.

## Try in 5 Seconds (Zero Setup, Read-Only)

Audit your local `~/.claude`, `~/.codex`, and Antigravity JSONL logs over the last 30 days (peak context, prompt-cache hit rate, budget breaches, and top skills) without modifying a single file:

```sh
npx orca-flow@latest stats
```

## Why `orca-flow`?

- **Deterministic `PreToolUse` Guard (`oflow guard install`)**: Blocks cross-worktree file writes outside the active git worktree root (stopping path bleed), blocks writes to `.env` / private key files (`.pem`, `.key`, `id_rsa`, `id_ed25519`), and blocks destructive git commands (`git push --force` to `main`/`master`, `git reset --hard`, `--no-verify`) via exit code `2`.
- **Rebase-Safe `patch-id` Verdicts & CI Seal (`oflow review verify-ci`)**: Computes `git patch-id --stable` from `merge-base` so clean rebases preserve review validity while any post-review diff edit invalidates the PR seal in GitHub Actions.
- **Standalone Worktree Waves (`oflow worker --ready`)**: Launches parallel tickets without overlapping `Touches:` file globs or verification ports using standard `git worktree add` (or native `orca` when installed).
- **Pre-Review & Pre-Push Secret Shield (`oflow hook install`)**: Scans outgoing diffs for leaked tokens/keys before diffs leave your machine to external CLIs or remotes.
- **Line Ratchet + Auto-Shrink (`oflow gate --auto-shrink`)**: Enforces <= 300 code lines per module, caches passing diffs by SHA-256, and automatically shrinks legacy baselines when files are refactored.
- **11 Surgical Skills (Optional)**: Sync cleanly into `~/.agents/skills`, `~/.claude/skills`, and `~/.gemini/config/skills` with zero skill-name collisions (`--dry-run` supported).

## Quickstart

### Install & Enable Guardrails

```sh
# 1. Zero-install session audit across Claude & Codex logs
npx orca-flow@latest stats

# 2. Initialize project guardrails + lock Claude Code PreToolUse hooks
cd your-project
npx orca-flow@latest init --preset auto
npx orca-flow@latest guard install

# 3. Optional: install globally + sync 11 skills
npm install -g orca-flow && oflow install --agents auto
```

## 1, 2, or 3 Agents (`Solo` / `Duo` / `Tri`)

| Setup | Install & Init | Review Routing | Failover & Overrides |
|---|---|---|---|
| **Solo (1 agent)** | `oflow init --agents claude` | Fresh-context `independent` review (`agent:claude-independent`) | `oflow checkpoint handoff <slug>` |
| **Duo (2 agents)** | `oflow init --agents claude,codex` | Automatic `cross-vendor` (`claude ↔ codex`) | `oflow worker <ticket> --agent codex` |
| **Tri (3 agents)** | `oflow init --agents all` | Automatic `cross-vendor` (`claude ↔ codex`, `agy -> codex`) | `oflow agents set <list>` updates `.orca-flow.json` |

## CLI Reference (`oflow`)

| Command | Purpose |
|---|---|
| `oflow stats [<file.jsonl>\|--dir <dir>\|--days <n>\|--all] [--strict] [--json]` | Auto-discover Claude/Codex/AGY logs (or audit a file/dir) for peak tokens, cache hit % & breaches |
| `oflow guard <install\|uninstall\|status\|check> [--global] [--json]` | Install/run Claude Code `PreToolUse` hook (anti-worktree-bleed, `.env`/key shield, git safety) |
| `oflow install [--agents all\|auto\|<list>] [--prune] [--dry-run] [--force]` | Sync 11 skills cleanly across selected agent directories |
| `oflow init [--agents all\|auto\|<list>] [--lead <agent>] [--preset ...] [--tracker ...]` | Scaffold `.orca-flow.json`, `AGENTS.md` (<=60 lines), conditional `CLAUDE.md` symlink |
| `oflow agents [status\|set <agents\|auto\|all>] [--lead ...] [--review-mode ...]` | Inspect host agents, switch 1/2/3-agent topology, and show review routing |
| `oflow doctor [--strict] [--json] [--no-custom]` | Read-only check of Node >= 20.12, git, skill sync, PreToolUse guard & `baseBranch` |
| `oflow status [--json]` | Inspect branch state, review verdict, checkpoints, and `.scratch` ticket DAG readiness |
| `oflow slice --sync-github [--effort <e>] [--dry-run]` | Sync local `.scratch` vertical slices to GitHub Issues with `#N` dependency rewriting |
| `oflow worker (<ticket>\|#<n>\|--ready) [--mode auto\|standalone\|orca] [--dry-run]` | Dispatch single or conflict-free parallel worktrees (`git worktree` standalone or `orca`) |
| `oflow gate [--base <ref>] [--force] [--update-baseline] [--auto-shrink]` | Fast-skip docs, SHA-256 cached gate, multi-language 300-line ratchet + auto-shrink |
| `oflow hook [status\|install\|uninstall\|run]` | Install/run non-destructive git `pre-push` hook (`oflow gate` + secret scan) |
| `oflow review [run\|record\|check\|verify-ci\|checklists] [--dry-run] [--json]` | Trigger checklists, scan diff for secrets, run review, and verify PR seals in CI |
| `oflow pr [--title ...] [--closes <n>] [--dry-run] [--json]` | Classify `fast`/`standard`/`critical` lane, auto-link `Closes #N`, embed `orca-flow-verdict` seal |
| `oflow checkpoint <save\|check\|list\|handoff>` | Atomic `O_EXCL`-locked git checkpoints & secret-safe cross-vendor handoffs |
| `oflow site [--port 4173] [--check]` | Serve the zero-dependency interactive bilingual (`EN` / `VI`) docs & simulator |
| `oflow --version` | Print installed `orca-flow` version (`v1.4.0`) |

## Roadmap & Changelog

- Product & engineering roadmap: see [ROADMAP.md](ROADMAP.md).
- Release history: see [CHANGELOG.md](CHANGELOG.md).

## License

MIT — see [LICENSE](LICENSE).

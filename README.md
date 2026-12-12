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

## 3-Layer Defense-in-Depth Architecture

`orca-flow` protects your repo at three independent layers — **you do not need GitHub CI configured to benefit from `patch-id`**:

```text
Layer 1 · Tool Runtime         Layer 2 · Local Git & PR (No CI Needed)       Layer 3 · GitHub Actions CI (1-Command)
oflow guard install            oflow hook install + oflow pr               oflow init --with-ci
├─ Blocks cross-worktree edit  ├─ pre-push: oflow gate + secret scan       ├─ Scaffolds .github/workflows/orca-flow.yml
├─ Blocks .env / private keys  ├─ oflow pr: verifies local patch-id        ├─ Uses fetch-depth: 0 + pull_request edited
└─ Blocks force-push / --hard  └─ Blocks PR creation if code changed       └─ Verifies seal in advisory or strict mode
   (returns exit code 2)          (keeps valid seal across clean rebase)      (works for mixed AI + human teams)
```

## How Rebase-Safe `patch-id` Seals Work (vs Commit SHA)

When you run `git rebase main`, Git changes the commit's **parent** and **committer timestamp**, producing a brand-new **Commit SHA** even when your diff is identical. `orca-flow` instead hashes only the `+/-` code diff from `merge-base(base, HEAD)` via `git patch-id --stable`:

| Scenario | Commit SHA Lock | Loose `approved` Label | `orca-flow` Local (`oflow pr`) | `orca-flow` GitHub CI (`verify-ci`) |
|---|---|---|---|---|
| **Clean Rebase onto `main`** (same diff) | ❌ Invalidated (wastes tokens re-reviewing) | ✅ Passes | ✅ Still `current` (0 extra tokens) | ✅ `verified` (`exit 0`) |
| **1-Line Post-Review Edit** | ✅ Blocked | ❌ **Danger: merges unreviewed code** | ✅ Blocked (`verdict=stale`) | ✅ `patch-id-mismatch` (`exit 3`) |
| **Rebase Conflict Edit** (diff altered) | ✅ Blocked | ❌ **Danger: merges conflict bugs** | ✅ Blocked (`verdict=stale`) | ✅ `patch-id-mismatch` (`exit 3`) |
| **Docs-Only PR** (`fast` lane) | ❌ Often slowed down | ✅ Passes | ✅ Skips LLM review; scans secrets | ✅ `fast-lane` (`exit 0`) |
| **Teammate Manual PR** (`--mode advisory`) | ✅ Blocked if required | ✅ Passes | ✅ Zero friction (`--stealth` compatible) | ✅ `advisory-unsealed` (`exit 0` after secret scan) |

### What If `patch-id` Mismatches? (2-Command Recovery)

If you pushed an extra fix or resolved a conflict after review, `verify-ci` blocks the merge (`exit 3`). Recover cleanly in 2 commands without duplicating PRs:

```sh
oflow review run   # Re-reviews the updated diff and records the new patch-id
oflow pr           # Updates the existing open PR's <!-- orca-flow-verdict: ... --> seal in-place
```

### Scaffolding or Embedding GitHub CI (`--with-ci`)

Shared repos can generate `.github/workflows/orca-flow.yml` automatically via `oflow init --with-ci` (defaults to `--ci-mode advisory`; pass `--ci-mode strict` to require seals on all code PRs). If you integrate into an existing workflow manually, **both `fetch-depth: 0` and `pull_request.types: [..., edited]` are required** so `merge-base` resolves and PR body re-seals re-trigger CI:

```yaml
name: orca-flow Seal

on:
  pull_request:
    types: [opened, synchronize, reopened, edited]

permissions:
  contents: read

jobs:
  verify-seal:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0   # Required for git merge-base & patch-id
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - run: npx --yes orca-flow@latest gate --force
      - run: npx --yes orca-flow@latest review verify-ci --mode advisory
```

## Why `orca-flow`?

- **Zero-Footprint Team Adoption (`oflow init --stealth` -> `--promote` + `verify-ci --mode advisory`)**: Keep `git status` 100% clean inside `.git/orca-flow/` when your team doesn't use `orca-flow` yet, auto-detect `pnpm`/`bun`/`yarn` & `origin/HEAD`, promote to shared `.orca-flow.json` in 1 command, and adopt CI verification incrementally without blocking teammates' manual PRs.
- **Deterministic `PreToolUse` Guard (`oflow guard install [--global]`)**: Blocks cross-worktree file writes outside the active git worktree root (stopping path bleed), blocks writes to `.env` / private key files (`.pem`, `.key`, `id_rsa`, `id_ed25519`), and blocks destructive git commands (`git push --force` to `main`/`master`, `git reset --hard`, `--no-verify`) via exit code `2`.
- **Rebase-Safe `patch-id` Verdicts & CI Seal (`oflow review verify-ci [--mode advisory|strict]`)**: Computes `git patch-id --stable` from `merge-base` so clean rebases preserve review validity while any post-review diff edit invalidates the PR seal in GitHub Actions.
- **Standalone Worktree Waves (`oflow worker --ready`)**: Launches parallel tickets without overlapping `Touches:` file globs or verification ports using standard `git worktree add` (or native `orca` when installed).
- **Pre-Review & Pre-Push Secret Shield (`oflow hook install`)**: Scans outgoing diffs for leaked tokens/keys before diffs leave your machine to external CLIs or remotes.
- **Line Ratchet + Auto-Shrink (`oflow gate --auto-shrink`)**: Enforces <= 300 code lines per module, caches passing diffs by SHA-256, and automatically shrinks legacy baselines when files are refactored.
- **11 Surgical Skills (Optional)**: Sync cleanly into `~/.agents/skills`, `~/.claude/skills`, and `~/.gemini/config/skills` with zero skill-name collisions (`--dry-run` supported).

## End-to-End Workflow (From Zero to Sealed PR)

### Step 0 — One-Time Machine Setup

```sh
npm install -g orca-flow
oflow install --agents auto
oflow guard install --global
```

### Step 1 — Attach to a Repository (`Stealth` Solo vs `Shared` Team)

**1A. Solo Stealth Mode** (team doesn't use `orca-flow` yet — 0 files added to `git status`):

```sh
cd your-project
oflow init --stealth
oflow hook install
oflow doctor
```

**1B. Shared Team Mode** (or upgrade from stealth later via `oflow init --promote --with-ci`):

```sh
cd your-project
oflow init --preset auto --with-ci   # auto-detects pnpm/bun/yarn, origin/HEAD & writes .github/workflows/orca-flow.yml
oflow hook install
oflow doctor                         # confirms [OK] ci-seal with fetch-depth: 0
```

`--with-ci` defaults to `--ci-mode advisory` (allows unsealed manual PRs after secret scanning while strictly enforcing `patch-id` seals on AI PRs). Pass `--ci-mode strict` for 100% strict enforcement.

**Switch an existing shared setup to stealth**

```sh
oflow init --stealth --dry-run
oflow init --stealth
```

The migration preserves custom settings, copies `AGENTS.md` and scratch data to the Git common directory under `orca-flow/`, and moves the shared config out of the worktree after backing it up there. Existing local files with different contents block the migration. The original scratch files, agent instructions, PR template, and CI workflow remain available for the team to review. If `.orca-flow.json` is tracked, Git shows its deletion, and other worktrees with a shared config continue using it.

To also remove the shared files from the current worktree:

```sh
oflow init --stealth --cleanup-shared --dry-run
oflow init --stealth --cleanup-shared
```

This backs up and removes `AGENTS.md`, the `CLAUDE.md` symlink to it, the orca-flow CI workflow, the PR template, the issue-tracker guide, and migrated files from the default `.scratch/` tracker. Custom scratch directories and standalone `CLAUDE.md` files stay in place. Review the listed deletions before committing them to a shared branch.

### Step 2 — Spec & Conflict-Free Ticket Slicing (Lead AI Chat)

1. `/grill-spec` — stress-test requirements and edge cases before coding.
2. `/slice-tickets` — split the spec into vertical slices with disjoint `Touches:` globs and `Blocked by:` dependencies.
3. Run `oflow status` in Terminal to inspect DAG readiness and overlaps.

### Step 3 — Parallel Worktree Wave, Gate, Review & Sealed PR

```sh
# Launch non-conflicting ready tickets in isolated worktrees
oflow worker --ready

# Inside each worker worktree: check gate, run review, and open PR
oflow gate --auto-shrink
oflow review run
oflow pr   # creates PR or updates open PR seal in-place (auto-targets --base <baseBranch>)
```

### Step 4 — Rebase-Safe CI Seal & Session Telemetry

- GitHub Actions runs `oflow review verify-ci [--mode advisory|strict]` on every PR update.
- Locally, inspect token peaks, cache hit rates, and guardrail breaches across the last 7 days:

```sh
oflow stats --days 7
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
| `oflow init [--agents all\|auto\|<list>] [--lead <agent>] [--preset ...] [--tracker ...] [--stealth\|--promote] [--with-ci] [--ci-mode advisory\|strict]` | Auto-detect `pnpm`/`bun`/`yarn`, worktree repo & `origin/HEAD`; scaffold root files, `.git/orca-flow/` (`--stealth`/`--promote`), or GitHub CI (`--with-ci`) |
| `oflow agents [status\|set <agents\|auto\|all>] [--lead ...] [--review-mode ...]` | Inspect host agents, switch 1/2/3-agent topology, and show review routing |
| `oflow doctor [--strict] [--json] [--offline] [--no-custom]` | Read-only check of Node >= 20.12, npm version, git, skill sync, PreToolUse guard, `ci-seal` (`fetch-depth: 0`), `orca-setup` & `baseBranch` |
| `oflow status [--json]` | Inspect branch state, review verdict, checkpoints, and `.scratch` ticket DAG readiness |
| `oflow slice --sync-github [--effort <e>] [--dry-run]` | Sync local `.scratch` vertical slices to GitHub Issues with `#N` dependency rewriting |
| `oflow worker (<ticket>\|#<n>\|--ready) [--mode auto\|standalone\|orca] [--dry-run]` | Dispatch single or conflict-free parallel worktrees (`git worktree` standalone or `orca`) |
| `oflow gate [--base <ref>] [--force] [--update-baseline] [--auto-shrink]` | Fast-skip docs, SHA-256 cached gate, multi-language 300-line ratchet + auto-shrink |
| `oflow hook [status\|install\|uninstall\|run]` | Install/run portable non-destructive git `pre-push` hook (`oflow gate` + secret scan) |
| `oflow review [run\|record\|check\|verify-ci\|checklists] [--mode strict\|advisory] [--dry-run] [--json]` | Trigger checklists, scan diff for secrets, run review, and verify PR seals in CI (`strict` or mixed-team `advisory`) |
| `oflow pr [--title ...] [--closes <n>] [--update] [--dry-run] [--json]` | Classify `fast`/`standard`/`critical` lane, auto-target `--base`, link `Closes #N`, and embed or update `orca-flow-verdict` seal |
| `oflow checkpoint <save\|check\|list\|handoff>` | Atomic `O_EXCL`-locked git checkpoints & secret-safe cross-vendor handoffs |
| `oflow site [--port 4173] [--check]` | Serve the zero-dependency interactive bilingual (`EN` / `VI`) docs & simulator |
| `oflow upgrade [--check] [--local] [--agents ...] [--dry-run]` | Upgrade the global CLI and skills (or update the project dependency with `--local`) and append missing commit guidance to an existing oflow project's `AGENTS.md` |
| `oflow --version` | Print installed `orca-flow` version (`v1.7.2`) |

## Roadmap & Changelog

- Product & engineering roadmap: see [ROADMAP.md](ROADMAP.md).
- Release history: see [CHANGELOG.md](CHANGELOG.md).

## License

MIT — see [LICENSE](LICENSE).

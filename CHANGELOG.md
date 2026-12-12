# Changelog

All notable changes to `orca-flow` (`oflow`) are documented in this file.

## [1.7.2] — 2026-12-12

### Changed

- `oflow upgrade` appends missing Conventional Commits guidance to existing shared or stealth `AGENTS.md` files while preserving their existing content and recognized commit policies.

## [1.7.1] — 2026-12-12

### Changed

- `oflow init` and `oflow init --stealth` now include Conventional Commits guidance in newly generated `AGENTS.md` files.

## [1.7.0] — 2026-12-12

### Added

- `oflow init --stealth` migrates existing shared settings, agent instructions, and scratch tickets into the Git common directory. It backs up the shared config before removing it and stops if destination files contain different data.
- `oflow init --stealth --cleanup-shared` also backs up and removes the shared workflow files and migrated default scratch data. Use `--dry-run` to preview the migration and cleanup.

### Fixed

- Count only active workers across all pages, respect available capacity, and reconcile merged tickets before dispatch.
- Limit review retries, focus follow-up reviews on changes where safe, and carry non-blocking notes into pull requests.
- Record review usage and improve worker selection when a configured CLI is missing.

## [1.6.0] — 2026-12-10

### Added
- **Update Checker & 1-Command Upgrade (`src/upgrade.mjs`, `oflow upgrade`)**:
  - `oflow upgrade` checks npm for the latest release and updates the global CLI + synced skills cleanly (`oflow upgrade --local` detects `pnpm`/`bun`/`yarn`/`npm` lockfiles to update project `devDependencies`; `--check`, `--dry-run`, `--json`, and `--force` supported).
  - 12-hour cached non-intrusive TTY update reminder (auto-skipped in CI, tests, and `--json` / hook / guard subcommands; disable with `OFLOW_NO_UPDATE_CHECK=1`).
  - `oflow doctor` now checks npm version freshness (`--offline` to skip network check).

## [1.5.1] — 2026-12-10

### Fixed
- **Antigravity (`agy`) Review & Standalone Flags (`src/review.mjs`, `src/worktree-runner.mjs`)**: Ordered `agy --mode plan --sandbox --effort low|high -p <prompt>` so `-p` binds the prompt cleanly with active read-only `plan` mode (removing `--disable-slash-commands`, restoring ~9s reviews), and updated `buildStandaloneLaunchCmd()` to pass `agy -i "Read .orca-flow-brief.md and execute it."`.
- **Automatic Reviewer Failover (`src/agents.mjs`, `src/review.mjs`, `oflow review run`)**: In `reviewMode: "auto"`, if a cross-vendor peer CLI fails (e.g. expired 401 auth or quota/billing), `oflow review run` automatically fails over across remaining enabled peers to fresh-context independent review (`agent:<vendor>-independent`).

## [1.5.0] — 2026-12-10

### Added
- **Zero-Footprint Stealth Mode (`src/init.mjs`, `src/config.mjs`, `oflow init --stealth` & `--promote`)**: Stores configuration, `AGENTS.md`, and `.scratch/` tickets cleanly under `.git/orca-flow/` via `gitCommonDir()` (shared across linked git worktrees, zero tracked or untracked files in `git status`), with one-command migration to root `.orca-flow.json` via `oflow init --promote`.
- **Advisory Team CI Mode (`src/seal.mjs`, `src/review.mjs`, `oflow review verify-ci --mode advisory`)**: Lets teams adopt CI guardrails incrementally — manual human PRs without `<!-- orca-flow-verdict -->` return `state: "advisory-unsealed"` and exit `0` after secret scanning, while sealed AI PRs undergo strict `patch-id` verification.
- **Smart Package Manager, Worktree & Base Branch Detection (`src/init.mjs`)**: Auto-detects `pnpm`, `bun`, `yarn`, or `npm` from lockfiles (`commands.bootstrap`, `commands.doctor`, `commands.fullCheck`), resolves the parent repository name cleanly inside linked worktrees, and detects `origin/HEAD` (e.g., `origin/dev`) as `baseBranch`.
- **Orca Repo Setup Check (`src/doctor.mjs`)**: Verifies configured Orca workspace `setup` scripts (`orca-setup`) alongside stealth `AGENTS.md` placement.

### Changed
- **Portable Git & `PreToolUse` Hooks (`src/hook.mjs`, `src/guard.mjs`)**: Emits machine-independent `oflow`/`npx` commands with fallback instead of hardcoded `/Users/...` runtime paths.
- **Base-Aware PR Creation (`src/pr.mjs`)**: Automatically passes `--base <targetBase>` to `gh pr create` based on resolved `baseBranch`.
- **Step 0 -> Step 4 Onboarding Docs & Interactive Landing Page (`README.md`, `ROADMAP.md`, `site/`)**: Updated walkthrough, bilingual (`EN`/`VI`) playbook recipes, stealth configurator, and 36-asset catalog.

## [1.4.0] — 2026-12-05

### Added
- **Claude Code `PreToolUse` Guardrail (`src/guard.mjs`, `oflow guard`)**: Deterministic hook (`exit 2` block) preventing cross-worktree file writes outside the active git worktree root, blocking writes to `.env` / private key files (`.pem`, `.key`, `id_rsa`, `id_ed25519`), and blocking destructive git commands (`git push --force` to `main`/`master`, `git reset --hard`, `--no-verify` / `OFLOW_SKIP_HOOK=1`).
- **Zero-Argument Host Session Telemetry (`src/stats-host.mjs`, `oflow stats`)**: Running `npx orca-flow stats` with no arguments auto-discovers Claude Code (`~/.claude/projects`), Codex (`~/.codex/sessions`), and Antigravity logs over the last 30 days (`--days N` / `--all`) to report peak tokens, cache hit rates, and top skills.
- **Standalone Git Worktree Mode (`src/worktree-runner.mjs`, `oflow worker --mode`)**: Automatically falls back to standard `git worktree add` + clean `.orca-flow-brief.md` when Orca is not installed (`auto` | `standalone` | `orca`).
- **Auto-Shrinking Line Ratchet (`oflow gate --auto-shrink`)**: Automatically removes refactored files from `.orca-flow-ratchet.txt` once below the 300-line ceiling.

### Changed
- **Crash-Proof JSONL Parsing (`src/stats.mjs`)**: Safely skips partial/truncated active JSONL lines instead of failing with `SyntaxError`, and skips `transcript_full.jsonl` duplicates.
- **Valid Claude CLI Model Flags (`src/worker.mjs`)**: Maps `sonnet`/`opus` directly to valid CLI aliases instead of invalid placeholder strings.
- **Broadened Node.js Support (`>= 20.12.0`)**: Verified across Node 20 LTS and Node 22 in CI.
- **Rebuilt Interactive Documentation (`site/`)**: Removed all external CDN scripts (Lenis/GSAP), fixed mobile `390px` horizontal overflow, and added live `oflow stats` / `oflow guard` interactive terminal demos.

## [1.3.0] — 2026-12-04

### Added
- **GitHub Issue Tracker Adapter (`src/tracker-github.mjs`, `oflow worker #42`, `oflow slice --sync-github`)**: Fetches GitHub Issues via `gh issue view`, enforces open `Blocked by:` `#N` dependencies, materializes tickets under `.git/orca-flow/github-issues/` without dirtying the working tree, syncs local `.scratch` slices to GitHub Issues idempotently, and auto-links `Closes #N` in `oflow pr`.
- **Effort-Wide Multi-Vendor ROI Benchmark (`oflow stats --dir <logs> [--compare]`)**: Calculates per-session `cacheHitRate` across Claude, Codex, and Antigravity transcripts and aggregates directory-level vendor benchmarks (`avgPeak`, `maxPeak`, `avgCacheHitPct`, `firstPassGatePct`, `avgGates`, `budgetPassPct`) while skipping nested `subagents/` sidechains as standalone sessions.

## [1.2.0] — 2026-12-04

### Added
- **Conflict-Free Wave Dispatch (`src/wave.mjs`, `oflow worker --ready`)**: Parses `Touches:` globs on tickets, checks symmetric glob overlap (`patternsOverlap`, `checkWaveConflicts`) against both active (`in-progress`) and selected tickets, allocates distinct `VERIFY_PORT` values across efforts, and dispatches parallel waves up to `maxConcurrentWorkers`.
- **Active Scope & Overlap Visibility (`src/status.mjs`)**: Classifies `in-progress` / `running` / `active` tickets separately from `ready`, surfaces `OVERLAP` pairs in `oflow status`, and blocks conflicting single-ticket dispatch unless `--force` is passed.

## [1.1.0] — 2026-12-04

### Added
- **1-Line `npx` Distribution & Release Workflow**: Added `"files"` whitelist, `"keywords"`, and `"prepack"` check in `package.json`, plus `.github/workflows/release.yml` for tag-triggered npm provenance publishing (`npx orca-flow@latest install --agents auto`).
- **Non-Destructive Git Hooks (`src/hook.mjs`, `oflow hook`)**: Added `oflow hook <status|install|uninstall|run>` for `pre-push` (`oflow gate` + outgoing diff secret scan), chaining pre-existing user hooks cleanly and respecting `OFLOW_SKIP_HOOK=1` and `git rev-parse --git-path hooks`.
- **Server-Side CI Verdict Seal (`src/seal.mjs`, `oflow review verify-ci`)**: `oflow pr` embeds `<!-- orca-flow-verdict: ... -->` into PR bodies, and `oflow review verify-ci` recomputes `merge-base` `patch-id`, scans for secrets, and enforces `fast` / `standard` / `critical` lanes inside `.github/workflows/ci.yml`.

## [1.0.0] — 2026-12-04

### Added
- **Flexible 1-, 2-, and 3-agent topologies (`Solo` / `Duo` / `Tri`)**: Added `src/agents.mjs` and `oflow agents [status|set]` with canonical normalization (`agy` / `gemini` -> `antigravity`, `claude-code` -> `claude`, `openai` -> `codex`) and `--agents auto` host detection.
- **Health & Setup Diagnostics (`oflow doctor`)**: Added read-only `src/doctor.mjs` checking Node >= 22, git repository, skill sync & symlinks for enabled vendors, installed agent CLIs/configs, `baseBranch`, `AGENTS.md <= 60` lines, `CLAUDE.md` symlink, and `commands.doctor` (with `OFLOW_IN_DOCTOR` recursion guard).
- **Effort & DAG Dashboard (`oflow status`)**: Added `src/status.mjs` summarizing branch state, review verdict, checkpoints, and `.scratch/<effort>/issues/*.md` DAG readiness (`done` / `ready` / `blocked` / `invalid`) plus 3-color cycle detection.
- **Brownfield Ratchet Baseline (`oflow gate --update-baseline`)**: Added `updateRatchetBaseline()` to snapshot or prune `.orca-flow-ratchet.txt` cleanly.
- **CLI Version & Machine JSON Flags**: Added `oflow --version` (`-v`, `version`) backed by `KIT_VERSION`, plus `--json` support across `oflow doctor`, `oflow status`, `oflow review check|run`, and `oflow pr --dry-run`.
- **Codex Transcript Support in `oflow stats`**: Parses Codex JSONL logs (`turn_context`, `event_msg` `token_count`, `response_item` `function_call`) alongside Claude and Antigravity, reading thresholds from `.orca-flow.json`.

### Changed
- **3-Lane PR Preflight (`oflow pr`)**: Classifies PRs into `fast` (docs/ignored files only — skips LLM review requirement while keeping dirty-tree & secret checks), `standard`, and `critical`, reporting triggered checklists and reviewer tags.
- **Pre-Review Secret Shield (`oflow review`)**: Scans the `merge-base...HEAD` diff with `scanSecrets` before sending diffs to external CLIs (`claude`, `codex`, `agy`), and adapts review mode between cross-vendor (2–3 agents) and fresh-context independent (1 agent).
- **Transitive Cycle Guard (`oflow worker`)**: Added transitive `Blocked by` cycle detection and `--agent` failover override with `Agent: auto` support.
- **Skills & Interactive Site (`v1.0.0`)**: Updated all 11 skills to `version: 1.0.0`, added interactive Active Agents configurator + `Copy Init CLI` + 27-asset catalog on `site/`.

## [0.1.0] — 2026-12-04

- Initial release of `oflow` CLI, 11 engineering skills, 4 checklists, rebase-safe `patch-id` verdicts, atomic `O_EXCL` checkpoints, and bilingual static landing page.

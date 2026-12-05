# Changelog

All notable changes to `orca-flow` (`oflow`) are documented in this file.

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

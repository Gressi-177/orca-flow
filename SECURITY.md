# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `1.3.x` | Yes |
| `< 1.3.0` | No |

## Security Model

`orca-flow` executes locally alongside developer git repositories, worktrees, and AI coding CLIs (`claude`, `codex`, `antigravity`). Key security boundaries include:

- **Zero runtime npm dependencies**: Eliminates third-party transitive supply-chain risk.
- **Pre-review & pre-push secret scanning (`src/git.mjs`)**: Blocks high-entropy tokens and private keys before diffs are passed to external LLM CLIs or pushed to remotes.
- **Host directory isolation (`src/install.mjs`)**: Backs up pre-existing skill directories before linking and supports `--dry-run` / `--home` scoping.
- **Atomic locking (`src/lock.mjs`)**: Uses `O_EXCL` lockfiles and atomic rename operations for checkpoints and state files.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities (such as command injection, symlink traversal, secret-scanner bypasses, or verdict-seal spoofing).

Instead, report vulnerabilities privately via **[GitHub Private Vulnerability Reporting](https://github.com/Gressi-177/orca-flow/security/advisories/new)**. Include minimal reproduction steps and affected command/file paths; we aim to triage reports within 72 hours.

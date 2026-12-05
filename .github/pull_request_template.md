## Summary

<!-- Describe what this PR changes and why. -->

## Verification (`npm run prepack`)

- [ ] `npm test` passes
- [ ] `node bin/oflow.mjs gate --force` passes (all `src/*.mjs` modules remain under 300 code lines)
- [ ] `node bin/oflow.mjs site --check` passes

## Guardrails

- [ ] Zero external npm dependencies added (Node `>= 20.12` built-ins only)
- [ ] No hardcoded `/Users/` or `/home/` paths inside `skills/`
- [ ] Critical Path check: does this PR touch `src/install.mjs`, `src/lock.mjs`, or `src/git.mjs`?
  - [ ] No critical paths touched
  - [ ] Yes — requires explicit maintainer review

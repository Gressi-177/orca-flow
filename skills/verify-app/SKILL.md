---
name: verify-app
version: 1.7.2
description: Prove changes on the real application surface (Web browser, HTTP server, CLI, or mobile emulator) with isolated ports/databases and captured artifacts.
---

# Verify App

"Tests pass" alone is not behavior proof for user-facing flows or integrations.

## Surface guide

- **Web / SaaS**: Launch the built app against a seeded local DB using isolated `VERIFY_PORT` and `VERIFY_DATABASE_URL`. Drive real user flows via Playwright or Orca browser (`orca ports`, `orca tab create`, `orca snapshot`, `orca screenshot`), check console/server logs, and verify DB state afterward.
- **Backend / API**: Start the real server process on an ephemeral port, execute real HTTP/webhook requests against it, and assert persisted state plus clean teardown.
- **Mobile**: Use Orca's `orca emulator` skill (`attach`, `tap`, `type`, `screenshot`, accessibility tree, and logcat).
- **CLI**: Execute the compiled binary in a clean temp directory with real git state.

## Proof standards

- Drive the user-visible path; never call test-only bypass endpoints.
- Keep missing coverage explicit; never weaken assertions to force green.
- Attach concrete evidence (logs, screenshots, exit codes) to the PR body.

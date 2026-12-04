# Database Migrations Checklist

Consulted automatically when changed paths touch migrations, SQL files, or schema definitions.

- **Append-only history**: Never edit or rename an already-merged migration; always create a new numbered file.
- **Rolling-deploy compatibility**: Startup migrations apply before new containers take traffic while old containers still run. Add new columns/tables first; drop or rename only in a subsequent PR after callers migrate.
- **Destructive ops**: Any `DROP`, `DELETE`, `TRUNCATE`, or lossy type cast flags the PR as a Critical Path waiting for explicit human approval.
- **Indexes & transactions**: New foreign keys and hot query predicates carry matching indexes; verify safe single-transaction execution (or explicit non-transactional strategy for `CONCURRENTLY`).

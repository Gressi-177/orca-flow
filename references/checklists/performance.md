# Performance & Concurrency Checklist

Consulted automatically when changed paths touch workers, cron loops, queues, caches, or heavy queries.

- **Bounded work**: Loops, retries, and pagination queries enforce explicit upper limits and timeouts.
- **No N+1 or lock contention**: Batch queries where possible; keep transactions short and lock acquisition ordered to prevent deadlocks.
- **Idempotency**: Retried jobs, webhook handlers, and checkpoints converge safely on the same final state without duplicate side effects.
- **PR disclosure**: Note any cron frequency increase, new DB queries on hot paths, or third-party rate-limit impact in the PR description.

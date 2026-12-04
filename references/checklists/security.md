# Security & Auth Checklist

Consulted automatically when changed paths match auth, tokens, sessions, webhooks, secrets, or callbacks.

- **Boundary validation**: Untrusted external payloads (webhooks, query params, JWTs, OAuth callbacks) are schema-validated and size-bounded before hitting domain logic.
- **Signature & timing safety**: Webhook HMACs and API secrets use constant-time comparison; replay timestamps/nonces are checked where supported.
- **Secret isolation**: Zero hardcoded tokens, private keys, or `.env` values in diffs, logs, PR bodies, or error messages.
- **Least privilege & authz**: Ownership and role checks run server-side on every mutation, never trusting client-supplied IDs alone.
- **Token lifecycle**: Stored credentials use authenticated encryption (`AES-256-GCM` or platform KMS) and fail loudly on key mismatch.

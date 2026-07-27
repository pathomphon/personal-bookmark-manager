# Backend foundation design transcript

This is an intentionally concise, sanitized process record. It preserves the useful imperfect reasoning rather than presenting a fictional straight line.

> Initial thought: discovery can tell the inspector where JWKS lives.

Correction: discovery is untrusted observation for this command. Runtime `OIDC_JWKS_URI` remains the only key-fetch authority; the report only says whether discovery agreed exactly.

> Initial thought: decode a sample token first, then report whether it looks right.

Correction: decoded claims are not evidence. The inspector verifies the environment-only access token through the production `JoseOidcVerifier` and trusted remote JWKS first. Only then can it report safe protected-header values and booleans; it never emits subject or claims.

> Initial thought: a key outage is a single failure mode.

Correction: unknown `kid` is authentication failure. Timeout, refusal, non-success HTTP, and malformed JWKS are dependency failures. A cached matching key can work during an outage before expiry; refresh after expiry can fail with 503.

> Initial thought: the test database can share a normal local URL.

Correction: test and application databases must be separate. A reset requires an ephemeral, purpose-named target and explicit `ALLOW_TEST_DATABASE_RESET=true`, plus repeated target and Docker-label checks.

> Initial thought: documentation can say the integration suite passed once implementation looks complete.

Correction: evidence must be traceable. This task records exact commands and `not run` reasons when tenant configuration, smoke token, or Docker evidence are unavailable. Owner CRUD privacy remains not implemented.

Secrets, tokens, private keys, passwords, connection strings, and personal claims were intentionally excluded.

## Verification-process evidence

The root verification sequence completed against the synthetic disposable E2E target before the CI commit. At `2026-07-27T09:52:44Z`, the guarded E2E command was rerun at tested commit `6614728bb4ac5f62a349ef8d5b2fc1830bf2cb61` and exited zero; the HEAD checked immediately afterward was unchanged. The runner created and then removed only the label-validated test container, volume, and network.

The nested Vitest summary is intentionally captured by the cleanup-safe runner, so the observed command evidence is its zero exit status; the inspected E2E suite defines 29 cases. Tenant discovery and real access-token inspection were not run because their runtime variables were absent. No token was supplied, logged, or replaced with an ID token.

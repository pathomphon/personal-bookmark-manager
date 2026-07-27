# Backend Foundation Design

## Purpose

Build the smallest production-shaped backend foundation that makes the repository's security claims runnable. This phase establishes NestJS, Prisma, separate PostgreSQL environments, OIDC access-token verification, `/health`, `/me`, and a root end-to-end command. It deliberately stops before Collection and Bookmark CRUD.

The immediate outcome is a real `npm run test:e2e` command that can close the provisional evidence gap in the privacy-review skill without pretending that owner isolation has already been implemented.

## Scope

This phase includes:

- An npm workspace prepared for `backend/` now and `frontend/` later.
- A NestJS API with configuration, authentication, database, health, and current-user modules.
- A Prisma schema and initial PostgreSQL migration for Collection and Bookmark.
- Separate development and disposable E2E PostgreSQL services.
- A global OIDC authentication guard with one explicit public infrastructure route.
- A loopback remote-JWKS fixture and authentication/dependency E2E coverage.
- Root lint, type-check, build, unit, integration, E2E, and verification commands.
- CI and traceable verification evidence.
- Safe discovery and real-token observation workflows.

This phase does not include:

- Collection or Bookmark HTTP CRUD.
- Cross-owner CRUD evidence.
- Frontend scaffolding.
- Sharing, public links, or ACLs.
- A claim that real-tenant OIDC works until the discovery and token smoke checks have actually run.

## Selected approach

Use a thin security foundation before implementing business routes. This is preferred over a Collection vertical slice because it closes the repository's current runnable-evidence gap with a smaller review surface. It is preferred over building the full backend because authentication, database lifecycle, and evidence integrity can be validated independently before owner-scoped queries are introduced.

## Repository structure

```text
package.json
package-lock.json
compose.yaml
.env.example
.github/workflows/ci.yml
scripts/run-e2e.mjs
backend/
  package.json
  prisma/
    schema.prisma
    migrations/
  src/
    main.ts
    app.module.ts
    config/
    auth/
    database/
    health/
    me/
  test/
    e2e/
    integration/
    support/
API_DESIGN.md
DECISIONS.md
AI_WORKFLOW.md
transcripts/
```

The implementation plan may split a listed directory into focused files, but each file must retain one clear responsibility. The root package owns orchestration; the backend package owns application and test code.

## Runtime architecture

The Nest application contains these boundaries:

- **Configuration:** parses and validates environment input before the application starts.
- **Authentication:** extracts Bearer credentials, verifies JWTs against a trusted JWKS, classifies verification failures, and creates `CurrentUser`.
- **Database:** owns the Prisma client, connectivity checks, and database dependency error classification.
- **Health:** exposes the sole public route and reports generic PostgreSQL readiness.
- **Me:** exposes the authenticated subject without loading a database record.

All application routes are protected through a global guard. `GET /health` is marked as an explicit public exception. Future public infrastructure routes require API documentation and an explicit decorator rather than relying on an unprotected-by-default controller.

## Configuration contract

Required runtime configuration:

- `NODE_ENV`: one of `development`, `test`, or `production`.
- `DATABASE_URL`: a supported PostgreSQL URL.
- `OIDC_ISSUER`: the exact expected issuer identifier.
- `OIDC_AUDIENCE`: a non-empty API audience.
- `OIDC_JWKS_URI`: the trusted remote JWKS endpoint.
- `OIDC_ALLOWED_ALGORITHMS`: a non-empty server-side allowlist.
- `OIDC_MAX_TOKEN_AGE_SECONDS`: a positive integer selected from tenant evidence.
- `OIDC_CLOCK_TOLERANCE_SECONDS`: a non-negative bounded integer.

Production requires HTTPS for `OIDC_ISSUER` and `OIDC_JWKS_URI`. Test permits HTTP only on a loopback host for the local fixture. Development may use HTTP only on a loopback host. The JWKS URI is never derived from a request, token header, or token claim.

Issuer comparison is exact. The application does not add or remove a trailing slash and rejects query or fragment components. The configured value must agree with discovery metadata and the verified token's `iss` claim.

Configuration format errors fail startup. A valid configuration whose database or JWKS dependency later becomes unavailable is handled at request time according to the dependency error policy.

## OIDC verification pipeline

For every protected request:

1. Require exactly one Bearer credential in the `Authorization` header.
2. Parse `kid` and `alg` from the protected header as untrusted selection input.
3. Reject an `alg` that is absent from `OIDC_ALLOWED_ALGORITHMS`.
4. Select a public verification key from the configured trusted JWKS.
5. Verify the signature while passing the server-side algorithm allowlist to `jose`.
6. Require and validate the exact issuer and expected audience.
7. Require numeric `exp` and reject an expired token.
8. Validate numeric `nbf` when present and reject a token that is not active.
9. Require numeric `iat` and validate maximum age and future issuance through `maxTokenAge` and clock tolerance.
10. Require `sub` to be a non-empty string after cryptographic and claims verification.
11. Create the internal identity as `CurrentUser { subject }`.

The protected header is never trusted to choose the permitted algorithm. `decodeJwt` or header decoding alone never authorizes a request. Identity is never accepted from a custom header, route parameter, query parameter, request body, or client-provided `ownerId`.

## Remote JWKS policy

Create one `createRemoteJWKSet` resolver for the configured URI and reuse it across requests. Configure finite timeout, cache lifetime, and cooldown values. The resolver may use a fresh cached key without a network call and may refresh after an unknown `kid` when cooldown permits.

Expected behavior:

- A valid token whose matching key remains in a fresh cache can still verify during a JWKS outage.
- A request that needs the first fetch, an expired-cache refresh, or a new key fails closed if JWKS is unavailable.
- An unknown `kid` after a successful JWKS response containing no matching trusted key is an invalid credential.
- A timeout, connection refusal, non-200 response, or malformed JWKS required for verification is a dependency failure.
- The implementation does not opt in to unbounded attempts across multiple matching keys.
- Logs contain an error category and correlation context only. They never contain a token, token payload, subject, key material, or low-level cryptographic detail.

Rotation tests must record the observed behavior around `cooldownDuration` and `cacheMaxAge`; documentation must not claim that every JWKS outage produces the same result.

## Foundation API contract

### `GET /health`

- Authentication: public, explicit infrastructure exception.
- Dependency: PostgreSQL readiness only; it does not proactively fetch JWKS.
- Success: `200` with `{ "status": "ok" }`.
- Database unavailable: `503` with `{ "statusCode": 503, "code": "SERVICE_UNAVAILABLE", "message": "Service temporarily unavailable" }`.
- Prohibited output: database URL, hostname, exception text, stack, credentials, or topology.

### `GET /me`

- Authentication: required through the global OIDC guard.
- Success: `200` with `{ "subject": "validated-subject" }`.
- Database dependency: none.
- Identity source: validated OIDC `sub` only.

Status: Foundation contract. The endpoint currently returns only the validated OIDC subject. Additional display claims may be considered after inspecting an actual tenant-issued token, but authorization will continue to use subject only.

## Error policy

The public error shape is stable:

```json
{
  "statusCode": 401,
  "code": "AUTHENTICATION_REQUIRED",
  "message": "Authentication required"
}
```

| Failure category | HTTP status | Code | Public message |
|---|---:|---|---|
| Missing Bearer token | 401 | `AUTHENTICATION_REQUIRED` | Authentication required |
| Invalid Authorization format | 401 | `AUTHENTICATION_REQUIRED` | Authentication required |
| Malformed, invalid, or expired token | 401 | `AUTHENTICATION_REQUIRED` | Authentication required |
| Wrong issuer, audience, or algorithm | 401 | `AUTHENTICATION_REQUIRED` | Authentication required |
| Missing or invalid `sub` | 401 | `AUTHENTICATION_REQUIRED` | Authentication required |
| Unknown `kid` after a normal JWKS response | 401 | `AUTHENTICATION_REQUIRED` | Authentication required |
| JWKS timeout, refusal, non-200, or malformed response | 503 | `SERVICE_UNAVAILABLE` | Service temporarily unavailable |
| Database unavailable | 503 | `SERVICE_UNAVAILABLE` | Service temporarily unavailable |
| Unexpected internal error | 500 | `INTERNAL_SERVER_ERROR` | Internal server error |

The server may retain sanitized internal diagnostics, but the response does not expose cryptographic or dependency detail.

## PostgreSQL and Prisma design

Development and E2E use separate PostgreSQL services, ports, database names, Compose project names, and storage lifecycles. Development uses a persistent named volume. E2E uses a disposable volume owned by the fixed E2E Compose project.

The initial migration creates:

- `Collection`: `id`, `name`, `ownerId`, `createdAt`, `updatedAt`.
- `Bookmark`: `id`, `url`, `title`, optional `notes`, nullable `collectionId`, `ownerId`, `createdAt`, `updatedAt`.
- UUID primary keys generated by the application/Prisma and stored as PostgreSQL `uuid` values.
- OIDC subjects stored as text without assuming a UUID or email format.
- UTC-aware creation and update timestamps stored as PostgreSQL `timestamptz` values.
- Owner-oriented indexes required by future scoped queries.
- A nullable Bookmark-to-Collection foreign key using `ON DELETE SET NULL`.

These structures support future owner-scoped access but do not themselves prove privacy. Privacy remains an application invariant: future list, lookup, mutation, filter, nested, and relation queries must include the validated owner subject.

Database connectivity is not a global application-startup dependency after configuration validation. `/me` remains independent of PostgreSQL. Health readiness and future database-backed routes fail with `503` when PostgreSQL is unavailable.

## Safe E2E database lifecycle

The cross-platform Node orchestrator is the only root entry point that may reset or remove E2E database resources. Before any destructive migration, reset, container removal, or volume removal, it validates all of the following:

- `NODE_ENV` is exactly `test`.
- `ALLOW_TEST_DATABASE_RESET` is exactly `true`.
- The URL protocol is PostgreSQL.
- The hostname is in the explicit test allowlist.
- The port equals the configured E2E port.
- The database name equals the fixed E2E database name.
- The URL does not equal a known development or production target.
- Docker resources carry the expected E2E Compose project and service labels before cleanup.

Prefer a new disposable database plus `prisma migrate deploy` over `prisma migrate reset`. The lifecycle is:

1. Start `postgres-test` under the fixed E2E Compose project.
2. Wait for PostgreSQL readiness.
3. Parse and validate the E2E `DATABASE_URL`.
4. Apply all Prisma migrations from an empty database.
5. Run E2E tests.
6. Capture the test exit code.
7. Stop the E2E container and remove its disposable volume in a `finally` block.
8. Return the original test exit code and report cleanup failure separately without masking the test result.

Cleanup is best effort but strictly targeted. It must not address the default development Compose project or an unverified container or volume.

## Test identity and JWKS fixture

Each E2E process generates an ephemeral asymmetric signing key pair. No private key is committed. The fixture uses fixed safe values for `kid`, issuer, audience, and Alice/Bob subjects and serves the public JWK from a loopback JWKS endpoint.

Tokens pass through the same Bearer extraction, global guard, remote JWKS resolver, `jwtVerify`, claim validation, error mapping, and `CurrentUser` creation used in production. The fixture can change responses to simulate rotation, unknown keys, timeout, connection failure, malformed JSON, and HTTP failure.

## Minimum test matrix

Health and dependency isolation:

- `/health` without a token succeeds while PostgreSQL is available.
- `/health` returns generic `503` without database details while PostgreSQL is unavailable.
- PostgreSQL unavailable while JWKS is available does not prevent a valid `/me` response.

Bearer and JWT validation:

- Missing header, Basic scheme, empty Bearer credential, and malformed JWT return uniform `401`.
- Unknown `kid` after a normal JWKS response returns `401`.
- Invalid signature and unsupported algorithm return `401`.
- Wrong issuer or audience returns `401`.
- Expired token and future `nbf` return `401`.
- Missing, invalid, or future/too-old `iat` according to configured age policy returns `401`.
- Missing or empty `sub` returns `401`.
- A valid signed token returns `200` from `/me` with its subject.
- Header, query, or body input cannot override the validated subject.

JWKS dependency behavior:

- Timeout, connection refusal, malformed response, and HTTP 500 return `503` when verification requires a fetch.
- A valid token can use a matching fresh cached key while the JWKS server is unavailable.
- The same dependency outage returns `503` when the cache has expired and refresh is required.
- Rotation and unknown-key behavior is tested on both sides of the cooldown window.
- Public errors and logs do not expose token or cryptographic detail.

The test suite must distinguish failed credentials from unavailable infrastructure. It must not map every JOSE error to one status without classification.

## Root commands and CI

Root commands include:

```text
npm run lint
npm run typecheck
npm run build
npm test
npm run test:integration
npm run test:e2e
npm run verify
```

`npm run verify` runs lint, type-check, build, unit, integration, and E2E checks in the same sequence used by CI. CI starts from a clean checkout with `npm ci`, uses only the E2E PostgreSQL project, and does not publish token, environment secret, database URL, or private-key material in logs or artifacts.

## OIDC discovery evidence

Before claiming compatibility with the supplied tenant, inspect its discovery document and trusted JWKS and record:

- Observation time in UTC and the code commit under evaluation.
- The configured discovery URL.
- Whether `issuer` exactly matches configuration.
- Presence and safe values of `authorization_endpoint`, `token_endpoint`, and `jwks_uri`.
- `response_types_supported`.
- `code_challenge_methods_supported`, including whether `S256` is present.
- `id_token_signing_alg_values_supported`, labeled as ID-token context only.
- JWKS retrieval result, observed public `kid` identifiers, key types, and declared algorithms.

The ID-token signing metadata is not used as a substitute for the access-token algorithm allowlist. The protected header of an actual access token and the trusted JWKS must be inspected separately.

If the tenant issues an opaque access token, or a JWT that cannot satisfy this resource-server contract, implementation stops and records a revised decision before changing authentication. It must not silently substitute an ID token, decode an unverifiable token, or weaken issuer, audience, algorithm, age, or subject checks.

## Real access-token evidence

Real-token inspection receives the token through an ignored local environment value rather than a command-line argument. The inspection command never prints or stores the raw token, subject, or personal claims.

Record only:

- Observation time and code commit.
- Safe protected-header values: `typ`, `alg`, and whether `kid` is present.
- Whether `alg` is in the server allowlist.
- Presence, type, and comparison result for `iss`, `aud`, `exp`, optional `nbf`, `iat`, and non-empty `sub`.
- Signature-and-claims verification result.
- `/me` smoke result.
- Confirmation that authorization identity came only from the validated subject.
- Confirmation that the raw token and subject value were not retained.

If tenant inspection cannot run, documentation states `not run` with the reason and does not claim real-OIDC verification.

## Traceable verification evidence

`API_DESIGN.md` contains a `Verification evidence` section. Each record includes:

- The exact code commit checked out when verification ran.
- UTC timestamp.
- Exact command, including `npm run test:e2e` for E2E evidence.
- Per-category result for authentication E2E, JWKS dependency cases, health dependency isolation, and owner CRUD privacy.
- A tracked sanitized report path or CI run reference when available.
- The API contract revision.

Owner CRUD privacy is recorded as `not implemented in this phase`, not passed. A result may be marked passed only from the actual command output. Failed and unrun categories remain explicit with a reason.

Because a commit cannot contain its own final SHA, verification runs against a completed code commit. A follow-up documentation commit records that tested SHA. Older evidence is retained; a later run appends a new record rather than rewriting historical results.

Before the first run, `API_DESIGN.md` states that verification has not yet run rather than containing fake values or unfilled placeholders.

## Documentation and agent evidence

- `API_DESIGN.md` owns route, error, dependency, and traceable verification contracts.
- `DECISIONS.md` records PostgreSQL, workspace, OIDC, algorithm, token-age, issuer, JWKS, and test-database safety decisions.
- `AI_WORKFLOW.md` records decomposition, corrections from review, commands actually run, failures, and recovery.
- `transcripts/` preserves real prompts and substantive output while redacting secrets only.
- `README.md` explains prerequisites, environment setup, Docker usage, migrations, root commands, completed scope, and deferred owner CRUD.
- `.env.example` contains placeholders only.

No document may contain the confidential brief, supplied password, live token, cookie, private key, database credential, or personal subject.

## Git integration

Work occurs on `codex/backend-foundation`, created from `develop`, in a separate worktree. Design, implementation plan, scaffold, database, authentication, tests, corrections, and evidence use meaningful commits.

After the backend branch passes review, its commits are integrated with `codex/agentic-setup`. The privacy skill is rerun against the real root E2E command. Only a truthful final GREEN result permits the combined work to merge into `develop`; `main` remains unchanged until a verified submission candidate exists.

## Completion criteria

This phase is complete when:

- The initial migration applies reproducibly to an empty disposable PostgreSQL database.
- The E2E runner refuses unsafe targets before destructive operations.
- `/health` and `/me` match their documented contracts.
- The approved authentication, JWKS, cache, health, and dependency matrix passes through the production-shaped pipeline.
- Cached-key behavior is documented from observed tests.
- Root verification and CI use the same check sequence.
- `API_DESIGN.md` contains exact tested-commit evidence rather than a summary claim.
- Discovery and real-token evidence are recorded safely or explicitly marked not run.
- The privacy skill is reevaluated using a real root command.
- No confidential input, live credential, token, personal subject, or private key is tracked.
- Owner CRUD privacy remains explicitly deferred until resource routes and cross-owner tests exist.

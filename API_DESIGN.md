# API design

## Foundation contract

All routes are protected by the global OIDC access-token guard unless explicitly marked public. The only public route in this foundation is `GET /health`.

### `GET /health`

This route is public and is a PostgreSQL readiness probe.

| Outcome | Response |
| --- | --- |
| PostgreSQL is reachable | `200 {"status":"ok"}` |
| PostgreSQL is unavailable | `503 {"statusCode":503,"code":"SERVICE_UNAVAILABLE","message":"Service temporarily unavailable"}` |

The failure body intentionally has no hostname, port, database name, driver error, or connection string.

### `GET /me`

This protected foundation-contract endpoint accepts one strict `Authorization: Bearer <access token>` credential. It verifies the configured algorithm allowlist, exact issuer, configured audience, signature through the trusted configured JWKS URI, required `exp`, required `iat`, optional `nbf`, maximum token age, clock tolerance, and a non-empty `sub`.

On success it returns exactly `200 {"subject":"<verified access-token sub>"}`. Query parameters, request bodies, headers such as `X-User-Id`, and any unverified token data cannot select the response identity. This endpoint does not query PostgreSQL.

### Stable error contract

| Condition | Status | Body |
| --- | ---: | --- |
| Missing, malformed, invalid, expired, wrong issuer/audience, unsupported-algorithm, or unknown-key access token | 401 | `{ "statusCode": 401, "code": "AUTHENTICATION_REQUIRED", "message": "Authentication required" }` |
| Trusted JWKS timeout, connection failure, malformed response, or non-success response | 503 | `{ "statusCode": 503, "code": "SERVICE_UNAVAILABLE", "message": "Service temporarily unavailable" }` |
| PostgreSQL failure while checking health | 503 | `{ "statusCode": 503, "code": "SERVICE_UNAVAILABLE", "message": "Service temporarily unavailable" }` |

Unexpected application errors retain the framework’s normal 500 behavior and are not a public authentication contract.

## OIDC dependency boundaries

Runtime configuration is authoritative: the issuer is compared exactly and retained without trailing-slash normalization. The remote JWKS resolver only uses configured `OIDC_JWKS_URI`; a discovery document is observation-only and its `jwks_uri` is compared exactly rather than followed. Production configuration requires HTTPS, except development/test loopback HTTP.

The resolver uses finite configured timeout, cache maximum age, and cooldown durations. A previously cached matching key can verify a token during a brief JWKS outage before cache expiry. A request that needs a refresh after expiry becomes the sanitized 503 dependency outcome. An unknown `kid` with an otherwise normal JWKS response is a 401 credential failure; a transport or malformed-JWKS failure is a 503 dependency failure. Rotation is therefore constrained by the cache/cooldown window and must publish the new public key before successful refresh.

PostgreSQL and OIDC are isolated dependencies: database unavailability affects `/health` but a valid already-verifiable access token can still use `/me`.

`npm run oidc:inspect` produces only discovery comparison booleans, approved discovery metadata strings, `kid`/`kty`/`alg` JWKS summaries, and post-verification token type/comparison booleans. It never accepts a token argument, fetches a discovery-advertised JWKS URI, prints a compact token, subject, personal claim, private-key material, password, or fetch/JOSE diagnostic.

## Foundation checklist matrix

| Area | Evidence in this foundation | State |
| --- | --- | --- |
| Workspace/toolchain | Node 24, npm workspace, ESM TypeScript | implemented |
| Runtime configuration | strict PostgreSQL/OIDC validation and HTTPS/loopback policy | implemented |
| Test database safety | target and Docker-label validation before reset/cleanup | implemented |
| Persistence | Prisma 7 PostgreSQL adapter, migrations, readiness query | implemented |
| Authentication | global guard, strict Bearer parsing, verified access-token subject | implemented |
| JWKS resilience | timeout/dependency classification, cache, cooldown, rotation tests | implemented |
| Public health | generic PostgreSQL readiness only | implemented |
| Identity endpoint | `GET /me` returns only verified subject | implemented |
| Safe OIDC inspection | trusted discovery/JWKS observations and optional verified access-token report | implemented |
| Owner CRUD privacy | Owner CRUD privacy not implemented in this phase | deferred |

## Verification evidence

Verified at commit: not run

- `npm test --workspace backend -- inspect-oidc.spec.ts` — passed: safe inspection report unit tests (synthetic discovery, trusted JWKS, verified-token, no-token, failed dependency/token, and scalar/array audience cases).
- `npm test --workspace backend` — not run for this documentation record; task-level verification must be rerun from the final commit.
- `npm run lint` — not run for this documentation record; task-level verification must be rerun from the final commit.
- `npm run format:check` — not run for this documentation record; task-level verification must be rerun from the final commit.
- `npm run typecheck` — not run for this documentation record; task-level verification must be rerun from the final commit.
- `npm run build` — not run for this documentation record; task-level verification must be rerun from the final commit.
- `npm run test:e2e` — not run: requires the explicit disposable PostgreSQL Docker safety configuration and is not evidence for this documentation task.
- Owner CRUD privacy — not implemented in this phase.
- Discovery inspection (`npm run oidc:inspect`) — not run: required OIDC runtime configuration is absent from this environment.
- Real access-token inspection — not run: `OIDC_SMOKE_ACCESS_TOKEN` is absent from this environment; no ID token was substituted.

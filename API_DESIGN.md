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

This protected foundation-contract endpoint accepts one strict `Authorization: Bearer <access token>` credential. It verifies the configured algorithm allowlist, exact issuer, configured audience, signature through the trusted configured JWKS URI, required `exp`, required `iat`, optional `nbf`, maximum token age, clock tolerance, and a non-empty `sub`. This foundation supports only the explicitly named public-JWKS asymmetric algorithm `RS256`; startup rejects symmetric algorithms such as `HS256`, `none`, and every unknown or otherwise unsupported value.

On success it returns exactly `200 {"subject":"<verified access-token sub>"}`. Query parameters, request bodies, headers such as `X-User-Id`, and any unverified token data cannot select the response identity. This endpoint does not query PostgreSQL.

### Stable error contract

| Condition | Status | Body |
| --- | ---: | --- |
| Missing Bearer credential | 401 | `{ "statusCode": 401, "code": "AUTHENTICATION_REQUIRED", "message": "Authentication required" }` |
| Invalid Bearer format | 401 | `{ "statusCode": 401, "code": "AUTHENTICATION_REQUIRED", "message": "Authentication required" }` |
| Malformed or expired access token | 401 | `{ "statusCode": 401, "code": "AUTHENTICATION_REQUIRED", "message": "Authentication required" }` |
| Wrong issuer, audience, or algorithm | 401 | `{ "statusCode": 401, "code": "AUTHENTICATION_REQUIRED", "message": "Authentication required" }` |
| Invalid or empty verified subject | 401 | `{ "statusCode": 401, "code": "AUTHENTICATION_REQUIRED", "message": "Authentication required" }` |
| Trusted JWKS unavailable (timeout, refusal, malformed response, or HTTP failure) | 503 | `{ "statusCode": 503, "code": "SERVICE_UNAVAILABLE", "message": "Service temporarily unavailable" }` |
| PostgreSQL unavailable while checking health | 503 | `{ "statusCode": 503, "code": "SERVICE_UNAVAILABLE", "message": "Service temporarily unavailable" }` |
| Unexpected application failure | 500 | Framework generic internal-server-error response; no authentication or dependency detail is promised |

Unexpected application errors retain the framework’s normal 500 behavior and are not a public authentication contract.

Each JWKS dependency 503 also carries `X-Correlation-Id: <server-generated UUID>`. The server ignores any client-supplied correlation identifier and emits exactly one structured event containing only `{category:'oidc_jwks_dependency_unavailable', correlationId}`. Credential 401 responses and unexpected 500 responses do not emit that dependency event.

## OIDC dependency boundaries

Runtime configuration is authoritative: the issuer is compared exactly and retained without trailing-slash normalization. The remote JWKS resolver only uses configured `OIDC_JWKS_URI`; a discovery document is observation-only and its `jwks_uri` is compared exactly rather than followed. Production configuration requires HTTPS, except development/test loopback HTTP.

The resolver uses finite configured timeout, cache maximum age, and cooldown durations. Its jose `customFetch` boundary converts fetch transport and TLS rejections to the sanitized dependency error without retaining the original cause or detail. HTTP non-200, malformed JSON, and malformed JWKS/key material continue through narrow installed-jose dependency codes. A `TypeError` or `Error` thrown directly by an injected resolver is not assumed to be a network failure and retains generic 500 handling. A previously cached matching key can verify a token during a brief JWKS outage before cache expiry. A request that needs a refresh after expiry becomes the sanitized 503 dependency outcome. An unknown `kid` with an otherwise normal JWKS response is a 401 credential failure. Rotation is therefore constrained by the cache/cooldown window and must publish the new public key before successful refresh.

Installed `jose@6.2.4` evidence is separated by origin. `remote-jwks.spec.ts` observes a real `DataError: Invalid keyData` from incomplete RSA material. Its `classifies an actual installed-jose unsupported RSA JWK feature as dependency unavailable` case starts from a valid RS256 public JWK with unsupported RSA `oth` data, observes the real `JOSENotSupported` / `ERR_JOSE_NOT_SUPPORTED`, and then proves the production wrapper maps it to dependency unavailable. Synthetic coded-error rows only exercise the stated narrow code taxonomy and are not described as installed-jose observations. Because runtime config accepts only the proven asymmetric algorithm and `jwtVerify` checks its allowlist before calling the key resolver, an attacker-selected algorithm outside the allowlist remains a 401 credential failure without invoking dependency resolution.

PostgreSQL and OIDC are isolated dependencies: database unavailability affects `/health` but a valid already-verifiable access token can still use `/me`.

`npm run oidc:inspect` produces only discovery comparison booleans, approved discovery metadata strings, `kid`/`kty`/`alg` JWKS summaries, and post-verification token type/comparison booleans. Discovery and JWKS requests use manual redirect handling; redirects become empty/failed observations. The command never accepts a token argument, fetches a discovery-advertised or redirected JWKS URI, prints a compact token, subject, personal claim, private-key material, password, or fetch/JOSE diagnostic.

The destructive E2E database target rejects every query or fragment before starting Docker. Migration and test children receive the revalidated canonical URL, ordinary Compose/migration/test output is inherited, and only Docker label inspection is captured under a 4096-byte fail-closed cap.

## Traceable test matrix

| Scenario | Command / suite | Expected status or outcome | Current evidence state |
| --- | --- | --- | --- |
| Runtime config validation: environment, PostgreSQL URL, issuer/JWKS HTTPS-or-loopback policy, explicit RS256-only foundation algorithm set, durations | `npm test --workspace backend -- runtime-config.spec.ts` | valid config parses; HS256, none, unknown, and otherwise unsupported algorithms reject without normalization | not run in this evidence record |
| `/health` is public and PostgreSQL failure is redacted | `npm run test:e2e` (`foundation.e2e-spec.ts`) | `200 {"status":"ok"}` when ready; generic 503 without database detail when unavailable | not run: Docker E2E environment unavailable |
| Missing Bearer credential | `npm test --workspace backend -- bearer-token.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Basic, empty, extra-segment, comma-joined, or multiple Bearer credentials | `npm test --workspace backend -- bearer-token.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Malformed compact token and invalid signature | `npm test --workspace backend -- oidc-verifier.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Unsupported or server-disallowed algorithm | `npm test --workspace backend -- oidc-verifier.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Wrong exact issuer | `npm test --workspace backend -- oidc-verifier.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Wrong configured audience | `npm test --workspace backend -- oidc-verifier.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Missing or expired `exp` | `npm test --workspace backend -- oidc-verifier.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Future `nbf` | `npm test --workspace backend -- oidc-verifier.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Missing, invalid, future, or too-old `iat` | `npm test --workspace backend -- oidc-verifier.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Missing or empty `sub` | `npm test --workspace backend -- oidc-verifier.spec.ts` and `npm run test:e2e` | uniform 401 contract | not run in this evidence record |
| Valid `/me` subject and client identity-override resistance | `npm run test:e2e` | `200` returns only verified subject; query/header/body owner-like values do not override it | not run: Docker E2E environment unavailable |
| PostgreSQL unavailable while `/me` has a valid token | `npm run test:e2e` | `/health` is 503 while `/me` remains 200 | not run: Docker E2E environment unavailable |
| Unknown JWKS `kid` | `npm test --workspace backend -- remote-jwks.spec.ts` and `npm run test:e2e` | credential classification and uniform 401 | not run in this evidence record |
| Missing protected-header `kid`, blank/whitespace `kid`, or multiple matching trusted keys | `npm test --workspace backend -- remote-jwks.spec.ts` | each has the exact uniform 401 credential contract | not run in this evidence record |
| JWKS timeout, refused listener, TLS fetch rejection, malformed body, and HTTP 500 | `npm test --workspace backend -- remote-jwks.spec.ts` and `npm run test:e2e` | fetch-boundary failures and narrow jose dependency codes receive the sanitized 503 contract; direct resolver sentinels remain generic 500 | not run in this evidence record |
| JWKS dependency correlation and unexpected sentinel | `npm test --workspace backend -- oidc-auth.guard.spec.ts remote-jwks.spec.ts oidc-verifier.spec.ts` and `npm run test:e2e` | one UUID-correlated sanitized event/header for 503; unexpected errors remain sanitized 500 | not run in this evidence record |
| Cached-key outage before and after cache expiry | `npm run test:e2e` | cached matching key succeeds before expiry; refresh-needed outage is 503 after expiry | not run: Docker E2E environment unavailable |
| Cooldown and key rotation | `npm run test:e2e` | rotated key is unavailable during cooldown then verifies after eligible refresh | not run: Docker E2E environment unavailable |
| Inspector verified, failed, not-run, token redaction, and bounded streamed remote-data handling | `npm test --workspace backend -- inspect-oidc.spec.ts` | sanitized report only; oversized/malformed remote data yields empty/failed observations | passed: focused inspector suite |
| Inspector redirect response | `npm test --workspace backend -- inspect-oidc.spec.ts` | redirect is not followed and yields empty/failed observations | not run in this evidence record |
| E2E destructive target and Docker-label safety | `npm test --workspace backend -- test-database-runner.spec.ts` | unsafe target or label is rejected before reset/cleanup | not run in this evidence record |
| Owner CRUD privacy | future owner CRUD suite | pending; Owner CRUD privacy not implemented in this phase | pending |

## Verification evidence

Verified at commit: not run

Command: `npm test --workspace backend -- inspect-oidc.spec.ts`

Result:

- Safe inspection report unit tests: passed (synthetic discovery/JWKS, verified/failed/not-run token, scalar/array audience, redaction, streamed body limits, deterministic caps, and CLI argument rejection).

Command: `npm run test:e2e`

Result:

- Authentication E2E: not run — explicit disposable PostgreSQL Docker configuration was not supplied for this record.
- JWKS dependency cases: not run — explicit disposable PostgreSQL Docker configuration was not supplied for this record.
- Health dependency isolation: not run — explicit disposable PostgreSQL Docker configuration was not supplied for this record.
- Owner CRUD privacy: not implemented in this phase.

- Discovery inspection: not run — required OIDC runtime configuration is absent from this environment.
- Real access-token inspection: not run — `OIDC_SMOKE_ACCESS_TOKEN` is absent; no ID token was substituted.

### Verified synthetic E2E record

Tested commit: `6614728bb4ac5f62a349ef8d5b2fc1830bf2cb61`

Tested at UTC: `2026-07-27T09:52:44Z`

The guarded runner completed at the tested commit and confirmed the same HEAD afterward. Its cleanup removed the purpose-named PostgreSQL test container, volume, and network after label validation.

Command:

```text
npm run test:e2e
```

Result:

- Authentication E2E: passed (guarded command exited 0; 29 defined E2E cases cover the authenticated route and adversarial credential matrix).
- JWKS dependency cases: passed (guarded command exited 0; timeout, refusal, malformed-JWKS, HTTP-failure, cache, and rotation cases are in the 29-case suite).
- Health dependency isolation: passed (guarded command exited 0; ready and unavailable PostgreSQL isolation cases are in the 29-case suite).
- Owner CRUD privacy: not implemented in this phase.

The guarded runner intentionally does not relay the nested Vitest summary, so the command output proves exit status while the 29-case count is the inspected E2E suite definition. Tenant discovery and real access-token inspection remain not run: the required runtime variables were absent and no token was supplied or substituted.

### Hardened backend verification record

Verified at commit: `bd95bbb3b07c39e6fd928a2b4fe3f4fb9f8c2351`

Tested at UTC: `2026-07-27T10:40:11Z`

API contract revision: foundation safety-boundary hardening at the tested commit.

Commands:

```text
npm ci
npm run verify
npm run test:e2e
```

Result:

- Clean install: passed (exit 0; 412 packages installed; Prisma client generated). npm reported 4 audit findings (1 moderate, 3 high) and two pending install-script allowlist notices; no dependency mutation or audit fix was authorized in this wave.
- Format, lint, typecheck, and build: passed within the exact root `npm run verify` sequence.
- Unit: passed (11 files / 143 tests).
- Integration: passed (1 file / 2 tests) through the guarded disposable PostgreSQL lifecycle.
- Authentication E2E: passed (the 30-case real AppModule suite includes malformed JWT, signature, claims, unsupported algorithm, unknown key, and sanitized unexpected-500 cases).
- JWKS dependency cases: passed (timeout, refusal, HTTP failure, malformed JSON/JWKS/key material, cache refresh, narrow error taxonomy, one structured correlated event, and redaction coverage).
- Health dependency isolation: passed (ready PostgreSQL and unreachable PostgreSQL cases are included in the 30-case E2E suite).
- Destructive-target safety: passed in the 143-test unit suite (query/fragment rejection before execution, canonical child URL, exact-label cleanup, bounded label output, original exit codes, and inherited command summaries).
- Owner CRUD privacy: not implemented in this phase.
- Discovery inspection: not run — required real-tenant OIDC runtime configuration was not supplied.
- Real access-token inspection: not run — `OIDC_SMOKE_ACCESS_TOKEN` was not supplied; no ID token was substituted.
- GitHub Actions: not run; this record claims local commands only.

The SHA immediately before and after verification was identical, tracked status remained clean, and read-only Docker label queries found no matching E2E container, volume, or network after the final guarded run.

### Final OIDC taxonomy verification record

Verified at commit: `349344c9755303d3c97061b32ff486449734a348`

Tested at UTC: `2026-07-27T12:13:44Z`

API contract revision: RS256-only startup invariant and fetch-origin JWKS dependency taxonomy at the tested commit.

Commands:

```text
npm ci
npm run verify
npm run test:e2e
```

Result:

- Clean install: passed (exit 0; 412 packages installed; Prisma client generated). npm again reported 4 audit findings (1 moderate, 3 high) and the two pending Prisma install-script allowlist notices; no dependency mutation or audit fix was authorized.
- Format, lint, typecheck, and build: passed within the exact root `npm run verify` sequence.
- Unit: passed (11 files / 158 tests). Runtime-config tests accept the foundation's supported `RS256` value and reject `HS256`, `none`, `ES256`, `RS512`, unknown, and mixed comma-list values.
- Fetch-origin taxonomy: passed. No-network production `customFetch` tests cover timeout, `ECONNREFUSED`, and `CERT_HAS_EXPIRED` rejection without retaining raw detail; the same nested-code `TypeError` thrown directly by a resolver is preserved unchanged.
- Installed-jose taxonomy: passed. The named RSA `oth` test observed real installed-`jose@6.2.4` `JOSENotSupported` / `ERR_JOSE_NOT_SUPPORTED` before the production wrapper mapped it to dependency unavailable. The actual incomplete-RSA `DataError` case remains separate, and synthetic coded-error rows are claimed only as taxonomy-contract tests.
- Algorithm-before-resolver proof: passed. A real HS256 JWT outside the configured allowlist produced authentication failure without invoking the dependency resolver; the real AppModule adversarial matrix retained its unsupported-algorithm 401 case.
- Correlated logging boundary: passed in the unchanged guard/AppModule coverage: a dependency 503 emits exactly one sanitized `{category, correlationId}` event and matching server-generated response header, while credential 401 and unexpected 500 paths emit neither.
- Integration: passed (1 file / 2 tests) through the guarded disposable PostgreSQL lifecycle.
- Authentication E2E: passed within verify (1 file / 30 tests), followed by a separate guarded 30-test E2E pass.
- Cleanup: passed. The guarded verification and separate E2E run removed their exact-label test resources; final read-only project-label queries returned no container, volume, or network.
- Exact-SHA check: the SHA before `npm ci` and after the separate E2E run was `349344c9755303d3c97061b32ff486449734a348`; tracked status was clean.
- Owner CRUD privacy: not implemented in this phase.
- Discovery inspection: not run — real-tenant OIDC runtime configuration was not supplied.
- Real access-token inspection: not run — `OIDC_SMOKE_ACCESS_TOKEN` was not supplied; no ID token was substituted.
- GitHub Actions: not run; this record claims local commands only.

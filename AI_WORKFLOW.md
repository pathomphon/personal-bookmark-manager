# AI workflow record

## Thin-foundation decomposition

The work was deliberately split into workspace/configuration, destructive-test safety, persistence, authentication, minimal HTTP endpoints, adversarial JWKS behavior, and finally inspection/documentation. That kept the public surface small: one public readiness endpoint and one verified identity endpoint before any owner CRUD.

## Corrections made while designing

- The early wording said “token header”; it was corrected to *protected header* and limited to safe `typ`, `alg`, and a `kid`-presence boolean.
- Discovery initially looked like a source of key location. The final boundary treats runtime `OIDC_JWKS_URI` as trusted authority and compares discovery `jwks_uri` exactly without following it.
- Test configuration was separated from application configuration: the E2E database is a narrowly named disposable database with an explicit reset flag and label checks.
- Ephemeral signing material uses purpose-based names in fixtures; no real tenant signing key is needed or recorded.
- Unknown `kid` was separated from JWKS dependency outages: it is a credential failure, whereas timeout/refusal/malformed/HTTP key retrieval is a dependency failure.
- Cache language was corrected to distinguish a cached matching-key outage success from a post-expiry refresh failure.
- Verification evidence is traceable to commands and outcomes. Missing tenant/token access is recorded as not run instead of simulated or replaced with an ID token.

No secrets, compact tokens, connection strings, subjects, personal claims, private keys, or passwords are retained in this record.

## Verification process notes

- Clean-install root verification ran with synthetic disposable-E2E configuration and completed format, lint, typecheck, build, unit, integration, and E2E commands before the tested CI commit.
- The exact tested commit `6614728bb4ac5f62a349ef8d5b2fc1830bf2cb61` then ran the guarded E2E command at `2026-07-27T09:52:44Z`; the command exited zero and HEAD was unchanged afterward.
- The database runner created only its purpose-named resource set, revalidated target and labels, and removed its test container, volume, and network. No persistent development database was used.
- Tenant discovery and real access-token evidence remain not run because the relevant runtime variables were absent. No access token or ID token was supplied, printed, or substituted.

## Genuine prompt excerpts (verbatim)

These are real user excerpts, not reconstructed design prose:

> อ่าน kid และ alg จาก protected header → เลือก public key จาก trusted JWKS → verify signature โดยจำกัด algorithm จาก server configuration

> PostgreSQL แยก development และ test

> `ALLOW_TEST_DATABASE_RESET=true`

> Verified at commit: <commit-sha>

The last excerpt established the evidence format: literal commands and actual result categories must accompany the tested commit. The earlier “initial thought” narrative in the design transcript is a clearly labeled reconstruction, not a verbatim prompt or terminal transcript.

## Genuine command, failure, and recovery excerpts

The following sanitized records are copied from the ignored task reports under `.superpowers/sdd/2026-07-27-backend-foundation/`. URLs, credentials, tokens, subjects, and key material are omitted.

- Dependency pin (`task-1-report.md`): the original install attempt selected unavailable `@eslint/js@10.8.0`. The report did not retain the registry command/output verbatim, so no missing output is reconstructed here. The recorded correction was user approval of `@eslint/js@10.0.1`; the preserved recovery check `npm ls --workspace backend --depth=0` confirmed every requested exact version.
- Windows runner (`task-3-report.md`, with `task-4-report.md` confirming the setup symptom): `npm test --workspace backend -- test-database-runner.spec.ts` exposed the Windows `spawn npm ENOENT` failure. The correction normalized fixed npm invocations to `process.execPath` plus the bundled npm CLI while keeping `shell:false`; the same focused command then passed 24 tests.
- Cache refresh (`task-7-report.md`): `npm run test:e2e` failed the tightened stale-cache assertion with `expected 1 to be 2`. The fixture was kept live and switched to controlled timeout after warm-up; the rerun observed request count 1 at +50 ms, request count 2 and 503 at +101 ms, and passed.
- Inspector limits and CLI (`task-8-report.md`): `npm test --workspace backend -- inspect-oidc.spec.ts` first recorded a compiled CLI entry-point failure before the Windows file-URL correction. Later RED runs recorded deceptive/absent-length oversized discovery/JWKS failures and an oversized `Content-Length` case that unexpectedly pulled the stream. Streaming/body/output caps and the corrected `getReader` instrumentation made the exact focused command pass; the final report recorded 11 unit files / 123 tests.
- Final prior verification (`task-9-report.md`): with the approved synthetic safety environment, `npm ci` exited 0 with 412 packages installed and Prisma generated; `npm run verify` exited 0 with format, lint, typecheck, build, 11 unit files / 123 tests, guarded integration, and guarded E2E. At `6614728bb4ac5f62a349ef8d5b2fc1830bf2cb61`, `npm run test:e2e` exited 0 at `2026-07-27T09:52:44Z`, and the immediate HEAD comparison was unchanged.

## Whole-branch hardening wave before tested-commit evidence

- `npm test --workspace backend -- test-database-runner.spec.ts` RED: 7 failures proved query/fragment targets reached the executor, child URLs used the original string, label capture was uncapped, and ordinary command capture hid output. GREEN: 11 unit files / 129 tests.
- `npm test --workspace backend -- app-bootstrap.spec.ts` separately recorded missing production logger allowlists and a missing shutdown-hook bootstrap seam; GREEN ended at 11 unit files / 131 tests.
- `npm test --workspace backend -- inspect-oidc.spec.ts` RED showed `redirect:'manual'` absent; GREEN ended at 11 unit files / 132 tests.
- Focused auth unit RED recorded 13 failures for broad resolver/verifier mapping and missing correlated boundary logging; GREEN ended at 11 unit files / 140 tests.
- A deliberate boundary mutation made the loopback AppModule E2E matrix fail 5 correlation cases; restoration made 24 selected cases pass with 6 unrelated cases skipped.
- Full pre-commit checks passed: 11 unit files / 140 tests, 1 integration file / 2 tests, and 1 E2E file / 30 tests. Both guarded database runs removed their exact-label test container, volume, and network.
- Read-only review then exercised installed `jose@6.2.4` with incomplete RSA key material and observed `DataError: Invalid keyData`; the focused RED had one failure for that actual path and one distinct failure for a synthetic `ERR_JOSE_NOT_SUPPORTED` coded-error row. The synthetic row did not prove jose emitted that code for malformed key material. After the narrow malformed-JWKS mapping, `npm test --workspace backend -- remote-jwks.spec.ts` passed 11 unit files / 143 tests while an `OperationError` sentinel still rethrew unchanged.
- The post-review pre-commit `npm run verify` exited 0: format, lint, typecheck, build, 11 unit files / 143 tests, 1 integration file / 2 tests, and 1 E2E file / 30 tests. Both guarded runs again removed their exact-label container, volume, and network.

## Exact hardened tested-commit evidence

At clean commit `bd95bbb3b07c39e6fd928a2b4fe3f4fb9f8c2351`, the genuine literal sequence `npm ci`, `npm run verify`, and `npm run test:e2e` completed at `2026-07-27T10:40:11Z`. `npm ci` installed 412 packages and generated Prisma; root verify passed format, lint, typecheck, build, 11 unit files / 143 tests, 1 integration file / 2 tests, and 1 E2E file / 30 tests; the separate exact E2E rerun passed 30 tests. Immediate SHA comparison was unchanged, tracked status was clean, and read-only label queries returned no E2E container, volume, or network.

npm also reported 4 audit findings (1 moderate, 3 high) and pending install-script allowlist notices for two Prisma packages. Those are recorded rather than altered because dependency maintenance was outside this fix wave. GitHub Actions, real-tenant discovery, and real access-token inspection were not run. Owner CRUD privacy remains not implemented.

## Narrow OIDC taxonomy correction before final evidence

- The final focused RED was 17 failed / 141 passed (158 total), covering unsupported startup algorithms, fetch-origin classification, direct-resolver sentinel preservation, and the asymmetric invariant around `ERR_JOSE_NOT_SUPPORTED`. GREEN was 11 unit files / 158 tests.
- The actual installed-`jose@6.2.4` `JOSENotSupported` evidence now comes from a valid RS256 public JWK carrying unsupported RSA `oth` data in the named `remote-jwks.spec.ts` case. The incomplete-key `DataError` evidence and synthetic coded-error taxonomy rows are described separately.
- No-network custom-fetch tests cover timeout, refusal, and `CERT_HAS_EXPIRED` without preserving transport details. A real HS256 JWT test confirms the server allowlist rejects the token before dependency resolution.
- The guarded AppModule E2E check passed 30 tests. Full pre-commit verify passed format, lint, typecheck, build, 158 unit tests, 2 integration tests, and 30 E2E tests, with exact-label cleanup after both database suites.

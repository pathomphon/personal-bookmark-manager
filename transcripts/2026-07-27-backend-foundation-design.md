# Backend foundation design transcript

This is an intentionally concise, sanitized process record. The “Initial thought” passages below are reconstructed design narrative, not verbatim prompt or terminal output. Real excerpts and command results are separated later in this document.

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

## Real user excerpts

The following excerpts are preserved verbatim:

> อ่าน kid และ alg จาก protected header → เลือก public key จาก trusted JWKS → verify signature โดยจำกัด algorithm จาก server configuration

> PostgreSQL แยก development และ test

> `ALLOW_TEST_DATABASE_RESET=true`

> Verified at commit: <commit-sha>

## Real sanitized command history

These entries come from the ignored task reports; absent output is not reconstructed.

- Dependency setup: the Task 1 report records unavailable `@eslint/js@10.8.0`, user-approved correction to `@eslint/js@10.0.1`, and `npm ls --workspace backend --depth=0` confirming the exact installed set. The report did not preserve the original registry command/error verbatim.
- Windows process recovery: `npm test --workspace backend -- test-database-runner.spec.ts` exposed `spawn npm ENOENT`; fixed node/npm-CLI invocation plus `shell:false` made the rerun pass 24 tests.
- Stale-cache proof: `npm run test:e2e` failed with `expected 1 to be 2`; keeping the JWKS fixture live and switching it to timeout after warm-up made the rerun observe one request before expiry and two after expiry.
- Inspector proof: `npm test --workspace backend -- inspect-oidc.spec.ts` recorded the Windows file-URL CLI failure, then deceptive/absent-length overflow failures, then a valid oversized `Content-Length` stream pull. The Windows entry-point correction, 256 KiB body cap, deterministic output caps, and corrected reader instrumentation produced 11 files / 123 passing tests.
- Prior final proof: `npm ci` exited 0 with 412 packages installed and `npm run verify` exited 0 with 11 unit files / 123 tests plus guarded integration/E2E. `npm run test:e2e` then exited 0 at tested SHA `6614728bb4ac5f62a349ef8d5b2fc1830bf2cb61` at `2026-07-27T09:52:44Z`; HEAD was unchanged.

## Hardening-wave command history before the new tested SHA

Focused RED/GREEN commands covered destructive-target query/fragment rejection, canonical child URLs, bounded label capture, surfaced child summaries, production logger allowlists, shutdown-hook ordering, no-follow inspector fetches, narrow jose/network taxonomy, sanitized unexpected 500 handling, and one structured UUID-correlated JWKS dependency event at the HTTP boundary. The final pre-commit suite output was 11 unit files / 140 tests, 1 integration file / 2 tests, and 1 E2E file / 30 tests, with exact-label Docker cleanup after both guarded runs.

A subsequent read-only review used the installed `jose@6.2.4` local JWK resolver and genuinely observed incomplete RSA material fail as `DataError: Invalid keyData`. The added RED recorded one failure for that actual installed-jose `DataError` path and one separate failure from a synthetic `ERR_JOSE_NOT_SUPPORTED` coded-error taxonomy row; the latter was not evidence that malformed key material had produced that jose error. The narrow recovery rerun passed 11 unit files / 143 tests and retained unchanged handling for an `OperationError` sentinel.

The post-review pre-commit `npm run verify` exited zero with format, lint, typecheck, build, 11 unit files / 143 tests, 1 integration file / 2 tests, and 1 E2E file / 30 tests. The guarded runner again removed only its exact-label test resources.

## Exact hardened verification transcript excerpt

At tested commit `bd95bbb3b07c39e6fd928a2b4fe3f4fb9f8c2351`, the literal commands were:

```text
npm ci
npm run verify
npm run test:e2e
```

The commands exited zero at `2026-07-27T10:40:11Z`. Output reported 412 installed packages; 11 unit files / 143 tests; 1 integration file / 2 tests; and 1 E2E file / 30 tests in verify, followed by another 30-test E2E pass. Pre/post HEAD values were identical, tracked status was empty, and the final read-only Docker queries returned no exact-label container, volume, or network. npm’s 4 audit findings and two Prisma install-script allowlist notices were recorded without mutation. GitHub Actions, tenant discovery, and real access-token inspection were not run; Owner CRUD privacy remains not implemented.

## Narrow OIDC taxonomy wave before exact-SHA evidence

Tests were added before runtime changes. The complete focused RED ended at 17 failed / 141 passed (158 total): configuration still accepted unsupported algorithms, direct resolver `TypeError` values with familiar network causes were incorrectly recategorized, the custom-fetch seam was absent, and `ERR_JOSE_NOT_SUPPORTED` was mapped even for a protected algorithm outside the foundation invariant. The focused GREEN passed 11 unit files / 158 tests. A guarded real AppModule E2E run then passed 1 file / 30 tests, and the full pre-commit `npm run verify` passed format, lint, typecheck, build, 11 unit files / 158 tests, 1 integration file / 2 tests, and 1 E2E file / 30 tests. Both guarded database lifecycles removed their exact-label test resources.

The actual installed-jose evidence is now explicit. `remote-jwks.spec.ts` case `classifies an actual installed-jose unsupported RSA JWK feature as dependency unavailable` builds a valid RS256 public JWK, adds unsupported RSA `oth` data, observes `JOSENotSupported` with `ERR_JOSE_NOT_SUPPORTED` from installed `jose@6.2.4`, and then observes the production dependency mapping. The incomplete-RSA `DataError: Invalid keyData` case remains separate. Synthetic coded-error table rows remain taxonomy-contract tests only. No-network custom-fetch tests separately prove timeout, refused connection, and `CERT_HAS_EXPIRED` rejection sanitization, while the same nested-code `TypeError` thrown directly by a resolver remains unchanged. The real HS256 verifier test proves jose rejects the protected-header algorithm before calling the dependency resolver.

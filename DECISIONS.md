# Foundation decisions

## Runtime and persistence

- PostgreSQL is the persistence database. Prisma 7 uses the PostgreSQL driver adapter and tracked migrations rather than an implicit schema sync.
- The repository is an npm workspace with the application in `backend/`, so root commands remain the single verification entrypoint.
- E2E uses a separate, disposable PostgreSQL target. Reset is permitted only when `NODE_ENV=test`, `ALLOW_TEST_DATABASE_RESET=true`, a query/fragment-free target host/port/database, Compose project/service, and Docker labels all match the narrow safety contract. Children receive only the revalidated canonical URL; command output is inherited except for strictly capped label inspection.

## Identity and OIDC

- The API accepts an access token, not an ID token. `OIDC_SMOKE_ACCESS_TOKEN` is optional evidence input only; an unavailable or opaque token is not replaced with an ID token.
- Issuer validation is exact. The configured issuer is not silently normalized, including its trailing slash.
- The server configuration supplies the allowed JWS algorithms; a token header cannot expand that allowlist. This foundation's named public-JWKS asymmetric support set contains only `RS256`, and startup rejects symmetric, `none`, unknown, and otherwise unsupported values.
- Verification requires `exp`, `iat`, and non-empty `sub`, uses `maxTokenAge` and clock tolerance, and returns only the verified subject to application code.
- The configured JWKS URI is trusted configuration. Discovery may be observed but cannot redirect key retrieval.
- JWKS fetching has bounded timeout, cache age, and cooldown. Transport and TLS errors are sanitized only at jose's `customFetch` boundary; arbitrary errors from the resolver remain unexpected. A cached matching key can work through a short outage; a refresh-dependent outage is a sanitized dependency failure. Unknown `kid` stays in the authentication-failure taxonomy, while transport, HTTP, timeout, and malformed JWKS failures are dependency failures.
- JWKS dependency logging occurs once at the HTTP boundary with only a server-generated UUID and fixed category; the same UUID is returned in `X-Correlation-Id`. Unexpected resolver/verifier errors are not recategorized and retain the generic 500 boundary.
- Key rotation is expected to overlap old and new public keys long enough for cache/cooldown behavior. A newly introduced key during cooldown can remain unresolvable until refresh is allowed.

## Privacy invariant

Every protected route derives identity solely from a verified access-token `sub`. User-provided owner-like headers, body values, query parameters, decoded-but-unverified claims, and database availability cannot change that identity. Owner CRUD privacy is deferred: it is not implemented or claimed as verified in this foundation.

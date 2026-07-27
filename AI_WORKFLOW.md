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

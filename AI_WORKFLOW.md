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

# Personal bookmark manager — backend foundation

This repository contains the backend foundation for a personal bookmark manager. It targets Node.js 24 LTS and npm 11, with a NestJS service, PostgreSQL, Prisma 7, and OIDC access-token verification.

## Setup

1. Install Node 24 and Docker Desktop.
2. Run `npm install`.
3. Copy `.env.example` to a local untracked `.env` equivalent and supply non-secret local configuration. Production issuer and JWKS URLs must be HTTPS; development/test loopback HTTP is allowed.
4. Generate and validate the client with `npm run prisma:generate --workspace backend` and `npm run prisma:validate --workspace backend`.
5. Apply migrations to an intentionally selected database with `npm run prisma:migrate:deploy --workspace backend`.

Never commit `.env` files, tokens, database connection strings, private keys, or passwords.

## Checks

Run the root quality checks:

```powershell
npm run format:check
npm run lint
npm run typecheck
npm run build
npm test
```

The backend `pretest` lifecycle runs its TypeScript build before every backend
unit invocation, so the compiled OIDC inspection CLI test is self-proving from
a clean checkout.

The E2E runner owns an isolated Docker PostgreSQL lifecycle. It requires these explicit safeguards before it can reset its target:

```powershell
$env:NODE_ENV='test'
$env:ALLOW_TEST_DATABASE_RESET='true'
$env:E2E_DATABASE_URL='<approved disposable E2E PostgreSQL URL>'
npm run test:e2e
```

Use only that disposable target; the runner rejects query/fragment overrides, validates its host, port, database name, Compose labels, and reset flag, and revalidates before migration and cleanup. `npm run test:integration` uses the same safety boundary.

## OIDC inspection

`npm run oidc:inspect` builds then prints a sanitized observation report. Configure OIDC variables through the environment; optionally set `OIDC_SMOKE_ACCESS_TOKEN` to a real access token. Do not put a token on the command line, and do not substitute an ID token when an access token is unavailable or opaque.

## Current scope

Completed: strict runtime configuration, guarded access-token identity, `/health`, `/me`, PostgreSQL foundation, E2E safety orchestration, adversarial JWKS coverage, and safe OIDC inspection.

Deferred: Owner CRUD privacy is not implemented in this phase.

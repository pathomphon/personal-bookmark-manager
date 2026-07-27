# Backend Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a production-shaped NestJS authentication and PostgreSQL foundation with a safe, runnable root E2E command and traceable evidence.

**Architecture:** An npm workspace delegates application work to `backend/`. NestJS protects routes globally, verifies JWT access tokens with `jose` and a trusted remote JWKS, and creates identity only from validated `sub`; Prisma 7 uses the PostgreSQL driver adapter. Cross-platform Node orchestration owns disposable E2E database startup, safety validation, migration, tests, and cleanup.

**Tech Stack:** Node.js 24 LTS, npm 11, TypeScript 6.0.3, NestJS 11.1.28, Prisma 7.9.0, PostgreSQL 17, `jose` 6.2.4, Zod 4.4.3, Vitest 4.1.10, Supertest 7.2.2, ESLint 10.8.0.

## Global Constraints

- Work only on `codex/backend-foundation` until the integration checkpoint.
- Keep Node on the 24 LTS line; do not move the project to Node 26 Current.
- Use ESM and TypeScript; do not introduce CommonJS-only wrappers.
- Use Prisma 7's `prisma-client` generator with an explicit output and `@prisma/adapter-pg`.
- Protect every application route by default; `GET /health` is the only public route in this phase.
- Accept authorization identity only from a verified access-token `sub`.
- Restrict JWT algorithms with server configuration and use a trusted configured JWKS URI only.
- Never print or track a token, subject, credential, private key, confidential brief, or database connection string.
- Never reset or remove a database/container/volume until the E2E safety gate validates environment, host, port, database name, flag, and Docker labels.
- Preserve the original test exit code when cleanup also fails.
- Owner CRUD privacy remains `not implemented in this phase`.
- Use RED-GREEN-REFACTOR for application and runner behavior; generated client output and declarative configuration are verified by validation/build/integration checks.
- Run `$verifying-bookmark-privacy` after authentication, authorization, Prisma, route, or security-test changes once the backend commits are integrated with `codex/agentic-setup`.

---

## File map

| Path | Responsibility |
|---|---|
| `package.json` | Workspace and root verification commands. |
| `backend/package.json` | Backend dependencies and narrow commands. |
| `backend/tsconfig*.json` | ESM, decorators, build, and test TypeScript contracts. |
| `eslint.config.js` / `.prettierrc.json` | Repository quality policy. |
| `backend/src/config/runtime-config.ts` | Parse and validate all runtime configuration without normalization surprises. |
| `backend/src/auth/bearer-token.ts` | Strict Bearer extraction. |
| `backend/src/auth/remote-jwks.ts` | Trusted remote JWKS construction and dependency-error translation. |
| `backend/src/auth/oidc-verifier.ts` | JWT signature/claims verification and `CurrentUser` creation. |
| `backend/src/auth/oidc-auth.guard.ts` | Global route protection and public-route bypass. |
| `backend/src/auth/current-user.ts` | Current-user type, request type, and parameter decorator. |
| `backend/src/errors/public-errors.ts` | Stable error codes and public exception bodies. |
| `backend/src/database/prisma.service.ts` | One Prisma client and readiness query. |
| `backend/src/health/*` | Public generic PostgreSQL readiness endpoint. |
| `backend/src/me/*` | Authenticated subject endpoint. |
| `backend/prisma/schema.prisma` | Collection/Bookmark model contract. |
| `backend/prisma/migrations/*` | Reproducible PostgreSQL schema history. |
| `scripts/test-database-safety.mjs` | Pure E2E target and Docker-label validation. |
| `scripts/test-database-runner.mjs` | Ordered start/migrate/test/cleanup lifecycle. |
| `scripts/run-e2e.mjs` | E2E suite entry point. |
| `scripts/run-integration.mjs` | Database integration suite entry point. |
| `backend/test/support/jwks-server.ts` | Ephemeral signing key and controllable loopback JWKS. |
| `backend/test/e2e/*.e2e-spec.ts` | HTTP authentication, dependency, cache, and health evidence. |
| `backend/src/oidc/inspect-oidc.ts` | Safe discovery/JWKS/token observation command. |
| `API_DESIGN.md` | Foundation contract and tested-commit evidence. |
| `DECISIONS.md` | ADR-style technical decisions. |
| `AI_WORKFLOW.md` / `transcripts/` | Honest process evidence. |
| `.github/workflows/ci.yml` | Clean-checkout root verification. |

## Task 1: Establish the npm, TypeScript, and NestJS smoke harness

**Files:**
- Create: `package.json`
- Create: `backend/package.json`
- Create: `backend/tsconfig.json`
- Create: `backend/tsconfig.build.json`
- Create: `backend/vitest.config.ts`
- Create: `eslint.config.js`
- Create: `.prettierrc.json`
- Create: `.node-version`
- Modify: `.gitignore`
- Test: `backend/test/unit/app-bootstrap.spec.ts`
- Create after RED: `backend/src/app.module.ts`
- Create after RED: `backend/src/create-app.ts`
- Create after RED: `backend/src/main.ts`

**Interfaces:**
- Consumes: Node 24 and npm 11.
- Produces: `createApp(): Promise<INestApplication>` and root commands that later tasks extend.

- [ ] **Step 1: Create workspace and tool configuration**

Set root `package.json` to a private npm workspace with `workspaces: ["backend"]` and scripts delegating `lint`, `format:check`, `typecheck`, `build`, and `test` to the backend. Set engines to `node >=24 <25` and `npm >=11 <12`.

Use these initial root scripts; later tasks add database suites and `verify` only when their entry points exist:

```json
{
  "scripts": {
    "build": "npm run build --workspace backend",
    "format:check": "npm run format:check --workspace backend",
    "lint": "npm run lint --workspace backend",
    "test": "npm test --workspace backend",
    "typecheck": "npm run typecheck --workspace backend"
  }
}
```

Use these backend scripts initially:

```json
{
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "format:check": "prettier --check src test *.ts *.json",
    "lint": "eslint src test --max-warnings=0",
    "test": "vitest run --config vitest.config.ts",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}
```

Set `backend/package.json` to ESM and pin these production packages exactly:

```text
@nestjs/common@11.1.28
@nestjs/core@11.1.28
@nestjs/platform-express@11.1.28
@prisma/adapter-pg@7.9.0
@prisma/client@7.9.0
jose@6.2.4
pg@8.22.0
reflect-metadata@0.2.2
rxjs@7.8.2
zod@4.4.3
```

Pin these development packages:

```text
@eslint/js@10.8.0
@nestjs/testing@11.1.28
@types/node@24.13.3
@types/pg@8.20.0
@types/supertest@7.2.1
eslint@10.8.0
prettier@3.9.6
prisma@7.9.0
supertest@7.2.2
typescript@6.0.3
typescript-eslint@8.65.0
vitest@4.1.10
```

Use `module` and `moduleResolution` `NodeNext`, `target` `ES2023`, `experimentalDecorators`, `emitDecoratorMetadata`, strict checking, `noUncheckedIndexedAccess`, and `verbatimModuleSyntax`. Exclude generated Prisma output from lint and formatting. Add `/backend/src/generated/prisma/` to `.gitignore`. Write `24.18.0` to `.node-version`.

- [ ] **Step 2: Install and capture the lockfile**

Run:

```powershell
npm install --workspace backend @nestjs/common@11.1.28 @nestjs/core@11.1.28 @nestjs/platform-express@11.1.28 @prisma/adapter-pg@7.9.0 @prisma/client@7.9.0 jose@6.2.4 pg@8.22.0 reflect-metadata@0.2.2 rxjs@7.8.2 zod@4.4.3
npm install --workspace backend --save-dev @eslint/js@10.8.0 @nestjs/testing@11.1.28 @types/node@24.13.3 @types/pg@8.20.0 @types/supertest@7.2.1 eslint@10.8.0 prettier@3.9.6 prisma@7.9.0 supertest@7.2.2 typescript@6.0.3 typescript-eslint@8.65.0 vitest@4.1.10
```

Expected: `package-lock.json` is created, all pinned packages resolve, and npm reports no incompatible engine error.

- [ ] **Step 3: Write the failing Nest application smoke test**

Create `backend/test/unit/app-bootstrap.spec.ts`:

```typescript
import { afterEach, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../../src/create-app.js';

describe('createApp', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it('creates and initializes a Nest application', async () => {
    app = await createApp();
    await app.init();
    expect(app.getHttpServer()).toBeDefined();
  });
});
```

- [ ] **Step 4: Run RED**

Run:

```powershell
npm test --workspace backend -- app-bootstrap.spec.ts
```

Expected: FAIL because `backend/src/create-app.ts` does not exist.

- [ ] **Step 5: Implement the minimum Nest application**

Create an empty `AppModule`, implement `createApp()` with `NestFactory.create(AppModule, { logger: false })`, and make `main.ts` initialize and listen on `process.env.PORT ?? 3000`. Import `reflect-metadata` once at the entry point and use `.js` import specifiers.

- [ ] **Step 6: Run GREEN and quality checks**

Run:

```powershell
npm test --workspace backend -- app-bootstrap.spec.ts
npm run lint
npm run format:check
npm run typecheck
npm run build
```

Expected: one smoke test passes and all static checks exit zero.

- [ ] **Step 7: Commit**

```powershell
git add -- package.json package-lock.json backend .node-version eslint.config.js .prettierrc.json .gitignore
git diff --cached --check
git commit -m "test: establish backend application harness"
```

## Task 2: Validate runtime configuration without silent normalization

**Files:**
- Create: `backend/src/config/runtime-config.ts`
- Create: `backend/src/config/runtime-config.module.ts`
- Test: `backend/test/unit/runtime-config.spec.ts`
- Modify: `backend/src/app.module.ts`
- Create: `.env.example`

**Interfaces:**
- Produces: `RUNTIME_CONFIG`, `RuntimeConfig`, and `parseRuntimeConfig(input)`.
- Consumers: database, OIDC verifier, JWKS resolver, and application bootstrap.

- [ ] **Step 1: Write the failing configuration tests**

Test a complete valid `test` environment and these exact failures:

```typescript
const valid = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://bookmark_test:test@127.0.0.1:55432/bookmark_manager_e2e',
  OIDC_ISSUER: 'http://127.0.0.1:4100/',
  OIDC_AUDIENCE: 'bookmark-api',
  OIDC_JWKS_URI: 'http://127.0.0.1:4100/jwks',
  OIDC_ALLOWED_ALGORITHMS: 'RS256',
  OIDC_MAX_TOKEN_AGE_SECONDS: '3600',
  OIDC_CLOCK_TOLERANCE_SECONDS: '5',
};
```

Assertions must prove:

- unsupported `NODE_ENV` fails;
- non-PostgreSQL `DATABASE_URL` fails;
- blank audience/algorithm list fails;
- production HTTP issuer or JWKS URI fails;
- non-loopback development/test HTTP issuer or JWKS URI fails;
- issuer query/fragment fails;
- issuer trailing slash is preserved exactly;
- token age must be positive and tolerance non-negative.

- [ ] **Step 2: Run RED**

```powershell
npm test --workspace backend -- runtime-config.spec.ts
```

Expected: FAIL because `parseRuntimeConfig` does not exist.

- [ ] **Step 3: Implement typed parsing**

Define:

```typescript
export interface RuntimeConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly databaseUrl: string;
  readonly oidc: {
    readonly issuer: string;
    readonly audience: string;
    readonly jwksUri: string;
    readonly allowedAlgorithms: readonly string[];
    readonly maxTokenAgeSeconds: number;
    readonly clockToleranceSeconds: number;
    readonly jwksTimeoutMs: number;
    readonly jwksCacheMaxAgeMs: number;
    readonly jwksCooldownMs: number;
  };
}

export const RUNTIME_CONFIG = Symbol('RUNTIME_CONFIG');
export function parseRuntimeConfig(input: Record<string, unknown>): RuntimeConfig;
```

Use Zod for primitive parsing and explicit `URL` checks for protocol, HTTPS/loopback, query, and fragment rules. Set finite JWKS defaults to timeout `5000`, cache max age `600000`, and cooldown `30000` milliseconds. Do not add or remove an issuer trailing slash.

Create a global `RuntimeConfigModule` whose provider calls `parseRuntimeConfig(process.env)`. Import it from `AppModule`.

- [ ] **Step 4: Document safe configuration keys**

Create `.env.example` with non-secret development placeholders and comments that production issuer/JWKS must use HTTPS. Do not put the supplied tenant, password, token, or a working credential in the file.

- [ ] **Step 5: Run GREEN**

```powershell
npm test --workspace backend -- runtime-config.spec.ts
npm run typecheck
npm run build
```

Expected: all configuration cases pass and the application builds.

- [ ] **Step 6: Commit**

```powershell
git add -- backend/src/config backend/test/unit/runtime-config.spec.ts backend/src/app.module.ts .env.example
git diff --cached --check
git commit -m "feat: validate backend runtime configuration"
```

## Task 3: Build the safe PostgreSQL test orchestrator

**Files:**
- Create: `compose.yaml`
- Create: `scripts/test-database-safety.mjs`
- Create: `scripts/test-database-runner.mjs`
- Create: `scripts/run-e2e.mjs`
- Create: `scripts/run-integration.mjs`
- Test: `backend/test/unit/test-database-runner.spec.ts`
- Modify: `package.json`

**Interfaces:**
- Produces: `validateTestDatabaseTarget(env)`, `validateDockerLabels(labels)`, and `runTestDatabaseSuite(options)`.
- Invokes later: `prisma:migrate:deploy`, `test:integration:raw`, and `test:e2e:raw`.

- [ ] **Step 1: Write failing safety and lifecycle tests**

Import the `.mjs` module from Vitest and prove rejection when any of these differ from the approved target:

```text
NODE_ENV=test
ALLOW_TEST_DATABASE_RESET=true
protocol=postgresql:
hostname=127.0.0.1
port=55432
database=bookmark_manager_e2e
compose project=personal-bookmark-manager-e2e
compose service=postgres-test
```

Use a fake async executor to prove successful command order:

```text
compose up --detach --wait postgres-test
prisma migrate deploy
selected raw test command
docker inspect labels
compose down --volumes --remove-orphans
```

Also prove that cleanup runs in `finally` and a failing test exit code remains the returned exit code even when cleanup fails.

- [ ] **Step 2: Run RED**

```powershell
npm test --workspace backend -- test-database-runner.spec.ts
```

Expected: FAIL because the safety and runner modules are absent.

- [ ] **Step 3: Implement pure safety checks**

`validateTestDatabaseTarget(env)` parses `E2E_DATABASE_URL` and compares every approved value. It returns the parsed URL only after all checks pass. `validateDockerLabels(labels)` requires exact `com.docker.compose.project` and `com.docker.compose.service` values. Error messages name the rejected field but never echo the full URL.

- [ ] **Step 4: Implement lifecycle orchestration**

`runTestDatabaseSuite({ env, suiteCommand, execute })` must:

1. validate the URL before starting;
2. start only `postgres-test` under project `personal-bookmark-manager-e2e`;
3. wait using Compose `--wait` and the service health check;
4. validate again before migration;
5. run `npm run prisma:migrate:deploy --workspace backend`;
6. run the selected raw suite and capture its code;
7. inspect the test container labels before cleanup;
8. run project-scoped Compose down with volumes in `finally`;
9. return the original suite/migration code, logging a cleanup failure separately.

Use `spawn`/`spawnSync` argument arrays with `shell: false`; never build a shell command from environment values.
For migration and test child processes, copy the environment and set `DATABASE_URL` from the already validated `E2E_DATABASE_URL`. Do not print either value.

- [ ] **Step 5: Add separate PostgreSQL services**

Use `postgres:17-alpine`. Development binds `5432`, database `bookmark_manager`, and a persistent volume. E2E binds loopback `55432`, database `bookmark_manager_e2e`, a separate disposable volume, and a `pg_isready` health check. Test credentials must be clearly synthetic.

Use this service contract:

```yaml
services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_DB: bookmark_manager
      POSTGRES_USER: bookmark_dev
      POSTGRES_PASSWORD: bookmark_dev
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - postgres-dev-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U bookmark_dev -d bookmark_manager"]
      interval: 2s
      timeout: 2s
      retries: 15

  postgres-test:
    image: postgres:17-alpine
    environment:
      POSTGRES_DB: bookmark_manager_e2e
      POSTGRES_USER: bookmark_test
      POSTGRES_PASSWORD: bookmark_test
    ports:
      - "127.0.0.1:55432:5432"
    volumes:
      - postgres-test-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U bookmark_test -d bookmark_manager_e2e"]
      interval: 1s
      timeout: 2s
      retries: 30

volumes:
  postgres-dev-data:
  postgres-test-data:
```

- [ ] **Step 6: Run GREEN**

```powershell
npm test --workspace backend -- test-database-runner.spec.ts
npm run lint
npm run typecheck
```

Expected: all safety and lifecycle unit tests pass without starting Docker.

- [ ] **Step 7: Commit**

```powershell
git add -- compose.yaml scripts package.json backend/test/unit/test-database-runner.spec.ts
git diff --cached --check
git commit -m "test: add safe PostgreSQL test orchestration"
```

## Task 4: Create the Prisma schema, migration, and database service

**Files:**
- Create: `backend/prisma.config.ts`
- Create: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/migration_lock.toml`
- Create: `backend/prisma/migrations/20260727000100_init/migration.sql`
- Create generated/ignored: `backend/src/generated/prisma/**`
- Test: `backend/test/integration/schema.integration.spec.ts`
- Test: `backend/test/unit/prisma.service.spec.ts`
- Create after RED: `backend/src/database/prisma.service.ts`
- Create after RED: `backend/src/database/database.module.ts`
- Modify: `backend/package.json`
- Modify: `package.json`

**Interfaces:**
- Produces: generated `PrismaClient`, `PrismaService.ping(): Promise<void>`, and `DatabaseModule`.
- Consumers: health and future owner-scoped resource modules.

- [ ] **Step 1: Define and validate the Prisma 7 schema**

Use `provider = "prisma-client"`, output `../src/generated/prisma`, `moduleFormat = "esm"`, and PostgreSQL datasource. Define UUID IDs, text OIDC subjects, `Timestamptz(3)` timestamps, owner indexes, nullable `collectionId`, and `onDelete: SetNull`.

Use this model contract:

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "esm"
}

datasource db {
  provider = "postgresql"
}

model Collection {
  id        String     @id @default(uuid()) @db.Uuid
  name      String
  ownerId   String
  createdAt DateTime   @default(now()) @db.Timestamptz(3)
  updatedAt DateTime   @updatedAt @db.Timestamptz(3)
  bookmarks Bookmark[]

  @@index([ownerId])
}

model Bookmark {
  id           String      @id @default(uuid()) @db.Uuid
  url          String
  title        String
  notes        String?
  collectionId String?     @db.Uuid
  ownerId      String
  createdAt    DateTime    @default(now()) @db.Timestamptz(3)
  updatedAt    DateTime    @updatedAt @db.Timestamptz(3)
  collection   Collection? @relation(fields: [collectionId], references: [id], onDelete: SetNull)

  @@index([ownerId, collectionId])
}
```

Add these backend scripts:

```json
{
  "scripts": {
    "postinstall": "prisma generate",
    "prisma:generate": "prisma generate",
    "prisma:migrate:deploy": "prisma migrate deploy",
    "prisma:validate": "prisma validate",
    "test:integration:raw": "vitest run --config vitest.config.ts test/integration"
  }
}
```

Add root `test:integration` as `node scripts/run-integration.mjs` and make root `postinstall` delegate to the backend `prisma:generate` script.

Run:

```powershell
npm run prisma:validate --workspace backend
npm run prisma:generate --workspace backend
```

Expected: Prisma 7 accepts the schema and generates the ignored client.

- [ ] **Step 2: Write the failing schema integration test before adding migration SQL**

Using `PrismaPg` and the generated client, write a test that creates Alice's collection and bookmark, deletes the collection, and expects the bookmark to remain with `collectionId === null`. Also query `pg_indexes` and expect owner indexes on both tables.

Run with the safe integration runner:

```powershell
$env:NODE_ENV='test'
$env:ALLOW_TEST_DATABASE_RESET='true'
$env:E2E_DATABASE_URL='postgresql://bookmark_test:bookmark_test@127.0.0.1:55432/bookmark_manager_e2e'
npm run test:integration
```

Expected: FAIL because no migration creates the tables.

- [ ] **Step 3: Add the initial migration**

Create SQL for `Collection` and `Bookmark` using PostgreSQL UUID, text, and `TIMESTAMPTZ(3)` columns, indexes named `Collection_ownerId_idx` and `Bookmark_ownerId_collectionId_idx`, and a foreign key with `ON DELETE SET NULL ON UPDATE CASCADE`. Do not add sharing or an owner table.

- [ ] **Step 4: Run schema GREEN**

Run the integration command from Step 2 again.

Expected: PASS; deletion nulls the relation and both owner-oriented indexes exist.

- [ ] **Step 5: Write the failing Prisma service test**

Test that `PrismaService` constructs exactly one Prisma client with `PrismaPg`, exposes `$queryRaw`, and that `ping()` issues `SELECT 1`. Inject `RuntimeConfig`; do not read `process.env` inside the service.

- [ ] **Step 6: Run RED**

```powershell
npm test --workspace backend -- prisma.service.spec.ts
```

Expected: FAIL because `PrismaService` is absent.

- [ ] **Step 7: Implement `DatabaseModule` and `PrismaService`**

Extend the generated `PrismaClient`, construct `PrismaPg` with `RuntimeConfig.databaseUrl` and a finite connection timeout, implement `ping()` with `SELECT 1`, and disconnect on module destruction. Do not connect eagerly during application startup.

- [ ] **Step 8: Run GREEN and full database checks**

```powershell
npm test --workspace backend -- prisma.service.spec.ts
npm run test:integration
npm run typecheck
npm run build
```

Expected: unit and integration tests pass and generated output is not staged.

- [ ] **Step 9: Commit**

```powershell
git add -- backend/prisma.config.ts backend/prisma backend/src/database backend/test/integration backend/test/unit/prisma.service.spec.ts backend/package.json package.json package-lock.json
git diff --cached --check
git commit -m "feat: establish PostgreSQL persistence foundation"
```

## Task 5: Implement OIDC verification and global authentication

**Files:**
- Create: `backend/src/errors/public-errors.ts`
- Create: `backend/src/auth/current-user.ts`
- Create: `backend/src/auth/bearer-token.ts`
- Create: `backend/src/auth/public-route.ts`
- Create: `backend/src/auth/remote-jwks.ts`
- Create: `backend/src/auth/oidc-verifier.ts`
- Create: `backend/src/auth/oidc-auth.guard.ts`
- Create: `backend/src/auth/auth.module.ts`
- Test: `backend/test/unit/bearer-token.spec.ts`
- Test: `backend/test/unit/remote-jwks.spec.ts`
- Test: `backend/test/unit/oidc-verifier.spec.ts`
- Test: `backend/test/unit/oidc-auth.guard.spec.ts`
- Modify: `backend/src/app.module.ts`

**Interfaces:**
- Produces: `CurrentUser { subject: string }`, `OidcVerifier.verify(token)`, `@Public()`, `@CurrentUser()`, and global `APP_GUARD` protection.
- Consumes: `RuntimeConfig` and a trusted remote JWKS key resolver.

Lock the shared types before writing tests:

```typescript
export interface CurrentUser {
  readonly subject: string;
}

export interface AuthenticatedRequest extends Request {
  currentUser?: CurrentUser;
}

export interface OidcVerifier {
  verify(token: string): Promise<CurrentUser>;
}

export type TrustedKeyResolver = JWTVerifyGetKey;
```

Use two internal error classes with no token-bearing fields: `AuthenticationRequiredError` and `DependencyUnavailableError`. The guard is the only boundary that turns them into Nest HTTP exceptions.

- [ ] **Step 1: Write strict Bearer RED tests**

Prove that one case-insensitive `Bearer` scheme plus one non-empty credential succeeds. Missing, Basic, empty, extra segments, comma-joined credentials, and multiple Authorization values fail with the same `AuthenticationRequiredError`.

- [ ] **Step 2: Run RED and implement Bearer extraction**

```powershell
npm test --workspace backend -- bearer-token.spec.ts
```

Expected RED: module missing. Implement `extractBearerToken(value: string | string[] | undefined): string`, rerun, and expect all cases PASS.

- [ ] **Step 3: Write remote-JWKS classification RED tests**

With an injected key resolver, prove:

- `ERR_JWKS_NO_MATCHING_KEY` remains an authentication failure;
- `ERR_JWKS_TIMEOUT`, connection refusal, HTTP non-200, and malformed JWKS become `DependencyUnavailableError`;
- logs receive only category strings and never the token or claims.

- [ ] **Step 4: Implement the trusted JWKS wrapper**

Create `createTrustedRemoteJwks(config, logger)` once with configured timeout, cache max age, and cooldown. Its URL comes only from `RuntimeConfig`. Translate fetch/dependency errors at this boundary and preserve no-matching-key for credential classification.

- [ ] **Step 5: Write OIDC verifier RED tests**

Generate an ephemeral RS256 key and test these exact outcomes through `JoseOidcVerifier`:

- server algorithm allowlist rejects HS256/unsupported algorithms;
- signature, exact issuer, audience, required numeric `exp`, optional `nbf`, required numeric `iat`, maximum age, and clock tolerance are enforced;
- `sub` must be a non-empty string;
- a valid token returns only `{ subject }`;
- unknown `kid` is authentication failure;
- translated JWKS dependency failure remains dependency failure.

- [ ] **Step 6: Run RED and implement the verifier**

```powershell
npm test --workspace backend -- oidc-verifier.spec.ts
```

Expected RED: verifier missing. Implement `jwtVerify` with `algorithms`, `issuer`, `audience`, `requiredClaims: ['exp', 'iat', 'sub']`, `maxTokenAge`, and `clockTolerance`. Narrow `sub` after verification. Never use decoded claims for authorization before `jwtVerify` succeeds.

- [ ] **Step 7: Write guard RED tests**

Prove that the guard:

- bypasses only handlers/classes decorated with `@Public()`;
- stores `CurrentUser` on the request after verification;
- ignores user-like header/query/body input;
- maps credential errors to `401` body `{ statusCode: 401, code: 'AUTHENTICATION_REQUIRED', message: 'Authentication required' }`;
- maps dependency errors to the approved `503` body.

- [ ] **Step 8: Implement global authentication**

Provide `OidcAuthGuard` as `APP_GUARD`, `@Public()`, and `@CurrentUser()`. Keep public exception metadata explicit and default every unmarked route to protected.

- [ ] **Step 9: Run GREEN and commit**

```powershell
npm test --workspace backend -- bearer-token.spec.ts remote-jwks.spec.ts oidc-verifier.spec.ts oidc-auth.guard.spec.ts
npm run lint
npm run typecheck
npm run build
git add -- backend/src/auth backend/src/errors backend/test/unit backend/src/app.module.ts
git diff --cached --check
git commit -m "feat: verify OIDC access tokens globally"
```

## Task 6: Add `/health`, `/me`, and the production-shaped E2E fixture

**Files:**
- Create: `backend/src/health/health.service.ts`
- Create: `backend/src/health/health.controller.ts`
- Create: `backend/src/health/health.module.ts`
- Create: `backend/src/me/me.controller.ts`
- Create: `backend/src/me/me.module.ts`
- Create: `backend/test/support/jwks-server.ts`
- Create: `backend/test/support/create-e2e-app.ts`
- Test: `backend/test/e2e/foundation.e2e-spec.ts`
- Modify: `backend/src/app.module.ts`

**Interfaces:**
- Produces: `GET /health`, `GET /me`, and a controllable loopback JWKS fixture.
- Consumes: global guard, `CurrentUser`, `PrismaService.ping()`, and E2E PostgreSQL.

Add backend script `test:e2e:raw` as `vitest run --config vitest.config.ts test/e2e` and root script `test:e2e` as `node scripts/run-e2e.mjs` before the first RED run.

- [ ] **Step 1: Write endpoint RED tests**

Start a Nest test application and loopback JWKS server with an ephemeral key. Assert:

```text
GET /health, no token, database ready -> 200 {status:"ok"}
GET /me, no token -> 401 uniform body
GET /me, valid signed token -> 200 {subject:"alice"}
GET /me?subject=bob plus X-User-Id:bob -> still {subject:"alice"}
```

- [ ] **Step 2: Run RED**

```powershell
$env:NODE_ENV='test'
$env:ALLOW_TEST_DATABASE_RESET='true'
$env:E2E_DATABASE_URL='postgresql://bookmark_test:bookmark_test@127.0.0.1:55432/bookmark_manager_e2e'
npm run test:e2e
```

Expected: FAIL because the controllers do not exist.

- [ ] **Step 3: Implement the minimum routes**

Mark only `HealthController` public. `HealthService` calls `PrismaService.ping()` and returns `{ status: 'ok' }`; sanitize database failures into the approved `503`. `MeController` returns `{ subject: user.subject }` from `@CurrentUser()` and never queries Prisma.

Keep the controller surfaces exactly this small:

```typescript
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  check(): Promise<{ status: 'ok' }> {
    return this.health.check();
  }
}

@Controller('me')
export class MeController {
  @Get()
  getMe(@CurrentUser() user: CurrentUser): { subject: string } {
    return { subject: user.subject };
  }
}
```

- [ ] **Step 4: Add dependency-isolation RED cases**

Start an application with a valid but unreachable PostgreSQL URL while JWKS remains available. Expect `/health` `503` with no database detail and `/me` with a valid token `200`.

- [ ] **Step 5: Run GREEN**

```powershell
npm run test:e2e
```

Expected: route, public-exception, and PostgreSQL-isolation cases pass through real HTTP.

- [ ] **Step 6: Commit**

```powershell
git add -- backend/src/health backend/src/me backend/src/app.module.ts backend/test/e2e backend/test/support backend/package.json package.json
git diff --cached --check
git commit -m "feat: add authenticated identity and health routes"
```

## Task 7: Complete the adversarial JWT and JWKS E2E matrix

**Files:**
- Modify: `backend/test/support/jwks-server.ts`
- Modify: `backend/test/e2e/foundation.e2e-spec.ts`
- Modify only when a RED case proves a defect: `backend/src/auth/*`
- Modify only when a RED case proves a defect: `backend/src/errors/public-errors.ts`

**Interfaces:**
- Produces: runnable evidence for credential, JWKS dependency, cache, cooldown, rotation, and output-redaction behavior.

- [ ] **Step 1: Add the credential table as RED cases**

Use `it.each` for missing header, Basic, empty Bearer, malformed JWT, invalid signature, unsupported algorithm, wrong issuer, wrong audience, expired token, future `nbf`, missing/invalid/future/too-old `iat`, missing `sub`, and empty `sub`. Every case must assert the identical `401` shape, not only the status.

- [ ] **Step 2: Run RED and make the smallest verifier/guard corrections**

```powershell
npm run test:e2e
```

Expected: at least newly introduced edge cases fail until classification/narrowing is complete. Change only code required by the observed failure, then rerun until the credential table passes.

- [ ] **Step 3: Add JWKS dependency RED cases**

The fixture must independently simulate:

```text
unknown kid + normal JWKS -> 401
JWKS timeout before first key load -> 503
connection refusal before first key load -> 503
malformed JWKS -> 503
JWKS HTTP 500 -> 503
```

Assert that responses and captured logs do not contain the compact token, `alice`, key parameters, or low-level JOSE text.

- [ ] **Step 4: Add cache and rotation RED cases**

Use short injected test durations while production defaults remain unchanged:

- warm a matching key, stop JWKS, and verify the same token before cache expiry;
- require refresh after cache expiry and expect `503` during outage;
- present a rotated `kid` during cooldown and record no-match behavior;
- advance beyond cooldown, publish the rotated public key, and verify success.

Use `vi.useFakeTimers()` and controlled `Date.now()` advancement for cache/cooldown boundaries. Do not use arbitrary sleeps. Restore real timers in `afterEach` so network fixture shutdown cannot inherit a mocked clock.

- [ ] **Step 5: Run the matrix to GREEN**

```powershell
npm run test:e2e
npm test
npm run test:integration
```

Expected: all three suites pass; no case relies on a mocked guard or bypassed verifier.

- [ ] **Step 6: Commit**

```powershell
git add -- backend/test backend/src/auth backend/src/errors
git diff --cached --check
git commit -m "test: cover OIDC and JWKS failure boundaries"
```

## Task 8: Add safe discovery/token inspection and align documentation

**Files:**
- Test: `backend/test/unit/inspect-oidc.spec.ts`
- Create after RED: `backend/src/oidc/inspect-oidc.ts`
- Create: `API_DESIGN.md`
- Create: `DECISIONS.md`
- Create: `AI_WORKFLOW.md`
- Create: `README.md`
- Create: `transcripts/2026-07-27-backend-foundation-design.md`
- Modify: `backend/package.json`
- Modify: `package.json`

**Interfaces:**
- Produces: `npm run oidc:inspect` and sanitized discovery/real-token evidence.
- Consumes: runtime config and the production verifier.

Add backend script `oidc:inspect` as `node dist/oidc/inspect-oidc.js` and root script `oidc:inspect` as `npm run build --workspace backend && npm run oidc:inspect --workspace backend`.

The command returns a safe report with this top-level shape:

```typescript
export interface OidcInspectionReport {
  readonly observedAt: string;
  readonly discovery: {
    readonly issuerMatches: boolean;
    readonly authorizationEndpointPresent: boolean;
    readonly tokenEndpointPresent: boolean;
    readonly jwksUriMatches: boolean;
    readonly responseTypesSupported: readonly string[];
    readonly codeChallengeMethodsSupported: readonly string[];
    readonly idTokenSigningAlgorithms: readonly string[];
  };
  readonly jwks: {
    readonly retrieval: 'success' | 'failed';
    readonly keys: ReadonlyArray<{ kid?: string; kty: string; alg?: string }>;
  };
  readonly accessToken: {
    readonly status: 'verified' | 'failed' | 'not-run';
    readonly header?: { readonly typ?: string; readonly alg?: string; readonly kidPresent: boolean };
    readonly claims?: {
      readonly issuerMatches: boolean;
      readonly audienceMatches: boolean;
      readonly expNumeric: boolean;
      readonly nbf: 'numeric' | 'absent' | 'invalid';
      readonly iatNumeric: boolean;
      readonly subjectNonEmpty: boolean;
    };
  };
}
```

- [ ] **Step 1: Write safe-report RED tests**

Provide a synthetic discovery document, JWKS, and token. Assert the report includes the approved metadata field names, safe `typ`/`alg`/`kid` observations, and claim presence/type/comparison results. Assert the serialized output excludes the compact token, subject value, private key, password, and unrelated personal claims.

- [ ] **Step 2: Run RED and implement the inspection command**

```powershell
npm test --workspace backend -- inspect-oidc.spec.ts
```

Expected RED: command module missing. Implement HTTPS/loopback discovery fetch with timeout, exact issuer comparison, trusted `jwks_uri` comparison, public JWKS summary, and optional token verification from `OIDC_SMOKE_ACCESS_TOKEN`. The environment token must never be accepted as a CLI argument or printed.

- [ ] **Step 3: Create contract and decision documents**

`API_DESIGN.md` must contain exact `/health` and `/me` contracts, stable error table, dependency/cache behavior, the full test matrix, and a `Verification evidence` section initially stating `not run` rather than containing an invented SHA.

`DECISIONS.md` records PostgreSQL, npm workspace, access-token-not-ID-token, exact issuer, algorithm allowlist, `iat/maxTokenAge`, JWKS caching/rotation, and E2E database safety decisions.

`AI_WORKFLOW.md` and the transcript record the thin-foundation decomposition and the concrete corrections made during design. Redact only secrets and preserve imperfect intermediate reasoning.

`README.md` documents Node 24, Docker, environment setup, migration commands, explicit `ALLOW_TEST_DATABASE_RESET=true`, root checks, completed scope, and deferred owner CRUD.

- [ ] **Step 4: Run public discovery when the configured issuer is available**

Run:

```powershell
npm run oidc:inspect
```

Expected: a sanitized report. If the tenant or token is unavailable, record `not run` and the exact non-secret reason. If the access token is opaque or violates the approved JWT contract, stop and update `DECISIONS.md`; do not substitute an ID token.

- [ ] **Step 5: Verify documents and commit**

```powershell
npm test --workspace backend -- inspect-oidc.spec.ts
rg -n "not run|npm run test:e2e|Owner CRUD privacy" API_DESIGN.md
git diff --check
git add -- backend/src/oidc backend/test/unit/inspect-oidc.spec.ts backend/package.json package.json API_DESIGN.md DECISIONS.md AI_WORKFLOW.md README.md transcripts
git diff --cached --check
git commit -m "docs: define backend verification evidence"
```

## Task 9: Add CI, capture tested-commit evidence, and prepare integration

**Files:**
- Create: `.github/workflows/ci.yml`
- Modify: `package.json`
- Modify after verification: `API_DESIGN.md`
- Modify after verification: `AI_WORKFLOW.md`
- Modify after verification: `transcripts/`
- Later modify on `codex/agentic-setup`: `.agents/skills/verifying-bookmark-privacy/evaluations/post-skill.md`

**Interfaces:**
- Produces: one clean-checkout verification sequence and an exact tested-commit evidence record.

- [ ] **Step 1: Add CI as a root-command consumer**

Use a GitHub Actions workflow on pull requests and pushes to `develop`. Pin Node 24, run `npm ci`, and run `npm run verify` with the same synthetic E2E settings used locally. Do not create a second CI-only test path. Ensure logs do not echo environment values.

Set the root verification script to this exact sequence:

```json
{
  "scripts": {
    "verify": "npm run format:check && npm run lint && npm run typecheck && npm run build && npm test && npm run test:integration && npm run test:e2e"
  }
}
```

- [ ] **Step 2: Run the pre-evidence quality gate**

With Docker Desktop available, run:

```powershell
$env:NODE_ENV='test'
$env:ALLOW_TEST_DATABASE_RESET='true'
$env:E2E_DATABASE_URL='postgresql://bookmark_test:bookmark_test@127.0.0.1:55432/bookmark_manager_e2e'
npm ci
npm run verify
git diff --check
git status --short
```

Expected: lint, format, type-check, build, unit, integration, and E2E all pass from the root. Generated Prisma output, test volumes, environment files, and secret material remain untracked.

- [ ] **Step 3: Commit the verified code state**

```powershell
git add -- .github/workflows/ci.yml package.json package-lock.json
git diff --cached --check
git commit -m "ci: verify backend foundation"
git rev-parse HEAD
```

Save the printed SHA as the tested code commit. Do not edit evidence before this commit exists.

- [ ] **Step 4: Rerun E2E at the exact commit and write evidence**

Run:

```powershell
npm run test:e2e
git rev-parse HEAD
```

Append an `API_DESIGN.md` verification record containing the exact SHA and UTC time, command, and these honest category results:

```text
Authentication E2E: passed or failed from output
JWKS dependency cases: passed or failed from output
Health dependency isolation: passed or failed from output
Owner CRUD privacy: not implemented in this phase
```

Reference a sanitized tracked report or CI run when one exists. Preserve older records.

- [ ] **Step 5: Commit follow-up evidence**

```powershell
git add -- API_DESIGN.md AI_WORKFLOW.md transcripts
git diff --cached --check
git commit -m "test: record backend verification evidence"
```

- [ ] **Step 6: Review the whole backend branch**

Run:

```powershell
git diff --check develop...HEAD
git log --oneline --decorate develop..HEAD
git diff --stat develop...HEAD
git status --short --ignored
```

Review the complete diff for authentication bypasses, unsafe cleanup targets, unsupported claims, documentation drift, and tracked secrets. Fix Important/Critical findings with their own RED test and commit.

- [ ] **Step 7: Enter the integration checkpoint without merging**

Report the tested SHA, commands, results, residual risks, and the fact that Docker/tenant evidence may still be environment-dependent. The next action is a shipping/finishing checkpoint that may integrate `codex/backend-foundation` into `codex/agentic-setup`, invoke `$verifying-bookmark-privacy`, rerun the blinded evaluation with the real root command, and merge to `develop` only if the final gate passes.

Do not merge, push, or alter `develop` as part of implementation execution without that explicit checkpoint.

---

## Plan self-review checklist

- Every design section maps to at least one task.
- All production behavior begins with a failing unit, integration, or E2E test.
- Declarative package/TypeScript/Compose/Prisma configuration is verified by install, validation, build, migration, and integration commands.
- Package versions are compatible with Node 24 and TypeScript 6; TypeScript 7 is intentionally excluded because the selected `typescript-eslint` release requires TypeScript below 6.1.
- Prisma 7 uses an explicit generated-client output and PostgreSQL driver adapter.
- Database cleanup is guarded twice and Docker labels are checked before removal.
- JWKS cached-key success and refresh-required failure are distinct tests.
- Evidence references a previously tested commit, avoiding a self-referential SHA.
- Owner CRUD privacy is never marked passed in this phase.
- Integration and merge remain a separate shipping checkpoint.

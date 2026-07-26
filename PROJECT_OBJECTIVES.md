# Personal Bookmark Manager - Objectives and Acceptance Criteria

## 1. Submission objective

Deliver a private bookmark manager that is small enough to understand and defend, while providing runnable evidence that AI-generated changes are correct. The submission must demonstrate agent steering, adversarial review, verification, decision-making, and an honest record of the work.

The product is necessary but not sufficient. Completion is measured against the evidence and engineering objectives below, not by UI polish alone.

## 2. Non-negotiable product scope

### Backend

- Use Node.js, TypeScript, and NestJS for the HTTP API.
- Authenticate every application route with OIDC. Permit only explicitly documented infrastructure endpoints, such as health checks, to be public.
- Use Authorization Code with PKCE (`S256`) in the browser client. Do not use the implicit flow.
- Accept an OAuth access token as the API Bearer credential. This is a provisional decision until discovery metadata, JWKS, issuer, audience, and available signing algorithms are inspected and recorded.
- Validate token signature, issuer, audience, expiry, and required claims. Do not decode a token and treat decoding as validation.
- Provide `/me`, `/collections`, and `/bookmarks` APIs.
- Support get one, list, create, replace (`PUT`), partial update (`PATCH`), delete, and documented filtering for collections and bookmarks.
- Support `GET /collections/:id/bookmarks`.
- Persist every resource operation in SQL through Prisma.
- Seed records owned by at least two distinct users.

### Data model

- Collection: `id`, `name`, `ownerId`, `createdAt`, `updatedAt`.
- Bookmark: `id`, `url`, `title`, optional `notes`, nullable `collectionId`, `ownerId`, `createdAt`, `updatedAt`.
- Treat the authenticated subject as the source of ownership. Ignore or reject client-supplied ownership fields.
- A bookmark may be uncategorised.
- Never allow a bookmark to reference another user's collection.

### Frontend

- Use React, Vite, and TypeScript. Do not use Next.js.
- Use React Router version 8 or later and MUI version 9 or later.
- Complete the real Authorization Code with PKCE login and logout paths.
- Call the authenticated backend rather than substituting an in-memory data path.
- Provide `/collections` for listing, viewing, creating, and deleting collections.
- Provide `/bookmarks` for listing, viewing details, creating, deleting, and filtering by collection.
- Display loading, empty, authentication, validation, and API-error states clearly.

## 3. Central privacy invariant

Every collection and bookmark is private to its owner. A different user must not be able to read, modify, delete, associate with, enumerate, filter for, or infer the existence of that data.

Enforce the invariant in database queries, not only in controllers or after a record has been loaded. Ownership must be included in list, lookup, mutation, relation, and nested-route predicates.

Use a consistent not-found response for resources that do not exist and resources owned by another user, unless a documented requirement later demands a different policy. This prevents an existence oracle.

## 4. Decisions for under-specified requirements

These decisions are the initial project contract. Record changes as ADRs in `DECISIONS.md` before implementation diverges from them.

### Deleting a collection

Delete the collection and set its bookmarks' `collectionId` to `NULL`. Preserve the bookmarks as uncategorised items. This uses the deliberately nullable relation and avoids surprising data loss. Verify the behavior transactionally and with an end-to-end test.

### Sharing a collection

Do not ship sharing in the core scope. The privacy invariant remains owner-only. Document a future explicit ACL or membership model; do not approximate sharing by changing `ownerId`, accepting arbitrary subjects, or exposing public links. This trades feature breadth for a smaller security boundary that can be proven within the assignment time budget.

### Token accepted by the API

Use an access token intended for the configured API audience, subject to verification against the tenant's actual discovery metadata and JWKS. Do not use an ID token as API authorization because its intended consumer is the client application.

## 5. API contract objective

`API_DESIGN.md` must define:

- Every route and HTTP verb.
- Authentication requirement and ownership rule.
- Request and response schemas.
- `PUT` replacement semantics and `PATCH` partial-update semantics.
- List pagination, sorting, and filtering parameters.
- Status codes and a stable error shape.
- URL validation and field validation rules.
- Collection/bookmark relation rules and on-delete behavior.
- How cross-owner access and existence leaks are prevented.
- Two or three incorrect agent attempts, how they were detected, and the resulting correction.

The implementation, tests, and API document must agree. A documented contract without executable evidence is incomplete.

## 6. Verification objective

### Minimum automated layers

- Unit tests for isolated validation and policy behavior where they add useful signal.
- Backend integration tests against a real SQL test database.
- API end-to-end tests covering authentication, CRUD, filters, relations, and error contracts.
- Frontend component/integration tests for important user flows and failure states.
- At least one browser-level happy-path check for the integrated application.
- Build, type-check, lint, migration, and test commands runnable from the repository root.

### Required adversarial identity matrix

For every relevant collection and bookmark operation, exercise:

- No credential.
- Malformed credential.
- Expired credential.
- Incorrect issuer, audience, or signature.
- Owner accessing their own resource.
- User A attempting to access user B's resource by ID.
- User A attempting to alter or delete user B's resource.
- User A attempting to associate a bookmark with user B's collection.
- Nested collection/bookmark access across owners.
- List and filter requests that might reveal another user's records.
- Equivalent responses for missing and foreign-owned resource IDs.

Because the supplied interactive account represents only one person, use deterministic test identities and test signing keys/JWKS for the full isolation matrix, while retaining a separately documented smoke path against the real tenant. Tests must not depend on committing live tokens or credentials.

### Claim-to-evidence rule

Every security, behavior, or compatibility claim in the README and design documents must point to a runnable test, a CI check, or a precise implementation explanation. Unsupported claims must be removed or labeled as unverified.

## 7. Agentic setup objective

- Keep repository-wide constraints in `AGENTS.md` so a fresh agent starts on-spec.
- Provide at least one project-local reusable capability in `.agents/skills/` and record when it was invoked.
- Begin with `verifying-bookmark-privacy`, a focused skill for adversarial auth, ownership, relation, and existence-leak review.
- Test the skill against a baseline scenario before authoring it, then repeat the scenario with the skill and retain the resulting evidence.
- Keep real prompts and session records in `transcripts/`, including failed approaches and corrections. Redact credentials, tokens, cookies, and personal data only.
- Explain tool/model choice, decomposition, failures, recovery, useful and ineffective prompts, and cost awareness in `AI_WORKFLOW.md`.

## 8. Required repository deliverables

- `backend/` - NestJS API and Prisma data layer.
- `frontend/` - Vite React application.
- `AGENTS.md` - repository rules for agents.
- `.agents/skills/` - reusable agent capability definitions.
- `API_DESIGN.md` - executable API contract and corrected agent mistakes.
- `DECISIONS.md` - short ADR-style decisions and trade-offs.
- `AI_WORKFLOW.md` - honest process reflection.
- `transcripts/` - real, redacted agent session evidence.
- `README.md` - setup, operation, tests, completed/skipped scope, and token rationale.
- CI configuration - reproducible checks on every proposed change.
- Meaningful Git history - incremental commits showing implementation and recovery.

## 9. Git workflow

- Keep `main` submission-ready.
- Integrate completed work in `develop`.
- Create short-lived branches from `develop` using the `codex/` prefix.
- Merge only after the branch's relevant checks pass.
- Preserve meaningful commits; do not fabricate history or squash away evidence of genuine corrections.
- Merge `develop` into `main` only for a verified submission candidate.

## 10. Priority order

1. Repository safety, agent rules, and evidence capture.
2. API contract and documented ambiguity decisions.
3. Authentication validation and owner-scoped data access.
4. Adversarial verification harness using two identities.
5. Core backend and frontend flows working end to end.
6. Submission documents aligned with committed behavior.
7. Optional bonuses only if all previous objectives are reproducible.

Optional work such as Docker, an `/all` page, full-text search, or additional UI polish must not displace privacy tests, API correctness, or process evidence.

## 11. Definition of done

The core submission is complete only when:

- The required application flow works with SQL persistence and real OIDC integration.
- Every route has a documented and tested authentication/ownership policy.
- The two-user adversarial matrix passes reproducibly.
- Collection deletion and non-sharing decisions match code, tests, and documentation.
- Root quality commands and CI pass from a clean checkout.
- Required documents reflect the actual committed implementation.
- Transcripts and commit history show real decomposition, review, failures, and recovery.
- No confidential brief, supplied password, live token, private key, or environment secret is tracked by Git.
- The candidate can explain and modify every submitted component during a live follow-up.

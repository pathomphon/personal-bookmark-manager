# Agentic Repository and Privacy Skill Design

## Purpose

Configure the repository so a fresh coding agent can work within the assignment's product, security, evidence, and verification constraints without repeating the full brief. Add one focused, genuinely reusable capability that improves the highest-risk part of the work: proving owner isolation.

`PROJECT_OBJECTIVES.md` is the authoritative acceptance-criteria summary. This design defines how the initial agentic setup will support it.

## Scope

This phase creates repository safety rules, agent instructions, a privacy-review skill, its validation evidence, and the implementation plan. It does not scaffold the backend or frontend.

## Selected approach

Use a layered setup:

1. Put always-applicable constraints in root `AGENTS.md`.
2. Put the repeatable adversarial privacy-review workflow in `.agents/skills/verifying-bookmark-privacy/`.
3. Keep detailed review cases in a skill reference file so the core skill stays concise.
4. Capture baseline and post-skill evaluation artifacts to demonstrate that the capability changed agent output.

This is preferred over one broad project skill because global rules and an on-demand review workflow have different triggers. It is preferred over several early skills because the assignment requires one genuinely used capability, while every additional skill adds authoring and validation cost.

## Repository structure

```text
AGENTS.md
PROJECT_OBJECTIVES.md
.agents/
  skills/
    verifying-bookmark-privacy/
      SKILL.md
      agents/openai.yaml
      references/review-matrix.md
      evaluations/
        baseline.md
        post-skill.md
docs/superpowers/specs/
  2026-07-26-agentic-repository-design.md
```

Only files required by the reusable workflow belong inside the skill. Project-wide submission documents remain at the repository root.

## AGENTS.md contract

The root rules file will state:

- Required backend and frontend technologies.
- The owner-only privacy invariant.
- The requirement to scope database queries by authenticated ownership.
- The prohibition on trusting client-supplied `ownerId`.
- The need to verify OIDC claims rather than merely decode tokens.
- The requirement to update tests, API documentation, decisions, and transcript evidence with relevant changes.
- The prohibition on committing confidential source material, credentials, tokens, or private keys.
- Root verification commands once the application toolchain exists.
- A requirement to invoke the privacy skill after changes to authentication, authorization, Prisma access, resource routing, filtering, relations, or deletion behavior.

## Skill contract

### Trigger

Use `verifying-bookmark-privacy` when reviewing or changing authentication, authorization, NestJS endpoints, Prisma queries, filters, collection/bookmark relations, or tests that could affect cross-user isolation or resource-existence disclosure.

### Inputs

- Current diff or named implementation area.
- Relevant API contract and decisions.
- Existing test commands and test identities.

### Workflow

1. Identify affected routes, claims, ownership boundaries, queries, and relations.
2. Trace authenticated identity from validated token to each database predicate.
3. Apply the adversarial review matrix, including cross-owner IDs, nested routes, filters, mutations, and relation assignment.
4. Inspect both implementation and runnable tests; do not accept claims based only on code reading.
5. Run the narrowest relevant checks, then the broader backend verification gate.
6. Report findings ordered by severity, with precise locations and missing evidence.
7. Record verified claims, open gaps, and any resulting correction in project evidence.

### Output

The skill produces a compact review containing:

- Scope reviewed.
- Privacy claims and their evidence.
- Findings with severity and exact locations.
- Missing adversarial cases.
- Commands run and results.
- Residual risks or explicitly unverified behavior.

It must not silently fix code during a review-only invocation. Implementation requires explicit authorization.

## Skill validation

Follow a RED-GREEN-REFACTOR cycle:

1. Run a realistic privacy-review prompt without the skill and save the baseline output.
2. Identify missed ownership paths, unsupported claims, or weak evidence.
3. Author the minimum skill and review matrix that addresses observed failures.
4. Run the same prompt with the skill and save the result.
5. Validate the skill package structure and metadata.
6. Refine only for failures observed in testing, then repeat until the required review contract is satisfied.

Success means the skill consistently checks token validation, owner-scoped CRUD, relation assignment, nested access, filter leakage, deletion behavior, missing-versus-foreign responses, and runnable evidence.

## Secret and confidentiality handling

- Keep the supplied PDF under the ignored `document/` directory.
- Never copy the supplied password or any live token into tracked files.
- Use placeholders in `.env.example`.
- Redact only secrets from transcripts; preserve prompts, mistakes, corrections, and substantive reasoning.
- Check the staged diff for credentials and confidential artifacts before every commit.

## Git design

1. Create an initial commit on `main` containing repository safety rules and the approved objective/design documents.
2. Create `develop` from that commit.
3. Create `codex/agentic-setup` from `develop`.
4. Add AGENTS.md and baseline evaluation evidence.
5. Add and validate the privacy skill in a separate meaningful commit.
6. Merge the feature branch into `develop` only after validation.
7. Keep `main` unchanged until `develop` represents a verified submission candidate.

## Risks and mitigations

- **Skill becomes a restatement of the brief:** keep broad requirements in project objectives and make the skill action-oriented.
- **Security review checks controllers but misses data access:** require identity-to-query tracing and database-level ownership predicates.
- **Only one real test account exists:** use deterministic test identities and test JWKS for isolation tests, plus a separate real-tenant smoke path.
- **Agent evidence is reconstructed later:** capture prompts and evaluations as the work occurs.
- **Documentation drifts from code:** make document consistency part of branch verification and the definition of done.

## Completion criteria for this phase

- Safety ignore rules prevent accidental tracking of the brief and local secrets.
- Objectives and design are committed on `main`.
- `develop` and `codex/agentic-setup` follow the agreed branch topology.
- Root agent rules are present and actionable.
- The privacy skill has valid metadata, a focused review matrix, and saved before/after evaluation evidence.
- Skill validation and repository checks pass before merge into `develop`.

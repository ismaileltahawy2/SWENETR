# SWENETR AI Approval Evidence Integrity — Pass 27

Date: 2026-11-15

## Change

Extended `tests/ai-approval-task-transition.test.ts` with two local SQLite integrity tests:

1. A human approval evidence row whose action digest differs from the immutable task manifest is rejected by the database trigger. No approval or consumption row is created, and the task remains awaiting approval at the same version.
2. A valid manifest-bound approval evidence row cannot be updated or deleted. Its approved status and action digest remain unchanged.

## Scope and safety

- Local SQLite migration/trigger tests only.
- Valid approval evidence is seeded directly to isolate database immutability; this is not evidence of an authenticated external human-session integration.
- The action-command registry remains empty. No approval is accepted through the application flow while no matching domain command exists.
- No business command dispatch, production D1 mutation, schema migration, runtime permission, financial policy or deployment was introduced.

## Verification

Exact-head CI is required before this pass is marked verified.


## Verification result

CircleCI `ci/circleci: verify` passed on exact test commit `fcbe7b53150d2f8e43cd3c40e9cf2eff2d4d4dcc`. The configured repository verification pipeline completed successfully with both new SQLite evidence-integrity tests included. This verifies the tests on that exact commit; it does not establish external identity-provider integration or enable business command execution.

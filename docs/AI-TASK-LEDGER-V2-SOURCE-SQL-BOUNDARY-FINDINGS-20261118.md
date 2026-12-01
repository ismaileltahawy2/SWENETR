# AI Task Ledger V2 — Source and SQL Boundary Findings

**Date:** 2026-11-18  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Status:** Static source/migration review and regression-test authoring; no runtime V2 support or DDL.

## Confirmed current behavior

1. `createAiTaskRun` snapshots the input, parses only `aiTaskEnvelopeSchema` (V1), then inserts the immutable JSON envelope and initial queued event in one D1 batch.
2. The existing task table stores the whole envelope in `envelope_json`; it has no dedicated release ID/digest columns.
3. Migration `0186_ai_task_state_ledger.sql` makes task identity and `envelope_json` immutable. The append-only state-event triggers reject update/delete.
4. `0205_ai_task_runs_start_queued.sql` is applied by the task-ledger SQLite test harness and guards the initial queued/version-zero invariant.
5. `persistAiExecutionPlan` reads the persisted envelope and parses only V1. It persists `policy_version`; migration `0192_ai_task_execution_plan_ledger.sql` requires exact `$.policyVersion` equality and validates V1 plan content.
6. The task ledger and execution-plan ledger therefore remain V1-only. The existence of a V2 schema/parser elsewhere does not mean persistence supports V2.

## New regression guard

`tests/ai-task-state-ledger.test.ts` now includes a test that submits a structurally V2 task to the current V1-only ledger and asserts:
- the ledger returns `invalid_task`;
- no task row is inserted;
- no initial state event is inserted.

This is an intentional compatibility guard, not a claim that V2 persistence has been implemented. Existing V1 paths are unchanged.

## Critical migration design consequences

- Do not alter `envelope_json` or rewrite V1 records. Keep V1 policyVersion bytes and plan SQL checks intact.
- The first V2 task insert must require a server-resolved, approved immutable release and exact ID+digest pair; merely passing the Zod V2 parser is insufficient.
- A V2 insert must not be accepted until the immutable release table and exact composite identity constraint exist. A foreign key or trigger must reject unknown IDs and mismatched digests.
- Existing V1-only execution-plan persistence must reject V2 tasks. V2 plan schema, digest, ledger and SQL trigger branch are a separate gate.
- Existing task-state/result triggers must be inventoried and behaviorally regression-tested before any replacement migration. Additive policy binding must not weaken state, result, expiry, tenant, idempotency, append-only or initial-state invariants.
- Avoid a V2 schema branch that only checks JSON fields without verifying the durable release row. That would permit fabricated policy identities.
- No V1-to-V2 backfill or digest inference is allowed.

## Verification state

- Source and migration files were inspected through GitHub repository reads.
- The V1-only regression test was authored and committed; it has not been executed.
- Bun tests, TypeScript, lint, build, migration replay and upgrade tests remain unverified.
- No migration, D1 write, task factory/auth integration, policy approval/activation, dispatch, merge or deployment was performed.

## Next safe sequence

1. Finish a complete trigger inventory for task runs, task results, state events and execution plans, including every migration that drops/recreates guards.
2. Inspect all existing task-ledger tests and SQL direct-insert/update tests for behavior that a future V2 migration must preserve.
3. Obtain executable Bun/SQLite test evidence before changing source or DDL.
4. Only then draft a separate additive migration proposal for approved V2 release binding and separately versioned plans.
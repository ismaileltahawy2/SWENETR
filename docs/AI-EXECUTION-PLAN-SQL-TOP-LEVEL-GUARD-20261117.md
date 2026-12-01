# SWENETR — AI Execution Plan SQL Top-Level Shape Guard

**Date:** 2026-11-17  
**Status:** Corrective migration/test change committed; execution verification pending  
**Scope:** Migration 0207 direct-SQL plan JSON validation

## 1. Defect found

The original 0207 content guard used nullable comparisons such as:

- `json_extract(..., '$.schemaVersion') <> 1`
- `json_type(..., '$.steps') <> 'array'`
- `json_extract(..., '$.planId') <> NEW.plan_id`

In SQLite, a comparison against a missing JSON field evaluates to NULL. A trigger's `WHEN` expression does not fire when the expression is NULL. The existing step-shape trigger iterates `json_each(..., '$.steps')`; if the top-level steps property is absent, it iterates zero rows and does not reject the document.

The separate timestamp-consistency guard does reject a missing `createdAt`, but it does not establish the other required top-level fields. A JSON object containing only a matching `createdAt` could therefore evade the original top-level content predicate at the direct-SQL boundary.

The TypeScript Zod schema rejects this shape, but the SQL layer is intended to independently enforce the persisted write contract.

## 2. Corrective change

Updated `migrations/0207_ai_execution_plan_capability_registry_parity.sql` to fail closed on:
- Invalid JSON or a non-object top-level value.
- Missing/wrong-type schema version or steps array.
- Missing/wrong-type plan ID, task ID, tenant ID, policy version, digest or creation timestamp.
- Any mismatch between persisted JSON identity fields and their relational columns.
- A top-level key count other than the eight required fields, or an unexpected top-level key.

The change uses SQLite `IS NOT` comparisons for required values so NULL cannot silently pass the guard.

Added a direct-SQL regression case to `tests/ai-execution-plan.test.ts`. It retains a matching `createdAt` so the existing timestamp-consistency trigger passes, then proves the content guard must reject a document missing the remaining required top-level fields.

## 3. Evidence and verification boundary

- Migration update commit: `3112d02bb4d6640f231a092178b2019ce755f20b`.
- Initial regression-test commit: `c22ef5044d9fd162132360c5df2d9bc4f46272bc`.
- Follow-up test commits: `d5eae26a566bbcaa34ebb7b75c4d6355cc307190` and `566164f038cfe4a552774f51ecc019e1e6821493`; they add missing-steps/extra-key cases and remove an unused test binding.
- A local SQLite evaluation of the revised top-level predicate rejected the missing-field object and an unexpected-key object, while accepting a complete eight-key object. This is a predicate-level SQLite check, not execution of the repository Bun suite or Wrangler D1 harness.
- The exact latest commit's `ci/circleci: verify` status is pending. No Bun suite, Wrangler D1 migration, hosted D1 operation, merge or deployment is claimed.

## 4. Required next checks

1. Run the complete `bun run test` suite, including the new direct-SQL regression.
2. Run `bun run test:d1:local` and verify 0207 is applied and replay is a no-op.
3. Add/execute the Wrangler-level pre-0207-to-0207 upgrade fixture and direct trigger-definition checks recorded in `AI-EXECUTION-PLAN-0207-D1-ACCEPTANCE-GAP-20261117.md`.
4. Check CI again against the exact resulting HEAD; pending or missing status is not success.

No execution capability, dispatch path, scheduler, commerce/financial behavior, production database or payout behavior is enabled by this correction.

# D1 fulfillment integration test plan — 2026-10-22

## Purpose

Define the minimum executable checks required before changing the fulfillment/commission workflow. This document is a test plan, not evidence that any test has run.

## Current constraints

- The repository's root `package.json` declares Bun's built-in test runner but no SQLite/D1 integration-test dependency.
- The CI workflow `.github/workflows/verify.yml` includes `workflow_dispatch`, but the connected GitHub actions available in this session do not expose a workflow-dispatch operation.
- GitHub Actions status queries for the current review commits returned no runs/statuses. An empty status list is not a passing result.
- Do not point a test at the shared preview/production D1 binding. `wrangler.jsonc` warns that preview and production may share the same database.

## Test environment requirements

1. Use an isolated, disposable SQLite/D1-compatible database created only for tests.
2. Apply migrations in order: `0001_init.sql` through `0006_fulfillment_ledger_invariant.sql`. Apply `0007_remove_manual_design_seed_products.sql` only in a disposable fixture if testing that cleanup migration.
3. Enable and verify foreign-key enforcement.
4. Seed one merchant, one owned product, and one pending order, with fixture IDs that do not exist in any shared database.
5. Exercise the actual SQL statements and inspect both statement results and final database state. Static source-string assertions are insufficient.

## Required scenarios

| Scenario | Expected invariant |
|---|---|
| One accepted order fulfilled once | Exactly one allocation; order is fulfilled; event and dependent reserve/reward records match the allocation |
| Two competing fulfillment attempts for the same order | At most one allocation and one successful transition; no duplicate allocation |
| Two attempts race after both read the accepted state | Unique `commission_allocations.order_id` and conditional statements prevent double allocation; handler must not report success for a failed transition |
| Order changes state before allocation insert | Allocation insert affects zero rows; no allocation or success response |
| Allocation insert succeeds but order transition affects zero rows | Must not leave an orphan allocation or falsely report success; verify deployed D1 batch transaction semantics and actual result handling |
| Cancellation races with fulfillment | Only one legal state transition wins; stock restoration occurs at most once; ledger/order state remains reconcilable |
| Fulfilled order inserted/updated without allocation | Migration `0006` trigger rejects it |
| Cleanup migration sees a ledger-linked manual test order | It preserves ledger-linked orders and immutable ledger facts |
| Cleanup migration sees an unreferenced manual test product/order | Only the explicitly named manual test IDs are removed |

## Important transaction question

The handler builds a D1 `batch()` containing a conditional allocation insert followed by a conditional order update and dependent writes. The code checks result counts after the batch resolves. Before altering this path, prove whether the actual D1 batch guarantees rollback of earlier statements when a later statement returns zero rows (as distinct from throwing an SQL error). If a zero-row conditional update can leave the allocation committed, design a safe atomic SQL/transaction strategy and a regression test. Never delete immutable ledger rows or relax the database invariant as a workaround.

## Acceptance evidence

Record the exact commit SHA, runtime and package versions, command, exit code, test counts, and relevant output. Run the repository checks required by `AGENTS.md`: `bun run typecheck` and `bun run build`, plus `bun run check:adapted` and `bun run test`. CI green is evidence for that specific commit only; it is not production readiness.

## Safety boundary

Do not run migrations against shared preview/production D1, deploy, merge, or clean real data as part of this test plan. Any ledger-linked disposable fixture must be isolated and destroyed only with the test database itself, never by bypassing the immutable-ledger triggers.

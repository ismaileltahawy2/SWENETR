# AI execution-plan SQL dependency cycle guard audit — 2026-11-18

## Confirmed finding

The execution-plan write boundary created in `migrations/0192_ai_task_execution_plan_ledger.sql` and carried forward by `migrations/0207_ai_execution_plan_capability_registry_parity.sql` contained a recursive dependency-cycle predicate that did not match the intended graph semantics.

Two defects were confirmed by source inspection:

1. The recursive anchor iterated each row as `root` but selected the root identifier from the outer `step.value` alias. This mixed the current outer step with every root row. In a valid graph with an edge such as `child -> root`, the predicate could report a cycle because the current outer step identifier was reused as the root identifier for unrelated rows. Thus ordinary acyclic dependency edges could be rejected.
2. The recursive term filtered out any dependency already present in the current path before the repeated node could be emitted. The final `root_step_id=current_step_id` predicate therefore could not reliably observe a multi-node cycle; the walk suppressed the evidence it was intended to detect.

The existing TypeScript plan validator separately detects graph cycles, but it does not replace the SQLite write-boundary guard: callers can attempt direct SQL insertion and the database must independently reject invalid graphs.

## Correction

Added forward-only migration `0208_ai_execution_plan_dependency_cycle_guard.sql` (commit `930f208e629fd05caf7ba42ced9df09f39f43985`). It replaces the existing content guard while retaining the established schema, identity, digest-field, capability, task-scope, dependency-existence, and operation restrictions.

The new recursive walk:
- uses the actual `root.value` when initializing each graph root;
- carries a JSON-array path rather than delimiter-concatenated identifiers;
- emits an explicit cycle flag when a dependency repeats any node already in the current path;
- stops expanding a path after a cycle is found; and
- rejects if any recursive row has `cycle=1`.

This also avoids ambiguity if a valid step identifier contains punctuation such as a vertical bar.

## Regression coverage

Updated `tests/ai-execution-plan.test.ts` (commit `923c37cbe33345990dc10c84dfb7477119a951d0`):
- test setup applies migration 0208 after 0207;
- a valid two-step acyclic dependency (`child -> root`) must insert successfully at the SQLite boundary;
- a two-step cycle must be rejected, with the plan digest derived from the actual cyclic content (the prior test reused a stale digest and did not isolate the cycle guard).

Updated `tests/ai-d1-smoke-contract.test.ts` (commit `3163fcbb9b5c06f147bfe7b656553c8f2d2ce512`) so its migration source inventory includes prefix 0208.

## Verification status

- Migration and test source were fetched again after their commits.
- The recursive CTE logic was exercised separately against SQLite 3.46.1 with an acyclic edge, a two-node cycle, and identifiers containing a vertical bar. The acyclic graph produced no cycle row; both cyclic graphs produced cycle rows.
- The full Bun test suite, the focused Bun test, the complete migration chain, Wrangler local D1 replay, and CircleCI were not executed by this review. Do not mark this correction tested end-to-end until those gates pass.
- This is a database guard correction only. It does not enable plan dispatch, agent execution, financial actions, or production writes.


## Follow-up: collision-safe resource identity in TypeScript plan validation — 2026-11-18

A related source review found that `validateAiExecutionPlan` keyed task resources as `${type}:${id}`. Because task resource identifiers are bounded strings and may contain a colon, distinct tuples can collide (for example `["merchant_order","x:y"]` and `["merchant_order:x","y"]`). The validator could then compare a plan step's expected version against the wrong resource row. The database guard uses separate type/id comparisons, so this was a TypeScript/SQLite validation-parity defect rather than evidence of a database bypass.

Changed the lookup to a JSON tuple key `JSON.stringify([type,id])` in source commit `32107bae69cfc1248b57a693c89b33932dfc2dc5`. Added a regression case in test commit `37561412101a9f5323bc596dfefaff2185bce573` proving that the forged expected version is rejected as `resource_version_mismatch`. Source and test were committed but not executed; Bun and exact-head CI remain outstanding.

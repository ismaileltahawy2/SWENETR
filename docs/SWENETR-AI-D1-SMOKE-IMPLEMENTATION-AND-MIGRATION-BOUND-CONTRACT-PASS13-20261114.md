# SWENETR AI D1 Smoke Implementation and Migration-Bound Contract — Pass 13
Date: 2026-11-14

## 1. Scope

This pass closes the AI-specific local D1 smoke-coverage gap identified in Pass 12 by adding schema/trigger checks to the existing test-only D1 harness and a source contract test that ties those assertions to checked-in migration definitions.

Branch: `docs/core-architecture-boundary-map-20261114`.
No production D1 access, migration changes, AI execution enablement or commercial behavior changes were introduced.

## 2. Local D1 smoke harness update

Updated `scripts/test-d1-local.sh` to assert the presence of all seven AI control-plane ledger tables after the full local migration chain:

- `ai_task_runs`
- `ai_task_state_events`
- `ai_task_results`
- `ai_human_approval_records`
- `ai_human_approval_consumptions`
- `ai_action_manifests`
- `ai_task_execution_plans`

Added presence checks for 41 critical triggers covering:
- Task identity immutability, queued/version-zero creation, legal state transitions, no-delete protection and event/current-state correspondence.
- Result scope, persistence window, output shape, active-task binding, exact evidence, completed-output status, success/result correspondence and timeout constraints.
- Immutable approval and consumption evidence, awaiting-approval binding, consumption lifecycle transition, persisted human approval and action-manifest digest binding.
- Execution-plan task/mode/resource/capability binding, unique step IDs, timestamp and step-shape guards, and immutable plan records.

All checks execute through Wrangler D1 commands with `--local` and the test-only config/database. The existing fail-closed local configuration and migration-ledger checks remain in place.

## 3. Migration-bound source contract test

Added `tests/ai-d1-smoke-contract.test.ts` with five source-level contracts:
1. The smoke script names every required AI ledger table.
2. The smoke script names every required AI trigger.
3. Each required table name exists in the checked-in AI migration SQL.
4. Each required trigger name exists in the checked-in AI migration SQL.
5. Every D1 command line in the smoke script contains `--local --config "$CONFIG"` and excludes remote/preview flags.

The migration scan is bounded to migration filename prefixes 0185–0206. It includes both distinct 0201 files and the unrelated 0202 stockout migration; the assertions only require the named AI DDL objects to be present in the scanned SQL.

This contract test guards against a typo or stale trigger name in the smoke script. It does not replace actually applying migrations to SQLite/D1 or validating trigger behavior with adversarial rows.

## 4. Verification boundary

Changes are committed to the documentation/architecture branch. Source files were inspected after the edits. The test suite and local D1 harness were not run in this environment; therefore:
- The new test has not been executed.
- The D1 migrations have not been applied by this pass.
- Table/trigger existence in an actual local D1 database is not yet confirmed.
- Trigger semantics and rejection behavior are not newly proven by this change.
- Production D1 remains completely uninspected.

The next evidence step is to run the exact-head full test suite and `bun run test:d1:local` in a supported environment, then record the exact SHA and output. Do not mark the smoke check passed before that run.



## 6. Post-commit CI verification addendum

After the implementation and source-contract commits, CircleCI `ci/circleci: verify` reported **success** for exact branch HEAD `37c19562c24c03d85fdb9d5571070108519bec66`. The configured job includes the full `bun run test` suite, `bun run test:d1:local`, and the standard `bun run build`; a successful job therefore supplies CI execution evidence for those configured steps on that SHA. The job's terminal summary/counts were not separately retrieved in this audit, so no individual test count is asserted.

The current documentation branch is not in the Cloudflare conditional allow-list. Consequently `build:cloudflare`, `check:server-transport` and `test:http-rpc-security` remain skipped on this branch. This success does not prove those branch-gated checks or production D1 state. The CI run is evidence for the implementation SHA above; any later documentation commit requires its own exact-head status check.

## 7. Change record

- Modified `scripts/test-d1-local.sh` to assert seven AI ledger tables and 41 AI control-plane triggers.
- Added `tests/ai-d1-smoke-contract.test.ts` with five migration-bound and local-only command contracts.
- No schema migration, runtime AI behavior, capability registry, command registry, commerce writer, commission policy, inventory policy, production setting or deployment changed.
- The authoring pass did not manually run tests or D1 commands; the subsequent exact-head CircleCI job succeeded and executed the configured full test, local D1 smoke and standard build steps.

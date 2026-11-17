# SWENETR — AI Execution Plan 0207 D1 Acceptance Gap

**Date:** 2026-11-17  
**Status:** Static verification review; execution evidence outstanding  
**Scope:** Forward migration 0207 and the local-only Wrangler D1 acceptance boundary  
**Reviewed ref:** `docs/core-architecture-boundary-map-20261114`

## 1. Finding

Migration `0207_ai_execution_plan_capability_registry_parity.sql` replaces the two SQL guards introduced by migrations 0192 and 0196. The migration is forward-only and preserves the historical migration files.

The checked-in `tests/ai-execution-plan.test.ts` now covers:
- Applying the pre-0207 migration chain, then applying 0207 and checking that both trigger definitions gain the later capability mappings.
- Static parity of SQL operation/resource mappings against `listAgentCapabilities()`.
- Positive inserts for every currently registered capability.
- Rejection of unknown capabilities, operation mismatch, out-of-scope resources and a capability/resource-type mismatch.
- Existing plan immutability, digest, dependency, and timestamp cases.

These are repository test definitions. They have not been executed in this review.

## 2. D1 verification gap

The local-only `scripts/test-d1-local.sh`:
- Fails closed unless `wrangler.d1-test.jsonc` names the test-only database and uses the zero placeholder database ID.
- Requires every Wrangler D1 command in the script to include `--local` and rejects remote/preview flags.
- Applies all checked-in migrations twice and checks that every full migration filename appears in `d1_migrations`.
- Performs a broad set of table, column and trigger-presence smoke checks.

However, it does not explicitly assert that the two 0207 trigger names exist in the migrated D1 database, nor inspect their SQL definitions for the newly registered capability/resource mappings. The in-memory Bun SQLite upgrade test does not substitute for running Wrangler's D1 migration runner.

The current harness also starts from a clean local database. Its second migration application verifies replay/no-op behavior, not an upgrade of a database whose ledger already contains migrations 0192–0197 but not 0207.

The ordinary Verify workflow runs the Bun test suite but does not invoke `bun run test:d1:local`. Therefore a green CI result alone does not establish that Wrangler applied 0207 successfully or that the D1 migration ledger/trigger definitions are correct.

## 3. Required acceptance sequence

1. Add local-D1 smoke assertions for:
   - `trg_ai_execution_plan_content_guard`
   - `trg_ai_execution_plan_capability_resource_guard`
   - The expected nine capability IDs and their exact operation/resource mappings in the stored trigger SQL.
2. Exercise a clean local D1 migration from zero through 0207, then repeat the migration command and confirm it is a no-op.
3. Exercise a separate local D1 upgrade fixture with the 0192/0195/0196/0197 migration state already installed, then apply 0207 and inspect the replaced trigger definitions.
4. Run `bun run test`, `bun run test:d1:local`, typecheck and the relevant build checks in a supported Bun/Wrangler environment.
5. Record the exact commit SHA and its own CI result. A missing status is not a pass.
6. Keep remote/hosted D1, migration deployment, merge, execution dispatch and production activation outside this acceptance slice.

## 4. Disposition

This review identifies a verification coverage gap; it does not establish that migration 0207 is defective. No migration, runtime source, test, workflow, database, policy, scheduler, dispatch, commerce/financial behavior, merge or deployment was changed or executed as part of this review.

**Next safe action:** extend the local-only D1 acceptance harness and add a Wrangler-level upgrade fixture before treating the capability/resource parity repair as verified.

## 5. Local harness enhancement (2026-11-17)

The local-only `scripts/test-d1-local.sh` now checks the stored SQL definitions of both 0207 AI plan triggers, not only their names. It asserts all nine registered capability identifiers appear in the content guard and all seven resource-type values appear in the capability/resource guard. These checks execute through Wrangler with `--local` and the test-only configuration.

This is a test-harness change, not execution evidence. The latest observed CircleCI status for the harness change is **failure** (commit `b7b5034187c3fc12a7f3c9ed3253ea3111f89a2b`). The available GitHub integration exposes the status and CircleCI job URL but not the CircleCI job log, so the cause has not been established. Do not infer a test failure or a code failure from the status alone.

The harness has not been run in this session. The next action is to inspect the CircleCI job log directly, correct the evidenced cause, then run the local D1 harness in a supported environment.

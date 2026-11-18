# Migration ordering and duplicate-prefix audit — 2026-11-18

## Scope and exact inventory

The migration directory was enumerated directly from the GitHub Contents API at the architecture branch ref `docs/core-architecture-boundary-map-20261114`; the returned directory entries were filtered to files matching `^\\d+_.*\\.sql$`.

- Current directory count: **214 SQL migration files**.
- First/last filename: `0001_init.sql` / `0207_ai_execution_plan_capability_registry_parity.sql`.
- Missing numeric prefixes in the 0001–0207 range: `0054`, `0133`, `0142`. Missing numbers alone are not evidence of a broken chain.
- Duplicate-prefix groups (9 groups; 10 extra files beyond one file per prefix):
  - 0116: `0116_stockout_receiver_must_be_merchant.sql`, `0116_tahawy_aggregation_source_reservation.sql`
  - 0117: `0117_stockout_route_notification_status_guard.sql`, `0117_tahawy_claim_requires_fulfilled_order.sql`
  - 0118: `0118_association_tahawy_floor_remainder_surplus.sql`, `0118_stockout_notification_identity_immutable.sql`, `0118_stockout_notifications_are_append_only.sql`
  - 0119: `0119_scope_notification_audit_guards.sql`, `0119_tahawy_aggregation_source_amount_required.sql`
  - 0122: `0122_association_requires_three_fulfilled_sales.sql`, `0122_referral_reserve_reclassification_ledger.sql`
  - 0123: `0123_referral_reserve_net_pool_conservation.sql`, `0123_stockout_route_requires_real_sales.sql`
  - 0180: `0180_association_requires_in_stock_matching_product.sql`, `0180_referral_tree_reward_payout_disabled.sql`
  - 0201: `0201_ai_action_manifest_ledger.sql`, `0201_ai_completed_read_requires_output.sql`
  - 0202: `0202_ai_completed_read_requires_exact_evidence.sql`, `0202_stockout_route_hop_requires_three_fulfilled_sales.sql`

This refresh supersedes the older filename catalog's 213-file / 0206 endpoint for the current branch. The older catalog is a historical artifact; do not treat it as the current directory manifest.

## Ordering contract evidenced in source

- `tests/referral-settlement-writer-sqlite.test.ts` creates an in-memory SQLite database and loads every migration using `readdirSync(...).filter(/^\\d+_.*\\.sql$/).sort()`. This establishes full-filename lexical ordering in that test bootstrap, not numeric-prefix-only ordering.
- `package.json` maps `test:d1:local` to `bash scripts/test-d1-local.sh`.
- `wrangler.d1-test.jsonc` binds D1 name `swenetr-d1-test-only`, zero UUID placeholder, and `migrations_dir: "migrations"`.
- `scripts/test-d1-local.sh` invokes Wrangler `d1 migrations apply` twice with `--local`, lists migrations, reads `d1_migrations`, and checks that each checked-in migration filename appears in the ledger. Every D1 command in this script is constrained to `--local`; the script rejects remote/preview flags.
- The script was subsequently hardened in commit `63279a3835abee88767aa289972ad57792fc6f7d`: all D1 commands now pass through one wrapper that supplies `--local --persist-to <fresh mktemp directory> --config wrangler.d1-test.jsonc`; an EXIT trap removes only that run-owned directory. The first apply now starts from isolated empty local persistence, the second apply checks no-op replay against the same database, and all schema/ledger queries use that same state. This is a source-level change only; it has not been executed. An upgrade from a prior accepted checkpoint is still separate and must use an evidence-backed checkpoint rather than an invented migration prefix.
- No Wrangler migration command was executed during this review. Therefore actual D1 runner ordering and the resulting ledger are still runtime-unverified; do not state that the 214 migrations were applied.

## Duplicate-prefix semantic review

### 0116 and 0117

The two files in each group create different named triggers. No duplicate DDL object name was found in the inspected definitions.

### 0118 collision and 0119 repair

The two stockout notification files both declare `trg_stockout_notification_identity_immutable` with `CREATE TRIGGER IF NOT EXISTS`.

- The first 0118 file protects only `user_id`, `kind`, and `route_id`.
- The second 0118 file attempts to create a broader all-column immutability trigger and a no-delete trigger. Because the identity trigger name already exists, `IF NOT EXISTS` leaves the narrower trigger in place at this point in the chain.
- `0119_scope_notification_audit_guards.sql` explicitly drops both names and recreates the intended guards scoped to `kind='stockout_referral'` and non-null `route_id`. It preserves read-state updates while preventing identity/content rewrites and deletion for stockout route audit notifications.
- `tests/stockout-referral-routes-migration.test.ts` asserts that route notification recipient/route identity cannot be rewritten, stockout notifications cannot be deleted, and `read_at` can be updated. It also exercises the route's durable recipient notification contract.

**Disposition:** the intermediate 0118 name collision is real, but the later 0119 migration explicitly repairs the final trigger definition. The inspected final-chain source and tests agree; no additional migration or renumbering is justified by this evidence.

### 0119, 0122, 0123, 0180, 0201 and 0202

The inspected DDL definitions in each same-prefix group use distinct trigger/table/view/index names. No same-name collision was found in these groups. This is a definition-name check, not a full semantic proof of every SQL statement or dependency.

## Migration 0207 — forward-only AI capability parity repair

Current last migration is `0207_ai_execution_plan_capability_registry_parity.sql` (blob `674ef0b3585daa54a4080096b6e8a272a57ba4f5`, 5,449 bytes). It drops and recreates only:

- `trg_ai_execution_plan_content_guard`
- `trg_ai_execution_plan_capability_resource_guard`

The purpose is to align SQL-enforced capability/operation/resource mappings with the TypeScript capability registry. The source registry currently declares nine capabilities, all `read` or `prepare`, with `executionEnabled: false`; the SQL mapping includes those nine identifiers and their operation/resource types.

`tests/ai-execution-plan.test.ts` contains:
- a migration-upgrade test that applies 0186, 0187, 0192, 0195, 0196, 0197, then 0207, and asserts the two trigger definitions now include capabilities previously missing from the SQL maps;
- a registry parity test that checks every TypeScript capability ID/mode/resource type appears in 0207;
- database acceptance tests for every registered capability and rejection tests for unknown capabilities, wrong operations, out-of-scope resources and mismatched capability/resource types.

This is good source-level regression design. It does not establish that the test ran or that the full 214-file migration chain succeeds under Wrangler.

## P0 acceptance gates

1. **Fresh local D1 isolation:** implemented in the harness by a run-owned temporary `--persist-to` directory and cleanup trap. Verify with the exact-head CircleCI run; no local D1 run is claimed here.
2. **Upgrade path:** apply the previous accepted migration checkpoint to a fresh isolated local DB, then apply the current chain and verify the exact `d1_migrations` ledger plus critical schema objects. Do not invent or assume the previous deployed checkpoint; obtain it from the actual target environment's migration ledger before an upgrade simulation.
3. **Exact-chain parity:** run the full migration-backed SQLite tests and `bun run test:d1:local` at the exact reviewed branch HEAD; capture output and commit SHA. Neither was run here.
4. **Final-schema assertion:** retain regression assertions for the 0118→0119 notification trigger replacement and 0207 AI capability-map replacement.
5. **Deployment provenance:** compare actual target D1 migration ledgers before any release. The source branch's local-only test config is not deployment evidence.

## Verification and safety boundary

Read-only inspection of the repository directory, SQL files, test source, package script and Wrangler test config was completed. No SQL was executed, no D1 database was queried, no Bun/Wrangler test was run, and no migration, runtime code, branch topology, production data, financial behavior, merge or deployment was changed.


## CI coverage and exact-head observation

- CircleCI `.circleci/config.yml` includes this architecture branch in the Cloudflare build case and runs adaptation checks, lint, typecheck, the complete `bun run test` suite, `bun run test:d1:local`, Cloudflare build/HTTP-RPC security checks for listed branches, production build, server transport verification, and AI server-only bundle isolation.
- GitHub Actions `.github/workflows/verify.yml` does not list this architecture branch in its push or pull-request branch filters; its push trigger also ignores `docs/**`. Therefore it is not the expected CI source for documentation-only commits on this branch.
- Exact commit `722ef8ac5c78d60cd21dc07d5e0d7bcff2819130` (`docs: append migration order review`) currently reports `ci/circleci: verify = pending`. No GitHub Actions workflow runs were returned for that SHA. This is not a passing result.

The branch CI configuration provides a path to run the needed suites, but the pending status does not prove any job has completed. The migration and writer tests remain unverified until the exact candidate commit reports completed checks with inspectable results.


## Isolated local D1 harness change — 2026-11-18

Initial isolation was introduced in commit `63279a3835abee88767aa289972ad57792fc6f7d`; follow-up `29aec7777536d6a11e01d00813c2622df855c969` moved the shared flags ahead of trailing SQL arguments. The current wrapper supplies `--local --persist-to "$D1_PERSIST_DIR" --config "$CONFIG"` to every D1 command. The directory is created by `mktemp -d` and removed by an EXIT trap. All 30 D1 invocations share the same run-local persistence directory; the initial migration apply is isolated from previous developer state and the second apply checks replay/no-op behavior against that same test database. Cloudflare's Wrangler docs explicitly support `--persist-to` for local D1 `migrations apply`, `migrations list`, and `execute` commands (https://developers.cloudflare.com/d1/wrangler-commands/).

The current script adds fail-closed source guards requiring every discovered Wrangler D1 command to include `--local`, exclude `--remote`/`--preview`, and carry both the run-owned `--persist-to` directory and validated test-only config. This guard addition is commit `4c419dff68238a428571c33b70e1c17117806408`. The current script was fetched and source-inspected after the change, but not executed through Bash, Bun or Wrangler; syntax/runtime behavior and the full migration replay remain pending CI evidence. No production/preview D1 target is used; the config remains the test-only zero-UUID binding.


## Current CI observation after harness guard hardening

Exact branch HEAD at the time of this review is `5bb96ecbfe0bd934bc0aa9d115e89652b971def3` before the latest harness-guard commit. Its combined status is `ci/circleci: verify = pending`; GitHub Actions returned no workflow runs. The new harness-guard commit has not yet been checked for CI status. Do not treat pending as a pass.


## Wrangler ordering implementation cross-check — 2026-11-18

The repository pins Wrangler `4.151.1` in `package.json` and `bun.lock`. The exact upstream source at tag `wrangler@4.151.1`, `packages/workers-utils/src/d1-migrations.ts`, shows that `getD1MigrationFiles()` returns paths sorted by `compareMigrationPaths()`. The comparator orders by leading numeric prefix and uses lexical order as a tie-breaker for equal prefixes. This is distinct from the older filesystem-enumeration behavior described in workers-sdk issue #13568, which was fixed in Wrangler 4.80.0 and later.

All 214 current SWENETR migration filenames have exactly four zero-padded numeric prefix digits. A direct comparison of the current directory names shows that Wrangler's numeric-prefix-plus-lexical-tie ordering produces exactly the same sequence as the SQLite fixture's full-filename lexical `.sort()` (214/214 equal; no mismatches). Therefore the duplicate numeric prefixes do not create a runner-vs-fixture ordering divergence in this repository's current filename set. The remaining risk is semantic dependency correctness and actual D1 execution, not an ordering-algorithm mismatch.

Evidence: upstream pinned source URL: https://github.com/cloudflare/workers-sdk/blob/wrangler%404.151.1/packages/workers-utils/src/d1-migrations.ts ; issue/fix history: https://github.com/cloudflare/workers-sdk/issues/13568 . The current repository pin and filename set were inspected directly. No migration runner was executed.


## Harness contract test synchronized — 2026-11-18

The existing `tests/ai-d1-smoke-contract.test.ts` originally asserted the old direct-command shape `--local --config "$CONFIG"`. After centralizing Wrangler calls and adding per-run `--persist-to`, that assertion became stale and would reject the intended wrapper. Commit `7e59330a2350c654bc3ade87cae7498fb673adba` updates the test to assert: one centralized Wrangler D1 command wrapper; a fresh `mktemp -d` persistence directory; cleanup trap; `--local --persist-to "$D1_PERSIST_DIR" --config "$CONFIG"`; no remote/preview flags; and fail-closed script guards for both persistence and test config. The test source was fetched after commit; it was not executed.


## Migration ordering regression test added — 2026-11-18

Added `tests/migration-order-contract.test.ts` (implementation commit `ab0e7ba2dc511aae26d73c6e3796ebd06bd2adac`, formatting follow-up `524f229ef4f75a7d2f5a207b57252b4d55377955`). It asserts that every checked-in migration filename has a zero-padded numeric prefix of at least four digits and that the SQLite fixture's lexical filename order equals Wrangler's numeric-prefix/lexical-tie comparator. This protects the current 214-file ordering equivalence against future unpadded or wider-prefix additions. Source was fetched after commit; Bun test was not run.


## AI execution-plan dependency cycle guard correction — 2026-11-18

Review of the persisted plan content guard found a recursive CTE defect: its anchor selected the current outer `step` identifier instead of the iterated `root` identifier, and its recursive predicate suppressed repeated nodes before recording a cycle. A valid dependency edge could therefore be rejected, while multi-node cycles were not reliably surfaced. Migration `0208_ai_execution_plan_dependency_cycle_guard.sql` replaces the content guard with a root-correct recursive walk using a JSON-array path and explicit cycle flag. Regression coverage now checks valid acyclic insertion and two-node cycle rejection; the cycle fixture derives its own digest instead of reusing a stale digest. The D1 smoke test inventory includes 0208. The CTE was separately exercised on SQLite 3.46.1; no Bun test, full migration replay, Wrangler D1 run, or CI success is claimed. Full audit: `docs/AI-EXECUTION-PLAN-SQL-DEPENDENCY-CYCLE-GUARD-AUDIT-20261118.md`.


## Migration inventory addendum — 2026-11-18

The earlier count of 214 migration files was the verified inventory before the new forward-only `0208_ai_execution_plan_dependency_cycle_guard.sql` was added. The branch now includes this 0208 migration after 0207; the 214-file count remains a historical baseline, not the current total. Migration 0208's behavior and outstanding verification gates are recorded in `docs/AI-EXECUTION-PLAN-SQL-DEPENDENCY-CYCLE-GUARD-AUDIT-20261118.md`.

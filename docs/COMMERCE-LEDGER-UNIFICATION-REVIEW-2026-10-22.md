# SWENETR Commerce Ledger Unification Review
Date: 2026-10-22 (updated after CircleCI settings inspection)
Status: Review artifact only; no migrations or production changes approved.

## Decision
Do not merge PR #15 and PR #18 directly. Both branches diverge from `main` and include changes beyond the fulfillment invariant. Their migration `0006` files are not equivalent.

## Findings from source inspection
- `main` currently has the commerce-core schema in `migrations/0002_commerce_core.sql`, including orders and order events, but the fetched `main` migration does not define `commission_allocations`.
- PR #15 adds a much broader migration chain starting with `0005_merchant_association_pool.sql`, followed by `0006_fulfillment_allocation_invariant.sql` and ledger/referral migrations through `0021`. It also adds fulfillment/cancellation service code and isolated D1 test harnesses.
- PR #18's `0006_fulfillment_ledger_invariant.sql` adds a narrower order/commission trigger set, but its branch also modifies `0002_commerce_core.sql` and contains duplicate CircleCI paths (`.circleci/config.yml` and `circleci/config.yml`).
- PR #15's fulfillment service writes commission allocation before the order transition and keeps unresolved referral entitlement held. This is directionally safer, but it must be reviewed with the exact migration chain and its D1 batch behavior.
- The reported successful CI run on PR #15 is for an earlier SHA, not the current PR head. PR #18 has no usable step logs in the referenced run. Neither is current-head verification.
- `main`'s `.github/workflows/verify.yml` currently runs UI/adaptation checks, typecheck, unit tests, and production bundle build. It does not run the added D1 migration/HTTP security checks, and `package.json` on `main` has no `build:cloudflare` script.

## Safe integration sequence
1. Treat `main` as the integration base and preserve all open branches/PRs.
2. Reconcile schema history first: determine whether `0005` is absent from `main` intentionally, verify every migration from `0002` onward is sequential, and never rewrite an already-applied migration.
3. Choose exactly one canonical `0006` invariant migration after the full schema that creates `commission_allocations` is present. It must cover both new fulfilled-order inserts and transitions to fulfilled, plus allocation insertion constraints.
4. Integrate service changes so a single D1 batch inserts a unique allocation first, transitions only the matching accepted order using the exact new allocation ID, and checks both statement change counts. Confirm batch atomic rollback on every failed statement.
5. Integrate the full referral/association ledger as a coherent set, not selected files alone. Preserve unresolved entitlements as held; do not pay or release funds.
6. Add/retain upgrade coverage from a database at the last already-released migration, with representative existing data and foreign keys, alongside clean-install migration coverage.
7. Before release, run the full authorized checks on the exact candidate SHA: schema/migration suite, real local D1 service tests, HTTP authorization/session tests, typecheck, unit tests, and production build. No tests were run as part of this review.

## CI unification decision — updated after live settings inspection
- CircleCI Project Setup was inspected read-only on 2026-10-22. It reports integration type `GitHub OAuth`, config source repository `SWENETR`, config path `.circleci/config.yml`, and checkout source `SWENETR`.
- The settings therefore confirm that `.circleci/config.yml` is the configured CircleCI path. They do not establish that a pipeline has succeeded, nor do they validate the proposed config by execution.
- Source inspection found that `main` did not contain `.circleci/config.yml`; PR #19 adds that exact path and mirrors the core commands in `.github/workflows/verify.yml`. PR #19 remains a draft and unmerged.
- GitHub Actions remains the known workflow on `main`. The repository is configured for CircleCI too, so retaining both providers may be intentional; the current evidence does not establish whether both should be canonical or whether one should be retired.
- Keep PR #19 as a draft until the authorized test window. Do not merge it or trigger pipelines during the current hold. If both providers remain, keep command lists aligned and document their purpose.
- Keep `.circleci/config.yml` as the only proposed CircleCI path; do not add `circleci/config.yml` as a duplicate.

## Explicit safety boundaries
No tests, pipelines, migrations, deployments, payout transitions, or production database writes were run or authorized by this review. This document does not certify the implementation as production-ready.


## Follow-up inspection — 2026-10-23
- PR #21's changed-file inventory confirms it adds `migrations/0005_merchant_association_pool.sql` and `0006` through `0012`, plus local SQLite/D1 tests, but does not list a changed `0003` or `0004`. That alone does not reveal whether the base branch has other migrations under different filenames.
- The fetched `migrations/0002_commerce_core.sql` does not define `products.deleted_at`. The `0005` migration creates an index referencing `deleted_at` and its schema test expects the column to exist after all migrations. The exact migration that introduces it remains unidentified in this review. This is a concrete prerequisite to resolve by enumerating the complete migration directory and running the ordered schema test on the exact PR #21 head.
- PR #21 includes both `.circleci/config.yml` and `circleci/config.yml`; only `.circleci/config.yml` matches the inspected CircleCI OAuth project setting. Do not keep the duplicate path as a second source of truth.
- The local D1 harness is not a substitute for real Worker/server-function RPC integration or concurrency/rollback tests. Keep PR #21 draft pending exact-head CI, migration inventory, and those integration tests.
- This follow-up is documentation only. No application code, migration, workflow, database, deployment, or payout state was changed.

- Follow-up targeted fetch identified `migrations/0003_rate_limits.sql` as the rate-limit migration and `migrations/0004_storefront_taxonomy_feedback.sql` as the soft-delete/public-messages migration. The latter adds `products.deleted_at`; the previously open dependency question is therefore resolved on the inspected branch.


## Follow-up — migration dependency resolved (2026-10-23)
- Enumerated the migration directory through GitHub's repository contents API on branch `fix/commission-order-ledger-consistency`. The numbered chain present is `0001_init.sql`, `0002_commerce_core.sql`, `0003_rate_limits.sql`, `0004_storefront_taxonomy_feedback.sql`, and `0005` through `0012`.
- Confirmed `0004_storefront_taxonomy_feedback.sql` executes `ALTER TABLE products ADD COLUMN deleted_at TEXT`; therefore the `0005` index on `deleted_at` has a preceding schema change in this branch. The prior unresolved note is superseded by this finding.
- Read-only source review of `0006`–`0012` shows database guards for allocation-backed fulfillment, allocation/order amount-and-currency consistency, order total arithmetic, attribution immutability, allowed status transitions, seller/product ownership, and prevention of cancelling allocated orders. These are source-inspection observations only, not test results.
- No tests or pipelines were executed; no migrations were applied to any database; no PR was merged and no deployment or payout action occurred.


## Fulfillment handler source review — 2026-10-23
- Read `src/lib/api/commerce.functions.ts` on `fix/commission-order-ledger-consistency`. The fulfillment handler prepares the commission allocation and order status transition in one D1 `batch`, adds reserve/reward/event statements, and appends a sentinel insert designed to force rollback if the final fulfilled+allocation state is absent. This is a source-level design observation, not proof of D1 behavior under concurrency.
- Cancellation is also issued as one batch: status change, stock restoration conditioned on the preceding statement's `changes()`, and event insertion conditioned on the next `changes()`. It relies on the deployed D1 batch/SQLite semantics behaving exactly as assumed. Add a real D1 test for repeated cancellation and two concurrent cancellation requests, asserting stock is restored exactly once and exactly one cancellation event is written.
- Highest-priority missing runtime coverage: invoke the actual TanStack server function over the real Worker RPC boundary against local D1; run two simultaneous fulfill requests for one accepted order; inject a failure after allocation insertion and verify full rollback; run two simultaneous cancellations and verify stock/event idempotency. The existing SQLite tests mirror SQL patterns but do not exercise the real handler transport or D1 concurrency.
- Keep referral/Association reserves and rewards held; do not enable payouts or reserve release based solely on these source checks.


## Integration-test readiness check — 2026-10-23 (continued)
- Re-read `docs/REAL-WORKER-D1-INTEGRATION-TEST-PLAN.md` on `fix/commission-order-ledger-consistency`: it explicitly marks the suite **SPECIFIED / NOT IMPLEMENTED**. The plan correctly requires exercising `src/server.ts` Worker fetch + actual TanStack server-function RPC, auth/session/IP behavior, stock races, cancellation/fulfillment races, and injected batch failure/rollback.
- The candidate branch's `.github/workflows/verify.yml` currently runs UI/adaptation checks, typecheck, Bun unit tests, Cloudflare bundle build, and normal build. It does **not** invoke `bun run test:d1:local` or any Worker Vitest integration suite. The local D1 script only applies migrations twice and lists them; it does not run the Worker integration cases.
- The candidate branch `package.json` inspected in this review does not declare `vitest` or `@cloudflare/vitest-pool-workers`/Workers Vitest integration dependencies, and no integration test file/config was verified. Therefore the next step is implementation of the isolated test harness and dependency/lockfile update, not merely running an existing integration suite.
- The test config `wrangler.d1-test.jsonc` uses the all-zero local placeholder ID and the expected test-only database name, which is a useful isolation safeguard. Keep it local-only; do not add this binding to preview/production settings.
- Decision: PR #21 remains draft / not integration-tested. Do not merge or deploy based on the current SQLite mirror tests or migration smoke script. No CI was triggered and no tests were run in this review.


## Order placement source review — 2026-10-23 (continued)
- Reviewed `placeOrder` in `src/lib/api/commerce.functions.ts` on `fix/commission-order-ledger-consistency`. The handler validates price/stock in a pre-read, then uses a conditional stock decrement (`status='active' AND stock>=quantity`) followed by an order insert gated on the preceding statement's `changes()=1`, all in one D1 batch. It reconciles by the request's unique order ID after the batch rather than assuming success. This is a good concurrency-safe shape at source level, but still needs real Worker/D1 race tests.
- Defense-in-depth gap to cover: the initial product read and stock-decrement predicate rely on `status='active'` and do not explicitly require `deleted_at IS NULL`. The normal soft-delete handler also sets status to `paused`, so this alone does not establish an exploitable path; however, the test suite should seed an inconsistent row with `status='active' AND deleted_at IS NOT NULL` and prove it cannot be ordered. Consider adding `deleted_at IS NULL` to both product lookup and conditional stock decrement before calling the implementation fully fail-closed.
- Add tests for two concurrent requests for the final stock unit and for a product being paused/soft-deleted between initial read and batch execution. Assert no negative stock, no orphan order/event, and no order from a soft-deleted listing.


## Isolated soft-delete order guard PR — 2026-10-23
- Opened draft PR #23: https://github.com/ismaileltahawy2/SWENETR/pull/23 (branch `fix/order-reject-soft-deleted-products`, based directly on `main`).
- Change: `placeOrder` filters `deleted_at IS NULL` on product lookup and rechecks it in the conditional stock decrement; it also rejects products without a merchant owner. Added `tests/order-soft-delete-guard.test.ts` as a source-contract guard.
- This is deliberately isolated from the large ledger migration branch. No CI was triggered, and the new test has not been run. The PR remains draft and must not be treated as validated or production-ready until tests run and review is complete.


## Order placement guard follow-up — 2026-10-23 (continued)
- PR #23 now also checks the conditional stock decrement against the pre-read `price_minor`, `currency`, and `owner_id`, in addition to active status, non-deleted status, and sufficient stock. This rejects a stale product snapshot if price/currency/ownership changes between lookup and the write attempt.
- Expanded the isolated in-memory SQLite test file to cover active/deleted/paused/understocked products, changed price/owner, and two sequential attempts against the final unit. The final-unit case is sequential SQL behavior, not a genuine concurrent Worker/D1 test.
- Verification status unchanged: these tests have not been executed here; no CI was triggered. PR #23 remains draft/unmerged. A Worker/D1 integration test is still needed to cover actual TanStack server-function transport, D1 batch rollback, and concurrent requests.
- Follow-up source review should confirm whether the product snapshot guard needs to include any other mutable commercial fields, and ensure user-facing errors distinguish stale product data from insufficient stock where practical.


## Cancellation and soft-delete edge-case review — 2026-10-23
- Reviewed the cancellation batch on `fix/commission-order-ledger-consistency`: stock restoration is conditioned on the immediately preceding order-update statement changing one row, and the event insert is conditioned on the stock-restoration statement changing one row. This source-level sequence is designed to prevent duplicate stock restoration on repeated cancellation; it still needs an actual D1/Worker test for batch semantics and rollback.
- Strengthened PR #23's isolated SQLite regression seed with an inconsistent row where `status='active'` but `deleted_at IS NOT NULL`. The decrement must reject it explicitly; this directly covers the fail-closed case identified in the earlier review.
- The new case is committed but has not been executed. No CI, production DB, deployment, or merge was used.


## Duplicate-cancellation regression coverage — 2026-10-23 (continued)
- Added a source-level SQLite regression in PR #21's `tests/schema.test.ts`: after a valid cancellation, repeat the same conditional cancellation sequence and assert stock remains unchanged and exactly one cancellation event exists.
- This test mirrors the SQL sequence; it is not proof of Cloudflare D1 `batch()` behavior or concurrent Worker behavior. Run the full Bun suite and real D1/Worker integration tests before considering merge.
- Current PR #21 metadata reports `mergeable=false`; keep it draft and investigate/resolve the branch conflict state before any merge consideration. No merge or deployment was performed.


## Order lifecycle and merchant ownership regression cases — 2026-10-23 (continued)
- Added SQLite regression cases to PR #21's `tests/commerce-ledger-sqlite.test.ts` for skipped transitions (pending/accepted directly to fulfilled), terminal cancelled-state changes, and mismatched order merchant versus product owner on insert/update.
- These tests exercise the SQLite migration triggers, not the production server function or Cloudflare D1 Worker. They remain unexecuted due the current CI hold.
- PR #21 remains draft and GitHub currently reports `mergeable=false`; do not merge until the branch conflict is resolved and both Bun migration tests and real D1/Worker integration tests have passed.


## Product-owner history invariant — 2026-10-23 (continued)
- Source review found that migration `0011_order_merchant_product_consistency.sql` validates the order's merchant against the product owner when an order is inserted or its product/merchant attribution is updated. It does not protect the reverse direction: changing `products.owner_id` later could leave existing order history inconsistent.
- The inspected commerce server functions currently create products with the authenticated merchant as owner and do not expose a product-owner transfer/update handler. The gap is still worth guarding at the database boundary against future paths or direct maintenance writes.
- Added candidate migration `0013_product_owner_immutable_after_orders.sql` on PR #21's branch. It rejects changing a product's owner once any order references that product. Added a SQLite regression in `tests/commerce-ledger-sqlite.test.ts` to verify the change is rejected and both stored owner and order merchant remain unchanged.
- This is a conservative history-preservation rule; any future ownership transfer needs an explicit audited workflow rather than silently rewriting seller attribution. The new migration/test have not been executed. PR #21 remains draft/unmerged; no CI, deployment, or production database change was performed.


## PR #21 branch-drift / reconciliation gate — 2026-10-23 (continued)
- Compared `main` with `fix/commission-order-ledger-consistency`: GitHub reports the branch has diverged, with 342 commits ahead and 15 behind at the time of review. This is broader than a small isolated ledger patch; do not attempt an automatic rebase or merge without reviewing the intervening history and conflicts.
- The candidate branch adds multiple migration, application, package/lockfile, UI, and CI changes, while `tests/schema.test.ts` does not exist on `main` under that path. The branch's full test suite therefore needs to be assessed as a branch-wide change, not just for the newly added ledger triggers.
- Reviewed the difference in `migrations/0002_commerce_core.sql`: the branch removes three demo seed-product inserts that remain in `main`; its new `0007_remove_manual_design_seed_products.sql` explicitly deletes those known demo IDs for databases where the earlier migration has already run. Preserve that forward-cleanup behavior if the migration history is reconciled; do not rewrite applied migration history in a deployed database.
- Package scripts on the candidate branch add `build:cloudflare` and `test:d1:local`; the latter is a migration smoke script, not proof of Worker RPC or D1 batch rollback behavior. No CI was triggered and no tests were run as part of this comparison.
- Gate remains: keep PR #21 draft/unmerged until a deliberate conflict-resolution plan identifies the intended commits to retain, migration numbering is checked against the target base, and the full test/typecheck/build plus isolated D1/Worker integration tests can run successfully.

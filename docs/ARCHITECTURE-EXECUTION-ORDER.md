# SWENETR — Ordered Architecture Execution Plan

**Plan date:** 2026-10-27  
**Last reconciled:** 2026-11-21  
**Repository:** `ismaileltahawy2/SWENETR`  
**Current documentation branch:** `docs/execution-control-index-20261120` (PR #77). The comprehensive inventory and current priority reset are recorded in `docs/SWENETR-ARCHITECTURE-COMPREHENSIVE-INVENTORY-AND-PRIORITY-RESET-20261118.md`. Implementation branches remain isolated; historical branch, PR and CI references below are dated snapshots only.  
**Purpose:** One sequential implementation queue. New owner decisions are recorded here first, then placed at the correct dependency level; they do not automatically interrupt the active task.

## Current execution checkpoint — 2026-11-21

The exact active branch/HEAD, PR state, CI state and evidence pointers are maintained in `docs/SWENETR-EXECUTION-CONTROL-INDEX-20261120.md`. The current documentation work is isolated on `docs/execution-control-index-20261120`; implementation work remains isolated on its own review branch. Historical branch/compare numbers below are dated evidence only and must not be treated as current checkout or integration instructions.

The 2026-11-18 comprehensive inventory Phase A–G reset remains controlling. Resume from Phase A/B closure: reconcile canonical document pointers and context/aggregate ownership, then close identity, authorization and commerce authority contracts using the existing evidence matrix. Do not expand AI Mission DAG, policy-release, dispatcher, test-matrix, broad UI or integration work ahead of these gates. The recent service-principal/delegation work remains an isolated persistence experiment and does not supersede the controlling Phase A–E priority queue. Do not merge, rebase, cherry-pick or bulk-copy branches.

---

## Current controlling architecture checkpoint — 2026-11-18

The comprehensive inventory, core evidence matrix and context-registry reconciliation linked above are the controlling dependency reset for the next architecture phase. Its Phase A–G sequence supersedes older immediate-next-task wording in historical sections below. Do not resume AI Mission DAG/policy-release expansion, broad test-matrix growth, new integrations or UI feature breadth until the core architecture and evidence gaps identified in that inventory are closed. Historical phase records remain preserved as dated evidence.

## Immediate Phase A closure queue — 2026-11-18

1. Reconcile the context/aggregate registry without forcing unresolved Supplier, Governance & Trust, Independent Assurance, notification, attribution or TAHAWY boundaries; keep provisional IDs non-runtime until owner approval.
2. Complete actor/authorization and write ownership evidence for all 38 server exports. Static actor matrix, direct SQL map and first delegated helper review are complete. Remaining P0s are customer-contact data-purpose rules, currency-definition precision provenance, exact D1/runtime proof for key helper transactions, and residual helper/DTO/migration closure. Do not introduce a universal authorization framework or modify handlers during evidence closure.
3. Close monetary read-model provenance: merchant sales and owner Budget Surplus totals group by currency + precision (and bucket where applicable), but source/descendant contexts still lack immutable definition release ID. Persisted dashboard and owner totals already use the precision-aware formatter; do not re-open formatting as a current defect. Preserve unknown legacy contexts and do not infer release IDs.
4. Keep non-empty TAHAWY account read fail-closed until trusted release IDs can be proven for historical source rows; the pure summarizer already requires the full tuple.
5. Map dashboard response DTO consumers and minimize unused customer phone/address fields. The current dashboard UI renders customer name but not phone/address; the query still returns all three through `orders.*`.
6. Resolve the generated route-tree/source discrepancy through a canonical build when the supported toolchain is available. The four source route modules absent from the checked-in generated tree are not assumed reachable.
7. Only after these are closed, proceed to the remaining product/inventory/order/financial ownership contracts in the comprehensive inventory.

## Non-negotiable project guardrails

- Do not publish, deploy, expose a public production URL, or enable public access before the build and design are complete and the owner explicitly authorizes release.
- Do not merge draft integration branches or treat code presence as verified behavior.
- Prefer free/local tools and zero cash spend until a paid dependency is unavoidable and explicitly approved.
- Preserve the founding milestone **2026-10-01 — “ولادة الفكرة واختيار الاسم”**.
- Preserve the merchant-listed product price. The sole current platform commission is 2.5% of eligible gross sale value, calculated separately from the merchant-listed price and borne by the buyer under the approved checkout policy; it is not a merchant price uplift. It becomes operational at public launch from the first transaction. The owner confirms no prior sales or completed transactions: there is no historical 1% transaction, 1.5% difference, buyer receivable, project liability, retrospective scan, adjustment, or correction workflow. The 1% rule is superseded and must not appear as an active policy or operational dependency.
- Commission policy from public launch: 2.5% (250 basis points) of eligible gross sale value, calculated separately from the merchant-listed price and borne by the buyer under the approved checkout policy. Split the resulting commission 50% project share, 20% registration-referral tree, 20% merchant transaction referral, 10% Merchant Association. New allocations snapshot `commission-rate-v2-250bp` independently from `commission-split-v2-50-20-20-10`. The owner confirms no prior sales: do not create a retrospective scan, adjustment packet, buyer receivable, project liability, or correction workflow. The former 1% policy is superseded and non-operative. This is a rate/allocation-value replacement only: preserve every previously built procedure, state machine, ledger boundary, transaction/recovery contract, authorization rule and architecture; modify only rate-dependent values, arithmetic, policy labels and directly coupled tests.
- Keep the project/owner entitlement outside TAHAWY and SWENETR currency restrictions; the owner/developer needs an explicit control to reallocate it.
- TAHAWY, SWENETR units, live-currency wallets, and Budget Surplus remain separate accounting concepts and ledgers. No SWENETR buying/selling; issuance/mining stays deferred pending a lawful reviewed method.
- Stockout matching must be exact against trusted, pre-recorded product specifications. A similarity score or guessed match is insufficient.
- A green CI run validates only the commands that actually ran. It does not prove D1 concurrency, authenticated end-to-end behavior, legal readiness, or production readiness.

## Sequential execution queue

### Phase 0 — Baseline and scope reconciliation
**Status: PARTIALLY RECONCILED — source inventory captured; integration cleanup remains blocked pending owner direction.**

1. Inventory active branches, draft PRs, migration files, test files, CI configuration, and owner-approved decisions. Current API inventory: 74 branches and 54 open PRs, all 54 drafts.
2. Identify duplicate/conflicting implementations and migration-number collisions before integration.
3. Build an atomic deliverable register. Each item must link to source, test, CI, review, or runtime evidence.
4. Mark each deliverable as NOT STARTED / IN PROGRESS / CODED / TESTED / PRODUCTION VERIFIED / BLOCKED. Do not estimate an overall percentage until this inventory is reconciled.

**Exit gate:** one ordered backlog with dependencies and evidence links; no speculative completion percentages. The current active integration chain is PR #74 → #72 → #70 → #69 → #68 → #66 → #65 → #64 → #60. PR #67 is a parallel branch off the #66 base, not an ancestor of #68. Do not merge, close, rebase or rewrite any of these PRs without explicit owner direction; first complete source/test reconciliation on the selected branch. The 54-draft backlog is a major integration risk, not 54 independently accepted deliverables.

### Phase 1 — CI and repository safety
1. Keep frozen-lockfile installation, UI checks, adaptation checks, typecheck, test suite, and build in the validation path.
2. Inspect the latest failure or success at the exact commit; distinguish CircleCI from GitHub Actions results.
3. Do not enable deploy steps, production credentials, or database writes in validation jobs.

**Exit gate:** repeatable green CI for the selected integration commit, with the actual commands and limitations documented.

### Phase 2 — Schema and migration integrity

**Fresh audit finding — migration-number collisions (2026-10-27):** the active branch contains six pairs sharing numeric prefixes: `0116_stockout_receiver_must_be_merchant.sql` / `0116_tahawy_aggregation_source_reservation.sql`; `0117_stockout_route_notification_status_guard.sql` / `0117_tahawy_claim_requires_fulfilled_order.sql`; `0118_association_tahawy_floor_remainder_surplus.sql` / `0118_stockout_notifications_are_append_only.sql`; and `0119_scope_notification_audit_guards.sql` / `0119_tahawy_aggregation_source_amount_required.sql`. The test bootstrap sorts full filenames lexically. The local D1 harness uses Wrangler's migration ledger and verifies a second apply is a no-op; the migration files have distinct full names, so duplicate prefixes alone do not prove that one is skipped. They do create implicit lexical ordering, and renaming files after application may cause the migration ledger to treat them as new migrations. **Audit update (2026-10-27):** `tests/schema.test.ts` had a test requiring unique numeric prefixes, which made the known historical collisions an unconditional suite failure even though migration filenames are distinct and SQLite bootstrap deliberately applies the full filenames in lexical order. The test now asserts unique full filenames, deterministic lexical order, and explicitly records the known duplicate-prefix pairs. A follow-up audit on 2026-10-28 found two additional collisions at 0122 and 0123, which must also remain explicitly inventoried in the schema test. The latest branch inventory has 135 SQL migrations and six duplicated numeric prefixes; prefix `0118` has three files (two extra files beyond the first), so the six duplicated prefixes represent seven extra filenames beyond one file per prefix. The current inventory is `0116`×2, `0117`×2, `0118`×3, `0119`×2, `0122`×2, and `0123`×2. A focused correction in `tests/schema.test.ts` now expects `0118`×3; it is committed as `cde2804731fde06e89ac09ab630a4adb2ab551df` and remains pending exact-SHA CI verification. A green status reported for the prior code commit does not resolve the mismatch until the updated schema assertion is rerun on a new commit. This is a test-contract correction, not proof that Wrangler/D1 has been exercised. `scripts/test-d1-local.sh` is the safe test-only harness (local emulator, placeholder ID, double-apply no-op check). As of 2026-10-28, it also queries Wrangler's `d1_migrations` ledger and asserts that every checked-in numbered SQL migration is recorded as applied. The exact-SHA CircleCI run for commit `c130dbc1ee0cca29cf97063e46e5da609b68821b` passed this harness. This verifies the configured local-emulator migration ledger path only; it does not prove production D1 state, remote behavior, or production readiness. Keep the six duplicate prefixes inventoried and do not rename/renumber historical migrations without a concrete ledger/order defect. Do not rename potentially applied migrations blindly; keep forward-only cleanup deferred until a clean local D1 run and dependency review establish a need. This is now the next Phase 2 audit task after the trigger rebuild fix.

1. Reconcile the full migration chain, duplicate migration numbers, foreign keys, constraints, triggers, and indexes.
2. Preserve product ownership/history and immutable order snapshots without preventing legitimate validation paths.
3. Verify commission basis, merchant-listed sale total, order totals, and policy snapshots with explicit integer-safe arithmetic.
4. Review all migrations against existing draft branches before applying any migration to a shared database.

**Exit gate:** clean ordered migration chain and SQLite regression coverage; D1-specific semantics remain explicitly unverified until tested in a permitted D1-compatible environment.

### Phase 3 — Order and inventory state machine
1. Verify stale-product guards and atomic stock reservation with order creation.
2. Verify allowed order transitions and terminal states.
3. Verify cancellation restores reserved stock once, emits one event, and rejects unauthorized merchant actions.
4. Verify batch failure/rollback behavior and idempotency under repeated requests.

**Exit gate:** tests cover positive and negative paths, terminal-state replay, and inventory invariants; D1 concurrency is a separate gate.

### Phase 4 — Commission facts, reserves, and ledgers
1. Keep merchant-listed price unchanged; calculate the sole current 2.5% (250bp) commission from eligible gross sale value, separately from the merchant price and borne by the buyer, using the existing approved exact integer rounding and safe bounds. Apply it from the first transaction after public launch. No prior sales exist, so no historical population scan, 1.5% difference, receivable/liability, retroactive reconciliation, or correction posting is applicable. Preserve existing order/commission transaction boundaries and ledger contracts; change only rate-dependent values and arithmetic.
2. Persist immutable per-order commission amount, basis, rate, currency, and policy version before allocation.
3. Enforce lifecycle eligibility: pending → eligible only on confirmed fulfillment; cancellation/invalid terminal states cannot allocate.
4. Reconcile the approved 50/20/20/10 allocation and referral eligibility before any ledger postings.
5. Keep direct sale, registration referral, sale referral, Association, TAHAWY→SWENETR, and Budget Surplus in isolated auditable ledgers.
6. Make reserve, re-audit, replay/idempotency, reversal, and reconciliation behavior explicit. Settlement and payouts stay disabled pending separate approval.

**Exit gate:** focused tests for every allocation invariant and terminal state, plus audit evidence; no funds movement or settlement.

### Phase 5 — Stockout routing and exact-product eligibility
1. Enforce trusted canonical identity and exact equality of the complete recorded specification set.
2. Permit at most three system-controlled reroutes; the original merchant cannot cancel or alter a system-created route.
3. Require three confirmed completed sales of the exact same product/specifications for referral/Association eligibility, with the original seller excluded from Association rewards.
4. Persist route events and enforce limits server-side, not only in pure helper functions.
5. Verify restock notifications, reroute notifications, and hiding/removal after the third reroute.
6. Ensure stockout routing never independently creates Association rewards.

**Exit gate:** migration, SQL/runtime, and service-level tests prove route counts, authorization, notifications, hiding, and eligibility. Helper-only tests are insufficient.

### Phase 6 — Owner/developer controls and accounting views
1. Build protected owner-only controls and auditable policy changes.
2. Keep Budget Surplus visibility owner/admin-only.
3. Provide separate ledgers and reconciliation views; preserve the owner/project-share exception from TAHAWY/SWENETR restrictions.
4. Add inactivity archive/closure and later deletion/transfer policies only after legal and data-retention review.

**Exit gate:** authorization tests, audit trail tests, and independent ledger reconciliation.

### Phase 7 — Merchant/customer experience
1. Finish core flows before expanding breadth: product entry, store, order tracking, merchant dashboard, and account roles.
2. Verify Arabic/English translations, RTL, accessibility, responsive mobile/desktop behavior, and the approved black/gold brand system.
3. Add POS, QR/barcode, external channel connectors, and supplier expansion only after the unified product/order source of truth is stable.

**Exit gate:** UI contract checks and authenticated end-to-end acceptance for each supported core flow.

### Phase 8 — Legal, security, and release gate
1. Review terms, privacy, commission/referral contracts, money handling, tax/accounting, data retention, and any currency/mining concept with qualified reviewers.
2. Verify rate limits, trusted IP handling, authentication/session security, access control, and recovery paths.
3. Run permitted D1/Worker integration and authenticated end-to-end tests.
4. Confirm design and build completion, document remaining limitations, and request explicit owner release authorization.

**Exit gate:** no public release or production access until all required gates are evidenced and the owner explicitly authorizes it.

## Current checkpoint — 2026-10-27

- Latest confirmed reward-destination settlement test: `176fdfc3d2407b1747c01cc23abdabeaa6574687`; CircleCI reports **success**: https://app.circleci.com/workflow/5dab0ec1-e336-46fc-bb61-e8b064072a1e/job/668c4cd7-10b2-46e4-88ab-f403b1071d44.
- The test conserves a 4-minor-unit reserve across both destination types: held referral-tree reward=2 and held transaction-referral reward=2; settlement commits and reserve totals are gross=4, consumed=4, pending=0. Both reward rows remain `held`, so the test does not authorize payout.
- Confirmed mixed reward/surplus test: `7527111dda7954e42d85e4b89ab66bdaac25e281`; CircleCI success. It conserves a held tree reward=2 plus no-attribution Budget Surplus=2.
- The negative gate test `595c109ee7e8bd052e64db97d8354991f6975b8d` covers incomplete-settlement rejection. Tests also cover no-attribution-only settlement, append-only facts, and duplicate settlement rejection.
- CI history can change after initial reads: the no-attribution-only commit `c345a215ebac6c0992a67b90d69e5d52ea9e0640` later refreshed to failure (#2193), while newer mixed and dual-reward test commits are green. Always rely on the current commit status, not an earlier observation.
- Rollback boundary now has a passing SQLite integration regression: commit `3c79efedf028d741db5d1b83984b0f3c09c0fa10` intentionally fails a later transaction-referral destination insert after a tree destination has been written inside one explicit transaction, then asserts the settlement remains `preparing`, all reclassification/reward inserts roll back, and the full reserve remains pending (gross=4, consumed=0, pending=4). CircleCI success: https://app.circleci.com/workflow/59d711d4-9e4f-45e2-8d9e-fd5b8d43585b/job/6d556231-b606-46b5-8635-bff4f4c7c6c1.
- Retry-after-rollback success path and invalid destination guards are now represented in `tests/commerce-ledger-sqlite.test.ts`. The new regression rejects a `referral_tree` component mapped to a transaction-referral destination and rejects currency drift (`USD` against an `EGP` settlement), then asserts the failed attempts leave the reclassification ledger empty. Commit `d17b63b55207545666cb41d5d9a600a5aa91a924` is pending CircleCI verification at https://circleci.com/gh/ismaileltahawy2/SWENETR/2209; no pass is claimed.
- **Current blocking gate (2026-10-27):** CircleCI #2209 is red for commit `d17b63b55207545666cb41d5d9a600a5aa91a924`, and the documentation update run #2212 is also red. The user-provided CircleCI #2209 job detail confirms UI contract, adaptation contract, lint, and typecheck completed, and failure occurred in `Automated tests (CircleCI Smarter Testing)` (`circleci testsuite run "ci tests"`). The exact failing test/assertion is not shown in the pasted log, so diagnosis is still blocked pending the Tests tab or test-results output. Do not add further settlement assertions or change trigger logic speculatively. Next priority is obtain the exact `verify` failure output, fix only the proven cause, then rerun the focused test and full `bun run test`/lint/check pipeline. Prior rollback and retry commits also have refreshed red statuses; previous green observations are superseded.
- Ensure the settlement writer itself owns the transaction boundary when implemented. Runtime settlement writer and payout remain disabled. No runtime settlement writer or payout has been enabled.
- Owner decision recorded 2026-10-27: the 20% transaction/sale-referral allocation is divided equally among all eligible merchants, regardless of how many qualify. Per-merchant share = eligible transaction-referral pool ÷ eligible merchant count. Eligibility remains governed by the already approved exact-product/confirmed-sale rules; original/rerouted status alone does not grant preference. If no eligible recipient exists, the unallocated amount remains routed to Budget Surplus under the existing no-attribution rule.
- This decision closes the equal-split policy gate; it does not authorize a runtime settlement writer or payout. Continue with rollback/atomicity/retry tests before considering runtime settlement.
- Whole-project and per-workstream completion percentages remain **Baseline pending audit** until Phase 0's deliverable register is reconciled.

## Change intake rule

Every new owner request must be recorded with its date, decision, affected subsystem, dependency phase, acceptance criteria, and tests/evidence required. Add it to the correct phase; if it changes an approved invariant, record what it supersedes. Continue the active phase unless the request is a security blocker or the owner explicitly reprioritizes the queue.


## CI failure triage update — 2026-10-27 (CircleCI Tests overview)

- The user supplied the **Tests** tab overview for Pipeline #2225 / commit `d17b63b55207545666cb41d5d9a600a5aa91a924`: 607 test atoms total, 307 passed and 300 failed. Reported failures span many suites, including `commission-reserve-terminal-states.test.ts` (64), `commerce-ledger-sqlite.test.ts` (62), `currency-conversion-writer.test.ts` (20), `tahawy-aggregation-book.test.ts` (20), `schema.test.ts` (18), and `stockout-referral-routes-migration.test.ts` (18), among others.
- This is a broad test-suite failure pattern, not evidence that the two new negative assertions alone are the cause. The overview does not expose the individual assertion messages, so the root cause remains **unconfirmed**.
- Next diagnostic step: open the first failed test row (preferably `tests/commerce-ledger-sqlite.test.ts` or `tests/commission-reserve-terminal-states.test.ts`) in the Tests tab and capture the first assertion/error text and stack trace. If available, inspect the uploaded JUnit/test-results artifact for the same run. Do not make speculative migration or financial-policy changes.
- UI contract, adaptation contract, lint, and typecheck completed before the automated-test step failed. No claim of a passing test suite is made. Runtime settlement writer, payout, merge to main, and public deployment remain disabled.


## CI status refresh — 2026-10-27

- A fresh combined-status query for documentation commit `a4341ef39dfa9587bee821cc79c9df7c8e3b711d` reports `ci/circleci: verify` as **failure** (CircleCI job target #2217), so the earlier wording that this commit was pending is superseded.
- The user-provided Pipeline #2225 overview remains the strongest current test-detail evidence for commit `d17b63b55207545666cb41d5d9a600a5aa91a924`: 607 selected tests, 307 passed, 300 failed. It lists test names and suite counts but not assertion messages or stack traces.
- The repository's CircleCI test-suite definition discovers all top-level `tests/*.test.ts` files and runs each discovered test atom with Bun's JUnit reporter. The uploaded test-results step completed in the supplied run, so the next evidence source is the failed test's expanded detail or its JUnit artifact, not another edit to the financial triggers.
- Current verified outcome: CI is red; root cause is still unconfirmed. No code-level repair or local test execution is claimed. Preserve the no-payout/no-runtime-settlement guard until the exact failing error is available.


## Root cause identified from CircleCI test detail — 2026-10-27

- The user supplied the first concrete failure from Pipeline #2225:
  `SQLiteError: error in trigger trg_association_reward_pool_cap_update: no such table: main.budget_surplus_entries`
  at `createMigratedDatabase (tests/commission-reserve-terminal-states.test.ts:16:64)`.
- This is a migration/bootstrap dependency failure, not an individual assertion failure in the newly added referral-reserve negative tests. The shared test helper applies every numbered SQL migration in sorted filename order, and many suites use the same migration bootstrap; one invalid trigger/table dependency can therefore explain the broad cross-suite failure pattern.
- Proven failing dependency: trigger `trg_association_reward_pool_cap_update` references `budget_surplus_entries` at a point where SQLite reports that table absent. Exact migration file/order still needs to be located before making the smallest safe code change.
- Next action: locate the migration that creates this trigger and the migration that creates `budget_surplus_entries`; reconcile dependency ordering or defer trigger creation until its referenced table exists. Add a regression that applies all migrations from a fresh in-memory database, then run the focused suite and full suite in CI.
- Do not weaken the financial cap or delete the trigger to silence the error. No source fix or test pass is claimed yet; the CI result remains red until a subsequent run proves otherwise.


## Migration bootstrap repair — 2026-10-27

- **Root cause located:** `migrations/0121_budget_surplus_referral_remainder_reason.sql` rebuilds `budget_surplus_entries` by dropping and renaming the table, but its pre-rebuild trigger cleanup omitted `trg_association_reward_pool_cap_update`. That trigger references the rebuilt table, so it remained attached to the schema while its target table was swapped and caused SQLite migration/bootstrap failure.
- **Source change committed:** `ff35ff56e57a7ba8003c24369a9221b77cca7f46` drops `trg_association_reward_pool_cap_update` before the table rebuild and recreates it after the replacement table is renamed, preserving the existing cap across association rewards, association reserves, and Budget Surplus.
- The existing migration-bootstrap helpers in the test suite apply all numbered migrations to a fresh in-memory SQLite database, so the previously failing setup is directly exercised by the focused tests. No test result is claimed yet.
- **Verification status refresh:** the original source-fix commit's CircleCI run (#2220) later reported **failure**. A subsequent commit, `4393897833903c744ae3dc9dd17335fb68601652`, contains the same migration source fix plus documentation-only changes, and its `ci/circleci: verify` run reports **success**: https://app.circleci.com/workflow/41f753eb-8a55-453a-a64c-adb0d23e0bc1/job/a1739aec-393c-4974-8845-5f63f69a582b. Since no source code changed between those commits, this green descendant run verifies the migration fix on the same source tree. The later daily-report-only commit is still pending its own run; do not confuse that documentation status with a new code change. Runtime settlement/payout remains disabled; no merge or public release is authorized.


## Latest verification and next dependency-ready work — 2026-10-27

- CircleCI `ci/circleci: verify` for commit `764f2783fb980c5c10487dd5fd44bc59c31fa1ea` reports **success**: https://app.circleci.com/workflow/088171cb-99cb-4d48-ba8f-271f9f87622c/job/171b485d-7861-45fd-9f0d-eee5ecc81a42. This is the latest checked status and includes the source tree with the association trigger safely dropped/recreated around the Budget Surplus table rebuild, plus the migration-collision documentation correction.
- The successful full CircleCI verify run is evidence that its configured steps completed for that commit, including the automated tests and local-only D1 migration smoke checks configured in `.circleci/config.yml`. It does not verify production D1 concurrency or authorize settlement/payout.
- The six duplicate migration prefixes (0116–0119, 0122–0123) remain a naming/order audit item, **not a confirmed runtime defect**: test bootstrap sorts full names; the D1 harness uses Wrangler's migration ledger and applies migrations twice to confirm no-op behavior. Avoid renaming applied migration files without a forward-only compatibility plan.
- **Phase 3 review update (2026-10-28):** reviewed `placeOrder` idempotency reconciliation and the stockout-routed order creation batch. The final creation sentinel previously checked only that a route-intent row existed; route status and receiver identity were checked in an earlier read, leaving a stale-read gap. Commit `513d1d29a0dccec415067a540710ee6fc8875a83` strengthens the in-batch sentinel to revalidate persisted route status (`restock_notified` / `listing_hidden`), receiving product, receiving merchant, and canonical identity. Exact-SHA CircleCI `verify` passed. This narrows the stale-read window at the SQL guard but does not prove real D1 concurrency behavior.
- **Phase 3 review update (2026-10-28):** found that acceptance, cancellation, and fulfillment guard sentinels could insert a normal audit row when their postconditions failed. Because the insert did not throw, earlier statements in the D1 batch could commit while the handler returned an error. Commit `f7f9e931ed6d04afe49c6f7cc4f55988dffc7057` changes each failed sentinel to violate `order_events.order_id NOT NULL`, forcing a constraint error and batch rollback; its bind lists now match the SQL placeholders. Exact-SHA CircleCI `verify` passed. The intermediate commit `1f9c1266d7b3cbcd0000776d81bb045d25503e2f` failed because of a bind mismatch; this is recorded in the daily report rather than counted as a pass.
- **Phase 3 follow-up (2026-10-28):** found the same normal-event sentinel issue in `placeOrder`'s `order_creation_guard`. The current implementation at `10d09301a1a86178829875ba1424763b9f708e51` makes all four failure sentinels (order creation, acceptance, cancellation, fulfillment) use `order_id = NULL` with a valid empty note, so the intended `order_events.order_id NOT NULL` constraint forces the batch to fail when a postcondition is false; exact-SHA CircleCI passed. Source/schema assertions at `891390a6a8e4a47dfa880151df40098ce80940ab` also passed CircleCI. These assertions verify sentinel shape and the schema constraint, not a D1 batch rollback.
- **Rollback regression status (2026-10-28):** a direct SQLite transaction simulation was attempted in commit `525730662309335bb9aabfd2e296f2591da96c6e` but CircleCI failed; the failure detail could not be retrieved from the login-protected job, so its cause is unconfirmed. Follow-up `62167e6305b66e10512ecc724d1507a75d809880` removed that simulation while retaining source/schema contract assertions and passed CircleCI. Do not mark direct rollback regression complete until its failure is understood and a reliable test passes.
- **Next queue item:** recover the failing rollback-test log when accessible, add a safe local regression for failed order-creation/transition sentinels, then review fulfillment/cancellation race paths and the stockout route invalidation boundary. Keep production D1 concurrency as a separate gate; do not treat SQLite tests or a green CI run as proof of live D1 concurrency.
- Project-wide and workstream completion percentages remain **Baseline pending audit** until Phase 0's deliverable register is reconciled. No hours are inferred. Runtime settlement writer, payouts, merge to main, and public release remain disabled.


## Order-placement stale-snapshot regression — 2026-10-27

- Added `tests/order-placement-stock-claim.test.ts` coverage proving that after the product pre-read, a changed owner, currency, or canonical product identity makes the conditional stock claim affect zero rows; the order and creation event must remain absent and stock unchanged.
- The guard matches the production stock-claim predicate in `src/lib/api/commerce.functions.ts`, which conditions the decrement on active/non-deleted product state, available stock, owner, listed price, currency, and canonical identity.
- CircleCI `ci/circleci: verify` for commit `98373306ad97423005f23b31824f9298746b0d0f` reports **success**: https://app.circleci.com/workflow/50a75a0d-48d9-44de-8f8c-b90b16fdb61b/job/070a176f-5fd5-4aee-92d7-300fe65de2d0. This validates the configured CI path for this commit; no local test run was performed in this chat.
- **Next Phase 3 review:** inspect request idempotency and fulfillment/cancellation races at the server-function boundary. Existing SQLite tests do not establish real D1 concurrency; preserve that as a separate gate.


## Order idempotency identity consolidation — 2026-10-27

- Extracted the order-placement replay comparison into `src/lib/commerce/order-placement-idempotency.ts` and used the same pure helper in both the already-committed-order path and the concurrent-retry reconciliation path. This prevents the two branches from drifting in which request fields are compared.
- Added `tests/order-placement-idempotency.test.ts` covering exact identity replay, mismatches for product/customer name/phone/address/quantity/referral code/customer account/stockout route, and null normalization for an omitted referral code.
- CircleCI `ci/circleci: verify` for commit `29568bc08d03f065eec004f2a916b6fe848fae27` reports **success**: https://app.circleci.com/workflow/19cc05aa-5c0e-41fa-bb12-386867d5a496/job/bbb6b558-3931-41c4-ad64-8eaa78f2d8d7. No local test run was performed in this chat.
- The next ordered Phase 3 gate remains a D1-specific review of transaction/concurrency semantics; SQLite unit tests and a green configured CI run do not substitute for a permitted live D1 concurrency verification. No production DB or payout action was performed.


## CI status correction — 2026-10-27

- Source/test commit `29568bc08d03f065eec004f2a916b6fe848fae27` is **green** in CircleCI: https://app.circleci.com/workflow/19cc05aa-5c0e-41fa-bb12-386867d5a496/job/bbb6b558-3931-41c4-ad64-8eaa78f2d8d7.
- Architecture documentation commit `fd96592f6130cc07c60e6b2f4f79d0192373f283` is also **green**: https://app.circleci.com/workflow/cad426b2-3eba-4322-b317-3070b93a3d5e/job/2dadb4e7-d62d-4b8f-87b9-0c991d2737f9.
- The later daily-report-only commit `e2f03c291008297ec8a0efbb3be0bb03b9c9c2d2` reports **failure** at CircleCI #2240: https://circleci.com/gh/ismaileltahawy2/SWENETR/2240. No source code changed in that report-only commit. Treat the branch-head check as red until a subsequent run returns green; the exact failure detail is not available through the current read path. Do not claim the branch head is fully green based only on the earlier source/test commit.


## Association three-sale eligibility guard — 2026-10-27

- Audit found the fulfillment candidate query and both Association ledger insert guards checked active membership and verified canonical product identity, but did not enforce the required three completed sales for the receiving merchant.
- Added migration `0122_association_requires_three_fulfilled_sales.sql` to replace both the minor-unit and TAHAWY database eligibility triggers. A reward is rejected unless the recipient has at least three `fulfilled` orders with the same merchant ID and exact canonical-product snapshot. The original seller remains excluded; verified identity, active listing/membership, and matching allocation constraints remain intact.
- Updated the fulfillment candidate query and both write-boundary SQL guards to use the same threshold, so equal distribution considers only qualified recipients and rechecks eligibility at insertion time.
- Added a regression proving both ledgers reject a recipient with only two qualifying sales, while test fixtures seed three completed sales for qualified recipients. CircleCI reports **success** for commit `59873d0a70256d9dbf90b4b87043960f7bb061c9`: https://app.circleci.com/workflow/41a76c97-f616-44f3-a80f-5b5c81398b9a/job/3a49b898-8e31-4a54-988a-51f51e0e069c.
- This is schema/eligibility verification in the configured CI environment only. It does not verify production D1 concurrency or authorize financial settlement/payout. The next ordered task is a broader audit of exact-product sale counting, including any edge cases around legacy orders whose canonical identity snapshot is null; those orders fail closed and do not count.


## Stockout route sales evidence guard — 2026-10-27

- A second eligibility audit found that `createStockoutReferral` checked a server-side sales count, but the database route-insert trigger trusted the caller-supplied `confirmed_fulfilled_sales >= 3` snapshot. The application count was also listing-ID-specific rather than counting fulfilled orders against the exact canonical identity.
- Added migration `0123_stockout_route_requires_real_sales.sql`. It preserves the existing active/zero-stock/verified identity/merchant-owned receiver checks and additionally requires at least three actual fulfilled orders by the origin merchant whose immutable canonical-product snapshot matches the route. It also rejects a claimed sales count greater than the actual count.
- Updated both route-creation and candidate-listing queries to count fulfilled sales for the same merchant and canonical product identity. Added a regression where a caller claims three sales but the canonical product has none; the route must be rejected and no route row created.
- CircleCI reports **success** for commit `f2a1d890d446e152cd95996575eb2f7b932f67d2`: https://app.circleci.com/workflow/0633722d-3157-4764-bda4-f1b6b6c2b3f8/job/ace18660-b832-41f4-af34-8c9da7c87130. No local tests were run.
- The next audit item is reconciling the duplicated migration prefixes (0116–0119, 0122–0123) without renaming already-applied files blindly, then continuing D1-specific transaction and concurrency review. Production D1 concurrency and settlement remain unverified/disabled.

## D1 smoke-check coverage extension — 2026-10-27

The local-only D1 harness now checks for the stockout route insert eligibility trigger, merchant-owner trigger, and durable-notification status trigger, plus the Association reward insert eligibility trigger. This closes a coverage gap where SQLite schema tests could exercise the guards but the dedicated Wrangler/D1 smoke test did not assert that all of them were installed. The change is coded in `scripts/test-d1-local.sh`; it is not considered verified until CircleCI completes the local D1 migration smoke test successfully. Keep the test database local-only; do not add remote/preview flags or a real database identifier.


## 2026-10-28 — branch/PR inventory checkpoint

GitHub API inventory returned 26 open pull requests, all drafts. Base/head branch relationships were captured; a complete changed-file overlap, check, conflict, and freshness review remains open. The largest dependent chain is #2 → #12 → #13 → #15/#17 → #18; #30 is based on #25; #8 is based on #7; #5 is based on #4. Separate overlapping candidates #15/#18/#21/#24/#25/#26/#30/#35 touch order, stock, pricing, and ledger invariants. #13 and #30/#29 contain historical rules that conflict with current approved policy (50/40/10 or automatic price uplift) and must not be integrated as written. #31's GitHub Actions workflow remains draft; CircleCI is the active path, and the planned GitHub Actions retest date remains 2026-11-02. No PR state was changed. The next Phase 0 task is file-level diff/migration dependency reconciliation before any integration.


## 2026-11-04 — Currency precision and settlement source-inventory checkpoint

- The ordered migration source inventory now covers all 155 SQL migration files in the current tree, in eight bounded batches. Duplicate historical prefixes and missing numeric prefixes are recorded; no migration was renamed or executed.
- Static source review confirms the current fulfillment writer explicitly writes the 250bp rate/version and the 50/20/20/10 split. SQL defaults of 100bp/v1 remain for historical/omitted-field compatibility; do not treat those defaults as the active current writer behavior.
- Static source review confirms the current referral planner's customer/merchant path split, geometric 1:2:4 weighting, equal horizontal merchant distribution, route target (next direct merchant or NULL for terminal), route-role evidence, reserve reclassification, D1 batch, and exact readback. This is source evidence, not test/CI/runtime acceptance.
- P0-A inventory task is PARTIALLY COMPLETE: SQL migration inventory and key commerce writers/readers have been reviewed, but full schema-to-every-writer-to-every-reader/export/UI/test-fixture reconciliation, structured dependency analysis, and clean/populated D1 migration verification remain open.
- Confirmed currency precision blocker: product/order/commission/referral/FX/TAHAWY descendants do not yet carry the complete immutable currency tuple; runtime ICU/Intl still supplies conversion precision. SIX Group is the approved external evidence source, but the raw byte-preserving artifact/checksum and an owner-approved internal release/activation are still outstanding.
- Next ordered P0 work: reconcile the full currency-bearing source/read/write matrix; design the immutable internal registry and legacy-unknown handling; then propose one additive precision migration only after impact review and explicit owner authorization. Do not perform partial schema rollout, backfill, registry activation, settlement payout, merge, or deployment.
- Keep PR #72 Draft/unmerged and PR #71 independent.


## 2026-11-05 — P0 currency read-model and regression-test reconciliation

- Read-model review added to the P0 currency work: catalog/order modal and merchant dashboard formatters remain EGP/2-only; owner Budget Surplus formatter derives digits from ICU/Intl; owner grouped totals use SQLite SUM and JavaScript Number without aggregate-boundary proof.
- Preserve EGP-only product/order creation until a reviewed internal currency-definition release is separately approved. Reporting/comparison FX support is not authorization for multi-currency checkout.
- Next ordered subtask: define a single precision-aware display contract taking amount-minor, currency code, minor digits, definition-release ID/status, and locale. Legacy unknown precision must display the stored minor integer plus a warning; it must not be converted to a major-unit amount.
- In the same subtask, replace unsafe grouped Budget Surplus SUM/Number handling with exact BigInt aggregation and explicit database-range behavior; add tests for totals crossing MAX_SAFE_INTEGER and signed-64-bit boundaries.
- Rewrite ICU/Intl precision tests around immutable internal registry fixtures only when that registry contract is implemented. Add order-to-descendant tuple equality, formatter, legacy-unknown, FX, TAHAWY, reversal, and populated-ledger regression tests.
- No source-code or schema implementation is authorized by this documentation checkpoint. Complete the full read/write/consumer matrix and registry contract before proposing one additive migration; do not seed, activate, or backfill yet.


## 2026-11-05 — Additional P0 reader and aggregate gates

The writer/reader audit expanded the precision migration scope. These gates are ordered additions, not permission to start a partial migration:

1. **Reader contract before UI changes:** extend catalog, merchant inventory, order history, stockout candidate, owner ledger, TAHAWY aggregation status and reporting projections to return the immutable `currency + minor digits + currency_definition_release_id` tuple and a legacy provenance state. Existing EGP-only product creation remains unchanged until the coordinated migration is approved.
2. **Display contract:** replace fixed `/100` and current-ICU display inference only after verified tuple propagation. For legacy rows without provenance, show an explicit unverified state and do not guess the divisor.
3. **Owner Budget Surplus read API:** preserve server-side owner authorization; replace SQL `SUM(amount_minor)` + JS Number with a paginated entry contract and exact BigInt aggregation serialized as canonical integer text. Return explicit page/has-more metadata for the 500-entry view. Group totals by currency, bucket and definition release; never mix TAHAWY strings with minor-unit totals.
4. **TAHAWY and FX source binding:** source reward, claim, conversion and reporting rows must inherit or reference the immutable source/target release IDs. Runtime Intl/ICU may be diagnostic only; it must not choose financial precision at claim or reporting conversion time.
5. **Only after 1–4:** prepare the coordinated additive schema/writer migration and migration replay fixtures; then implement source-specific partial reversals with source release IDs and the separately required TAHAWY full-reversal compatibility bridge.

Acceptance evidence required before implementation approval: 0/2/3/4-digit formatter fixtures; exact totals across SQLite signed-64-bit and JS safe-integer boundaries; paginated-vs-all-time consistency; legacy unknown precision display/fail-closed tests; release-ID propagation and replay equality across order, allocation, descendants, FX and reversal. No step authorizes registry activation, historical backfill, payout, deployment, or merge.


## 2026-11-05 — Schema-level precision provenance gate

The source migration review confirms that currency codes and, in selected conversion/TAHAWY rows, minor digits exist without a dedicated immutable currency-definition release identity. This affects orders, allocations, reserves, association rewards, referral rewards, Budget Surplus, FX/gold conversions, TAHAWY source claims, referral settlement and path contributions.

Before any precision DDL is authored:
1. Finish the insert/update writer map and read-query map for every table family in the inventory; prove the origin of each financial amount and its currency context.
2. Define one immutable currency-definition release table and normalized release ID contract. Do not overload commission rate/split, FX rule, gold price, or referral rule versions.
3. Bind each order's frozen currency tuple to its product-price snapshot; propagate the same release identity into allocation and every descendant ledger row. Database guards must reject currency/release mismatch.
4. FX and gold conversions must reference both source and target definition releases in addition to their independent rate/price snapshots. Same-currency identity must preserve identical release identity.
5. TAHAWY source claims and reversals must preserve source release identity alongside source amount/currency/digits; retain the existing legacy terminal-state guard until a tested compatibility bridge exists.
6. Keep legacy rows explicitly unverified until supported by auditable evidence. No guessed precision, automatic current-definition assignment, or partial backfill.

This is a planning gate only. No migration, registry activation, data rewrite, payout, merge or deployment is authorized.


## 2026-11-05 — Runtime writer propagation requirements

The runtime writer trace now confirms the missing precision provenance at product/order creation, fulfillment allocation and TAHAWY accrual, referral settlement descendants, currency conversion, TAHAWY claim, and reporting conversion. See the writer table in docs/CURRENCY-PRECISION-WRITER-INVENTORY.md.

Implementation constraints added to the design gate:
- Product-to-order precision provenance must be copied inside the existing atomic stock decrement/order creation batch and protected by the same product snapshot predicate.
- Order-to-allocation and all fulfillment descendants must inherit the order's frozen release identity; never resolve current ICU metadata during fulfillment.
- Referral settlement must persist and read back release identity across settlement header, rewards, path contributions, reserve reclassifications and Budget Surplus descendants, without weakening conservation/idempotency/atomicity.
- Currency conversion must carry source and target release IDs in addition to rate snapshot and conversion-rule version.
- TAHAWY claims must inherit the original entitlement's source release ID rather than calculate digits again at claim time.
- Reporting conversions remain reporting evidence only; they do not authorize settlement or payout.
- Preserve EGP-only product creation until coordinated registry-backed product/order migration is approved.

This remains an audit/design update. It does not authorize code or schema migration, registry activation, backfill, payout, merge or deployment.


## 2026-11-05 — Merchant dashboard aggregate and formatter gate

The merchant dashboard sales KPI is an all-time SQL `SUM(total_minor)` returned as JS Number and rendered with a fixed two-digit `/100` formatter. The aggregate is not grouped by currency or immutable definition release. Although the current EGP-only product writer masks cross-currency mixing today, this query must not survive a multi-currency rollout unchanged. Its all-time aggregate also has SQLite signed-64-bit and JS safe-integer limits that are not bounded by per-order row validation.

Ordered requirements added:
1. Replace the scalar merchant `salesMinor` KPI with exact totals grouped by currency and currency-definition release; do not add minor amounts across currencies or releases.
2. Serialize aggregate amounts as canonical integer strings and calculate them with exact BigInt from a bounded/pageable source strategy; preserve explicit all-time vs page-window semantics.
3. Extend the dashboard order and inventory read models with the verified precision tuple and provenance state; use the same registry-backed formatter contract as catalog and owner ledger.
4. Keep the illustrative scenario calculator separate: it is user-entered hypothetical data, not a persisted ledger or an authoritative financial aggregate.

This is a source-audit design gate only; no code, schema, migration, test, registry activation, backfill, payout, merge or deployment is authorized.


## 2026-11-05 — TAHAWY and owner-ledger provenance read gate

The API trace confirms that TAHAWY aggregation status groups by currency code and minor digits but omits immutable currency-definition release identity. The claim writer recalculates digits through runtime currency metadata at claim time instead of inheriting the source entitlement's immutable currency definition. The owner Budget Surplus totals group by currency and bucket only and expose SQL SUM values as JS Number; the 500-row detail list is not an explicit pagination contract.

Ordered additions to the reader/writer gate:
1. TAHAWY aggregation status must return currency code, minor digits, immutable definition release ID, and provenance state; preserve exact TAHAWY integer strings and existing account authorization.
2. TAHAWY claim must inherit the source entitlement/order release ID and source precision snapshot. It must not call runtime ICU/Intl to choose historical precision at claim time.
3. Owner Budget Surplus totals must group by currency, bucket and release ID, use exact BigInt aggregation and canonical integer-text serialization, and expose explicit pagination/page metadata for detail rows. Keep the separate TAHAWY text ledger unchanged.
4. Do not remove allocation-scoped fulfillment/referral conservation SUM checks as a side effect. They are single-allocation integrity checks, distinct from cross-currency reporting aggregates; preserve their guards and test their invariants during any coordinated schema change.

This is an audit/design checkpoint only. No code, schema, migration, test, registry activation, backfill, payout, merge or deployment is authorized.


## 2026-11-05 — Exact-head precision provenance reconciliation

The exact-head source/migration recheck confirms the existing dependency order and adds no authorization to implement. Preserve this order:

1. Complete the exhaustive writer/reader/correction/fixture inventory.
2. Finalize the immutable currency-definition release contract and evidence requirements.
3. Only after separate approval, implement registry schema and explicit activation controls.
4. Propagate the verified tuple through product → atomic order snapshot → allocation → every financial descendant, retaining the current stock compare-and-swap and fulfillment atomicity.
5. Extend TAHAWY claim/reversal guards with release identity while retaining exact amount/source equality and current single-reversal terminal constraints.
6. Replace merchant/owner aggregate projections only with grouped, exact totals and explicit pagination; do not combine unlike currencies/releases or coerce large totals to Number.
7. Run migration replay, populated-upgrade, Worker/D1, retry, concurrency, rollback, precision fixture and exact-head CI verification before any release review.

Confirmed blockers at this checkpoint: no product/order release tuple, scalar merchant sales SUM, no release-ID equality in TAHAWY component/reversal guards. No isolated formatter, writer, or migration change is safe before the coordinated contract is approved.

## 2026-11-05 — Partial reversal contract integration gate

Before persistence implementation, align the pure validator and durable schema: the pure validator's `currencyDefinitionReleaseId` is caller-supplied equality context only and does not validate registry membership; current TAHAWY aggregation rows and SQL reversal equality guards do not persist or compare the approved immutable release ID. Existing tests already cover the same-currency/same-exponent/different-version mismatch at two prototype levels: `tests/partial-ledger-reversal.test.ts` rejects `EGP/2/egp-v2` against `EGP/2/egp-v1`, and `tests/partial-ledger-reversal-sqlite-prototype.test.ts` rejects the same mismatch in its synthetic SQLite schema. The exact-head full Bun CI suite has passed, so this prototype coverage is CI-verified; it is not a production database guard. The remaining gate is to persist and compare the source-time release ID in the actual claim/source schema and production writer before any partial reversal can be enabled. Preserve migration 0079 compensation-before-source-state-change and migration 0080 terminal immutability. Historical fixtures without authoritative currency release evidence must remain explicitly unverified; never assign a release by inference.

## 2026-11-05 — Owner correction and immutable-ledger gate

The bounded owner/admin source trace confirms that the current owner control center can read Budget Surplus and toggle the project-share policy, but does not expose a general monetary correction writer. Budget Surplus source entries are allocation-capped, idempotent, currency-matched, immutable and non-deletable; policy audit records are separate from monetary ledger facts.

Before designing an owner correction capability:

1. Keep original financial facts immutable. A correction must be a new compensating entry, never UPDATE/DELETE of the source row.
2. Require owner authorization at the server boundary, explicit reason, actor identity, evidence reference, idempotency key, source-entry linkage, currency/precision-release equality and bounded amount/conservation checks.
3. Separate policy-setting audit events from financial correction events and their ledger entries.
4. Complete migration/seed/import/external integration inventory before concluding the current codebase has no other correction path.
5. Extend the owner ledger with release-aware exact totals and explicit pagination; retain the 500-row page limit only as a page size, not as the entire ledger.

This is an audit/design gate only. No correction endpoint, compensating schema, code, test, registry activation, backfill, payout, merge or deployment is authorized by this checkpoint.

## 2026-11-05 — Existing referral reclassification is not general correction

Migration `0122` and `referral-settlement-writer.ts` already implement a narrow, append-only reclassification of a held referral reserve into verified referral beneficiaries or a Budget Surplus destination. Exact reserve identity, currency, component caps, idempotency, complete destination conservation, actor audit and batch readback are enforced. Migration `0143` records who committed that settlement; it does not authorize payout or release.

Do not reuse this path as a generic owner correction mechanism. Keep these contracts separate:
- referral reserve settlement/reclassification;
- TAHAWY source compensation/reversal;
- owner policy-setting audit;
- future manual financial correction by new compensating entry.

The last item remains undesigned and unauthorized. Preserve all current immutable/no-delete controls.

## 2026-11-05 — Prioritize unbounded owner aggregate separately

The SQL migration cross-check found that the principal monetary `SUM` guards in the referral and Association ledgers are scoped to one allocation/reserve/settlement/reward and capped by a safe-integer source share. The TAHAWY Association cap uses digit-wise text arithmetic. These are not the same issue as a global reporting total.

The confirmed reporting risk is the owner Budget Surplus endpoint: it sums every `amount_minor` row by currency/bucket in SQLite and returns the result as JavaScript Number. Safe individual rows do not prove an exact all-time aggregate. The 500-row detail limit has no pagination metadata, and the aggregate is not grouped by immutable currency-definition release.

Before implementation, define one coordinated read contract:
1. Return paginated source rows with an opaque cursor and explicit `has_more`.
2. Keep exact minor-unit amounts as canonical integer text at the API boundary; aggregate with BigInt, never Number/REAL.
3. Group totals by currency, immutable definition release and bucket; preserve unknown legacy release as an explicit unknown group.
4. Keep all-time totals independent of the currently loaded page.
5. Add boundary tests for JS safe-integer and SQLite signed-64-bit aggregate limits, multiple pages, multiple currencies/releases, empty groups and legacy unknown precision.

Do not alter the immutable ledger or transaction-level conservation triggers as part of this read-model fix. This is an architecture gate only; no implementation or test execution is claimed.

## 2026-11-05 — Complete financial reader contract before currency expansion

Reader audit adds a separate merchant-dashboard defect to the owner aggregate issue:

- Merchant analytics currently sums all fulfilled `total_minor` values into one scalar without currency grouping, then displays it as EGP. This must become exact totals grouped by currency and immutable definition release; do not aggregate currencies into one headline number.
- Public catalog and merchant dashboard formatters currently assume minor digits = 2 by dividing by 100. Current product writer is EGP-only, so retain that scope; do not activate additional currencies to make the reader appear complete.
- Owner formatting uses runtime Intl digits and JS Number, not the approved immutable registry + exact integer-string contract.
- Public network stats are counts only; no public financial aggregation was identified in the inspected endpoint.

The coordinated read-model migration must cover owner ledger, merchant dashboard, order detail and public catalog together with source-time precision tuple propagation. No isolated formatter patch, multi-currency activation, or backfill is authorized.

## 2026-11-05 — FX / TAHAWY precision provenance dependency

Before enabling a currency registry or adding currencies, include the FX conversion and TAHAWY aggregation paths in the same precision-provenance design:

1. Runtime ICU currently supplies minor digits; replace it as the authority only when the approved immutable SWENETR registry and its release lifecycle are fully designed.
2. FX conversion rows currently retain digits but not source/target definition-release IDs. Add both sides to the coordinated contract; exact BigInt conversion arithmetic and the settlement fail-closed guard must remain intact.
3. TAHAWY aggregation retains source currency + digits but not definition-release identity. Extend its context key and source snapshot contract to include the immutable release ID; never merge distinct contexts based only on equal exponents.
4. Keep reporting/comparison FX distinct from settlement; settlement remains blocked until its own reviewed controls exist.
5. Preserve legacy rows with unknown release as unknown and block precision-dependent operations until audited resolution.

No implementation or schema change is authorized by this audit entry. No tests run.


## 2026-11-05 — Exact-head reader recheck and verification

PR #72 head `308bb376711fbec2a996f45bfd050ada6f77628a` was rechecked and CircleCI `ci/circleci: verify` reported **success**; no GitHub Actions workflow runs were returned for that SHA. The source reread reconfirmed these coordinated read-model requirements:

1. Merchant sales must be returned as exact totals grouped by currency and immutable definition release, never one scalar across currencies.
2. Owner Budget Surplus must use exact integer-text API values, BigInt aggregation, release-aware grouping, and cursor pagination; all-time totals must remain independent of page size.
3. Merchant order details and public catalog formatting must receive stored precision context; the current EGP-only product writer remains unchanged until the integrated registry/source-snapshot design is approved.
4. TAHAWY claims and summaries must inherit the exact allocation's immutable currency-definition release rather than resolving mutable runtime Intl metadata.
5. FX reporting conversion must retain exact BigInt arithmetic while binding source and target precision to immutable definition releases; settlement remains blocked.
6. Preserve allocation-scoped conservation guards and all existing fail-closed legacy/reversal controls.

This is a source/documentation checkpoint only. No isolated UI formatter, read-model schema, registry migration, currency activation, backfill, settlement, payout, merge or deployment is authorized. Any documentation commit created after this check requires its own exact-head CI result.


## 2026-11-05 — Atomic order precision snapshot and retry gate

The order writer's stock compare-and-swap, order INSERT, creation event and optional route snapshot are committed as one D1 batch. The order stores currency and minor amounts but no immutable currency-definition release ID. Early idempotent replay and concurrent unique-key reconciliation likewise have no release tuple to compare. Therefore the eventual precision snapshot is not a separate post-order update: it must be captured from the source product context, validated and inserted atomically with the order, then included in both retry readbacks and all immutable order projections.

Preserve these constraints:
1. Product price/currency edits affect only newly created orders; never rewrite historical order facts.
2. The existing stock compare-and-swap, creation-event sentinel, route snapshot guards and rollback behavior remain in the same atomic batch.
3. An idempotent retry reuses only the originally committed currency/release/exponent tuple; it must not consult a newer active registry release and silently reinterpret the prior order.
4. Historical orders lacking authoritative release evidence remain unknown; do not infer a release from the currency code, current ICU, or present-day product value.
5. Propagate the exact source tuple to commission allocation, FX evidence, TAHAWY claims/reversals and financial reports under the integrated registry design.

This is an architecture requirement derived from static source inspection, not implementation authorization. No order writer, schema, test, registry, or historical row changed.

## 2026-11-05 — Product/order/fulfillment currency-provenance workstream refinement

The latest source trace extends the atomic order precision requirement into the complete fulfillment financial batch:

1. Product creation remains EGP-only and hard-codes exponent 2; product schema has no precision/release tuple. Do not add currency selection or infer an activated egp-v1 registry row.
2. Order placement copies product amount/currency into the immutable order snapshot and conditionally claims stock in the same batch. Extend that compare-and-swap to the complete product tuple; include the stored tuple in initial/concurrent idempotent readbacks. Existing orders keep their own tuple after future listing edits.
3. Fulfillment copies the order sale basis/currency into commission_allocations, then writes component accruals, reserves, Association rewards, referral rewards, Budget Surplus, route evidence and audit evidence atomically. Propagate the same source tuple to every amount-bearing source/destination and enforce exact parent-child equality.
4. Preserve all existing allocation-scoped conservation caps. The 2026-11-05 arithmetic review confirms their per-allocation SUMs are bounded by safe-integer allocation amounts; do not replace correct capped triggers merely because they use SUM. Unbounded all-time owner/merchant aggregates remain a separate exact-text/BigInt/pagination workstream.
5. Extend the existing SQLite test harnesses: hand-built stock-claim tests, migration-running fulfillment/commerce/settlement tests, and staged legacy backfill tests. New post-migration writes need a valid test tuple; pre-migration history must remain NULL/unknown.

**Hard dependency:** SIX is the owner-approved external evidence authority, but the byte-preserved source artifact and reviewed internal registry release/activation are still missing. Until that evidence and separate owner release approval exist, keep current EGP-only runtime behavior unchanged. The tuple migration may be designed, not activated or applied.

This workstream remains P0-A/P1 financial correctness. The exact source trace, arithmetic qualification, fixture inventory and release hard gate are recorded in docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md and docs/EXECUTION-REGISTER.md. No production code, schema, migration, currency registry, financial state, merge or deployment is authorized by this plan entry.


## 2026-11-05 — New commission-allocation rate guard (ordered hardening addition)

**Priority:** P0 financial-policy enforcement, after the current exact-head CI checkpoint and before any new commission writer is introduced.

The 2.5% policy is active for new eligible sales, and the sole production allocation writer found in the 190-file `src/` code inventory explicitly supplies 250bp / `commission-rate-v2-250bp`. Neither deprecated 1% helper has a production call site. However, migration `0151_commission_rate_250bp_versioned.sql` leaves the allocation columns with a 100bp/v1 default and its INSERT trigger accepts both 100bp/v1 and 250bp/v2. Since SQLite column defaults also apply to future inserts, a future writer that omits the rate fields—or a direct SQL insert that supplies the matching legacy pair—can still create a new 1% allocation. This is a schema-level fail-open gap even though the current application writer is explicit.

**Ordered implementation tasks:**
1. Inventory and classify every test fixture that inserts `commission_allocations` without rate columns. Separate true historical rows from generic post-migration ledger fixtures.
2. Refactor the historical-default test to insert its 100bp row before migration 0151, then apply 0151 and prove that the pre-existing row retains 100bp/v1 unchanged.
3. Convert ordinary post-0151 test fixtures to explicitly use 250bp/v2 and matching 2.5% fee arithmetic; do not use the legacy helper to create new allocations.
4. Add a forward-only migration that rejects every new allocation unless it explicitly carries 250bp/v2. Existing 100bp/v1 rows must remain readable and immutable; no historical amount or rate snapshot is rewritten.
5. Add database tests proving omitted fields (which would resolve to the old default) and explicit 100bp/v1 inserts fail, valid 250bp/v2 inserts pass, and pre-migration 100bp rows survive the upgrade.
6. Run the complete CircleCI suite, local migration smoke test, Cloudflare Worker build/transport checks, and local Worker/D1 HTTP/RPC tests on the exact migration commit. No production migration, merge, payout, or deployment is implied.
7. After the fixture conversion and database guard pass, remove the deprecated 1% calculation helpers/constants from runtime source modules if the final repository-wide reference scan confirms no production dependency. Historical 100bp snapshots remain as immutable data; any remaining historical arithmetic tests should use explicit test-only fixtures, not callable production helpers.

**Dependency and boundary:** do not implement the new trigger until the fixture inventory/refactor is prepared as one coordinated change; otherwise the existing legacy-default fixtures will fail for reasons unrelated to production policy. Preserve 100bp historical snapshots only as immutable history. This workstream does not authorize retroactive recalculation or any change to the 2.5% / 50-20-20-10 current policy.

**Current evidence:** production writer explicitly passes 250bp/v2; schema-level new-row 1% rejection is not implemented. The exact-head CI status for the immediately preceding documentation checkpoint was pending at the time this queue addition was drafted; verify the new exact head before marking any implementation task tested.


### Fixture inventory refinement — 2026-11-05

A read-only scan of all 76 `tests/*.test.ts` files found 20 test files with `INSERT INTO commission_allocations` statements. The line-level inventory identified at least 143 insert statement sites; only one of those lines explicitly supplies both `commission_rate_basis_points` and `commission_rate_version`. The remaining sites omit the rate fields and currently inherit migration 0151's 100bp/v1 defaults. This is why the new-row guard must not be added as an isolated migration: the fixtures first need classification into (a) genuine pre-0151 historical rows, (b) ordinary post-0151 ledger fixtures that should explicitly use 250bp/v2, and (c) intentional negative tests for omitted/legacy rates.

The exact-head CircleCI status for architecture-plan commit `a473753625f9f2d4928ca1b764c170d11157a5b6` reports `ci/circleci: verify = success`. This validates the currently configured branch workflow; it does not mean the proposed new-row 250bp database guard has been implemented. No production migration or commission behavior changed in this fixture inventory.


## 2026-11-05 — Buyer-paid commission presentation and collection boundary

**Approved policy:** the buyer bears the 2.5% commission, disclosed as a separate checkout line item; the merchant-listed product price remains unchanged.

**Current implementation evidence:**
- `src/routes/index.tsx` explicitly states that no electronic amount is collected and submits a request-only order. The product listing displays the merchant's recorded price; no separate commission line item is rendered in the inspected checkout flow.
- `placeOrder` stores `orders.total_minor` as the merchant-listed subtotal and `commission_basis_minor` as the eligible gross basis. The order schema has no commission-fee amount or buyer-payable-total snapshot.
- The 2.5% fee is calculated later in fulfillment when the commission allocation is created. This proves an accounting allocation, not a charge, receipt, invoice, payment capture, or offline collection.

**Ordered work before claiming buyer collection is implemented:**
1. Preserve three separate concepts in the order contract: merchant-listed subtotal, separately calculated buyer commission, and buyer-payable total. Do not overwrite the merchant-listed amount with a fee-inclusive amount.
2. Decide the fee due point: order placement, merchant acceptance, or confirmed fulfillment. Define the cancellation/return/refund/partial-completion treatment and how fee snapshots are reversed without recalculating historical orders.
3. Decide the collection channel while electronic payments are disabled (for example, a separately recorded offline collection workflow or a later payment integration). Do not assume a payment provider, cash flow, or collection authority that has not been approved.
4. Add bilingual checkout disclosure and a separate fee line item only when the amount, currency/precision snapshot, payer, and due point are authoritative. Idempotent order replay must return the original fee/total snapshot, not recompute from a changed product or policy.
5. Add acceptance tests for fee arithmetic, buyer total, no merchant-price mutation, duplicate checkout retries, cancelled/unfulfilled orders, refunds/reversals, and the explicit “not collected” state when no collection evidence exists.

**Owner decision required before implementation:** confirm when the buyer's 2.5% fee becomes due and how it is collected while electronic payments are disabled. Until then, keep the policy recorded as buyer-pays but the collection feature marked NOT IMPLEMENTED; never display a paid/collected status or treat the commission ledger allocation as proof of buyer payment.

No payment integration, checkout fee, order field, invoice, receipt, collection record, or financial movement was added in this checkpoint.


### Exact commission-allocation fixture inventory — 2026-11-05 follow-up

The lexical scan of all 76 `tests/*.test.ts` files was refined against the actual source lines at head `6e4460010dfadb54b07377f3d24218a010557655`:

| Test file | Matching lines containing `INSERT INTO commission_allocations` |
|---|---:|
| `association-tahawy-pool-guard.test.ts` | 3 |
| `budget-surplus-ledger.test.ts` | 2 |
| `commerce-ledger-sqlite.test.ts` | 51 |
| `commerce-security.test.ts` | 1 (static source assertion only; not an executable fixture) |
| `commission-basis-invariants.test.ts` | 9 |
| `commission-reserve-terminal-states.test.ts` | 23 |
| `included-price-commission-basis-migration.test.ts` | 3 |
| `migration-historical-backfill.test.ts` | 2 |
| `order-fulfillment-idempotency.test.ts` | 9 |
| `order-stock-safe-integer-migrations.test.ts` | 2 |
| `referral-reserve-reclassification-migration.test.ts` | 5 |
| `referral-settlement-attribution-sqlite.test.ts` | 1 |
| `referral-settlement-writer-sqlite.test.ts` | 1 |
| `referral-tree-path-contributions-migration.test.ts` | 1 |
| `schema.test.ts` | 16 |
| `stockout-referral-routes-migration.test.ts` | 8 |
| `tahawy-aggregation-book.test.ts` | 3 |
| `tahawy-aggregation-context-integrity.test.ts` | 1 |
| `tahawy-claim-source-context.integration.test.ts` | 1 |
| `transaction-referral-target-migration.test.ts` | 1 |

This is 20 files and 143 matching source lines; one is a static assertion, leaving 142 executable SQL insert sites in 19 files. No fetch failures occurred in the 76-file scan. Of the executable sites, only one statement explicitly supplies both rate columns: the valid-current-rate fixture in `commission-basis-invariants.test.ts`. The two clearly historical commission-allocation inserts in `migration-historical-backfill.test.ts` are deliberately created before their later component migration and must retain the historical 100bp/50-40-10 snapshot. They are not candidates for conversion to 250bp.

The inventory also proves a test-contract defect that must be addressed before the new-row guard: `commission-basis-invariants.test.ts` currently applies every migration first, then creates `legacy-rate-allocation` and expects the post-migration defaults to label it 100bp/v1. That row is not a historical pre-0151 row; it is a new insert using the permissive legacy default. Its historical-preservation assertion must be rewritten to create a row before 0151, apply 0151, and verify the row remains 100bp/v1. The same file's generic `insertAllocation` helper and its 1%-basis test also remain legacy-oriented after the full migration set.

Additional obvious current-fixture debt: `included-price-commission-basis-migration.test.ts` imports the legacy 1% `calculateCommissionAllocation` helper and asserts 505/1,515 minor-unit fees for 50,500/151,500 gross bases; those are old-rate expectations in a test that otherwise applies the complete current migration set. `schema.test.ts` imports the same helper for a current fulfillment fixture, and its helper at lines 35–37 seeds 100bp. `commerce-ledger-sqlite.test.ts` has several 100bp seed rows (for example gross=10,000, commission=100) and mixes these with other current policy scenarios. These must be individually classified and converted with their dependent split/remainder assertions, not globally search-replaced.

**Next safe sequence:** (1) finish per-file fixture classification, including migration cutoff and expected fee/split; (2) move true historical fixtures before migration 0151; (3) convert generic post-0151 fixtures to explicit 250bp/v2 plus 50/20/20/10 arithmetic; (4) update tests that import the legacy runtime helper to use test-local historical constants only where genuinely historical, and current helpers for new fixtures; (5) introduce the fail-closed 250bp-only insert trigger in a forward-only migration; (6) add omitted-rate, explicit-100bp, valid-250bp and historical-preservation migration tests; (7) run focused tests then full exact-head CI. No production migration or source change was made during this inventory pass.


## 2026-11-06 — merchant-only referral decision reconciled with the P0 queue

- The owner decision dated 2026-11-06 is a policy correction inside the existing referral-settlement workstream, not a new standalone feature and not an implicit reprioritization of the architecture queue. Customers remain buyers only; horizontal transaction referrals and vertical registration-referral entitlements are merchant-only.
- Exact pre-checkpoint branch head: `9074e489dc11fd13be1b345a85821bbae5a6b33e`; CircleCI `ci/circleci: verify` reported **success** for that exact SHA. PR #72 remains Draft, open, and unmerged.
- Recursive tree inspection at the current exact head confirms both migrations 0153 and 0154. Migration 0153 adds the independent empty-customer-ancestry insert guard, merchant-role ancestry-beneficiary guard, and merchant-only path-row guard. Migration 0154 deliberately replaces/extends the attribution snapshot validation trigger introduced in 0149 so v2 order-specific sequential-chain evidence remains validated. These are complementary migrations; neither is redundant. The earlier checkpoint's claim that 0154 was absent was incorrect and is superseded by this correction.
- The path-ledger migration test already rejects customer path inserts and accepts only merchant path contributions; its test title was corrected to describe the assertions rather than imply customer-path retention.
- This policy update does not supersede P0-A currency provenance. The candidate SIX List One file remains checksum-identified and structurally parsed, with normalized-row corroboration recorded separately; official raw-byte acquisition/authenticity and commercial-reuse permission remain open. The exhaustive monetary writer/reader/export/test-fixture matrix is also not yet accepted as complete.
- Next ordered work remains P0-A Stage 0 evidence closure and full source/read-model reconciliation. Do not create or activate a registry release, add currency migrations, backfill history, or change financial writers until the source/licensing and separate owner-approval gates are satisfied.
- No historical referral rows were rewritten. No payout, reserve release, production migration, deployment, merge, or money movement occurred.


## 2026-11-06 — partial-reversal version mismatch coverage reconciled

- The pure BigInt validator test already rejects a candidate with the same currency and exponent but a different definition version (`EGP / 2 / egp-v2` versus the original `EGP / 2 / egp-v1`).
- The isolated SQLite prototype test independently rejects the same mismatch at its synthetic database trigger boundary.
- Exact PR #72 head `af972c6086653528f5c2c079b98fd827e00b0d51` reports CircleCI `ci/circleci: verify = success`; the configured workflow includes the full Bun test suite. Therefore the pure and prototype regression tests are covered by that CI run, but they remain prototype evidence only.
- The production TAHAWY claim/source tables still do not persist a source-time currency-definition release ID, and no production partial-reversal table or writer exists. The synthetic SQLite schema is not a substitute for a production-shaped Worker/D1 migration, writer, direct-SQL guard, retry/readback, or concurrency test.
- Correction: the remaining task is not to add the same mismatch test again. It is to carry the already-tested release-version invariant into the actual source/claim schema and a coordinated production writer after P0-A currency provenance and owner approval gates are complete.


## 2026-11-06 — migration 0154 existence correction

A later exact-head recursive tree audit and direct file read confirm that `0154_customer_ancestry_snapshot_guard_update.sql` exists. It drops and recreates the attribution snapshot validation trigger introduced in 0149, retaining the v2 order-specific route evidence validation. Migration 0153 remains a separate policy guard for empty customer ancestry, verified merchant ancestry beneficiaries, and merchant-only path contributions. The earlier note claiming 0154 was absent was based on an incomplete/stale tree observation and is withdrawn. Both migrations remain in the ordered chain; no migration was run against production.


## 2026-11-06 — exact-head verification after migration evidence correction

- Exact PR #72 head `a90a6c2069b6d80b37bea6637213b17fe93edc90`: CircleCI `ci/circleci: verify = success`.
- The current branch tree contains both migration 0153 (customer entitlement exclusion) and 0154 (v2 route-evidence snapshot guard update); direct reads confirm they are complementary and correctly sequenced after 0149.
- Focused migration test fixtures apply every numbered SQL migration in sorted order. The customer-path test rejects customer contributions, and the SQLite attribution test covers accepted v2 sequential A-to-B-to-C route snapshots plus malformed/reordered route evidence. These are covered by the exact-head successful configured CI run; they are not a production deployment or live D1 verification.
- The uploaded List One candidate's 47,491-byte size, SHA-256, XML parse, 280 rows, and EGP row were independently rechecked. Its 280 normalized rows had already been compared against official SIX endpoint content, but byte-identical official acquisition and commercial reuse permission remain unresolved.
- P0-A Stage 0 remains in progress: repository-wide monetary writer/read-model/export/fixture reconciliation is incomplete. No currency registry release, migration, seed, activation, historical backfill, financial writer change, payout, reserve release, merge, or deployment occurred.


## 2026-11-06 — customer-exclusion database boundary coverage

The customer-only buyer policy now has direct database regression assertions in addition to resolver/snapshot tests: non-empty customer ancestry is rejected at settlement snapshot insertion, customer-role aggregate beneficiaries are rejected, and customer path rows are rejected. The exact branch head `d8cf756c964de0c277dbc124d368bbfa54782320` reports CircleCI success. This closes those branch-level regression gaps only; production D1 verification and all separate financial release/merge gates remain open.


## 2026-11-06 — latest horizontal referral policy correction verified

The 2026-11-05 owner rule excluding the final executing merchant is now enforced in the branch: only distinct route source merchants are horizontal beneficiaries; terminal executor remains in route evidence and merchant ancestry for the separate vertical component. Migration 0155 enforces the exact source-only beneficiary set. The planner, attribution resolver, snapshot builder, tests, and held writer use this rule. Exact PR #72 head `aa560bd8f43162cf03fe8c0f3819a90aeea777b6` reports CircleCI success. This is a policy correction within the existing referral-settlement workstream, not a new priority stream; P0-A currency provenance remains the next architecture priority. No merge, production migration, payout, or reserve release.


## 2026-11-06 — P0-A migration count refreshed

The branch now contains 159 numbered SQL migrations through 0155 (the earlier 155-file inventory ended at 0151). The known duplicate prefixes remain 0116, 0117, 0118, 0119, 0122, and 0123. Migrations 0150–0155 received a targeted trigger/amount-contract review; no currency minor-digit or immutable definition-release tuple was added in this tail. Continue the full structured 159-file monetary-column/trigger/parent-child review before any currency schema proposal. Exact PR #72 head e0a30ae5e3e2797f28d8b2797f6b9eb3d1205550 has CircleCI success. This remains the next P0-A priority; no currency release, migration, activation, or backfill occurred.


## 2026-11-06 — P0-A source-module sweep update

A bounded source read now covers all 40 TypeScript modules under src/lib/commerce by combining the earlier writer inventory with the remaining 18 helper modules. No additional production currency writer was found in the latter group. TAHAWY units still assume the minor unit without immutable precision/release identity; FX helpers only validate/select quote evidence. The TAHAWY referral planner's stale customer path was removed and exact-head CI passed. Continue the full 159-migration structured review and exhaustive caller/read-model/export/fixture reconciliation before any currency precision schema proposal.


## 2026-11-06 — route surface audit checkpoint

All 12 route files were read. Monetary presentation is confined to the already inventoried storefront, merchant dashboard, and owner/developer dashboard; other routes are marketing/auth/policy/utility wrappers without monetary reads. No additional export/download route was found. Component and external consumer review remains open. Exact PR #72 head 609f9681d3196062abe6a0260296fd5781a170ad has CircleCI success. P0-A still requires the complete 159-migration structured review and remaining component/read-model/fixture reconciliation.


## 2026-11-06 — commission rate/legacy boundary verified

The active new-order path uses the current 250bp fee calculator and the 50/20/20/10 component allocator. The old 100bp / 50-40-10 helper is deprecated and retained only for historical compatibility; no retroactive historical rewrite is authorized by an explicit user instruction in the retrieved decision context. This does not close P0-A currency precision provenance: minor_digits and definition_release_id remain absent from the writer path. Exact PR #72 head 55e7e2ffbb669c9dff58193ac638370b53866b9a has CircleCI success.


## 2026-11-08 — ordered queue checkpoint after P0-A currency/UI trace

- Phase 0/1 baseline remains: PR #72 is Draft/open/unmerged; exact-head CI must be checked for every new commit. No merge or deployment.
- The partial-reversal workstream remains a safety design with fail-closed guards 0156/0157. It is not authorized to leapfrog P0-A currency provenance or become a production reversal writer. Transaction Referral, component accrual, and Association paired compensation remain blocked by source-specific evidence/provenance gaps.
- Revalidated the archived SIX List One candidate bytes and parser evidence (47,491 bytes; SHA-256 `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`; XML publication attribute 2026-09-17; 280 entries; EGP 818/minor unit 2). This does not establish byte-identical official acquisition or commercial reuse rights. No registry release is approved.
- Closed one bounded P0-A slice: storefront, merchant dashboard, owner Budget Surplus, and user TAHAWY status server/read-model/UI contracts are now documented in `docs/P0-SCHEMA-TO-UI-INVENTORY.md`. Current EGP-only creation remains the safety boundary; storefront/dashboard use /100 and two digits, merchant sales aggregate is not currency-grouped, owner minor ledger UI uses runtime Intl, and TAHAWY grouping lacks release identity.
- **Next active task remains P0-A:** continue the exhaustive currency-bearing reader/export/fixture and component-consumer matrix; then reconcile FX snapshot provisioning and source licensing/authenticity. Do not add a registry migration, seed, release ID, historical backfill, multi-currency UI, or financial writer until the full product→order→allocation→descendant and read-model contract is reviewed and the release has explicit owner approval.
- Exact current documentation head at this checkpoint: `33e96f5917d3648adc185e577e8a1f2150658ee7`; CircleCI `ci/circleci: verify` pending at the time of recording. This status must be refreshed before treating the checkpoint as tested.


## 2026-11-08 — FX ingestion dependency added to P0-A gate

The P0-A currency workstream now explicitly includes the missing production FX snapshot producer. The repository has immutable snapshot schema and downstream reporting conversion, but no production quote-ingestion adapter/job/writer was found. Therefore no live provider refresh can be claimed. Before any FX-dependent reporting workflow is operationally relied upon, design and test trusted server-side ingestion, source provenance, effective-time/freshness validation, immutable snapshot persistence, idempotent first-primary readback and provider-failure handling. Keep conversion purpose limited to reporting/comparison; settlement remains blocked.

This dependency is ordered after completing the current amount-bearing source/read-model inventory and before multi-currency/FX runtime enablement. It does not authorize connecting a provider, adding secrets/schedules, or changing production configuration. No registry release or money movement is authorized.


## 2026-11-08 — CBE rate semantics added to FX adapter requirements

The Central Bank of Egypt official exchange-rates page is the preferred public-government source candidate, with IMF SDDS metadata as secondary methodology evidence. The future adapter must preserve the exact CBE publication side/type (buy, sell, or official interbank reference), quote direction, unit convention (including JPY per 100), publication/effective date and capture timestamp. The system must not collapse buy/sell into an assumed midpoint, invert rates, or synthesize cross-rates without recording the derivation and policy version. A third-party JSON mirror is not approved as source of record. This is a design constraint only; no endpoint integration or scrape has been enabled.


## 2026-11-08 — Association paired-projection guard checkpoint

Migration 0157 and the complete-migration SQLite regression tests close the unpaired Association TAHAWY first-transition path: no Association TAHAWY source can enter `reversed` until reviewed controls exist for both the minor-unit pool reward and TAHAWY projection. This does not implement reversal. Keep 0039 and 0079 intact; do not weaken either guard. A future paired writer must validate both source identities/amounts/currency contexts, append both compensation facts, transition both projections in one atomic transaction, authorize/audit the actor, and perform complete first-primary readback.

Exact PR #72 head `b2ed3824f46c01a0b5a7478228478b6c4d544b8d` has CircleCI verify success. No production payout, deployment, or merge.


## 2026-11-08 — CBE quote ingestion design artifact

Created `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md` as a design-only contract. It specifies a trusted server-side ingestion boundary, source evidence, exact published buy/sell/reference side and unit semantics, exact arithmetic, proposed immutable evidence linkage, idempotency/full readback, fail-closed parser behavior, test requirements, and legal/business approval gates. This does not authorize a provider integration or production schema change. Continue the P0-A currency source/read-model inventory and legal/source verification before implementation.


## 2026-11-08 — hosting gate for FX ingestion

Current `app.manifest.json` provisions D1 only. The deploy path regenerates Wrangler config from platform metadata and ignores the root local-dev `wrangler.jsonc`; the isolated Worker test config has no scheduled trigger. No production Cron Trigger capability is present in the reviewed repository contract. Do not add a cron declaration and infer that it is deployed. Any schedule requires separately approved platform provisioning. FX ingestion remains design-only.


### Currency tuple terminology and product-edit boundary clarification — 2026-11-09

Use the canonical tuple names `currency_minor_digits` and `currency_definition_release_id` throughout this execution order. Any earlier `currency_definition_version` wording is superseded as a field-name proposal; it must not become a second persisted column.

The product row stores the merchant's current listing tuple and can be changed prospectively by an authorized product edit. The order captures the exact tuple under the stock/price compare-and-swap and is the immutable historical snapshot. Existing orders and descendants never follow later product edits. A legacy product with unknown provenance cannot create a new precision-dependent order until a reviewed prospective edit/revalidation supplies a verified tuple. This preserves the owner-approved prospective-only product edit decision and avoids an incompatible product immutability trigger.


## 2026-11-09 — ordered security gate: Referral Tree first-terminal transitions

**Dependency position:** Phase 2 schema/trigger integrity and Phase 4 commission-ledger safety. This is a documented security correction within the existing partial-reversal workstream; it does not reprioritize or bypass the active P0-A currency-provenance inventory.

Static review of migrations 0064, 0066, 0079, 0080 and 0156 found that Referral Tree rewards are blocked from direct terminal insertion, and claimed sources retain the exact 0079 full-claim reversal requirement, but the reviewed migration set does not add a general guard against the first `held → cancelled/reversed` update when no TAHAWY claim exists. Transaction Referral and component accruals do have explicit first-terminal-transition update guards in 0156. Treat the Referral Tree path as a fail-closed security gap until the complete migrated schema proves otherwise.

**Ordered work, after the active P0-A evidence closure and before any production partial-reversal writer:**

1. Enumerate every trigger attached to `referral_tree_rewards` from a database created by applying the complete ordered migration set; do not rely on a partial migration-name inventory.
2. Add focused SQLite regressions for both unclaimed transitions (`held → cancelled`, `held → reversed`) and assert rejection plus unchanged source row.
3. Add claimed-source controls proving migration 0079 still requires one exact full reversal, rejects mismatched claim/reversal context, and does not silently accept a partial row as the legacy full reversal.
4. Retain terminal immutability and historical-row compatibility tests; do not rewrite existing terminal history.
5. Only after test evidence, specify the owner-approved source-family authorization/compensation policy and propose a forward-only trigger/writer design. Keep requester, approver, executor and auditor distinct; no role is inferred from the ordinary settlement or beneficiary-claim path.
6. Require exact source/child-evidence conservation, immutable currency precision/release provenance, append-only compensation, idempotent replay, atomic Worker/D1 batch, exact first-primary readback and hosted D1 concurrency before production consideration.

**Acceptance gate:** the focused SQLite tests and full exact-head CI pass; complete trigger inventory is attached; existing 0072/0079/0080/0156/0157 behavior remains intact. This gate does not authorize payout, reserve release, money movement, production deployment or merge.

**Evidence status at entry:** static migration review only. No runtime SQL reproduction or test execution is claimed. The finding and test specification are recorded in `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`; no production migration or writer has been added.


### Evidence refresh — Referral Tree terminal-transition gate (2026-11-09)

The complete migration-tail inventory now covers all 99 SQL migrations from 0064 through 0157. Since 0064 creates `referral_tree_rewards`, no earlier migration can define a trigger on that table. The later migration tail contains the 0066 payout-state gate, 0079 claim-scoped exact TAHAWY compensation gate, 0080 terminal immutability, and 0156 terminal-insert gate; it contains no general first-transition update gate for unclaimed Referral Tree rows.

A minimal isolated SQLite reproduction of the reviewed trigger definitions accepted an unclaimed `held → cancelled` transition, rejected a claimed `held → reversed` transition without its claim reversal, and rejected reopening the cancelled row. This proves the reviewed trigger interaction in isolation, **not** the full migration-bootstrap result. The production-shaped regression still must use the existing `createMigratedDatabase()` harness in `tests/commission-reserve-terminal-states.test.ts`, then enumerate `sqlite_master` triggers for `referral_tree_rewards` after every migration has run.

Do not implement a blanket terminal-transition trigger until the source-family cancellation/reversal authorization and future reviewed-compensation path are specified. No production migration, writer, or test-suite result is claimed by this evidence refresh. The detailed scan and reproduction boundary are recorded in `docs/PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`.


### Exact-head CI evidence refresh — Referral Tree gate (2026-11-09)

CircleCI `ci/circleci: verify` reports **success** for exact PR #72 head `45bb6e2cb534ad2784578cde3d87927da8d09884` (status timestamp `2026-11-09T02:03:34Z`). This validates the configured CI run for that SHA only. The complete-migration SQLite regression and live `sqlite_master` trigger inventory for Referral Tree are still outstanding; do not mark that gate complete. PR #72 remains Draft/open/unmerged.


## Owner-approved reversal authorization policy — 2026-11-09

The owner approved a separated financial-control model. The canonical details are in `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md`.

- Merchant/transaction participant may submit a reasoned request with evidence for a transaction they are legitimately associated with; they cannot approve or execute it.
- Project owner or explicitly delegated financial approver decides approve/reject against the exact request payload.
- Accounting agent executes only an approved, validated instruction through the authorized writer.
- Independent audit agent checks source lineage, authorization, arithmetic, idempotency, conservation, and exact readback; it cannot mutate the ledger.
- Original financial facts remain immutable. Reversal is append-only compensating evidence; duplicate execution is blocked; partial amount is bounded by verified net reversible capacity.
- If a beneficiary has already been paid, no silent clawback or fabricated negative wallet balance is allowed. Recovery requires a separately approved and legally reviewed receivable/debt or settlement process.
- High-risk second approval is possible only after an owner-controlled threshold and policy version are defined; no threshold is inferred here.

**Dependency placement:** Phase 4 (commission facts, reserves, and ledgers), with mandatory Phase 2 schema/trigger integrity and Phase 8 legal/security review dependencies. This decision closes the human role-allocation question, but it does not authorize a production reversal writer or relax any source-family gate.

**Acceptance sequence:** policy/version snapshot; reason/evidence taxonomy; server-derived actor and capability; source-family-specific append-only compensation evidence; exact-key replay and changed-payload conflict; post-commit lost-ack recovery; rollback and direct-SQL bypass protection; full migration-chain/trigger inventory; exact-head CI and independent review; hosted Worker/D1 evidence. No payout, reserve release, money movement, merge, or deployment is authorized.



## 2026-11-09 — P0-A source-time currency precision audit

Read-only inspection on code head `0d251b3e8bf7fecbc57183177cf539b909ce2259` confirms that `createProduct` is EGP/2 hard-coded; `placeOrder` snapshots currency and amounts but no precision/release tuple; fulfillment, commission allocations, component accruals, Association rewards, reserves and Budget Surplus inherit currency without that tuple; TAHAWY aggregation records digits from runtime Intl but no registry release; reporting FX conversion persists digits but no source/target registry release IDs. Migration 0050 validates currency-code shape only. The existing order snapshot guards therefore cannot protect precision provenance that is not stored.

**P0-A remains IN PROGRESS and blocks reversal implementation.** Next work is exhaustive writer/read-model tracing and a coordinated registry + product/order/descendant/FX/TAHAWY schema contract. Do not make an isolated writer patch or infer a historical release. Preserve legacy unknown-provenance rows as readable but fail-closed for precision-dependent operations. No test execution or runtime/schema/financial mutation is claimed.


### P0-A read-model dependency — 2026-11-09

The storefront and merchant dashboard currently divide minor amounts by 100 and cap display at two digits; the developer ledger derives digits from current runtime Intl. Neither path is pinned to the historical source release. Include storefront, dashboard, owner ledger and reports in the coordinated precision propagation contract; no isolated formatter patch is safe before persisted source tuples exist.


### P0-A reversal-validator contract alignment — 2026-11-09

The pure partial-reversal validator now calls its provenance-context field `currencyDefinitionReleaseId`, aligned with the canonical persisted design vocabulary `currency_definition_release_id`. This is a vocabulary-only input field: it remains caller-supplied equality context and is not production provenance evidence or registry validation. Do not create parallel version/release columns.


### P0-A API, test, and implementation-gate reconciliation — 2026-11-09

The shared product/order API types and read queries currently expose amounts and currency without precision/release fields. TAHAWY aggregation status groups by currency and digits but not release. TAHAWY claim and reporting conversion writers resolve digits from current runtime Intl metadata; FX conversion persistence stores digits and conversion-rule version but no source/target registry release identity. Existing tests cover 0/2/3-digit examples, conversion idempotency and synthetic reversal provenance, but do not prove immutable registry release pinning. The partial-reversal SQLite prototype uses `currency_definition_version`, not the canonical `currency_definition_release_id`.

The currency inventory now defines P0-A1 through P0-A8 gates: registry source/release; product tuple/edit; order snapshot/replay; descendant inheritance; FX release identity; TAHAWY source/grouping; API/read-model formatting; reversal vocabulary alignment. Do not start schema/writer changes before P0-A1 establishes a reviewed authoritative registry and release artifact. This remains documentation-only; no tests were executed and no currency or financial records were changed.


### P0-A1 no-cost currency source shortlist — 2026-11-09

Read-only research found SIX's official ISO 4217 Maintenance Agency page says current/historical currency lists, including minor units, are published online free of charge. Recommend List One for current currency + ISO minor unit and List Three for historical identities, subject to review of the actual list artifact and terms before ingestion. CLDR 49 is a free/open Unicode-licensed data source for locale display, but its specification allows fraction digits to differ from ISO minor units; do not use CLDR/Intl as the financial source of truth. Keep accounting precision distinct from cash rounding and display formatting.

Sources: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html ; https://www.iso.org/iso-4217-currency-codes.html ; https://www.unicode.org/reports/tr35/dev/tr35-numbers.html ; https://github.com/unicode-org/cldr/blob/main/LICENSE

No dataset was downloaded or imported, no registry release ID was created, and no ingestion schedule/API was configured. Automated ingestion, mirroring, and commercial republication remain subject to focused terms review. P0-A1 is still open.


### P0-A exact commerce/owner read-model closure evidence — 2026-11-09

A further branch-head source trace confirms the precision gap extends through the product/order API DTOs, stock compare-and-swap, order idempotent replay, Referral Tree/Transaction Referral reward and reclassification writers, owner Budget Surplus ledger query and formatter, FX conversion writer/replay, and TAHAWY context grouping. Storefront and merchant dashboard formatters use `/100` with two fractional digits; the owner ledger derives current runtime Intl digits. P0-A implementation must make the persisted source tuple available to every read model and make all monetary formatters consume it. TAHAWY remains a separate exact-integer domain.

Acceptance includes stale tuple CAS rejection without stock/order/event mutation; replay equality including the tuple; exact descendant inheritance; FX source/target release-bound replay; TAHAWY release-aware grouping; owner/public/merchant historical formatting; and explicit unknown legacy precision. Static inspection only; no code/test/schema change.


### P0-A schema lineage design refinement — 2026-11-09

A targeted SQL trace maps the tuple propagation path: products → orders → commission_allocations → Association/Referral/Transaction Referral/component accrual/Surplus descendants; reserves inherit denomination through allocation; reserve reclassification links settlement/allocation/reserve; TAHAWY aggregation uses a polymorphic source entitlement; FX conversion uses source/target currency pairs. Existing triggers mostly prove currency-code equality and financial conservation, not source-time minor digits or release identity. Do not duplicate tuple columns on every child by default: use immutable FK ancestry where provable, but persist explicit source/target release IDs for polymorphic TAHAWY claims and FX pairs. Preserve migration 0098's narrow exception and all conservation/terminal-state guards. Static schema inspection only.


### P0-A gold FX precision-release dependency — 2026-11-09

Gold-reference snapshots already persist `minor_digits` and conversions link both exact price snapshots with currency/effective-time guards, but neither snapshot nor conversion pins the currency-definition release. Add source/target release provenance to the gold snapshot/conversion chain and align the pure helper payload before any production caller is introduced. Preserve same-currency identity and millisecond timestamp guards. Gold valuation remains reporting/FX evidence, not physical-gold settlement.


### Owner decision gate: superseded release and existing listing eligibility

A policy proposal was added to `CURRENCY-PRECISION-REGISTRY-PLAN.md`: existing verified listings remain orderable against their pinned prior release until an explicit owner-controlled suspension; new products/edits select the active release; legacy unknown-provenance listings remain fail-closed until prospective revalidation; historical orders/descendants retain their original tuple. This is a proposal only and does not activate currencies or authorize backfill. Owner confirmation is required before implementing release eligibility guards.


### Owner-approved P0-A release lifecycle policy — 2026-11-09

The owner approved the superseded-release policy recorded in `CURRENCY-PRECISION-REGISTRY-PLAN.md`: existing verified listings remain eligible against their pinned release after newer release activation; supersession is not a suspension; explicit owner-controlled suspension is required to stop new orders against that release; new products/prospective edits select the active release; unknown legacy provenance remains fail-closed; historical orders/descendants remain pinned. Implementation must carry the explicit suspension actor/reason/effective-time evidence and must not introduce a global active-release check that invalidates old listings.


### P0-A execution gate refinement — product and order writer

Exact `createProduct` source currently hardcodes EGP and exponent 2; no product edit handler is present. `placeOrder` CAS compares owner/price/currency/canonical identity/stock but not a precision-release tuple, and idempotent replay likewise lacks it. Next implementation unit is therefore not a currency UI: first design immutable release + release suspension evidence, then product tuple binding, then order tuple snapshot/CAS/replay under first-primary session, then descendants and read models. Keep release suspension separate from listing pause. Legacy unknown rows remain nullable/unknown and fail closed for new orders. No code or migrations authorized/executed.


### P0-A release governance schema design dependency — 2026-11-09

Before product/order tuple migration, specify immutable release and currency rows, purpose-scoped append-only governance events, active release pointer semantics, owner-only activation/suspension, and listing-pinned order eligibility. Keep `superseded` distinct from `suspended`; only effective suspension blocks new orders against a pinned release. All checks must be first-primary and part of the stock CAS/order batch. See `CURRENCY-PRECISION-REGISTRY-PLAN.md`. No implementation or activation yet.


### P0-A descendant lineage refinement — FX, gold and TAHAWY

After the product/order tuple, extend release lineage to exchange-rate snapshots and currency conversions (both legs), gold price snapshots/conversions (both quote legs), and TAHAWY aggregation FX evidence. The current FX writer uses runtime `Intl` digits; current conversion and gold rows persist no registry release IDs. Include both release IDs in idempotency, readback and grouping. Preserve settlement fail-closed migration 0052. No production conversion writer or settlement change until full tests.


### Authorization-policy reconciliation — 2026-11-09

The owner-approved role separation is now in force as a design contract (see `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md`): an associated merchant/participant may request and substantiate; the owner/delegated financial approver decides; accounting executes; independent audit reviews. Therefore the earlier step 5 above must not be read as waiting for approval of those generic roles.

The remaining Referral Tree design work is narrower and source-specific: define which exact source owner/participant may request a given unclaimed reward cancellation versus reversal; accepted reason/evidence categories; source eligibility and settlement timing conditions; whether the two terminal outcomes have distinct financial consequences; and how an approved decision is represented as immutable authorization evidence. The generic role separation does not itself answer those source predicates or permit a direct status update.

**Updated sequence:** after P0-A evidence closure, complete full-chain trigger enumeration and regression tests; then bind the approved generic roles to the Referral Tree-specific requester/source relationship, reason/evidence and terminal-outcome contract. Only then design a forward-only database gate. Keep 0079 exact claim compensation and 0080 terminal immutability unchanged.

### Referral reserve compensation — unified conservation and destination gate — 2026-11-09

The reserve candidate now has a formal design boundary. A single gross reserve must conserve committed and pending reclassification, committed and pending compensation, and uncommitted capacity in one denomination/source identity. The 0123 pending amount is a subset of consumed reclassification, not an extra debit; the current 0123 projection is specific to reclassification-only settlement and cannot be extended by adding an isolated compensation ledger.

Preserve the 0122 all-or-nothing settlement contract: exact component totals, full gross reserve reclassification, exact destination rows and complete readback. A compensation operation must not race a preparing settlement. After settlement commit, the reserve is fully reclassified and any correction belongs to the exact reward/surplus source family, not the reserve.

**Blocking owner decision:** determine the approved financial destination and allocation reconciliation for a reduction of a held reserve (buyer commission refund, separate owner-controlled liability/exception, or another explicit destination). Also define source-specific requester eligibility, reason/evidence predicates and the consequences of `cancelled` versus `reversed`. The generic authorization policy does not decide these financial semantics.

Until that decision is recorded, no reserve compensation schema/writer, 0122 commit-guard relaxation, 0029 status change, or money movement is permitted. See `COMMISSION-RESERVE-PARTIAL-REVERSAL-BOUNDARY-AUDIT.md` and `PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static design review only; no tests or financial state changed.


### Referral Tree claim compensation — exact-full legacy bridge — 2026-11-09

The legacy TAHAWY aggregation book (0072) permits one immutable reversal that must exactly match the full original claim. Migration 0079 requires that compensation before a claimed Referral Tree reward enters `cancelled` or `reversed`; 0080 preserves terminal immutability. This is not a partial claim protocol. A partial reduction of a reward with a full TAHAWY claim cannot use the existing reversal row without over-compensating the claim. Keep claimed-source partial correction blocked until a separately versioned proportional claim-compensation contract exists.

Migration 0156 blocks terminal reward inserts but does not block first terminal updates on existing unclaimed Referral Tree rewards. This is a known database guard gap, not permission to transition. Before a narrow guard is designed, define source-specific requester eligibility, reason/evidence, distinct `cancelled`/`reversed` consequences, and reserve/destination accounting. The current claim writer also lacks source-time currency release provenance, full-payload replay comparison and first-primary source/write/readback continuity; resolve P0-A lineage first.

No blanket trigger, claim schema weakening, or production reversal writer is authorized. See `PARTIAL-REVERSAL-SOURCE-FAMILY-PERSISTENCE-GAPS.md`. Static review only.


### Association compensation — paired denomination pools — 2026-11-09

Association's minor-unit pool (`association_pool_rewards` + Association reserve rows) and TAHAWY pool (`association_reward_tahawy` + Association TAHAWY surplus) are distinct conserved projections anchored to the same immutable allocation. 0032/0057 protect the minor-unit pool; 0159 protects the TAHAWY reward-plus-surplus pool using exact decimal-string arithmetic. A compensation protocol must pair both projections and reconcile any TAHAWY claim, exact claim reversal, reserves, both surplus ledgers and verified product/membership evidence atomically.

Preserve 0038/0079/0157/0158/0159. The current TAHAWY claim reversal is exact-full only; do not use it for a partial reward correction. Association remains excluded from the generic partial-reversal writer until paired arithmetic, source-specific authorization, immutable evidence, replay and exact readback are designed. No implementation authorized.


### Transaction Referral compensation — aggregate monetary unit, complete route evidence — 2026-11-09

The compensation target is one aggregate `transaction_referral_rewards` row per allocation/beneficiary. The immutable route-participant children are explanatory source/receiver evidence, not monetary liabilities. Bind the full child set, settlement/allocation/order, order snapshot, chain/hops, fulfillment evidence, attribution snapshot, reserve reclassification and denomination release. Keep the terminal executing merchant excluded from the horizontal beneficiary cohort. Preserve 0150/0155/0156 and do not mutate role rows independently.

Existing SQLite settlement tests cover full settlement recovery but not reversal. Transaction Referral remains excluded from generic partial reversal until source-specific requester/evidence and financial destination are approved and a multi-row atomic compensation protocol proves exact replay, rollback, concurrency and readback. No implementation authorized.


### Owner-approved referral reserve reduction destination — 2026-11-09

A valid reduction of a held referral reserve must be recorded in a separate owner-controlled referral settlement/exception liability ledger. It is segregated, not spendable, and is not project revenue/profit, Budget Surplus or a referral reward. Any later disposition requires separate authorization and independent audit. A buyer refund is allowed only through a distinct path when evidence establishes that the buyer is owed it; it is not the default destination.

This closes the financial destination choice, not the implementation gate. Preserve 0029/0122/0123 and the exact-full-settlement contract. Do not add schema/writer, change reserve status, move money, pay out, or refund automatically. Serialize against preparing settlement; after commit, correct the exact reward/surplus destination. Source-specific requester eligibility, reason/evidence and cancelled-vs-reversed effects remain to be defined before implementation.


### Owner-approved Association zero-minor / positive-TAHAWY policy — 2026-11-09

The owner approved retaining a positive Association TAHAWY entitlement when the corresponding live-currency share rounds to zero minor units, provided the entitlement has a separate auditable pairing/claim identity. Never fabricate a zero-valued live-currency reward row, discard or redirect the TAHAWY entitlement, or cross-net the two denomination pools. The forward-only design must prove separate exact conservation, immutable allocation/order/product/beneficiary/eligibility/policy/denomination lineage, claim resolution without a positive minor-unit reward, zero-row conditional-insert detection, and complete final readback for both projections. Remainders remain denomination-specific. This is a business-policy decision, not schema or writer authorization.

**Next ordered work:** (1) design the minimal pairing identity and its constraints; (2) design atomic fulfillment writes/readback for both pools; (3) design claim lookup/replay using that identity; (4) test small pools, eligibility races, duplicate requests, rollback, and incomplete projection failures on populated migration-tail fixtures; (5) only then seek implementation approval for forward-only migrations/writers. Preserve existing Association guards and keep Association excluded from generic partial reversal until paired compensation is designed. No implementation is authorized by this policy decision.


### Association pairing model — design candidate and acceptance sequence — 2026-11-09

A minimal candidate is an append-only, non-monetary pairing/evidence row per positive TAHAWY beneficiary entitlement. It binds exact allocation/order/beneficiary/matched-product/canonical-identity/policy evidence, a required positive TAHAWY reward FK, and an optional positive minor-unit reward FK. The optional FK is NULL only when the deterministic minor-unit share is exactly zero, with an explicit `minor_share_rounded_to_zero` evidence state. This is not a zero-valued minor reward or a third ledger. Claim resolution should use the exact TAHAWY entitlement plus pairing row, not require a positive minor reward row. No payable amount is stored in the pairing row.

Acceptance must prove one frozen eligible cohort for both denominations; positive-only reward rows; exact independent minor and arbitrary-precision TAHAWY conservation; one pairing for every positive TAHAWY entitlement; no orphan/dangling/duplicate identities; exact conditional-write affected-row checks and final readback; eligibility-race rollback; exact idempotent replay; and full batch rollback. Source-time currency release provenance under P0-A remains mandatory before claims can be enabled. This design is a candidate only; no schema or writer is approved.


### Association pairing constraints and atomicity — refined design — 2026-11-09

Refined candidate: immutable pair table with a required UNIQUE FK to one positive `association_reward_tahawy` row, an optional UNIQUE FK to one positive `association_pool_rewards` row, and UNIQUE(allocation, beneficiary). The pair repeats allocation/order/beneficiary/product/canonical identity/rule/policy/eligibility provenance and carries exactly one state: positive minor row paired, or minor share deterministically rounded to zero. Insert guards must prove exact identity match; pair is append-only and contains no monetary amount or payout status.

Atomic fulfillment sequence: positive minor rows; positive TAHAWY rows; pair rows; denomination-specific remainder/held destinations; final exact guard. Conditional insert affected-row counts must be reconciled against the frozen cohort; any eligibility race or missing pair fails the whole batch. Final guard requires exact TAHAWY reward count, one pair per positive TAHAWY reward, no orphan/dangling pair, optional minor semantics, and arbitrary-precision equality of TAHAWY rewards + remainder/approved held destination to allocation share. Existing 0159 is only an upper cap. Minor-currency conservation remains separate.

Claim candidate: exact held TAHAWY reward ID + exactly one pair; optional minor source only when present; record source_amount_minor='0' for explicitly verified rounded-to-zero cases. Preserve 0152 exact-held-beneficiary guard. Full payload replay comparison and source-time currency-definition release provenance are required before enabling claims. These constraints remain design-only and do not authorize schema/writer changes.


### Association exact cohort snapshot — additional P0 design gate — 2026-11-09

A count/hash alone is insufficient to prove the denominator and exact beneficiary set. Design an immutable allocation-scoped cohort header plus append-only member evidence (or prove an equivalent DB-enforced exact-set mechanism). Both currency projections must derive from the same frozen cohort. Final validation compares exact member IDs and ensures all positive rewards and TAHAWY pairings map one-to-one to cohort members. Any eligibility race before commit aborts the whole batch; never shrink the cohort silently. Zero-floor members remain cohort evidence, not zero-value rewards. No schema/writer authorization.


### Association physical-schema review — 2026-11-09

The current Association monetary projections are independent tables with independent uniqueness keys: minor reward `UNIQUE(order_id,merchant_id)` and TAHAWY reward `UNIQUE(allocation_id,merchant_id)`. There is no persisted one-to-one FK relation between them. Keep the proposed pairing as a separate append-only non-monetary relation: one mandatory unique FK to the exact positive TAHAWY reward and one optional unique FK to the exact positive minor reward, nullable only for an explicitly proven zero-minor floor. Bind both to one immutable allocation-scoped cohort header/member set. The cohort must retain members whose floor share is zero in either denomination.

Preserve the independent conservation equations: minor rewards + Association reserve + minor Budget Surplus = minor allocation pool; TAHAWY rewards + TAHAWY held remainder/approved Association TAHAWY surplus = TAHAWY allocation pool. Migration 0159 enforces only an upper bound on the latter, not exact equality or cohort completeness. The existing claim book can represent a zero minor snapshot, and 0152 validates exact held TAHAWY source/beneficiary, but the current claim SELECT's INNER JOIN still prevents the approved zero-minor case. No schema/writer/claim implementation is approved.

**Next ordered static work:** review the existing Association historical migration fixture and test harness to determine the smallest safe populated-history fixture extension, including legacy diverged rows and new pair/cohort tables, before proposing any migration. Keep Association outside generic partial reversal until paired compensation is independently designed and authorized.


### Association migration-fixture preparation — 2026-11-09

The existing populated Association case in `tests/migration-historical-backfill.test.ts` is a useful legacy compatibility baseline: it seeds one minor reward, one TAHAWY reward and one claim before applying the remaining migration tail, then verifies immutable historical facts and 0157's paired-reversal block. Keep that baseline intact. It does not cover the proposed cohort/pair tables or the approved zero-minor case. After the schema is separately approved, add new post-migration cohort/pair fixtures for positive-TAHAWY/zero-minor, positive-minor/zero-TAHAWY, all-zero TAHAWY floor, exact membership/conservation, mismatch rejection, race rollback and legacy divergence preservation. Do not manufacture pairing/cohort rows for legacy data lacking evidence. No test or schema changes authorized.


### Association fulfillment writer gate — 2026-11-09

Before any pairing schema or claim change, close the current writer's exact-readback gap. The Association fulfillment path conditionally inserts TAHAWY rewards but derives expected counts from in-memory candidates; final fulfillment validation checks the minor pool and component accruals, not the exact persisted TAHAWY cohort, TAHAWY rewards/remainder/surplus equality, or pair completeness. The all-zero TAHAWY floor also lacks an explicit allocation-level held destination row in this branch. Design the cohort freeze, per-row sentinels, exact final ID-set reconciliation, independent arbitrary-precision TAHAWY conservation, and same-batch rollback first. This is a static finding, not a runtime failure reproduction. Do not implement until schema/writer authorization.


### Mandatory normal-path Association reconciliation — 2026-11-09

The batch-recovery helper performs its readback only after `db.batch()` rejects; a resolved batch returns immediately. The caller verifies allocation and order transition changes, but not individual Association reward writes, the TAHAWY remainder write, or the conditional fulfillment-guard marker. The recovery predicate itself checks minor Association conservation and component accruals, not the TAHAWY pool or exact beneficiary/pair set. Thus the future Association exact-reconciliation gate must run after every resolved batch as well as after ambiguous acknowledgement, using the same full predicate. It must assert exact persisted beneficiary/reward/pair IDs and both denomination equations before fulfillment success is reported. No implementation authorized.


### Association TAHAWY remainder destination must be explicit — 2026-11-09

The `commission_component_accruals` row is an immutable audit/accrual snapshot (migration 0068); its `held` status is not a separate allocation-level destination. Migration 0091 blocks payout transitions. Fulfillment creates a TAHAWY remainder surplus row only when at least one positive beneficiary floor reward is expected. Thus an empty cohort or a positive pool smaller than the cohort count can leave no beneficiary row and no remainder/held-destination row, despite the component snapshot recording the full amount. The future design must add an explicit held/remainder destination with approved accounting classification and exact independent TAHAWY conservation. The aggregate-cap triggers only prevent over-allocation; they do not require exact equality. No implementation authorized.


### Association acceptance-test scope gate — 2026-11-09

The current `association-tahawy-pool-guard` suite applies migrations in in-memory Bun SQLite and verifies selected row guards, the decimal upper cap, and a manually inserted floor/remainder example. It does not exercise the production fulfillment writer, conditional-insert affected counts, exact persisted cohort/reward/pair IDs, mandatory success-path readback, or all-zero/empty-cohort destination behavior. Treat it as schema-guard coverage only. Before enabling any Association writer change, add writer-level tests for all-zero floor, empty cohort, missing remainder, eligibility race, exact independent denomination totals, pair/cohort completeness, rollback, and ambiguous acknowledgement. No tests or runtime were changed in this review.


### Mandatory unified fulfillment postcondition before Association writer changes — 2026-11-09

Before modifying/enabling the Association fulfillment writer, define and test one exact final-state verifier shared by: (a) normal resolved-batch success, (b) retry of an already-fulfilled order, and (c) readback after ambiguous batch acknowledgement. The verifier must include exact frozen cohort identity, positive Association reward identities, TAHAWY reward-to-beneficiary pairing, separate minor-unit and TAHAWY conservation including an explicit held remainder, component accrual snapshots, route evidence and the required commission event. Check all conditional statement affected-row counts, including the final guard sentinel; a resolved batch alone is insufficient. Missing/extra/duplicate rows or an unmet condition must fail closed. This is an architecture/test gate only; no writer, schema, migration, payout, or ledger change is authorized by this note.


### Existing TAHAWY ledgers are not interchangeable with a held-liability destination — 2026-11-09

Schema review of migrations `0068`, `0072`, `0118`, and `0159` narrows the safe design boundary:

- `commission_component_accruals` is the immutable source snapshot keyed by allocation/component; `held` is a lifecycle status on that accrual, not a separate destination entry. Migration `0091` blocks settlement/payout transitions, so it is not a payout-ready reserve.
- `budget_surplus_tahawy_entries` is explicitly the owner Budget Surplus ledger. Its allowed reasons are `confirmed_unearned`, `fractional_settlement_remainder`, and `reviewed_correction`; inserting a still-unallocated liability there would misclassify it as surplus and violate the owner's separate-ledger policy.
- `tahawy_aggregation_book_entries` is an account-holder claim/reversal book, limited to Association and Referral Tree source entitlements. It is not an allocation-level held balance and cannot stand in for one.
- `commission_reserves` is denominated in live-currency minor units and cannot hold arbitrary-precision TAHAWY amounts.

Therefore the future all-zero-floor/empty-cohort solution requires a separately approved TAHAWY held/remainder liability projection, not repurposing any of these existing tables. The design must define owner-control and disposition authority, append-only correction semantics, source allocation/component identity, currency-definition release provenance, arbitrary-precision positive amount, idempotency, exact cohort association, and independent conservation. This is a design requirement only; no table name, schema, migration, or money movement is approved here.


### Association historical fixture review completed — 2026-11-09

The ordered static review of the populated Association history fixture is complete. Preserve the existing 0078 historical test unchanged; it covers one same-identity minor/TAHAWY reward pair with different denomination amounts and an existing claim, but does not establish complete one-to-one historical coverage. The additive legacy-divergence and fresh post-migration pair/cohort test design is recorded in `docs/ASSOCIATION-HISTORICAL-PAIRING-FIXTURE-PLAN.md`.

Next gate remains design/review only: finalize the exact immutable cohort and non-monetary pairing contracts, including treatment of legacy one-sided rows and the positive TAHAWY held/remainder liability destination. Do not backfill, create a migration, change claim lookup, or implement a writer until the schema and source-specific financial semantics are separately reviewed and approved. No schema/writer implementation is authorized by completion of this fixture review.


### Association cohort, pairing, and held-liability design proposal — 2026-11-09

Added `docs/ASSOCIATION-COHORT-PAIRING-HELD-LIABILITY-DESIGN.md` as a design-only proposal grounded in migrations 0005/0032/0039/0042/0068/0069/0072/0076/0078/0118/0152/0157/0159. It specifies an immutable allocation-scoped cohort including zero-floor members, non-monetary one-to-one pairing between positive TAHAWY rewards and optional positive minor-unit rewards (NULL only with an explicit zero-minor entitlement disposition), and a distinct positive TAHAWY held/review liability projection. It also defines exact destination conservation, atomic batch/readback requirements across normal success/replay/lost-ack recovery, and forward-only historical compatibility. The proposal explicitly lists unresolved owner/accounting, currency provenance, eligibility snapshot, and release-authority decisions. No migration, schema, writer, claim lookup, backfill, test, payout, release, deployment, or merge is authorized.


### Association zero-minor claim-path source trace — 2026-11-09

A read-only source trace confirms the current Association TAHAWY claim SELECT in `recordMyTahawyAggregationChoice` INNER JOINs `association_reward_tahawy` to `association_pool_rewards`. Both fulfillment projections skip zero-value reward inserts. Therefore an optional NULL minor-unit pair for a future zero-minor entitlement is not currently claimable through the application query, even though migration 0152's database guard checks the TAHAWY source independently. Keep this as a separate claim/read-model approval gate; do not change the INNER JOIN or claim behavior during the design stage. No source change authorized.


### Association design dependency on currency precision provenance — 2026-11-09

Read the existing currency precision contract and traced the current order/allocation schema. Confirmed that orders and commission allocations persist currency codes and minor-unit amounts but not a source-time minor-digit exponent or immutable currency-definition release ID; component accrual, Association TAHAWY reward, and TAHAWY surplus rows likewise do not establish that provenance. Runtime `Intl`/ICU precision lookup is not a historical source snapshot, and FX conversion digits are not a substitute for order provenance. Association cohort design now explicitly depends on the existing P0 currency precision workstream; it must not create a parallel registry or backfill legacy precision by assuming EGP/2. No registry, schema, writer, or financial record changed.


### Association zero-minor claim database gate — 2026-11-09

A follow-up migration review found the zero-minor claim constraint is enforced by both the application INNER JOIN and migration 0119: every Association TAHAWY claim must carry a non-NULL exact source minor amount proven through a matching `association_pool_rewards` row. Migration 0152's held-beneficiary check is additional, not a replacement. The cohort design now records that a NULL minor pair cannot be supported by an application-only change; a separately reviewed claim-book/source-amount contract is required. No claim, migration, or runtime behavior changed.


### Association zero-minor claim candidate clarified — 2026-11-09

The 0072 claim-book column permits canonical `source_amount_minor='0'`, while 0119 later requires a non-NULL value proven through a matching minor-unit reward. A design-only alternative is to retain the explicit string `'0'` and permit it only when immutable cohort/pair evidence proves the exact TAHAWY source and zero-minor entitlement; positive-minor claims continue to require the exact positive Association minor reward. Both the 0119 database guard and application INNER JOIN must be addressed together in a separately reviewed migration/read-model design. NULL is not accepted as a shortcut. No implementation is authorized.


### Association legacy one-sided preservation boundary — 2026-11-09

The migration-tail review distinguishes new-row guards from historical repair. Migration 0039 blocks new minor-unit terminal transitions; 0157 blocks new TAHAWY Association reversal transitions while preserving historical terminal facts; 0158 validates new inserts only; 0119 prevents new TAHAWY claims without a matching minor-unit reward. One-sided legacy rewards must remain unchanged and unpaired unless source-proven evidence and an owner/accounting-approved remediation contract exist. The next fixture work is separate minor-only and TAHAWY-only preservation cases, not synthetic counterpart creation or backfill.


### Association one-sided fixture seed-point proof — 2026-11-09

A read-only migration-by-migration review now establishes the exact historical fixture phases. Migrations 0039 and 0157 block terminal status transitions rather than requiring both projections at insert time. Migration 0158 independently validates each new minor-unit or TAHAWY Association row against its fulfilled order/allocation, active membership, beneficiary-owned active product, and verified canonical identity; it does not require an opposite-projection row. Migration 0159 changes the exact TAHAWY aggregate-cap triggers and adds no pair requirement. Thus one-sided legacy rows for a future migration appended after the current tail can be seeded after 0159 if each row independently satisfies the current context and cap guards.

The TAHAWY claim case has a separate temporal boundary: 0075 validates beneficiary ownership and exact TAHAWY source amount/currency; 0119 later requires every newly inserted Association TAHAWY claim to have a non-NULL exact minor amount backed by association_pool_rewards. The 0119 trigger is insert-time, so an already-existing claim seeded before 0119 can be preserved through the migration tail, but a TAHAWY-only row seeded after 0159 cannot receive a new claim. The fixture plan records separate seed phases for these cases. This is static migration evidence only; no test, claim path, migration, schema, writer, backfill, payout, or financial state changed.


### Association held-liability disposition controls — 2026-11-09

The design proposal now specifies the held-liability disposition lifecycle as an append-only, source-linked accounting event rather than a mutable status bucket. Future disposition events must be bounded by the exact outstanding liability using arbitrary-precision arithmetic, idempotent per liability/operation, database-guarded against concurrent over-disposition, and tied to authenticated actor, evidence, and separately authorized approval for owner-sensitive reclassification. Initiator/approver separation and all release authority remain unresolved owner/accounting decisions. Until that authority matrix and classification policy are approved, held liabilities remain held and non-claimable. This is a design/security requirement only; no release endpoint, table, migration, writer, or financial transition is authorized.


### Association held-liability authority alignment — 2026-11-09

Reconciled the Association held-liability proposal with the owner-approved `OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md`. The general request/approval/execution/independent-audit role separation is already approved and authoritative; it is not an open decision. Only Association-specific accounting classification and any permitted later disposition/release remain unresolved. The referral-reserve exception destination is source-family-specific and must not be generalized to Association TAHAWY. No implementation or financial transition is authorized.

## Owner priority direction — 2026-11-13: core product architecture takes precedence

The owner explicitly directed that the team must spend its main effort on SWENETR's foundational product/system architecture and must not spend a large share of time expanding the Parallel Development Engine (PDSE).

**Priority adjustment:**
1. Core SWENETR system architecture is now the active architecture workstream.
2. PDSE is a supporting verification/planning utility. Its feature expansion is paused; only maintenance strictly required to protect existing evidence or validate a core-architecture deliverable is allowed.
3. Do not create more PDSE layers, analyzers, schedulers, lineage maps, or review-task generators unless a concrete core-architecture dependency requires them.
4. Work from the product architecture outward: context boundaries → canonical entities/aggregates → identity/authority → order and route lifecycle → inventory and fulfillment → financial source-of-truth boundaries → agent operating model → integration gateway → read models and user journeys.
5. Every architecture artifact must distinguish owner-approved policy, source-confirmed implementation, proposed target design, and unresolved owner decision. A proposed design is not silently frozen or implemented.
6. Reconcile this work with the existing governance rule to preserve the approved vision and sequence implementation by dependency. No deployment, production writes, payouts, financial activation, or paid dependencies are authorized.

**Active deliverables and exit gates:**
- CORE-01: system context, planes and bounded-context catalog — baseline created in SWN-ARCH-CORE-001; needs owner review and source reconciliation.
- CORE-02: canonical entity/aggregate catalog, ownership and immutable identifiers — next.
- CORE-03: identity, business roles, delegated staff and authorization matrix.
- CORE-04: order, route, inventory reservation, fulfillment, cancellation and consent state machines.
- CORE-05: financial source-of-truth and separate ledger-family map, preserving all current money rules.
- CORE-06: AI agent roles, autonomy tiers, approval and independent assurance model.
- CORE-07: integration capability gateway and jurisdiction/legal gate.
- CORE-08: command/query/event contracts, modular-monolith module boundaries and database write ownership.
- CORE-09: role-specific user journeys and synchronized UI surface map.

The next deliverable must be CORE-02, not another PDSE enhancement.

### Core architecture work status — 2026-11-13

- CORE-01 system context, architecture planes and bounded-context baseline: **DRAFTED** in `docs/SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md` and structured model `schemas/swenetr-core-architecture-v1.json`.
- CORE-02 canonical entities/aggregates and ownership boundaries: **DRAFTED** in `docs/SWENETR-CORE-ENTITY-AGGREGATE-CATALOG-20261113.md` and `schemas/swenetr-core-entity-aggregate-catalog-v1.json`.
- CORE-04 order/route/inventory lifecycle baseline: **DRAFTED** in `docs/SWENETR-ORDER-ROUTE-INVENTORY-LIFECYCLE-ARCHITECTURE-20261113.md` and `schemas/swenetr-order-route-inventory-state-machines-v1.json`. Current order states and stockout route-record states are explicitly separated from proposed target route/reservation states.
- CORE-03 identity/business membership and scoped authorization matrix: **NEXT ACTIVE DELIVERABLE**. The current source role enum is not to be mistaken for the full target actor/business model.
- CORE-05 financial source-of-truth and ledger-family boundaries follows the identity and transaction contracts.
- All three drafted artifacts are architecture proposals, not frozen implementation contracts. No runtime or schema migration was made by these architecture commits.

### Core architecture status update — 2026-11-13 (continued)

- CORE-03 identity, business membership, delegated roles and scoped authorization: **DRAFTED** in `docs/SWENETR-IDENTITY-BUSINESS-MEMBERSHIP-AUTHORIZATION-ARCHITECTURE-20261113.md` and `schemas/swenetr-identity-authorization-model-v1.json`.
- CORE-04 order, route and inventory lifecycle: **DRAFTED** in `docs/SWENETR-ORDER-ROUTE-INVENTORY-LIFECYCLE-ARCHITECTURE-20261113.md` and `schemas/swenetr-order-route-inventory-state-machines-v1.json`.
- Next active deliverable: **CORE-05 financial source-of-truth and ledger-family architecture**, with source-specific ownership and explicit separation of allocation, reserve, ledger, TAHAWY, Association, Budget Surplus and settlement. Preserve the 2.5% policy and all existing currency/wallet restrictions; do not implement financial changes.

### Financial architecture status — 2026-11-13

- CORE-05 financial source-of-truth and ledger-family architecture: **DRAFTED** in `docs/SWENETR-FINANCIAL-SOURCE-OF-TRUTH-LEDGER-ARCHITECTURE-20261113.md` and `schemas/swenetr-financial-source-of-truth-v1.json`.
- The model preserves the 2.5% gross-sale commission and 50/20/20/10 split, separates registration and transaction referral, and keeps project share, Association, TAHAWY, Budget Surplus, reserves, ledgers, FX reporting and future settlement distinct.
- Source gaps are recorded without assigning unresolved workstream ownership or authorizing any financial change.
- Next active deliverable: **CORE-06 AI operating architecture** — orchestrator, specialist roles, delegated authority, autonomy tiers, approval, audit and emergency stop. Then CORE-07 integration gateway and CORE-08 internal command/query/event contracts.


## CORE-06 — AI operating architecture — 2026-11-13

**Status: DRAFTED; target design only.** Added:
- `docs/SWENETR-AI-OPERATING-ARCHITECTURE-20261113.md`
- `schemas/swenetr-ai-operating-architecture-v1.json`

The model defines the orchestrator boundary, specialist registry, typed task envelope, autonomy tiers A0–A4, independent approval, capability revocation, tenant/resource isolation, untrusted tool-output handling, audit, retries, timeout semantics, circuit breakers and emergency stop. It explicitly prohibits agent-controlled financial writes, payout, reserve release, permission self-escalation and owner impersonation.

**Evidence boundary:** this is not evidence of an existing production multi-agent runtime. The repository master plan describes the full-stack TanStack Start / Cloudflare Worker / D1 application, but no agent runtime is asserted by this design. A dedicated source inventory of model clients, queues, worker entrypoints, connector adapters and audit mechanisms remains a prerequisite to implementation.

**Acceptance gates:** source inventory; identity/principal contract alignment; task/capability contract; read-only orchestrator prototype; tenant-isolation/default-deny/approval-separation tests; prompt-injection and untrusted-output tests; audit/replay/idempotency/timeout/emergency-stop tests. A2 remains disabled until a bounded action and owner approval are explicit. A3/A4 remain disabled/prohibited.

**Next priority: CORE-07 — integration capability gateway**, including typed connector capabilities, provider/jurisdiction gates, credential isolation, manual fallback and per-tenant consent. CORE-08 internal command/query/event contracts follows, then synchronized role journeys and UI surfaces. CORE-06 does not authorize runtime changes, migrations, financial actions, paid providers, deployment or publication.


## CORE-07 — integration capability gateway — 2026-11-13

**Status: DRAFTED; target design only.** Added:
- `docs/SWENETR-INTEGRATION-CAPABILITY-GATEWAY-20261113.md`
- `schemas/swenetr-integration-capability-gateway-v1.json`

The gateway defines typed provider capabilities, owning context, tenant/resource scope, consent, data classification, jurisdiction/legal status, secret isolation, quotas, idempotency, webhook verification, lifecycle states, manual fallback and emergency suspension. Unknown or incomplete capabilities fail closed; no connector is enabled by this document.

The current application baseline references Cloudflare Worker bindings and D1, but that is not proof of any external provider integration. A source inventory of SDKs, environment bindings, webhook routes, secret references and outbound network usage is required before implementation.

**Next priority: CORE-08 — internal command/query/event contracts**, including ownership, authorization, idempotency, transaction boundaries, event delivery and read-model projections. After CORE-08, reconcile CORE-09 role journeys and synchronized UI surfaces. Payment/financial rails remain disabled pending separate legal, security, accounting and owner approval.


## CORE-08 — internal command/query/event contracts — 2026-11-13

**Status: DRAFTED; target contracts only.** Added:
- `docs/SWENETR-INTERNAL-COMMAND-QUERY-EVENT-CONTRACTS-20261113.md`
- `schemas/swenetr-internal-contracts-v1.json`

Defines distinct command, query and event semantics; canonical envelopes; single aggregate write ownership; scoped authorization; idempotency and concurrency guards; transaction boundaries; at-least-once event delivery with consumer deduplication; preferred transactional outbox; error taxonomy; and rebuildable read models. It explicitly does not claim exactly-once delivery or a currently implemented transactional outbox.

**Source evidence boundary:** project master-plan evidence records D1 tables for users, sessions, products, orders and order events; UUIDs and an event log exist, while full idempotency/backup review remains pending. Basic role checks and session controls are recorded as shipped. These plan entries are not fresh source-level proof of each handler or transaction guarantee. Current write paths, order_events ownership/semantics, D1 outbox feasibility and idempotency coverage must be inventoried before runtime refactoring.

**Next priority: CORE-09 — role-specific user journeys and synchronized UI surface map**, tracing each actor's goals through domain commands, queries, events, approval gates, integration dependencies, screen states and failure recovery. Then conduct a focused source-to-contract reconciliation before selecting the first implementation slice. No message broker, schema migration, financial writer, payout, external side effect, deployment or publication is authorized.


## CORE-09 — role journeys and synchronized UI surface map — 2026-11-13

**Status: DRAFTED; target journeys only.** Added:
- `docs/SWENETR-ROLE-JOURNEYS-UI-SURFACE-ARCHITECTURE-20261113.md`
- `schemas/swenetr-role-journeys-ui-map-v1.json`

Maps ten journeys (visitor/customer, order lifecycle, merchant offers, inventory/fulfillment, rerouting, supplier demand, business delegation, support, finance/audit and owner governance) to bounded contexts, UI surfaces, commands, queries, events and approval gates. Defines shared UI states, mobile/desktop and RTL/LTR constraints, and mandatory architecture-to-UI traceability.

The map is a target design. Existing routes/components/server handlers still require a route-by-route source reconciliation; no new role, permission, route or UI runtime was created.

### Core architecture baseline completion checkpoint

CORE-01 through CORE-09 now have draft architecture artifacts. This completes the **first target-architecture documentation pass**, not source validation or implementation. Next phase is a focused source-to-architecture reconciliation: enumerate current routes, server actions, D1 migrations, aggregate writes, authorization checks, event/idempotency behavior and existing UI surfaces; mark each journey implemented/partial/missing/unverified. Then choose one bounded non-financial vertical slice and implement domain contract plus UI together. Do not add more architecture engines or PDSE features absent a concrete dependency.


## CORE-10 — initial source-to-architecture reconciliation — 2026-11-13

**Status: PARTIAL; static source inspection only.** Added:
- `docs/SWENETR-CORE-SOURCE-RECONCILIATION-20261113.md`
- `schemas/swenetr-core-source-reconciliation-v1.json`

Directly inspected current-branch source for server commerce functions, D1 bindings, the initial commerce migration, route conventions, public storefront, login and merchant dashboard. Confirmed session-cookie lookup, customer/merchant/supplier role enum, server-side merchant checks, owner-only Budget Surplus read gate, UUID-idempotent order replay, guarded D1 order/stock/event batch, route snapshots, cancellation stock restoration and primary readback.

Important correction to the target design assumptions: order placement already has meaningful idempotency/readback and route-snapshot protections. Preserve them; do not replace them with a generic command framework. Conversely, the `order_events` table and writes do not establish a general transactional outbox or event bus. Delegated memberships, complete role journeys and production agent runtime remain unverified/target-only.

**Next execution order:** (P0) inventory all migrations and reconcile current D1 schema; (P0) trace order placement/cancel/fulfillment invariants and tests; (P0) trace financial writes through allocation/reserve/ledger/settlement; (P1) enumerate all routes and auth gates; (P1) reconcile event semantics and delegated identity; then select a bounded non-financial vertical slice. This is evidence work, not another PDSE expansion. No runtime or database changes authorized.


## P0 financial writer source trace — 2026-11-13

Added:
- `docs/SWENETR-FINANCIAL-WRITER-SOURCE-TRACE-20261113.md`
- `schemas/swenetr-financial-writer-source-trace-v1.json`

Static inspection traced the current merchant fulfillment handler through 250bp fee calculation, 50/20/20/10 split, exact TAHAWY accruals, Association eligibility/rechecks, held referral and Association reserves, Budget Surplus entries, allocation/fulfillment guard batch, primary readback recovery and the separate verified referral destination writer. The referral writer creates immutable held destinations and audit evidence; it is not a cash payout rail.

Critical finding: current fulfillment and financial allocation are coupled in one guarded D1 batch. Any future module extraction must preserve this atomicity/recovery and conservation behavior. The current referral share can remain held until registration and transaction attribution are independently verified. Historical 1% helper constants are deprecated compatibility only; migration 0171 admits new allocations only at 250bp and the 50/20/20/10 split.

Test files are present for the major paths, but this source trace did not execute them. Next: map every table written by the fulfillment and referral writers to all migration guards and exact test assertions, then choose a non-financial implementation slice. No financial code changed.


## First CORE-08 implementation slice — public catalog query — 2026-11-13

**Code committed; CI verification pending.**
- Added `src/lib/commerce/catalog-queries.ts` as a read-only public offer query module.
- Updated `listProducts` in `src/lib/api/commerce.functions.ts` to delegate to the query module without changing its selected fields, active/not-deleted filter, ordering or 60-row limit.
- Added `tests/catalog-queries.test.ts` for the projection, read-only SQL shape and empty-result behavior.

This is the first bounded source implementation of the CORE-08 query boundary. It does not alter order placement, inventory, commission, financial writers, database schema or public routes. The test is authored but is not marked passed until exact-HEAD CI reports success.


### Route inventory correction — 2026-11-13

Completed a direct inventory of all 13 route-directory entries. The key gap is now explicit: `/app` redirects to `/dashboard` and is not a unified commerce workspace; supplier, customer order-history, delegated-staff and support-case workspaces have no dedicated routes in the current route directory. The developer route contains protected Budget Surplus access but also module placeholders; it is not a complete owner control plane. See the expanded route matrix in `docs/SWENETR-CORE-SOURCE-RECONCILIATION-20261113.md`.

The first CORE-08 code slice is committed: public catalog query extracted into a read-only module and covered by an authored test. Its CI status remains pending; do not mark the test passed until exact-HEAD verification.


## Second CORE-08 implementation slice — merchant dashboard read model — 2026-11-13

**Code committed; CI verification pending.**
- Added `src/lib/commerce/merchant-dashboard-queries.ts` to own the merchant-scoped products/orders/stats read projection.
- Updated `getMerchantDashboard` to retain server-side merchant authentication before calling the read-model module.
- Preserved all three SQL projections and their merchant filters.
- Added `tests/merchant-dashboard-queries.test.ts` to verify all queries bind the authenticated merchant ID and reject an empty scope.

This extracts read ownership only. No write handler, business rule, database schema or financial operation changed. The tests are authored and await exact-HEAD CI.


## Third CORE-08 implementation slice — customer order history — 2026-11-13

**Code committed; CI verification pending.**
- Added `src/lib/commerce/customer-order-queries.ts`: read-only order history, always scoped by `orders.customer_user_id`, with a bounded 100-row newest-first projection.
- Added authenticated `getMyCustomerOrders` server function. It uses a primary-backed session and returns no order rows for missing/non-customer sessions.
- Added `src/routes/orders.tsx` as the customer workspace entry point, with loading/error/empty states and order status/value display.
- Customer login and existing-session redirects now route customers to `/orders`; merchant and supplier behavior remains unchanged.
- Added `tests/customer-order-queries.test.ts` for ownership binding, data minimization and empty identity rejection.

The query intentionally does not return customer phone or delivery address. It is read-only and does not add cancellation, refund, payment or status mutation controls. The test is authored, not yet reported as passed.


### Customer workspace navigation completion — 2026-11-13

The storefront now resolves the current account role through the existing `getAccount` server function and shows **My orders / طلباتي** for authenticated customers, linking to `/orders`. Visitors and non-customer accounts retain the customer registration entry point. This closes the direct navigation loop between sign-in, storefront and customer order history.


### CORE-10 update — customer workspace verified; supplier context remains undefined

Customer order history is now implemented as a read-only, authenticated slice with SQL ownership filtering and minimized personal-data projection. Customer sign-in, storefront navigation and `/orders` are connected. CircleCI `verify` succeeded on `4d7f0240bb420fb8feef0fda1790bf98cd444b79`.

Source inspection confirms a separate product gap: supplier currently exists only as an account role/registration option in the inspected commerce API. No supplier-specific API operations or workspace route were found. Next P0 discovery is to define the supplier bounded context from explicit business rules before creating supplier workflows; do not infer procurement, stock feeds or purchase-order behavior.


### Customer order activity timeline — implementation slice 2

Added a customer-only order activity detail route at `/orders/$orderId`.
- Timeline reads are scoped by both the authenticated customer ID and requested order ID.
- Only lifecycle event types `created`, `accepted`, `fulfilled`, and `cancelled` are returned.
- Internal guard events, commission/referral events and free-text event notes are excluded from the customer response.
- Added query tests for ownership binding, event allowlisting, omission of notes and missing-scope rejection.
- Registered both customer routes in the checked-in TanStack route tree.

This is read-only order visibility. It does not add cancellation, refund, payment, dispute or order-state mutation behavior.


### Supplier account landing surface — implemented, operations not enabled

Supplier registration and existing supplier sessions now route to authenticated `/supplier`. The page enforces the supplier role through the current server-derived session, redirects other roles, and clearly states that supplier offers, capacity management and supplier orders are not yet available. It intentionally does not expose merchant inventory or product-write APIs to suppliers. No supplier write API, verification workflow, schema migration or new capability grant was added.


### Account workspace routing consolidation — 2026-11-13

Added `src/lib/auth/workspace-routing.ts` as the single role-to-workspace mapping:
- merchant → `/dashboard`
- customer → `/orders`
- supplier → `/supplier`

Registration, existing-session login redirects, supplier route guards, and merchant-dashboard role guards now use this shared mapping. This also corrects the previous merchant-dashboard behavior that sent authenticated supplier accounts to the public home instead of their supplier workspace.

Added `tests/account-workspace-routing.test.ts` for all three role mappings and explicit non-aliasing of supplier/customer to the merchant dashboard. The test is committed but runtime execution is pending CI.


Supplier bounded-context review is captured in `docs/SWENETR-SUPPLIER-BOUNDED-CONTEXT-DECISION-BRIEF-20261113.md`. It records the merchant-only stockout recipient database trigger and distinguishes supply offers, assigned fulfillment, and direct supplier selling. No supplier write path or schema migration is authorized until the initial operating model and sale/fulfillment responsibilities are decided.


### Merchant read-model currency isolation — implemented in source; exact-head CI pending

Completed-sales dashboard totals are now grouped by the immutable order currency code and minor-unit precision. The UI renders separate buckets and does not convert or combine unlike currencies. Merchant inventory and order values use the same precision-aware formatter. Tests assert merchant scoping and distinct EGP/JPY buckets.

Next in the commerce foundation:
1. Audit all remaining amount-bearing read surfaces for implicit division by 100, default-two-digit formatting, or mixed-currency sums.
2. Consolidate the display formatter at all customer/merchant/public surfaces without changing historical order snapshots.
3. Separately review currency-definition release identity and immutable snapshot lineage before any financial-writer or migration proposal.


### Customer order timeline stale-state and role-routing fix — source committed; CI pending

- Reset timeline events, error, and loading state for each `orderId` navigation.
- Hide timeline entries until the current request completes without error, preventing a previous order's events from flashing or persisting after a failed navigation.
- Route every authenticated non-customer role through `workspacePathForRole`, including suppliers to `/supplier`.
- No server write path, order lifecycle mutation, financial state, schema or migration changed.

Next: verify this exact commit in CI, then continue the remaining amount-surface audit and customer/merchant order lifecycle read-model alignment.


### Owner Budget Surplus precision lineage — source correction committed; CI pending

The owner ledger no longer infers historical minor-unit precision from Intl currency defaults. Read rows and aggregate buckets now inherit `currency_minor_digits` through the immutable allocation → order relationship; totals separate currency, bucket, and precision. Unknown precision remains explicitly unavailable through the shared strict formatter. No financial writer, ledger mutation, migration, or payout behavior changed. Currency-definition release identity is still open and must not be inferred from this correction.

Next: verify the exact head, then continue auditing remaining owner financial projections for missing source precision and release lineage before any write-path work.


Follow-up: the owner summary UI exposes the precision bucket explicitly and keys rows by currency + precision + component, avoiding collisions when historical rows for one currency carry different recorded precision. Source committed; exact-head CI status must be checked after this documentation batch.


### Stockout dashboard eligibility parity — source/test committed; CI pending

Align the merchant product dashboard's displayed fulfilled-sales count with the stockout candidate API: count by merchant and canonical product identity, not listing-specific product ID; return zero for products without canonical identity. This removes a UI false-negative while leaving server-side eligibility policy unchanged. Test asserts the canonical identity query. Next: exact-head CI verification, then audit the remaining stockout dashboard predicates against the candidate API so no eligibility control is enforced only in the browser.


### Stockout receiver eligibility — enforce three prior canonical sales on read and write

The candidate API and route-creation handler now both require the receiving merchant to have at least three fulfilled orders for the same canonical product identity. The write handler rechecks this server-side; browser filtering is not treated as authorization. A contract test asserts both paths. No policy change or financial mutation. Verify exact-head CI before marking tested; then reconcile all other stockout eligibility predicates between candidate/read and mutation paths.


### Public stockout route identity revalidation — source/test committed; CI pending

The public route-options projection now rechecks the receiving and origin listings against the canonical identity captured by the route, and confirms the origin owner. This prevents stale or mismatched route choices from appearing in the storefront; order placement remains independently guarded. A source-contract test covers the predicates. Read-only query change only; no migration or financial mutation. Next: exact-head CI, then continue checking the storefront route projection against the immutable order-placement route snapshot contract.


### Storefront route test precision — source/test committed; CI pending

The public route-options test now scopes its SQL contract assertions to the listPublicStockoutRouteOptions handler instead of searching the full API module. This prevents unrelated code from satisfying the assertions accidentally. Test-only hardening; no runtime behavior changed. Verify on exact HEAD.


### Public route projection now requires linked chain-hop evidence — source/test committed; CI pending

The public route-options query now requires the legacy route-to-hop link and exact sequential hop/chain identity, including source/receiver product and merchant, canonical product and manufacturing year. This aligns the storefront's selectable routes with the order-placement snapshot prerequisite and hides historical rows lacking link evidence instead of presenting unusable choices. Added source-contract assertions. Read-only; no migration or financial write. Verify exact HEAD.


### Public route prefix completeness — source/test committed; CI pending

The storefront route-options query now fails closed unless the selected hop and every preceding hop form a contiguous, parent-linked chain prefix within the 1–3 hop limit. This aligns route discovery with the stricter immutable order-snapshot validator and avoids presenting malformed paths. Added focused source-contract assertions. Read-only change; exact-head CI pending.


## 2026-11-13 — Architecture restart: baseline and validation gate

The core architecture sequence is reset to the product foundation, not PDSE expansion: (1) canonical system context and bounded-context ownership; (2) entities/aggregates and identity authority; (3) order, inventory and route lifecycle; (4) financial source-of-truth and retroactive policy reconciliation; (5) command/query/event boundaries; (6) AI and integration permission gates; (7) role journeys and UI traceability; (8) end-to-end implementation slices. The architecture JSON contracts now have a dedicated automated contract test. A green CI result is recorded only against the exact tested HEAD and the complete commands in `.circleci/config.yml`; it does not prove production database state or external legal readiness.

**Retroactive commission policy correction:** The approved 2.5% gross-sale policy applies retroactively to eligible historical transactions. Original historical order/allocation/ledger facts remain immutable. The current source contains a read-only population analyzer and strict new-allocation admission; it does not yet implement historical adjustment writers. The next financial gate is to finish the complete population/source-family map and funding/liability/eligibility decision model, then design idempotent append-only adjustment entries. No historical debit, credit, reserve release, buyer charge or payout is authorized by this architecture note.


### Bounded route-query extraction — source and tests committed; CI pending

The public stockout route projection now lives in src/lib/commerce/stockout-route-queries.ts. The server-function adapter delegates to the read model; it no longer owns the SQL. The projection remains read-only and preserves the route/chain identity, verified canonical product, live receiving stock and contiguous parent-linked prefix guards. Contract tests now assert the module boundary, and SQLite fixtures exercise a valid two-hop prefix, a missing parent and a missing first hop. No route writer, order writer, financial writer or migration changed. Exact-head CI must pass before this slice is marked tested.


### Repository integration baseline — 2026-11-13

The repository currently exposes 74 branches and 54 open pull requests, all drafts. The active work branch is docs/parallel-development-engine-20261110 and PR #74 is stacked on PR #72, which is stacked on PR #70 → #69 → #68 → #66 → #65 → #64 → #60. PR #67 is a sibling/parallel path from the #66 base. This stack explains why branch-level green checks cannot be treated as an integrated mainline acceptance. No branch was merged, closed or rebased in this work. The architecture delivery path remains on the selected branch until the owner approves a consolidation strategy.

PDSE is not the product architecture workstream. Keep its current CI safety checks only; do not expand PDSE feature scope while core commerce architecture, source ownership, order lifecycle, finance provenance and role journeys remain incomplete.


### Exact-head validation result — source/test checkpoint

CircleCI verify passed on commit 87814d76e1ca6d1752c16551c662a832eaa6962d. The configured job completed frozen-lockfile installation, UI and adaptation checks, ESLint, TypeScript typecheck, the smarter-test invocation, the complete Bun test suite, local D1 migration smoke test, PDSE read-only integrity checks, Cloudflare Worker build, server-transport check, HTTP/RPC security fault test and production build. This is a CI result for the exact checkpoint above, not a production deployment, production database inspection, legal review or payout acceptance.


### Stockout chain identity hardening — 2026-11-13

A follow-up review of the extracted public route read model found two gaps beyond sequence continuity: the chain's stored root snapshot was not compared with the first hop's source product/merchant, and each child hop's source product/merchant was not compared with its immediate parent's receiving product/merchant. The read model now rejects both mismatches. SQLite fixtures cover root-product mismatch and broken product/merchant handoffs in addition to the valid two-hop prefix, missing parent and missing first hop. These are read-only projection guards; no route/order/financial writer or migration changed. The new exact-head CI result is required before this follow-up is marked tested.


### Customer order read-model execution coverage — 2026-11-13

The customer order-history and timeline query tests previously relied primarily on a mocked D1 adapter and SQL-string assertions. Added SQLite-backed execution fixtures with two customers, one merchant, a shared product, private contact/address fields, customer-visible lifecycle events and an internal commission event. The tests now execute the actual query functions and assert customer ownership isolation, currency precision projection, exclusion of contact/address fields, exclusion of internal event types and notes, and cross-customer timeline isolation. This increases query-level behavioral evidence without changing runtime behavior or financial/order writers. Exact-head CI remains the acceptance gate.


### Order-placement route revalidation — 2026-11-13

A source-to-writer audit found that public route options were checked for full chain/root/handoff integrity, but the order-placement handler independently queried only the legacy route-to-hop link and chain ID. A caller submitting a route ID directly could therefore bypass the stricter public read-model checks. Added findValidStockoutRouteIntent to the stockout route query module and changed placeOrder to call it on the existing first-primary D1 session before any stock claim. The shared intent query revalidates route-to-hop identity, sequence bounds, contiguous prefix, parent product/merchant handoffs, chain root snapshot, canonical identity verification, receiver listing/stock, and route eligibility. SQLite tests cover a valid route intent and rejection of a broken chain; source-contract tests ensure the order handler delegates to the read-model query instead of duplicating a weaker SQL join. No financial writer or migration changed. Exact-head CI remains required before this change is marked tested.


### Merchant dashboard read-model execution coverage — 2026-11-13

Added a SQLite-backed integration fixture for the actual merchant dashboard query module. It executes the product, order, aggregate KPI and per-currency sales queries against two merchants and verifies that the requested merchant receives only owned products/orders, fulfilled-sale eligibility is counted by canonical product, verified identity/year projections are returned, pending counts are correct, and unlike currencies remain separate. This replaces reliance on SQL substring checks alone for the merchant read projection. No runtime behavior, order writer or financial ledger was changed. Exact-head CI is the acceptance gate.


### Merchant product write authorization consistency — 2026-11-13

The product creation and soft-delete handlers authenticated through the default database binding and then performed writes through a separately resolved binding. This could authorize against a stale session replica and did not provide the same primary-read consistency already used by order and restock writers. Both handlers now resolve one first-primary D1 session, authenticate the current merchant on that session, and perform all associated product/identity writes through the same session. Added source-contract tests to prevent regression. The product deletion remains a merchant-owned soft delete; no historical product/order facts are rewritten. Exact-head CI remains the acceptance gate.


### Account/session consistency hardening — 2026-11-13

Extended the primary-session rule from merchant product mutations to account lifecycle writes. Registration now performs duplicate-email/referral-code reads, rate-limit writes, account/session creation and referral-edge batch through one first-primary session. Login now reads credentials, updates rate limits and creates the authenticated session on first-primary. Logout revokes the session on first-primary. This closes stale-replica windows between account/session state and authorization decisions. Source-contract tests cover registration, login, logout and merchant product create/delete session selection. No credential format or account policy changed.


### Owner policy atomicity and privileged-session consistency — 2026-11-13

Extended first-primary session consistency to authenticated account reads, merchant dashboard reads, canonical identity review, owner Budget Surplus/policy operations, stockout candidate/referral reads, and notification reads/updates. Found and fixed a separate owner-policy atomicity gap: the policy batch inserted its append-only audit row before a conditional settings UPDATE, but had no sentinel if that UPDATE silently affected zero rows. The new final batch statement requires the exact settings version, actor, timestamp, and matching audit event; otherwise it deliberately violates the audit row's NOT NULL reason constraint, rolling back the whole batch. Added a SQLite transaction test that suppresses the settings UPDATE and proves both state and audit row roll back, plus an endpoint source-contract test. No commission policy, money movement, or project-share setting was changed.


### Primary-session regression coverage — 2026-11-13

Added source-contract regression tests covering owner Budget Surplus access, owner policy changes, canonical identity review, account self-read, merchant dashboard, stockout candidate/referral reads, and notification list/read mutations. These tests assert authorization and protected data access use the same first-primary session. Added a transactional SQLite regression proving a silently suppressed owner-policy UPDATE cannot leave an orphan append-only audit event: the sentinel aborts and rolls back both writes. This closes a concrete state/audit divergence path without changing the policy's meaning or enabling any financial action.


### Fulfillment audit cardinality — 2026-11-13

Tightened fulfillment success evidence: the completed-order replay and ambiguous-batch recovery now require exactly one `commission_allocated` event attributed to the authenticated merchant, rather than merely finding at least one matching event. The atomic fulfillment guard applies the same cardinality before commit. This rejects ambiguous or duplicated audit histories instead of treating them as a valid completed sale. Added source-contract regression coverage for all three boundaries. No allocation, payout, or commission calculation behavior changed.


### Order transition audit cardinality — 2026-11-13

Hardened acceptance and cancellation batch sentinels to require exactly one matching lifecycle event, owned by the acting merchant, before the state transition can commit. This closes a corruption/replay edge where a matching event ID could exist alongside duplicate lifecycle events and the transition guard would still pass. Added SQLite transactional coverage proving duplicate cancellation evidence aborts and rolls back both order state and stock restoration, plus source-contract tests for the acceptance and cancellation guards. Existing fulfillment success/recovery now also requires exactly one merchant-owned commission-allocation event. These changes do not alter commission amounts, settlement destinations, or business policy.


### Exact fulfillment event identity — 2026-11-13

Tightened the fulfillment batch sentinel once more: it now requires both the generated commission-allocation event ID and the acting merchant ID on the same event row, in addition to exactly one commission-allocation event by that merchant. This prevents a mismatched event ID plus a separate actor-owned event from satisfying the guard. Added a regression assertion for this exact join condition. No financial amounts or settlement rules changed.


The SQLite lifecycle regression fixtures were aligned with the production sentinels: acceptance, cancellation, and fulfillment failure cases now verify the exact event actor and cardinality, not merely the presence of an event ID. This keeps the transaction tests representative of the production commit gate.


### Order terminal-event cardinality — 2026-11-13

Hardened cancellation batch readback and its in-batch rollback sentinel: a cancellation is accepted only when the order is terminal `cancelled` and exactly one cancellation event exists for that order, owned by the acting merchant. Duplicate or foreign cancellation events now fail closed; the sentinel aborts the batch so a stock restoration cannot commit alongside ambiguous audit evidence. Acceptance and fulfillment use equivalent exact-event cardinality/actor checks. Added regression coverage for duplicate cancellation evidence and endpoint source contracts; cancellation readback helper tests cover missing, duplicate, foreign-actor, and non-terminal evidence. No stock, commission, or settlement policy was changed.


### Stockout candidate selection race guard — 2026-11-13

The merchant dashboard now versions each stockout-candidate lookup. When the origin product changes, a newer lookup supersedes any older in-flight request; stale responses are ignored, the receiver selector remains disabled while the current lookup is pending, and unmount invalidates outstanding responses. Blocked/ambiguous route-chain paths also clear the loading state. Added a source-contract regression test for request versioning, stale-response rejection, pending-state gating, and unmount invalidation. This is a UI consistency fix only; the server remains authoritative for candidate eligibility and route creation.


### Stockout route retry idempotency — 2026-11-13

The merchant stockout-referral form now retains one idempotency key per origin/receiver intent until the server confirms success. Transport errors and incomplete/negative outcomes no longer cause the next click to mint a new key for the same intended referral. The key remains stable if route history refresh changes the derived chain ID; after confirmed success it is cleared so a later legitimate attempt can receive a fresh key. Origin/receiver controls are disabled while the write is pending. Added source-contract regression coverage. This reduces duplicate route creation after ambiguous client/network outcomes without changing server-side route eligibility or reroute limits.


### Merchant inventory replenishment UI — 2026-11-13

Connected the existing durable replenishment command to the merchant inventory workspace. Each product now exposes a bounded integer quantity input and an explicit add-stock action. The UI calls the existing first-primary, append-only `product_inventory_restock_events` writer; it does not directly mutate product stock. It retains the same idempotency key for the same product/quantity after an ambiguous response and clears it only after confirmed success, allowing safe retries without duplicate stock additions. Successful responses distinguish a newly started restock epoch from an ordinary positive-stock addition. Added a source-contract test tying the UI to the authoritative endpoint and its durable event writer. The endpoint and migration's SQLite tests remain the source of inventory mutation guarantees.


The replenishment controls are disabled for paused listings as an additional UI guard; the database trigger and server endpoint remain authoritative and reject non-active products independently.

### Public storefront currency-precision contract — 2026-11-13

A source-to-UI review found that the public catalog query correctly selected the recorded `currency_minor_digits` value and the storefront price renderer consumed it, but the homepage's local `Product` type omitted the field. The product model now explicitly carries nullable/optional precision so legacy-unknown rows remain representable without inventing a default. Added a regression contract test tying the catalog projection, storefront type, formatter call and unknown-precision behavior together. This is a type/UI contract correction only; no pricing, order snapshot, conversion, or financial writer behavior changed. Exact-head CI is required before marking the change tested.


## Current lineage checkpoint — 2026-11-18

The active working branch for this checkpoint is `docs/core-architecture-boundary-map-20261114`, not the historical branch named in the original plan header. The exact inspected parent HEAD was `d9b74c198c482e54aefb33419f5e0af7864e5818`; the documentation checkpoint commit is `19671f94a55d436e637b5d1ee61b7598937713d6`. Its CircleCI `ci/circleci: verify` status was observed as **pending** at inspection. Recheck status on the latest branch HEAD before relying on it.

GitHub compare of `main` to the working branch reported `diverged`, 7,717 commits ahead and 60 behind, with merge base `b1e08979cee61f11e893c2d81a5cc980ea30956b`. This is a historical comparison snapshot, not permission to merge/rebase or a semantic reconciliation. The canonical branch remains unresolved.

**Next dependency-ordered work:**
1. Complete a semantic, path-level ownership matrix for the critical overlapping domains: commerce API; referral settlement planner/writer and tests; migration history; AI task/policy registry; CI/adaptation checks; route/UI contracts.
2. For each path, identify exact source and destination SHAs, invariant differences, dependencies, test coverage, migration implications, and a rollback note. Do not infer authority from file size or aggregate commit counts.
3. Resolve repository governance/source-of-truth conflicts and update the master plan, execution register and defect index consistently.
4. Only after the map is reviewed, create a disposable integration candidate and run exact-head regression/CI. No topology mutation on the working branches without owner approval.

P0 remains ahead of P1–P4 feature expansion: local Worker/D1 verification, migration integrity, authorization and concurrency/rollback evidence. Migration 0207 exists on the inspected architecture line but is not considered accepted until Bun tests, Wrangler local D1 clean/replay/upgrade tests and exact-head CI are evidenced. AI delegation V2 remains a non-dispatchable contract; immutable policy-release resolution and durable grant/mission admission remain open. No production D1, financial activation, merge, deployment or public publication is authorized by this checkpoint.


### P0 — referral reserve settlement vertical-path acceptance — 2026-11-18

The architecture writer and its full financial dependency chain have now been reviewed and mapped in `docs/REFERRAL-RESERVE-SETTLEMENT-WRITER-VERTICAL-REVIEW-20261118.md`. Preserve the writer, verified attribution resolver, immutable snapshot/planner, closed bulk SQL contract, D1 exact-readback helper, SQLite tests and migration trigger chain as one coupled integration unit. Do not transplant the writer file alone.

The settlement batch is atomic and commits only held reward/surplus destinations with exact reserve reclassification, route/path evidence and actor audit. A reserve remains in `reserved` state; no payout is enabled. Fulfillment and referral settlement are separate stages, and an unverified second stage must remain explicitly pending and retryable.

**Acceptance order:** (1) execute the newly isolated local D1 clean/replay harness and previous-checkpoint upgrade proof; isolation is now implemented in `scripts/test-d1-local.sh` using Wrangler `--persist-to`, and the static duplicate-prefix audit is recorded in `docs/MIGRATION-ORDER-AND-DUPLICATE-PREFIX-AUDIT-20261118.md`, with the 0118 collision traced to its 0119 repair; (2) close caller inventory for first-primary/server-authenticated merchant identity; (3) verify adversarial cross-allocation entitlement races, missing entitlement-trigger behavior and exact evidence cardinality; (4) run writer SQLite tests, full Bun suite, typecheck/build, Wrangler local D1 clean/replay/upgrade and exact-head CI. None of these execution gates is marked passed by the source review.

Main at exact HEAD `bd7f6a834b3f740dc40969461a0b5c6925824135` contains a writer test that imports a source path absent at that SHA. This branch difference is evidence for coupled semantic integration, not permission to copy files or merge branches. No migration, production D1, payout, merge, deployment or public publication is authorized.


### P0 — migration-order audit completed at source level — 2026-11-18

Current branch directory has 214 SQL migrations through 0207. Nine duplicate-prefix groups were inspected for DDL object-name collisions; 0118 has one intermediate duplicate trigger definition and 0119 explicitly replaces it with the intended scoped guards. Other reviewed pairs use distinct object names. The old 2026-11-13 filename catalog is historical and must not be used as the current manifest.

The SQLite fixture sorts full filenames. The local D1 harness delegates apply to Wrangler with `--local`, applies twice and checks the ledger, but does not explicitly isolate/reset local persistence. Therefore clean replay, upgrade from an evidence-backed prior checkpoint, and actual Wrangler ledger/order remain unverified. See `docs/MIGRATION-ORDER-AND-DUPLICATE-PREFIX-AUDIT-20261118.md`. No tests or migrations were executed.


### CI acceptance routing — 2026-11-18

CircleCI is the configured pipeline for the architecture branch and includes complete Bun tests and the local D1 migration smoke test, plus typecheck/lint/build/security checks. GitHub Actions branch filters omit this branch and ignore documentation-only pushes. The exact migration-audit commit `722ef8ac5c78d60cd21dc07d5e0d7bcff2819130` was still `pending` in CircleCI when inspected; no pass is claimed. Use the CircleCI result for the exact code/test candidate SHA as the acceptance evidence. See `docs/MIGRATION-ORDER-AND-DUPLICATE-PREFIX-AUDIT-20261118.md`.


### P0 — referral settlement caller boundary reviewed — 2026-11-18

The direct writer import and four invocation sites in `src/lib/api/commerce.functions.ts` were inspected. All are inside merchant server functions using a first-primary D1 session and server-derived `currentUser`; the ambiguous-ack recovery callback runs only after complete primary readback. No direct call was found in the inspected recovery helper, settlement batch helper or server entrypoint. Preserve first-primary and authenticated merchant identity as a required invariant for every future caller. This closes the source-inspection portion of caller review only; runtime tests remain pending. See the caller inventory in `docs/REFERRAL-RESERVE-SETTLEMENT-WRITER-VERTICAL-REVIEW-20261118.md`.


### P0 — existing horizontal-entitlement adversarial coverage confirmed — 2026-11-18

Do not treat cross-allocation cap/replanning or missing entitlement-materializer behavior as absent tests: `tests/referral-settlement-attribution-sqlite.test.ts` already covers competing allocation consumption and replan, the three-per-restock-epoch cap across allocations, fourth-entitlement rejection, and rollback when the AFTER INSERT entitlement writer is missing. These tests remain unexecuted. Review only the narrower question of true parallel writer races across two distinct allocations sharing one epoch; confirm D1 concurrency semantics before adding tests. Updated evidence is in `docs/REFERRAL-RESERVE-SETTLEMENT-WRITER-VERTICAL-REVIEW-20261118.md`.


### P0 — isolated local D1 harness implemented — 2026-11-18

`scripts/test-d1-local.sh` now allocates a fresh run-owned persistence directory and passes it to every Wrangler D1 local command via `--persist-to`; cleanup is scoped to that temporary directory. This removes reliance on pre-existing local D1 state for the first apply and retains the second apply as a replay/no-op check. Next gate is to execute the harness on exact HEAD and then add an upgrade simulation only from a real accepted migration checkpoint. No tests have yet been run for this change.


- Local D1 harness wrapper argument-order follow-up: `29aec7777536d6a11e01d00813c2622df855c969` places `--local --persist-to --config` before the remaining SQL command arguments while keeping all calls on the same fresh run-owned persistence directory. Source review only; CI execution remains required.


- Added fail-closed local D1 harness assertions (commit `4c419dff68238a428571c33b70e1c17117806408`) so the Wrangler command wrapper must carry the run-isolated persistence directory and validated test-only config, in addition to `--local` and no remote/preview flags. Source review only; exact-head CI remains required.


- Migration runner ordering is now cross-checked against the exact pinned Wrangler `4.151.1` implementation: numeric-prefix order with lexical tie-break. All current migration files have four zero-padded digits and the effective Wrangler order matches the SQLite fixture's lexical sort for all 214 names. No sort-algorithm mismatch remains; semantic dependency correctness and exact-head local D1 execution remain acceptance gates. See `docs/MIGRATION-ORDER-AND-DUPLICATE-PREFIX-AUDIT-20261118.md`.


- Synchronized the existing D1 smoke-contract test with the isolated harness in commit `7e59330a2350c654bc3ade87cae7498fb673adba`. It now checks temporary persistence, cleanup, centralized wrapper flags and fail-closed guards rather than the obsolete direct-call argument shape. Run the focused test and full CI at exact HEAD; no test pass is claimed.


- Added a dedicated migration ordering contract test in `tests/migration-order-contract.test.ts`: all migration names must use padded numeric prefixes, and SQLite lexical order must equal the pinned Wrangler numeric-prefix/lexical-tie comparator. This is a source-level guard only until executed in Bun/CircleCI.


- V2 delegation contract follow-up: child capability/resource consistency is now enforced in `validateAgentDelegationV2`; every capability retained by the child must match at least one resource type in the child's own narrowed resource scope. Regression test added. Source `9d5d7a6`, test `6fbce28`. Focused Bun test and exact-head CircleCI remain pending; no dispatch or persistence enabled.


- V2 child capability/resource scope is now checked bidirectionally: each child capability must match a child resource and each child resource must be covered by a child capability. Added denial coverage for both mismatch directions. Commits `9d5d7a6`, `9b5ee28`, `6fbce28`, `feafff9`. Run focused Bun tests and exact-head CircleCI before acceptance; no dispatch/persistence enabled.


- Main branch reconciliation: exact main HEAD `bd7f6a834b3f740dc40969461a0b5c6925824135` has a writer SQLite test importing a source file absent from the full main tree, while the package test glob includes that test. Treat as a high-priority static source/test mismatch to resolve in a future branch-integration plan; do not copy the architecture writer alone. No test execution or branch transfer performed. See semantic overlap inventory.


- V2 child capability/resource invariant now follows the active authorization semantics: each retained capability must accept every child-scoped resource type. This deliberately conservative all-pairs rule is guarded by tests for an unsupported child resource and an unsupported child capability. Source `63ddfec`, test `977e522`; run focused Bun tests and exact-head CI before acceptance.


- P0 database-boundary correction: replace the flawed execution-plan recursive dependency CTE via migration 0208. Verify direct SQLite insertion accepts a valid DAG and rejects a multi-node cycle; then run the focused Bun test, full migration replay and exact-head CI. No dispatcher or runtime execution is enabled. Audit: `docs/AI-EXECUTION-PLAN-SQL-DEPENDENCY-CYCLE-GUARD-AUDIT-20261118.md`.


- Keep execution-plan resource identity collision-safe across all validation layers. The TypeScript lookup now uses JSON tuple keys and has a regression for colon-containing IDs. Verify focused Bun test and SQLite persistence parity before acceptance. Source `32107bae`, test `37561412`.


## P0 — AI delegation V2 persistence boundary — 2026-11-18

Source-level review is recorded in `docs/AI-DELEGATION-PERSISTENCE-BOUNDARY-AUDIT-20261118.md`. V2 remains a pure admission validator and explicitly non-dispatchable. The reviewed contract models a raw nonce (included in the grant digest input) and a revocation reference that is not resolved by the validator; this is not evidence of current raw-nonce persistence. The task envelope's `parentTaskId` is not relational integrity, and the reviewed task factory/state ledger does not create a durable grant or parent-child relation. Complete the bounded migration 0185–0208 and call-site/test inventory before proposing a schema. Proposed invariants: same-tenant relational parent-child link, authenticated principal binding, digest-only unique nonce consumption, durable append-only revocation evidence, parent-version snapshot, and atomic idempotent grant + child + initial event. Do not invent a mission FK without a verified mission ledger. No schema/runtime/dispatch/financial implementation is authorized by this review. Bun/Wrangler tests were not run; CircleCI for `30187b923931be654b2c41dbf16af213e051036d` was pending.


### AI delegation V2 — migration inventory gate completed — 2026-11-18

The complete AI migration range 0185–0208 has been enumerated. It contains human approval consumption/evidence, task state/result ledgers, execution-plan guards and action manifests, but no delegation grant, delegation nonce-consumption, revocation ledger, or relational parent-task FK. Human approval consumption (0185/0188) is not delegation nonce consumption. The V2 pure test suite does not cover durable grant persistence/replay/revocation or atomic child creation. See `docs/AI-DELEGATION-PERSISTENCE-BOUNDARY-AUDIT-20261118.md`. Next ordered gate: inventory every V2/legacy delegation call site and verify the mission identity ledger/source before drafting the relational model. No migration, mission FK, runtime behavior or dispatcher change is authorized.

### P0 — reconcile existing mission/D3/D3c design artifacts before schema work — 2026-11-18

Do not treat AI delegation as a blank-page design. Existing D0/D3/D3c and mission data-model documents contain valuable prior constraints, but they conflict on the mission membership model (`ai_mission_steps` versus `ai_mission_task_memberships`) and need a canonical selection. Reconcile nonce representation with digest-only-at-rest, preserve D3c server-only capability and in-batch parent-version checks, and verify trigger-owned membership/event atomicity against task lifecycle guards. Then publish one canonical schema contract and conflict register. No migration number, DDL, runtime writer, dispatcher or execution enablement until that reconciliation is reviewed. Evidence: `docs/AI-DELEGATION-PERSISTENCE-BOUNDARY-AUDIT-20261118.md`.

### P0 — Canonical Mission DAG model selected; resolve nonce and policy-release gates — 2026-11-18

Use `docs/SWENETR-MISSION-DAG-CANONICAL-DESIGN-RECONCILIATION-20261118.md` as the single conflict register and canonical logical design. The five-table D3 model supersedes the earlier `ai_mission_steps` proposal; preserve D3c trigger-generated root membership and grant-generated event/child membership. Do not duplicate per-task plan DAGs. Before DDL, resolve raw V2 nonce versus digest-only-at-rest through an explicit versioned canonical-contract or persistence-projection decision; preserve V2 canonical bytes. Separately design immutable policy-release resolution across active task factory/authorization and downstream plan/delegation/action-manifest validators; policy-version string equality against the mutable current registry is insufficient for historical reproducibility. Then freeze trigger/FK/JSON/atomicity matrix and re-audit migration runner/sequence. No migration, dispatcher, scheduler, execute or financial behavior until gates and design review pass.

### P0 — Immutable AI Policy Release Registry before durable authorization evidence — 2026-11-18

Follow `docs/AI-POLICY-RELEASE-IMMUTABILITY-DESIGN-20261118.md`. Freeze and review the exact `commerce-ai-v1` capability manifest; inventory schema-v1 policyVersion values and distinguish runtime identifiers from test-only `policy-v1`; define canonical manifest bytes/digest and append-only release ledger; version the task envelope binding without reinterpreting schema-v1. Implement a server-only fail-closed resolver, then integrate active factory → authorization/read/prepare routes. Align execution-plan, delegation V2 and action-manifest validators without changing V2 canonical bytes or enabling dispatch. Reconcile release persistence with the five-table Mission DAG candidate before DDL. No migration, source change, policy activation, dispatch or execute behavior until design and evidence gates pass.

### Policy-release propagation includes task action digests and approval evidence — 2026-11-18

Extend the immutable release resolver design through `task-action-digest`, action-manifest persistence/validation, approval evidence schema/evaluator, and task-bound approval preflight. New versioned artifacts bind policy release ID + manifest digest; preserve all schema-v1 canonical bytes and historical interpretation. Approval and action-manifest records remain evidence only and stay non-dispatchable. Active factory → authorization/read/prepare route remains the first implementation slice.

### P0 — Freeze V1 task bytes; introduce V2 policy-bound task and digest contracts — 2026-11-18

Use `docs/AI-TASK-ENVELOPE-V2-AND-ACTION-DIGEST-DESIGN-20261118.md` as the versioning contract. Add separate V2 schema/type and digest implementation; do not widen the existing V1 inferred type or change V1 canonical JSON/digest bytes. V2 must bind the server-selected immutable release ID and manifest digest, with a domain-separated digest. Preserve V1 resource-scope ordering and other historical projection semantics. Add V1 regression fixtures and V2 golden vectors before runtime changes. Then integrate the immutable resolver into the active factory and read/prepare authorization path; align plan, action-manifest, approval and delegation evidence before durable Mission DAG schema work. No DDL or policy activation until nonce-at-rest, D1 atomicity and migration-order gates are resolved.

### P0 — V2 action-digest golden vector (2026-11-18)

Before implementing Task Envelope V2 or its digest function, freeze an independently calculated golden vector. `docs/AI-TASK-ACTION-DIGEST-V2-GOLDEN-VECTOR-001-20261118.md` records the synthetic envelope, exact compact canonical JSON, domain-separated UTF-8 input and expected SHA-256. The fixture explicitly preserves V1 projection semantics where intended: resource order, sorted capability IDs, null normalization and correlation-ID omission. The release pair is test-only and must not be treated as policy approval or production identity. Next implementation slice: add the strict V2 schema/type and V2 digest function with executable schema, golden-vector and V1 regression tests in the same reviewable source/test change. Resolver and route integration remain blocked until those tests and immutable-release resolver gates are satisfied. No source, tests, migrations or runtime behavior changed in this documentation step.

### V1 digest regression anchor — required with V2 implementation (2026-11-18)

The golden-vector document now also pins the existing V1 digest fixture at `sha256:338fdf80…d47932b8`, derived from the current V1 canonical projection. The current digest test checks repeatability and output shape but not a fixed expected value. Add this V1 regression assertion in the same test change as the V2 golden-vector test; do not refactor or modify the V1 projection/function. The anchor is independently calculated but not yet executed or asserted.

### P0 — Task Envelope V2 and Action Digest V2 source slice added (2026-11-18)

The separate strict `aiTaskEnvelopeV2Schema` / `AiTaskEnvelopeV2` and domain-separated `deriveAiTaskActionDigestV2` are now present alongside unchanged V1 exports. Focused tests were added for release-pair grammar, strict version separation, V1 digest regression, V2 golden digest, capability sorting, resource-order sensitivity, policy-pair binding, correlation-ID omission and hostile accessors. The independent golden vector was rechecked; canonical JSON is 716 bytes and the complete domain-separated input is 742 bytes. This is source/test authoring only: no Bun, typecheck, lint, build, D1 or CI pass is confirmed. Do not integrate the active task factory or authorization routes yet. Next gate is focused execution and TypeScript validation; after fixes, review the immutable release resolver as a separate fail-closed component. V1 historical bytes remain untouched; synthetic test release values do not represent policy approval.

- V2 canonical-field hardening: release ID and SHA-256 digest patterns require absolute input termination and reject trailing LF; explicit schema cases were added. This prevents final-line-terminator acceptance by JavaScript regex end anchors. Execution remains pending.

 
### P0 — Immutable policy-release resolver contract reviewed (2026-11-18)

Added `docs/AI-POLICY-RELEASE-RESOLVER-CONTRACT-REVIEW-20261118.md`. This review rechecked the current static capability registry and its factory, authorization, plan, action-manifest and approval consumers. It specifies exact ID+digest resolution, canonical manifest recomputation, strict fail-closed errors, no static-registry fallback, no latest lookup for existing tasks, server-only current-pointer resolution for new tasks, test-only fixture resolvers and V1 historical isolation. It also confirms task/plan ledgers still parse V1 only. Next: validate the V2 schema/digest slice first, then implement and test the pure resolver with synthetic fixtures only. Active factory/authorization integration remains blocked until a reviewed immutable release is approved and the resolver/test gates pass. No runtime, DDL, activation or dispatch is authorized.

 
### P0 — Task Ledger V2 persistence compatibility design (2026-11-18)

Added `docs/AI-TASK-LEDGER-V2-PERSISTENCE-COMPATIBILITY-DESIGN-20261118.md`. Static inspection confirms `createAiTaskRun` and `persistAiExecutionPlan` parse V1 only; execution-plan SQL guards 0192/0207/0208 bind `policyVersion`. The design freezes the compatibility rule: exact schema-version dispatch, V1 bytes and interpretation untouched, V2 release ID+digest verified against an immutable release record, and no historical backfill by inference. It inventories task/result/state/plan triggers that must be preserved and treats plan V2 as a separate schema/digest/SQL gate. Next: execute the V2 schema/digest tests and typecheck, then implement the pure resolver with fixture manifests; no ledger DDL until resolver and immutable release persistence are approved and trigger replay is tested.

- Added a version-discriminated `aiTaskEnvelopeVersionedSchema` / `AnyAiTaskEnvelope` parser and focused schema tests. This is an additive parsing surface only; V1-only ledgers/validators remain unchanged. A standalone Node.js check confirmed strict regex rejection and recomputed the V2 vector (716/742 bytes, expected SHA-256). Bun, typecheck and CI remain pending. Do not connect the versioned parser to persistence until the resolver and version-specific ledger contract are implemented.

 
### P0 — Isolated immutable policy resolver source/test slice (2026-11-18)

Added `src/lib/ai/policy-release-resolver.ts` and `tests/ai-policy-release-resolver.test.ts`. The resolver accepts only an exact task-pinned release ID+digest, reads through an injected repository, validates a strict immutable manifest, recomputes the canonical digest, requires exact canonical bytes, rejects duplicate JSON keys, freezes the verified result and resolves capabilities only from that release. It has no static-registry import, current pointer or fallback. Test coverage has been authored for the candidate golden vector and fail-closed/error cases, including enabled-execution rejection. **Not yet run:** Bun, typecheck, lint, build or CI. Next: obtain a passing focused test/typecheck gate, then review an authoritative repository adapter and current-release pointer as separate interfaces. Do not integrate factory/authorization or add DDL until those gates and immutable-release approval are satisfied.

- Tightened resolver manifest identifier grammar (capability IDs and resource types) and added negative assertions for malformed identifiers, duplicate scope values and enabled execution. Tests remain authored, not executed.
 
### P0 — Policy-release registry persistence boundary designed (2026-11-18)

Added `docs/AI-POLICY-RELEASE-REGISTRY-PERSISTENCE-DESIGN-20261118.md`. Four concerns are separated: immutable manifest registry, append-only approval evidence, append-only lifecycle events and a mutable current pointer used only by trusted new-task creation. Existing task authorization resolves only its task-pinned ID+digest. The design includes activation CAS, D1 constraints, V1 historical isolation, task/plan provenance and Mission DAG separation. Revocation semantics for already-created/in-flight tasks are an explicit owner decision; no silent assumption is permitted. No DDL, migration or runtime integration.

- Resolver hardening now rejects malformed runtime identities, noncanonical capability/resource identifiers and any `execute` mode; only `read`/`prepare` with `executionEnabled: false` are accepted. Capability lookup requires a resolver-issued verified object. Tests are authored but not executed.
### Immutable policy resolver boundary and repository adapter contract — 2026-11-18

- Resolver input hardening now snapshots untrusted identity and repository records before schema access; accessor-backed and inherited record fields are rejected without invoking getters.
- Added docs/AI-POLICY-RELEASE-REPOSITORY-ADAPTER-CONTRACT-20261118.md. It defines a server-only exact-ID read adapter, one-row/snapshot semantics, parameter binding, no alias/current-pointer/global-registry fallback, read/write separation, and fail-closed error mapping.
- Added a regression test for inherited repository record properties. The resolver source and tests are committed; execution is not confirmed.
- No D1 adapter, SQL, migration, cache, V2 ledger integration, task factory/auth integration, approval, activation or dispatch was added.
- Next safe work: static review of V2 task-ledger trigger and immutable-envelope requirements, then prepare an isolated adapter test harness only after Bun execution is available. Owner decision on revocation of already-created/in-flight tasks remains open.
### V2 task-ledger compatibility guard — 2026-11-18

- Static review reconfirmed `createAiTaskRun` and `persistAiExecutionPlan` are V1-only; the former persists immutable `envelope_json` plus queued event in one batch, while the latter parses V1 and persists `policy_version`.
- Inspected `0186_ai_task_state_ledger.sql` and `0192_ai_task_execution_plan_ledger.sql`: current SQL guards are V1-shaped; the task row has no dedicated release ID/digest columns. The task-ledger test harness applies `0205_ai_task_runs_start_queued.sql`.
- Added a regression test proving the current V1-only task ledger rejects a V2-shaped envelope without inserting either task row or initial state event. This preserves an explicit fail-closed boundary until a separately reviewed V2 migration exists.
- Added `docs/AI-TASK-LEDGER-V2-SOURCE-SQL-BOUNDARY-FINDINGS-20261118.md` with confirmed source/SQL boundaries and the next trigger-inventory gates.
- Test authored, not executed. No DDL, task V2 persistence, plan V2, resolver integration, policy activation, dispatch or deployment.
### Full task/result/plan SQL trigger inventory — 2026-11-18

- Added `docs/AI-TASK-RESULT-PLAN-SQL-TRIGGER-INVENTORY-20261118.md` covering task state, immutable task identity, result evidence, plan integrity, capability/resource mapping, and the final 0207/0208 plan-guard replacements.
- Confirmed V2 requires separate explicit SQL branches for task envelope, result schema (0190 is V1-only), and execution plan; it cannot be enabled by changing the task insert alone.
- Recorded two operational cautions: migration numeric prefixes 0201/0202 are duplicated across different files, and the task-ledger test harness does not establish the final execution-plan migration state.
- Inventory is static source review only. No migration replay, DDL, runtime V2 support, dispatch or production write occurred.
### Test-harness coverage map — 2026-11-18

- Extended `docs/AI-TASK-RESULT-PLAN-SQL-TRIGGER-INVENTORY-20261118.md` with exact test harness coverage: task/result SQLite harness through 0206; execution-plan harness through 0208; focused 0207 forward-upgrade check; and migration-order contract scope.
- Inspected `package.json`: `bun run test`, `typecheck`, `lint`, `build`, and `test:d1:local` are available scripts. Script presence is not execution evidence; none was run during this review.
- Inspected `wrangler.d1-test.jsonc`: test-only D1 binding is configured with zero UUID placeholder and `migrations_dir: migrations`; no Wrangler or D1 command was run.
- Next gate remains actual isolated test execution and full clean/upgrade migration replay before any V2 DDL.
### Final D1 plan-guard smoke assertion — 2026-11-18

- Updated `scripts/test-d1-local.sh` to identify the final installed execution-plan SQL guard as 0208 (not 0207) and assert the corrected visited-path cycle detector remains present in the final trigger SQL.
- Escaped the `$` in the SQLite JSON path token for Bash double-quoted argument handling.
- Updated the trigger inventory with this harness boundary. The script remains unexecuted; no local D1 instance or migration replay was run.
### Approval / action-manifest V2 persistence boundary — 2026-11-18

- Added `docs/AI-APPROVAL-ACTION-MANIFEST-V2-PERSISTENCE-AUDIT-20261118.md` after inspecting the manifest, approval-evidence and atomic task-advance code plus migrations 0185, 0188, 0191 and 0201.
- Confirmed the active V1 path reloads persisted task, manifest and approval evidence, revalidates the manifest digest, and uses one-time consumption to atomically advance the task. It remains non-dispatching.
- Confirmed each current application consumer parses V1 and SQL guards bind `policyVersion`; no approval/manifest/consumption row currently stores or verifies immutable policy release ID+digest.
- Added regression tests asserting V2-shaped tasks and approval evidence are rejected by existing V1 manifest/approval contracts. These tests are authored, not executed.
- V2 must add separately versioned manifest, approval and consumption contracts/guards, exact release-registry verification, and preserve V1 rows/triggers. Revocation semantics for in-flight tasks remain an owner decision.
### Task authorization, replay, recovery and readback V2 boundary — 2026-11-18

- Added `docs/AI-TASK-READBACK-REPLAY-AUTHORIZATION-V2-AUDIT-20261118.md` after inspecting the active commerce route and task authorization, result, replay, recovery, owner readback and admin audit paths.
- Confirmed `authorizeAiTask` and the active route/task factory still use V1 envelopes plus the current static capability registry; the immutable release resolver is not wired into active authorization.
- Owner result readback, admin pending-approval queue, admin task audit and recent-task index all parse V1. V2-shaped tasks fail closed or are omitted; no mixed-version audit projection exists yet.
- Added tests that reject V2 envelopes in task authorization, replay/idempotency replay and persisted-result recovery. Together with the prior manifest/approval guards, this records the current V1-only boundary. Tests remain unexecuted.
- V2 integration sequence: exact version-aware task loader and release resolution; release-bound authorization; separately versioned result/plan/manifest/approval/consumption/replay/recovery; then owner/admin readback and audit. No V1 fallback or silent current-registry merge.
- Release revocation behavior for pending, approved, consumed and in-flight tasks remains an explicit owner decision.
### Policy-release golden-vector correction — 2026-11-18

- Static byte-level review found the candidate manifest golden-vector test used a double-escaped domain separator, hashing literal `\\n` text instead of newline bytes.
- Corrected the test input to match the resolver's exact domain prefix. The candidate manifest and expected digest were not altered.
- Recorded the finding in `docs/AI-POLICY-RELEASE-RESOLVER-CONTRACT-REVIEW-20261118.md`. This is an authored-source correction only; the test remains unexecuted and CI is not a pass.
### Policy resolver exact-digest boundary hardening — 2026-11-18

- Tightened both task-pinned and stored-record SHA-256 schema validators to reject a final line terminator. JavaScript `$` alone can match before a final newline; the resolver now uses an absolute-end assertion.
- Added regression tests for final-LF task digests (rejected before repository lookup) and final-LF stored digests (rejected as malformed record data).
- This closes a canonical-identity parser edge case only; resolver remains isolated and tests remain unexecuted.
### Policy repository duplicate-row guard — 2026-11-18

- Tightened the future D1 adapter contract: enforce a unique release-ID constraint and inspect bounded cardinality (0/1/2) in one exact-key statement. A single-row `.first()` is insufficient because it can hide duplicate identities.
- ID, digest and canonical manifest bytes must come from the same read snapshot; duplicate rows fail closed and remain observable. No adapter or DDL was implemented.
### Factory and active authorization integration plan — 2026-11-18

- Added `docs/AI-POLICY-RELEASE-FACTORY-AUTHORIZATION-INTEGRATION-PLAN-20261118.md`, mapped to the exact current read and supplier-prepare call chains.
- Confirmed the existing factory and authorization preflight are synchronous V1 paths, while immutable release resolution is asynchronous. V2 therefore requires a separate async factory/authorization path; do not smuggle repository reads into synchronous helpers.
- Task creation reads one trusted active-release snapshot and stamps the exact release pair. Authorization resolves only the task-pinned pair; it must not reread the current pointer. Existing identity, tenant, role, resource ownership, expiry and read/prepare-only checks remain independent.
- V2 task persistence is blocked until the task ledger and SQL can atomically bind the exact release pair. Replay/recovery and owner/admin readback must use the stored pair, never the active pointer.
- Explicit gates remain: owner approval/rejection of the candidate manifest digest; owner decision on revocation semantics; immutable release registry and duplicate-safe adapter; V2 task ledger; route integration and end-to-end test evidence. No runtime/DDL change was made.
### Candidate manifest source-parity recheck — 2026-11-18

- Re-fetched the live capability registry and candidate manifest from the branch; the nine registered capability IDs match the nine candidate IDs exactly, with no missing or extra identifiers.
- Updated candidate metadata to reflect the already-completed independent Python SHA-256 recomputation. The resolver golden-vector test remains unexecuted, and the candidate remains unapproved/inactive.
### Candidate manifest executable source-parity guard — 2026-11-18

- Added a resolver test projecting every authorization-relevant field from `AGENT_CAPABILITIES` and comparing it with the frozen candidate manifest using locale-independent ordering.
- The guard detects stale candidate content after registry edits, complementing the SHA-256 golden vector. The test is authored but unexecuted.
### Policy digest sensitivity test coverage — 2026-11-18

- Added canonical-byte sensitivity tests for capability ID, domain, mode, risk, scope, resource type and allowed role changes.
- Added an invariant that display-only `description` text does not alter canonical bytes; `executionEnabled: true` remains schema-rejected.
- These tests complement ordering invariance and candidate/source parity checks. They remain unexecuted.
### Policy schema audit evidence reconciliation — 2026-11-18

- Reconciled the schema-binding audit with the actual authored test suite: golden candidate digest, exact registry parity, ordering invariance, description invariance and authorization-field sensitivity are now represented in tests.
- These are authored tests only; execution is pending. The pure resolver exists but is not connected to active task creation/authorization routes.
### Release identity canonical binding test — 2026-11-18

- Extended resolver tests so a changed top-level `policyReleaseId` changes canonical bytes and unsupported manifest schema versions fail schema validation.
- This pins the release identity/version boundary alongside capability-field sensitivity; test remains unexecuted.\n### Policy release approval/activation transaction contract — 2026-11-18\n\n- Added `docs/AI-POLICY-RELEASE-APPROVAL-ACTIVATION-TRANSACTION-CONTRACT-20261118.md` defining separate content-integrity, owner-decision, activation and task-authorization facts.\n- Specifies append-only approve/reject evidence, one terminal owner decision per release, immutable rejection/revocation, separate activation/deactivation, compare-and-swap pointer updates, atomic event+pointer commit and exact lost-ack readback.\n- Clarifies task creation race semantics: the factory pins one exact pointer snapshot; a later pointer switch does not rewrite an in-flight attempt, while revocation committed before task persistence blocks insertion. Existing-task revocation effects remain an owner decision.\n- All D1/SQLite transaction, trigger, CAS, migration and race tests remain design gates. No DDL or runtime code changed.


### Association financial exposure currency boundary — 2026-11-21

- Added migration 0224 to prevent duplicate-identity financial impact reporting from adding minor-unit amounts across currencies. The currency scope is computed per candidate and identity from its order allocations.
- The reviewer API exposes the currency count and distinct currency list. Monetary totals are suppressed (NULL) when currency_count exceeds one; no FX conversion or cross-currency normalization is attempted.
- Regression assertions authored; not executed. The migration has not been applied to local/hosted/production D1. This is read-model protection only and does not modify financial ledgers.
\n\n### Association conservation evidence at allocation grain — 2026-11-21\n\n- Added migration 0225 as a read-only source-row view. It exposes seven distinct row classes: live pool, reward, reserve, surplus, TAHAWY pool, TAHAWY reward, and TAHAWY surplus.\n- It deliberately avoids SQL summation across unlike units and avoids casting arbitrary-precision TAHAWY decimal strings. This enables exact external/reviewer reconciliation per allocation while retaining source currency and source-row identity.\n- Latest adjudication outcome is visible but does not cause any ledger mutation. `not_duplicate` is not a historical correction, reserve release, or payout instruction.\n- Test authored only; not executed. Migration runtime and D1 acceptance remain unverified.\n\n- A reviewer-only bounded read endpoint now exposes the allocation-grain evidence for one candidate/identity pair, validates membership, reads first-primary, caps output at 500 rows, and signals truncation. It does not mutate financial state or combine live minor units with TAHAWY strings.\n\n\n### Association evidence provenance and paired TAHAWY accrual — 2026-11-21\n\n- Migration 0226 supersedes the 0225 evidence view and adds status/reason metadata for source rows. It distinguishes pool ceilings from consumption rows and exposes the exact TAHAWY Association component accrual as a paired snapshot projection.\n- The paired accrual must be compared with the allocation TAHAWY pool snapshot, never added to it. Monetary units remain separate; no numeric coercion or payout operation is present.\n- Reviewer API remains read-only and bounded. Tests authored only; D1 migration/runtime and full CI remain unverified.\n\n\n### Per-allocation Association conservation diagnostics — 2026-11-21\n\n- Added exact, bounded per-allocation reconciliation to the reviewer endpoint. Live pool/reward/reserve/surplus amounts are summed in native minor units; TAHAWY pool/reward/surplus amounts are summed as arbitrary-precision integers.\n- The TAHAWY component accrual is compared with the pool snapshot as a paired projection, never counted twice. Mixed currencies are flagged; truncated evidence suppresses all reconciliation totals.\n- Diagnostics classify balanced, unallocated, overallocated, or missing pool snapshot. Read-only and no payout/reversal. Tests authored, NOT EXECUTED; runtime acceptance remains unverified.\n\n\n### TAHAWY reversal-state admission closure — 2026-11-21\n\n- Migration 0227 blocks new TAHAWY Association reward and component-accrual rows from entering `reversed` directly, and blocks component accrual transition to reversed. This supplements the existing update guard on Association TAHAWY rewards.\n- This is a fail-closed admission correction only; no existing ledger row is rewritten and no paired compensation or payout path is enabled. Static tests authored, NOT EXECUTED; D1/runtime and CI acceptance remain unverified.\n\n\n### Association gross-evidence semantics — 2026-11-21\n\n- Reconciliation endpoint now explicitly reports gross recorded ledger evidence against allocation snapshots, not settlement-ready/net balances. Allocation status and source-row status counts are included; labels distinguish gross-recorded balance, unallocated and overallocated states.\n- No status-based netting or financial mutation is implied. Static tests authored, NOT EXECUTED; runtime and CI acceptance remain unverified.\n\n\n### Budget Surplus correction evidence boundary — 2026-11-21\n\n- The Association gross-evidence endpoint discloses that it excludes the linked correction effective view `budget_surplus_effective_entries`, which is currently on separate draft PR #78. It must not be interpreted as a correction-aware Budget Surplus balance.\n- Integrate both PRs and validate migration order/runtime before any correction-aware financial reconciliation. Static tests authored, NOT EXECUTED.\n\n\n### Reviewer authorization/adjudication idempotency — 2026-11-21\n\n- Added migration 0229 and caller-keyed idempotency to append-only reviewer grants/revocations and duplicate adjudications. A repeated request with identical payload resolves to the original event; a reused key with a different payload fails closed.\n- Historical records are preserved with NULL idempotency keys. Synthetic SQLite migration smoke test passed for legacy compatibility and unique-key enforcement; no D1 runtime or CI acceptance claimed.\n\n\n### Reviewer retry receipt and revocation semantics — 2026-11-21\n\n- Same-key concurrent writes report replay status accurately by comparing stored event IDs. An adjudication's exact prior receipt can be retrieved after later reviewer revocation, but a new adjudication remains blocked by active-reviewer checks and the database trigger.\n- This is receipt/idempotency behavior only; no new authority is granted. Static tests authored, NOT EXECUTED.\n\n\n### Reviewer test crosswalk correction — 2026-11-21\n\n- Dedicated reviewer authorization tests now assert the idempotency-key schema, uniqueness, exact replay, and revocation-safe prior receipt ordering. Removed obsolete generated-ID-only assumptions. Tests authored, NOT EXECUTED.\n\n\n### Canonical identity review retry idempotency — 2026-11-21\n\n- Added migration 0230 and caller-keyed retry behavior for canonical identity verification/hold/rejection transitions. The state update and immutable review event remain atomic; ambiguous acknowledgements are resolved through first-primary readback by the same key.\n- A later review may supersede current status without invalidating the receipt for an earlier committed review. Static tests authored, NOT EXECUTED. Synthetic SQLite migration smoke test passed for legacy compatibility and unique key enforcement; D1 runtime remains unverified.\n\n\n### Product creation idempotency and dashboard retry continuity — 2026-11-21\n\n- Added migration 0231 with merchant-scoped product creation keys. API readback is keyed by merchant + caller UUID and exact payload; the product and key are committed atomically with canonical identity creation.\n- Dashboard retains the same key for the exact payload across reloads via session storage, preventing duplicate listings after lost acknowledgements. Different payloads use different keys.\n- Synthetic SQLite migration smoke test passed for legacy NULL rows, unique enforcement, and cross-merchant isolation. Static tests authored, NOT EXECUTED; no D1/browser/CI acceptance claimed.\n\n\n### Product creation full-payload fingerprint — 2026-11-21\n\n- Added migration 0232 and a SHA-256 fingerprint over the full normalized creation payload. This closes a gap where optional specification fields could differ while the persisted product columns remained equal.\n- The fingerprint is written atomically with the product and verified on replay/readback. Synthetic SQLite SQL-shape check passed; static tests authored, NOT EXECUTED; D1 runtime remains unverified.\n\n\n### Merchant product mutation retry control — 2026-11-21\n\n- Added migration 0233 and append-only merchant-scoped mutation receipts for product edits and soft deletion. Each guarded product update and receipt insert commit atomically; ambiguous acknowledgements are resolved by first-primary receipt lookup.\n- Dashboard retains keys across reloads until confirmed success. Conflicting key reuse fails closed.\n- Synthetic SQLite transaction smoke test passed for edit/delete atomic receipts and immutable evidence; static tests authored, NOT EXECUTED. D1 runtime and CI remain unverified.\n\n\n### Restock retry continuity — 2026-11-21\n\n- Persisted the product/quantity-scoped restock idempotency key across dashboard reloads. The key is cleared only after confirmed API success. Static assertion authored, NOT EXECUTED; browser/D1 runtime remains unverified.\n\n\n### Stockout referral retry continuity — 2026-11-21\n\n- Persisted stockout referral idempotency keys across dashboard reloads, scoped to the exact route request. The key is cleared only after confirmed API success. Static regression test authored, NOT EXECUTED; browser/D1 runtime remains unverified.\n\n\n- Retry identity intentionally excludes route-chain ID and uses original + receiving product IDs, because a first-hop server commit creates the chain ID after the client has stored its key. Including that generated chain ID would break retry recovery after reload. The API still validates chain identity on replay. Static assertion updated; NOT EXECUTED.\n

## Core gap-to-evidence matrix — 2026-11-21


The consolidated owner-approved / superseded / proposed / blocked decision index is `docs/SWENETR-ARCHITECTURE-DECISION-INDEX-20261121.md`. It is a navigation and status register only; it does not freeze baseline contracts or replace explicit owner approval.
The consolidated P0 gap-to-source-to-contract-to-test-to-journey map is now recorded in [SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md](./SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md). Use it as the navigation index for G-01 through G-11 while retaining the 2026-11-18 comprehensive inventory as the controlling dependency order. The matrix is a static evidence consolidation; it does not freeze contracts or claim current runtime/test acceptance. Refresh source evidence before implementation.


## Live architecture execution pointer — 2026-11-21 (supersedes current-pointer fields only)

This section is the live navigation pointer. Earlier PR numbers, branch heads, CI states and phase checkpoints remain dated historical evidence and must not be reused as current status.

- **Controlling inventory and dependency order:** `SWENETR-ARCHITECTURE-COMPREHENSIVE-INVENTORY-AND-PRIORITY-RESET-20261118.md` (G-01 through G-14; Phase A–G).
- **P0 evidence map:** `SWENETR-CORE-GAP-TO-EVIDENCE-MATRIX-20261121.md` (G-01 through G-11).
- **Decision status:** `SWENETR-ARCHITECTURE-DECISION-INDEX-20261121.md`.
- **Current execution/CI evidence:** `SWENETR-EXECUTION-CONTROL-INDEX-20261120.md` and `EXECUTION-REGISTER.md`.
- **Active control branch:** `docs/execution-control-index-20261120`, PR #77, Draft/open/unmerged, base `docs/core-architecture-boundary-map-20261114`. At the reconciliation checkpoint, exact HEAD `29c1177d71d09f67dfbbc368887f3b414d6a1225` had CircleCI verify success.
- **Stack dependency:** PR #76 is the base branch `docs/core-architecture-boundary-map-20261114`, Draft/open/unmerged, exact HEAD `ae23c314d8c64e82fe089fff0dd3b480ca22121f`, CircleCI verify failure. The failure's exact job detail is not available from the status response. PR #77's own green check does not clear this base-branch failure.
- **Separate focused PR:** PR #81 remains Draft/open/unmerged against `main`, exact HEAD `3b5a6cdaceff8fb265bfec4b10faf3e1243d9136`, CircleCI verify success. Its populated stockout migration test still has a documented source-tree/test-bootstrap contradiction; do not count that specific fixture as proven executed until test discovery and migration source are reconciled.
- **Active queue:** G-01 current-pointer/decision reconciliation; G-02 bounded-context and aggregate ownership; G-03 identity/authorization; G-04 product/offer/inventory; G-05 order/route/fulfillment lifecycle; G-06 currency provenance; G-07 financial source-family contracts; G-08–G-11 migrations, Worker/D1, recovery/security and read-model/UI mapping. Follow the comprehensive inventory's Phase A→G order; do not expand Mission DAG, autonomous AI, supplier operations or paid integrations ahead of these dependencies.
- **Owner decision incorporated:** vertical registration referral uses the approved two-stage route-source split followed by independent merchant ancestry allocation (1:2:4:8…). The vertical cohort is independent of the horizontal three-entitlement cap; no-route sales use the fulfilled seller; terminal executor is excluded unless it sourced an earlier hop; unallocated ancestry shares and indivisible remainders go to referral Budget Surplus. See ADR-009 in the decision index and the Master Plan.
- **Release/financial boundary:** commission remains 2.5% from the first post-launch transaction; no sales have occurred; no historical adjustment is applicable. No registry release activation, settlement, payout, production migration/write, merge, deployment or public publication is authorized.

Only the live branch/PR/CI pointer should be refreshed as commits advance. Do not rewrite dated historical checkpoints or infer hosted/production acceptance from CircleCI.

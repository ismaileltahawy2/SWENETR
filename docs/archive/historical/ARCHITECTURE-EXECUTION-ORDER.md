> **ARCHIVED — 2026-12-07.** Historical execution-order record; the current controlling queue is ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

> **Historical plan notice — 2026-11-24:** This cumulative file is retained as dated implementation history and source evidence. It is **not** the active task queue. Current dependency ordering is governed only by [ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md](./ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md); current owner policy is indexed by [KNOWLEDGE-BASE-INDEX.md](./KNOWLEDGE-BASE-INDEX.md). Older statements here about buyer-pays-full-2.5%, referral weighting V2 (4:2:1) as the new rule, or an unresolved 50/20/20/10 versus 20% referral-pool arithmetic conflict are historical snapshots and must not be used as current implementation instructions. Preserve the dated entries below; do not restart work from this document.

---

# SWENETR — Ordered Architecture Execution Plan

**Plan date:** 2026-10-27  
**Repository:** `ismaileltahawy2/SWENETR`  
**Working branch:** `fix/commission-reserve-terminal-states`  
**Purpose:** One sequential implementation queue. New owner decisions are recorded here first, then placed at the correct dependency level; they do not automatically interrupt the active task.

## Non-negotiable project guardrails

- Do not publish, deploy, expose a public production URL, or enable public access before the build and design are complete and the owner explicitly authorizes release.
- Do not merge draft integration branches or treat code presence as verified behavior.
- Prefer free/local tools and zero cash spend until a paid dependency is unavoidable and explicitly approved.
- Preserve the founding milestone **2026-10-01 — “ولادة الفكرة واختيار الاسم”**.
- Preserve the merchant-listed product price. The platform commission is calculated separately as 2.5% of gross sale value and is not a merchant price uplift.
- Current commission policy (owner decision 2026-11-24): ordinary-sale commission is 2.5% of gross sale value; new v5 payer responsibility is buyer 1.25% + seller 1.25%, separate from merchant-listed gross. Destination allocation is 50% project / 10% Association / 20% horizontal merchant-only / 20% vertical split 10% per transaction side. The executor is excluded from both referral paths; if one vertical side has no eligible tree, its share moves to the other eligible vertical tree; if neither has a tree, the vertical pool goes immediately to Budget Surplus. Any other commission amount without an eligible beneficiary also moves immediately to the separate Budget Surplus ledger. Horizontal and vertical pools are independent. Historical 50/20/20/10 allocation snapshots remain immutable. The destination policy is approved, but implementation, versioned snapshots, migration, settlement-ledger integration and tests remain in progress; no payout activation is implied.
- Keep the project/owner entitlement outside TAHAWY and SWENETR currency restrictions; the owner/developer needs an explicit control to reallocate it.
- TAHAWY, SWENETR units, live-currency wallets, and Budget Surplus remain separate accounting concepts and ledgers. No SWENETR buying/selling; issuance/mining stays deferred pending a lawful reviewed method.
- Stockout matching must be exact against trusted, pre-recorded product specifications. A similarity score or guessed match is insufficient.
- A green CI run validates only the commands that actually ran. It does not prove D1 concurrency, authenticated end-to-end behavior, legal readiness, or production readiness.

## Sequential execution queue

### Phase 0 — Baseline and scope reconciliation
**Status: IN PROGRESS — required before reliable whole-project percentages.**

1. Inventory active branches, draft PRs, migration files, test files, CI configuration, and owner-approved decisions.
2. Identify duplicate/conflicting implementations and migration-number collisions before integration.
3. Build an atomic deliverable register. Each item must link to source, test, CI, review, or runtime evidence.
4. Mark each deliverable as NOT STARTED / IN PROGRESS / CODED / TESTED / PRODUCTION VERIFIED / BLOCKED. Do not estimate an overall percentage until this inventory is reconciled.

**Exit gate:** one ordered backlog with dependencies and evidence links; no speculative completion percentages.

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
1. Keep merchant-listed price unchanged; calculate 2.5% from gross sale value using the approved rounding policy and safe integer bounds.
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


**Journey-aware continuation gate (2026-11-05):** Preserve the existing per-origin-product `attempt_no`, `UNIQUE(original_product_id, attempt_no)`, contiguous sequence, no-repeat-recipient, and previous-notification guards as legacy reusable-edge invariants. They do not implement the approved three-reroute limit for one customer journey. The journey work must be additive and sequential: (a) finalize journey/session + ordered hop schema and immutable snapshot contract; (b) implement authenticated downstream append proving the actor owns the predecessor's receiving product and the predecessor is the current terminal hop; (c) enforce a separate journey-scoped reroute counter and no-fork compare-and-set; (d) resolve the full path server-side and bind checkout/fulfillment evidence; (e) extend the real local Worker/D1 suite for multi-hop, shared-edge reuse, cross-customer isolation, retries/substitution, concurrent successor attempts and injected rollback; (f) only then replace the storefront's single-edge selector. The current Worker/D1 suite already verifies one-edge route→checkout→fulfillment and replay, but not multi-hop. Do not infer a journey or historical chain for legacy one-edge evidence.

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


## Owner decision — retroactive commission rate replacement (2026-11-05)

- The approved gross commission rate is **250 basis points (2.5%)**, replacing the former 100-basis-point (1%) rate for all eligible transactions, including historical orders.
- The approved split is **50% project / 20% referral tree / 20% transaction referral / 10% Association**. The gross-rate identifier must remain separate from the split-rule identifier.
- Cash commission uses integer minor units with round-half-up: `round_half_up(gross_minor × 250 / 10,000)`. TAHAWY uses exact integer arithmetic: `gross_minor × 2,500,000` at 100,000,000 TAHAWY per minor currency unit.
- Historical order and allocation snapshots remain immutable evidence of the originally recorded transaction. Retroactive replacement must be represented by append-only, idempotent restatement entries linked to each source order/allocation. Do not overwrite or delete original financial facts.
- Restatement must distinguish additional buyer receivable from cash actually collected; project entitlement; referral-tree and transaction-referral entitlements; Association pool and eligibility; TAHAWY precision; reserves; surplus; reversals; and amounts already paid or settled. Do not charge a buyer twice or report an uncollected receivable as cash.
- Historical referral records whose former combined pool cannot be attributed to the new channels using verified evidence must be quarantined for review. Do not invent beneficiaries or retroactively fabricate referral paths.
- **Activation gate:** full historical source-row inventory, idempotent preview, immutable adjustment schema, dry-run reconciliation, replay/duplicate tests, currency precision coverage, exact-SHA CI success, and exception review. Production execution remains blocked until an authorized database connection and verified backup are available.

## 2.5% retroactive migration — schema impact findings (2026-11-05)

- The existing `commission_allocations` table is an immutable source ledger. Migration `0008` requires its source order to be accepted and its gross/currency snapshot to match; later migrations prohibit rewriting financial facts. The 2.5% retroactive operation therefore cannot update old allocation rows.
- Migration `0043` originally enforces the historical 50/40/10 component split. Migration `0065` replaces it with a version-aware guard: old `commission-split-v1-50-40-10` rows remain valid historical facts, while `commission-split-v2-50-20-20-10` rows must satisfy the exact four-component apportionment. Do not rewrite these split identifiers to encode the new rate.
- Migration `0064` adds the tree and transaction referral components while preserving the aggregate referral share. Migration `0068` requires TAHAWY component accruals to match the immutable allocation snapshot and split rule version. Gross rate provenance is not currently represented as a separate allocation field.
- Fulfillment currently obtains the rounded cash commission from `calculateCommissionAllocation`, then applies `calculateFixedCommissionComponents` for the active four-way split. The TAHAWY path independently calculates exact 2.5% using BigInt. The cash-rate constant and TAHAWY-rate constant are now both set to 2.5%; the stale fulfillment comment was corrected.
- The former 50/40/10 helper remains exported for schema-era compatibility and its historical tests; its component amounts are not the active four-way split. New financial writers must continue to use the 50/20/20/10 component helper. A future cleanup must prove all consumers before removing this compatibility surface.
- The database has no verified retroactive-restatement ledger yet. Do not use ordinary `commission_allocations`, referral reward, Association reward, reserve, or TAHAWY accrual tables to overwrite/relabel historical records. Design a separate append-only restatement header and component-delta ledger with source allocation/order references, unique idempotency keys, source/target rate identifiers, currency and precision snapshots, old/target/delta totals, beneficiary evidence, receivable-vs-collected state, and compensating reversal linkage.
- Critical attribution exception: old v1 rows preserve a combined 40% referral share and do not prove how that pool should be assigned between the new 20% referral-tree and 20% transaction-referral channels. Do not allocate those historical deltas to guessed beneficiaries. Route these cases to a held/quarantined review state until verifiable ancestry and route evidence exists.
- The schema's original commission allocation insert guard expects an accepted order. Historical fulfilled orders cannot simply be replayed through the fulfillment writer; a distinct trusted correction writer and DB guards are required.
- Remaining implementation sequence: (1) enumerate every historical allocation and source order, (2) classify rate/split/precision/settlement state, (3) implement append-only restatement schema, (4) implement a read-only preview and exact reconciliation, (5) implement idempotent correction writes and reversal path, (6) test mixed legacy/current rows, missing evidence, paid/held/reversed states and every currency precision, (7) activate only after verified backup and exact-head CI.

## 2.5% rate provenance and legacy helper safety audit — 2026-11-05

- A focused source review found that `src/lib/commerce/commission-allocation.ts` currently exports `COMMISSION_RATE_BASIS_POINTS = 250` (2.5%) alongside `COMMISSION_RULE_VERSION = "commission-split-v1-50-40-10"` and a helper that still allocates 50/40/10. The helper's returned object therefore combines the new gross rate with the old split identity. This is not a safe representation of a historical 1% allocation and must not be used as the authoritative new-policy allocation snapshot.
- The same module separately exposes `calculateFixedCommissionComponents` with `commission-split-v2-50-20-20-10`. The active fulfillment path must be verified to consume only the 2.5% gross calculation plus this v2 component splitter, and every remaining caller of the legacy helper must be inventoried before changing/removing its export.
- Migration `0064` adds the four-way component columns and `tahawy_rule_version`; migration `0065` validates split version only; migration `0068` binds TAHAWY component accruals to the allocation's split `rule_version`. None of these records a separate gross commission-rate version. Do not overload `rule_version` or `tahawy_rule_version` with rate provenance.
- The next safe code change is to separate gross-rate calculation/version from split allocation/version at the pure-helper/API boundary, while retaining an explicitly named legacy 50/40/10 helper only for compatibility and historical test fixtures. Before that change, enumerate imports and consumers of `calculateCommissionAllocation`, `COMMISSION_RULE_VERSION`, and `COMMISSION_RATE_BASIS_POINTS` across source, tests, and migrations.
- No schema migration or historical financial write is authorized by this audit note. The production restatement remains blocked pending a separate append-only correction ledger, verified source inventory, read-only preview, backup, and reconciliation evidence.


## Gross-rate helper separation — implementation update (2026-11-05)

- Added `calculateCommissionMinor(grossMinor)` as a pure gross-rate-only helper. It validates safe integer minor units and applies the approved 250-basis-point half-up calculation without returning or implying any split-rule version.
- Updated the production fulfillment writer to use that helper, then pass the resulting commission amount to `calculateFixedCommissionComponents` for the separate 50/20/20/10 split. This removes the production dependency on the legacy helper's 50/40/10 output shape.
- Retained `calculateCommissionAllocation` as an explicitly documented legacy 50/40/10 compatibility helper; it is not the production fulfillment writer's split allocator. Existing compatibility tests remain in place.
- Added regression coverage for split-independent gross commission calculation, including half-up boundary examples and negative-input rejection.
- CircleCI `ci/circleci: verify` reports **success** for code/test commit `6699ff8fd8128b4ea4dcb3a3092f07392226e189`: https://app.circleci.com/workflow/86343854-ff3b-4609-a93b-04801f442a66/job/e8cd9b35-ee44-48b4-aca6-22f2f476a026. This is CI evidence for that exact SHA; no local test run was performed.
- The separate gross-rate provenance column and historical restatement ledger remain unimplemented. No production database rows or balances were changed.


## Critical database blocker — legacy 1% CHECK remains active (2026-11-05)

- Direct inspection of `migrations/0005_merchant_association_pool.sql` confirms the original `commission_allocations` table has a table-level CHECK: `commission_minor = CAST((gross_minor + 50) / 100 AS INTEGER)`. This enforces the old rounded 1% commission amount.
- The reviewed later migrations add guards and columns, but none removes or replaces this table-level CHECK. In particular, migrations `0064`, `0065`, and `0083` do not alter that original CHECK. The production fulfillment writer now calculates 2.5%, so an allocation with a nonzero gross amount will generally violate the old CHECK even though the TypeScript arithmetic and split are correct.
- This is a **release-blocking schema defect**. A green CI status on the recent helper refactor does not prove that the complete current migration chain accepts 2.5% allocations; existing SQLite fixtures still contain legacy 1% allocation examples.
- Do not attempt to solve this by changing historical allocation rows, dropping integrity guards, using `PRAGMA writable_schema`, or adding a bypass flag. The old rows must remain immutable.
- Before any further commission writer or retroactive restatement work, design a verified SQLite/D1-compatible table rebuild or versioned replacement that removes the 1% CHECK for new allocations while preserving all existing rows, primary/unique identities, indexes, triggers, foreign-key relationships, and dependent ledgers. Inventory every FK referencing `commission_allocations`, every trigger attached to it, and every writer/query before selecting the migration strategy.
- Add a migration-level regression that applies the full ordered migration set, inserts an accepted order with gross 100,000 minor units and commission 2,500 minor units using the 50/20/20/10 split, and confirms success; also verify that a legacy 1% row remains readable and unchanged. Include foreign-key checks and dependent-ledger insert/read tests after the migration.
- Until this migration and its full CI suite pass on the exact branch head, the 2.5% production fulfillment path must be treated as **not database-compatible / not release-ready**. No live database was changed.


## Commission-allocation table rebuild dependency inventory — 2026-11-05

The legacy CHECK cannot be dropped with an ordinary SQLite `ALTER TABLE`. A replacement-table migration must account for the following verified dependent records discovered in the migration chain:

- `association_pool_rewards.allocation_id` and `commission_reserves.allocation_id` (foundation schema).
- `referral_tree_rewards.allocation_id` and `transaction_referral_rewards.allocation_id` (migration 0064).
- `commission_component_accruals.allocation_id` and the associated TAHAWY surplus/component ledger relationships (migration 0068).
- `association_reward_tahawy.allocation_id` (migration 0069).
- `commission_referral_settlements.allocation_id` and `commission_reserve_reclassifications.allocation_id` (migration 0122).
- Additional source guards, immutable-fact triggers, currency/amount guards, versioned split validation, and order-basis consistency triggers are attached to or depend on `commission_allocations`. Their definitions are distributed across migrations 0005, 0008, 0028, 0034–0035, 0043–0046, 0050, 0055, 0064–0065, 0083, and 0089.

Important migration constraints:
- The schema test runner applies every SQL migration in lexical filename order with SQLite foreign keys enabled in the migration-specific test helpers. Duplicate numeric prefixes (0116–0123) are intentional historical filenames and must not be renamed as part of this change.
- A naïve `CREATE TABLE new; INSERT; DROP TABLE old; ALTER TABLE new RENAME` fails when child rows exist and foreign keys are enabled. The first local reproduction set `PRAGMA defer_foreign_keys=ON` before `BEGIN`, which did not defer the transaction as intended. Re-running with the pragma at the start of the transaction allowed the parent replacement and returned an empty `PRAGMA foreign_key_check` result. Cloudflare D1 documentation confirms migrations run with foreign keys enabled, `foreign_keys=OFF` cannot be used inside its implicit transaction, and `PRAGMA defer_foreign_keys=ON` is the supported migration mechanism.
- Therefore no table-rebuild migration has been committed yet. A viable strategy must be proven against the exact SQLite/D1 migration execution model, not inferred from ordinary local SQLite behavior. It must preserve child FK targets, all indexes/triggers, existing row identities/statuses, and pass `PRAGMA foreign_key_check` after migration.
- The existing migration tests still contain intentional legacy 1% allocation fixtures (for example, the three-sale Association fixture); these are historical compatibility cases and must remain valid. New v2 fixtures must explicitly use 2.5% and `commission-split-v2-50-20-20-10`.
- Next implementation gate: create a disposable full-chain migration test that seeds representative rows in every dependent ledger, exercises the candidate table-replacement strategy, then verifies every row and relationship, all expected triggers/indexes, a valid 2.5% v2 insert, a retained 1% v1 row, and zero foreign-key violations. Only after that test is green should the production migration file be authored.


## D1-supported deferred-FK rebuild path — verified research update (2026-11-05)

- Cloudflare's current D1 foreign-key documentation states that migrations run with foreign-key enforcement enabled and that `PRAGMA foreign_keys=OFF` cannot change enforcement inside D1's implicit transaction. It explicitly supports `PRAGMA defer_foreign_keys=ON` to defer validation until the end of that transaction. Source: https://developers.cloudflare.com/d1/sql-api/foreign-keys/ and https://developers.cloudflare.com/d1/sql-api/sql-statements/.
- A minimal SQLite parent/child reproduction succeeded when `PRAGMA defer_foreign_keys=ON` was issued at the start of the transaction, followed by create-copy-drop-rename; `PRAGMA foreign_key_check` returned no violations. Issuing the pragma before starting the transaction did not work in that reproduction.
- This makes a D1-compatible parent-table rebuild a viable candidate, not yet an approved migration. It still requires the complete dependency graph, all trigger/index recreation, preservation of old rate-version facts, and full-chain migration tests before commit.
- The rebuild candidate must keep historical allocations tagged `commission-rate-v1-100bp` and assign new inserts `commission-rate-v2-250bp`; the rate version must be separate from the existing split `rule_version`. The replacement table's CHECK must validate commission amount against the corresponding rate version, preserving old 1% rows while admitting new 2.5% rows.
- The final migration must run `PRAGMA foreign_key_check` before commit and fail if any dependent row is orphaned. Do not use `PRAGMA ignore_check_constraints`, `writable_schema`, or an untracked manual import as a workaround.


## Versioned commission-rate migration implemented on branch — 2026-11-05

- Added migration `0133_versioned_commission_rate_rebuild.sql`. It rebuilds `commission_allocations` using D1's documented deferred-FK mechanism, preserves existing rows and dependent table references, recreates the known allocation indexes and attached integrity triggers, and replaces the single 1% CHECK with a versioned 100bp/250bp formula CHECK.
- Every pre-existing allocation is copied as `commission-rate-v1-100bp` without changing its gross, commission, split, status, attribution, TAHAWY snapshots, IDs, or timestamps. This is a historical source snapshot only; the retroactive policy delta belongs in the separate correction ledger, not in this source table.
- New allocation writers must pass `commission-rate-v2-250bp` explicitly. The production fulfillment writer now binds `COMMISSION_RATE_RULE_VERSION` on every new allocation. The active `commission-split-v2-50-20-20-10` split is rejected unless paired with the 250bp rate version. Split `rule_version` and gross-rate version remain independent fields.
- The rate column defaults to the historical v1 identifier only to preserve legacy SQL fixture/import compatibility. The active v2 split guard prevents the current split from being written at 1%; all production v2 writes pass the explicit 250bp identifier. A later API hardening pass should remove implicit legacy defaults from any remaining direct write paths.
- Added `tests/commission-rate-version-migration.test.ts`: seeds a historical 1% allocation and a dependent reserve, applies migration 0133 transactionally, verifies source facts and reserve linkage are preserved, checks foreign keys, verifies a new 2.5% v2 allocation, rejects a 1% rate paired with the active v2 split, and checks rate snapshot immutability.
- Updated SQLite migration test helpers to execute each migration in a transaction, matching D1's migration transaction semantics so `PRAGMA defer_foreign_keys=ON` is tested correctly. Updated the local D1 smoke script to assert the new rate column, rate CHECK, and active split guard.
- Updated the current schema and included-price tests to distinguish current 2.5% allocations from explicit historical 1% source fixtures. Historical fixture calculations remain test-only and are not active production commission code.
- Exact-head CI verification subsequently completed successfully on commit `262e9acc3dd63fb044803c3fc5d1457c63f5e2a1`: CircleCI `ci/circleci: verify` = `success` (https://app.circleci.com/workflow/5188c01f-6c88-4745-bc15-465628edfcbd/job/15659376-183c-4748-b63a-0fb6bbf5f226). The configured job includes the complete Bun test suite, local D1 migration smoke test, Cloudflare Worker build/transport/security checks for this branch, and production build. This is evidence for that exact SHA only; later commits require their own status check.


## Retroactive commission restatement design gate — 2026-11-05

Created `docs/COMMISSION-RATE-RETROACTIVE-RESTATEMENT-DESIGN.md` as the next architecture slice after the 250bp database-rate migration. It defines the exact 1% source-to-2.5% target arithmetic, the split-version reconciliation, the unallocated historical referral pool rule, buyer receivable versus collected-cash separation, Association evidence requirements, precision provenance gate, and the proposed append-only ledgers.

The design explicitly does **not** authorize a production write. The next implementation task is a schema-only restatement ledger plus migration-level tests, after reviewing its source/evidence and precision fields against the existing ledger schema. No historical allocation, order, reserve, reward, TAHAWY, receivable, cash, or beneficiary row has been changed.

## Retired commission policy write guard — 2026-11-05

Migration 0133 now rejects every new `commission_allocations` insert unless it explicitly uses `commission-split-v2-50-20-20-10`. The existing rate guard independently requires `commission-rate-v2-250bp` whenever the active v2 split is used. Thus a new row cannot enter through the legacy 50/40/10 split or the old 100bp rate. Historical v1 rows remain readable and immutable; the migration's rebuild copies them without recalculating their amounts.

Tests that intentionally exercise the historical 1%/50-40-10 database contract now run against the pre-0133 schema as legacy-source fixtures. The dedicated 0133 migration tests apply the migration and verify that legacy rows survive, current 250bp/50-20-20-10 rows are accepted, and new legacy-policy inserts are rejected. This separation prevents historical test fixtures from being mistaken for currently permitted writes.

CI for the latest implementation commits is pending exact-head verification. No production database was connected or modified.
## Restatement preview schema — 2026-11-05

After the versioned commission-rate migration and new-write guard, schema-only migration `0134_commission_rate_restatement_preview.sql` adds an append-only restatement preview header and component ledger linked to immutable historical v1 allocations. It validates the 1% source, 2.5% target, total delta, source/target split versions, and largest-remainder component values. A reconciliation view keeps the old aggregate referral source separate from the new tree/transaction target detail. Currency precision remains explicitly `legacy_unknown` in this slice. No receivable, collection, payout, TAHAWY, or balance-movement path is created. The next step is exact-head CI and D1 migration verification, then review of a read-only preview writer; production restatement remains gated.
## Legacy commission helper removal — 2026-11-05

Removed the exported `calculateCommissionAllocation` helper and its 50/40/10 split constants from `src/lib/commerce/commission-allocation.ts`. New TypeScript code can now calculate the approved gross 2.5% fee independently and allocate only through `calculateFixedCommissionComponents` (50/20/20/10). Historical 1% / 50-40-10 source rows remain preserved in the database and in isolated pre-0133 migration fixtures; they are not available as a new application allocation helper. Updated listed-price, commission arithmetic, and SQLite ledger tests to assert the approved current policy. Exact-head CI passed on commit `013c39a6f6eaaf4eab577aaf9e4d243f4dd3b352`.
## Pure restatement calculator added — 2026-11-05

Added a pure calculator at `src/lib/commerce/commission-restatement-preview.ts`. It validates the historical v1 rate/split and source amount, calculates the approved 2.5% target with integer half-up arithmetic, and emits a preview preserving the aggregate historical referral source separately from the target referral-tree and transaction-referral details. It marks currency precision `legacy_unknown` and has no DB, receivable, collection, payout, or settlement side effects. Dedicated arithmetic and rejection tests were added; exact-head CI is pending.
## Owner-only read-only restatement preview endpoint — 2026-11-05

Added `getOwnerCommissionRateRestatementPreview` as a GET server function. It requires the configured owner identity, loads one source allocation by ID, and returns the pure 1%-to-2.5% preview only for a verified historical v1 rate/split snapshot. It does not persist the preview or create any receivable, collection, payout, or balance movement. Exact-head CI is pending.
## Exact-head verification update — 2026-11-05

CircleCI `ci/circleci: verify` succeeded on code/test commit `ec07ebeb0825cf88dce281586ad2141a13e8f0a9`. The configured verification job passed after the owner-only GET preview endpoint and its static authorization/read-only contract test were added. This verifies that exact code/test SHA; later documentation-only commits must be checked independently.
## Currency precision path findings — 2026-11-05

Focused review verified the following implementation constraints for the next currency-precision phase:

- Product creation remains EGP-only and uses `majorToMinorUnits(price, 2)`; do not expand product currency scope implicitly.
- TAHAWY aggregation claims derive currency/amount from the authenticated user's eligible source and fulfilled order, then use runtime `Intl` to resolve digits. The stored aggregation row lacks a registry version.
- Aggregation summaries partition by currency plus digits, not precision provenance. Registry-aware contexts must include version/provenance and preserve legacy-unknown separation.
- The FX writer resolves both precision values at write time from runtime metadata. Retry equality includes digits but not a registry-release identity.
- Pure FX/TAHAWY arithmetic accepts caller-supplied precision; validation of digits alone does not prove an authoritative currency mapping.

Registry source selection, licensing, full writer inventory, and populated-database migration design remain blocking gates. No production registry or schema migration is introduced by this review.

## Currency precision registry — replay and verification gate update (2026-11-05)

The currency precision work remains in the evidence/design stage. The latest code audit adds a required ordering constraint to the registry sequence:

1. Authenticate and classify the SIX List One source, its exact permitted use, publication/retrieval identity, and reviewed SWENETR currency scope.
2. Pin and record the exact Bun/Node/Workers runtime versions used by CI and production build/runtime; reproduce the supplied 13-code diagnostic against the actual supported server runtime before changing the resolver.
3. Implement immutable registry releases and reviewed entries, with an explicit controlled active-release pointer. Historical rows without defensible provenance remain `legacy_unknown`.
4. Update first-write and replay semantics: new FX conversions bind the active approved release; exact retries load the existing immutable record and validate against its stored release rather than today's active release. TAHAWY claim replay preserves its original release context.
5. Expand TAHAWY aggregation context keys to include release identity and retain a separate legacy-unknown partition.
6. Add deterministic tests for runtime drift, cross-release same-currency grouping, legacy isolation, and release-aware retry before applying additive nullable schema changes.
7. Only after clean-install and populated-database migration tests, writer/reader coverage, worker-runtime verification, and financial-history reconciliation may a controlled release be activated.

No active resolver, database schema, seed data, order snapshot, FX snapshot, TAHAWY ledger, or financial amount is changed by this planning update. Existing CI success on an earlier documentation commit does not establish success for later commits; each head must be checked independently.


## Fulfillment final-guard and replay gate — 2026-11-05

The next P0 fulfillment acceptance slice is exact financial conservation across the full D1 batch and its read-only retry path:

1. Keep order transition, one commission allocation, four TAHAWY component accruals, reserve/reward/surplus facts, and one commission audit event in a single atomic batch.
2. The final sentinel must reject zero-row conditional writes, duplicate commission audit events, missing component accruals, and any minor-unit pool mismatch. The invalid sentinel insert relies on the NOT NULL constraint to abort and roll back the batch.
3. For Association TAHAWY, require either zero child entries while the parent component remains held, or the full equal-floor distribution plus exact fractional remainder. Use decimal-string/BigInt arithmetic; do not aggregate arbitrary-precision TAHAWY values through SQLite INTEGER/REAL.
4. Fulfilled-order retry is read-only and must verify allocation uniqueness, audit uniqueness, immutable rate/split snapshots, exact held component identities, referral and Association pool conservation, stockout evidence, and Association TAHAWY child distribution.
5. Acceptance still requires isolated concurrent D1 requests and ambiguous-response retry testing. Local D1 migration smoke tests and static/SQLite tests do not prove live D1 concurrency.

Code/test verification passed CircleCI on `c4b3c0745fa28a17bc6a93627d9be316dfca6f07`. No production database, payout, reserve release, or deployment was used.


## Order and stockout journey lifecycle dependency — 2026-11-05

The current order state machine is `pending → accepted → fulfilled` or `pending/accepted → cancelled`; no `rejected` or `returned` status/workflow is present in the reviewed API/schema. Merchant cancellation atomically restores stock and appends an event, and is blocked after commission allocation. Fulfilled/cancelled are terminal. Stockout route edges remain reusable and expose only `created`, `restock_notified`, and `listing_hidden`; one customer's cancellation must not globally terminate a shared route edge.

**Ordering constraint:** design the journey-session terminal-state contract before adding journey tables/writers. Bind cancellation of a pre-allocation order to terminalization of that exact journey in the same guarded atomic batch, while leaving the reusable route edge unchanged. Fulfillment terminalizes the journey only with its allocation and immutable path evidence in the same commit. Do not add rejection/return states by inference. Any future post-fulfillment return/refund requires a separately authorized compensating-ledger design and append-only audit facts. Journey expiry, customer cancellation, merchant rejection, and return policy remain open decisions. See `P1-REFERRAL-SETTLEMENT-DESIGN.md`.

## Journey-session lifecycle ordering — 2026-11-05

Before implementing journey schema or resolver:
1. Implement the order-scoped session lifecycle proposal in P1-STOCKOUT-ROUTE-JOURNEY-CHANGE-IMPACT.md: resolved → order_pending → fulfilled/cancelled only.
2. Bind session/order/terminal hop/path snapshot atomically at checkout.
3. Terminalize only the bound session atomically with pre-allocation cancellation or successful fulfillment; preserve reusable route edges unchanged.
4. Add Worker/D1 failure-injection and shared-edge reuse tests.
5. Keep rejection, expiry/abandonment, return/refund and compensation out of scope until separately decided and designed.

## Journey schema implementation checkpoint — 2026-11-05

Migration `0136_stockout_route_journey_sessions.sql` now adds order-scoped journey sessions, ordered hops, append-only journey events, and nullable journey references on existing order-intent/fulfilled-evidence rows. It enforces same-session contiguous handoff, path identity continuity, max four merchant positions, immutable journey evidence, and guarded resolved → order_pending → fulfilled/cancelled transitions. Reusable route edges remain unchanged and can be shared by independent sessions.

SQLite migration regressions cover shared-edge reuse, invalid handoff rejection, and append-only facts. CI passed on `4de6bcca8daf9237903a08f3200b0a324228ab4e`.

**Next:** integrate session binding into route-aware order creation, then cancellation and fulfillment batches; add Worker/D1 failure-injection and lifecycle tests. The migration is not a runtime feature by itself, and no production migration was run.

## One-edge journey runtime checkpoint — 2026-11-05

Route-aware checkout now creates a one-hop order-scoped journey and immutable path snapshot atomically with stock reservation/order/intent. Cancellation terminalizes only the bound session after stock restoration and cancellation audit; fulfillment terminalizes it after commission allocation and immutable fulfilled evidence. The final sentinels require the matching journey facts, and fulfillment replay checks terminal journey evidence. Ordinary orders and legacy route intents without journey IDs remain compatible.

Worker/D1 RPC tests cover one-hop binding, two independent sessions sharing one reusable route edge, cancellation isolation/stock restoration, and successful fulfillment terminalization. CircleCI passed on `17902a5d8d141dd9f802d9ea921a905c505c0ff5`.

Next P1: implement server-side multi-hop resolver and authenticated downstream append, then prove path immutability, forks/replay prevention and injected-failure rollback in Worker/D1. No multi-hop behavior is claimed yet.


## Multi-hop stockout route resolver and checkout checkpoint — 2026-11-05

The one-edge runtime checkpoint above is superseded for route resolution and checkout by commit `1305dc5b54babe756fe166794860089ea577d9ed`.

1. Public route discovery composes existing authenticated route edges into selectable paths ending at an active in-stock product, preserving exact merchant/product handoff and canonical identity/year.
2. Server journey start resolves a unique path from the selected first edge to the selected terminal edge, bounded to four positions, rejects cycles/ambiguity, and persists ordered hops.
3. Storefront sends the starting and terminal edge IDs. Checkout validates the persisted path and binds the order to the terminal edge and full-path snapshot in the same D1 batch as order creation and stock reservation.
4. Worker RPC exercises A→B→C through merchant B's authenticated route creation and final merchant C fulfillment. CircleCI passed for `1305dc5b54babe756fe166794860089ea577d9ed`.

Next gates: inject failure at each journey write and prove batch rollback; test concurrent route changes/forks and idempotent replays; prove remote/production D1 semantics; then implement referral entitlement attribution over all saved hops. Route-path persistence is not proof that referral rewards are calculated or settled. No financial writes or production migration were run.


## Journey atomicity and concurrent append verification — 2026-11-05

The latest Worker/D1 test checkpoint is commit `e908469cd6933dd3246b9a6a2ea4a4abcdc741f6` (CircleCI passed).

- Injected journey-start event failure proves session/hop batch rollback.
- Injected checkout journey-event failure proves order, stock reservation, route intent and session state all roll back; retry with the same order key succeeds after fault removal.
- Concurrent authenticated appends to one predecessor produce exactly one successor.
- Journey hop insert SQL now repeats critical ownership, stockout, identity, eligibility and terminal stock checks at the write boundary.

These tests use local Wrangler D1 only. Remote/production D1 concurrency remains a separate gate. Remaining work: expand failure injection across cancellation/fulfillment write boundaries and implement full-path referral attribution/settlement without releasing held reserves or paying rewards prematurely.


### Referral attribution implementation order

1. Compose verified registration ancestry and persisted full-path merchant attribution in a pure planner.
2. Add a server-side settlement evidence loader that binds both sources to the same fulfilled order, allocation, reserve, customer and final executing merchant.
3. Add read-only reconciliation preview and deterministic idempotency key derivation.
4. Implement reward + surplus rows and reserve reclassification in one guarded D1 batch, preserving the shared 40% cap.
5. Inject failures at each write boundary; verify complete rollback and duplicate replay before considering any payout workflow.

Pure planning is not financial settlement. Payout remains a separate approval gate.


### Referral settlement evidence reader gate — 2026-11-05

The next implementation gate is an owner-only, read-only D1 reader accepting an order ID, not beneficiary IDs. It must prove exactly one fulfilled allocation under the 2.5% rate and 50/20/20/10 split versions; exact held TAHAWY component accruals; exact reserved referral minor-unit pool; verified registration ancestry from persisted edge rows; and, where applicable, the complete order-bound stockout journey and hash-reconstructed path snapshot. Only a stable evidence digest and a pure attribution preview may leave this gate. The reader does not authorize writes. Before a writer is designed, CI plus D1 tamper/failure tests must validate this boundary.

The read-only evidence reader must treat a zero referral pool as a valid no-reserve case, reject any reserve in that case, map persisted reserve fields explicitly, and verify the exact append-only journey fulfillment event. CI success is necessary but does not replace live D1 adversarial verification.

The read-only evidence preview has now passed the Worker/local-D1 RPC harness for ordinary, one-hop and multi-hop orders, including non-owner denial and no-write state-count checks. Remaining before any settlement writer: adversarial evidence-corruption tests, deterministic replay checks and write-boundary rollback tests.

The Worker/D1 local RPC verification gate now includes ordinary, one-hop and multi-hop order previews, tampered snapshot rejection, missing terminal fulfillment-event rejection, repeat-preview digest determinism, and before/after checks proving no financial table row counts change. Continue with reserve/ancestry tamper tests and independent review; do not implement or enable settlement writes until all read-only evidence gates pass.


## Referral evidence preview hardening checkpoint — 2026-11-05

The owner-only preview now detects existing reward, surplus, settlement-header and reserve-reclassification materialization before returning a fresh plan. It uses the bounded order-customer ancestry loader (64-edge ceiling; all statuses; fail-closed on missing identity, invalid edge, cycle or read failure), and requires exactly one intent/session/fulfillment-evidence row for route-bound orders. Worker/local-D1 tests cover reserve/accrual tampering, held ancestry, existing preparing settlement, missing fulfillment event/evidence, deterministic digest and full financial/surplus/reclassification before/after snapshots. CircleCI passed commit 7484b9cb297e34c534418163f130d762fb93ed63.

**Next gate:** independent review of the read-only loader and adversarial fixture coverage, then design—not activate—an atomic idempotent writer with full rollback and duplicate-replay tests. The writer must consume only the verified evidence digest and reserve identity; no payout or reserve release is authorized by this checkpoint. Local D1 is not production D1 concurrency proof.


## Repository-wide inventory checkpoint — 2026-11-05

The current evidence-based snapshot is recorded in `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md` at commit `ee9af26d8e5de6484cddc873fa5fe46488f1e7aa`. It supersedes older structural counts for the current branch snapshot only; historical audit notes remain historical evidence.

- Recursive tree: 906 files; 199 under `src/`; 64 `tests/*.test.ts`; 33 under `docs/`; 142 numbered SQL migrations.
- GitHub returned 69 branches and 53 open PRs; all 53 open PRs were Draft at the snapshot. Working branch HEAD was `f6f53282d8564d7d60149f1aea2af956959f5bff`.
- Working branch differs substantially from `main`; no mass merge, branch deletion, force push, or migration renumbering is authorized by this inventory.
- The current migration prefix collisions are `0116`×2, `0117`×2, `0118`×3, `0119`×2, `0122`×2, `0123`×2. Seven additional filenames exist beyond one file per duplicated prefix. Older counts of 135 and 128 migrations are stale for this snapshot.
- Finance/route successor stack to reconcile in dependency order: #60 → #64 → #65 → #66 → #68 → #69 → #70 → #72. PR #67 is an earlier writer candidate; #71 is described as superseded historical evidence. Keep all Drafts unmerged until exact-diff, dependency, and CI review.
- Exact-head CircleCI status for the audited working branch was success. This is not production D1 concurrency or production acceptance.

**Revised Phase 0 exit gate:** complete branch/PR dependency graph with a per-PR disposition; exact-SHA checks; migration inventory; and one atomic work register. Do not publish whole-project percentages until this denominator is reconciled.


## P0 follow-on — Buyer-paid commission snapshot integration (2026-11-05)

1. Keep the new pure buyer-paid arithmetic helper isolated until its exact-head CI passes.
2. Implement the immutable order snapshot using `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md`; do not repurpose `orders.total_minor` because migration 0009 binds it to merchant gross.
3. Add database insert/immutability guards and legacy-null compatibility; add Worker/D1 tests for clean and populated upgrades and idempotent replay.
4. Integrate storefront checkout display and order response fields without changing merchant-listed price.
5. Bind fulfillment allocation to the immutable gross/rate/split snapshot; keep payment collection and payout disabled.
6. Reconcile the historical 1% → 2.5% append-only restatement independently; do not rewrite existing allocation rows.
7. Recheck exact-head CI and local D1 migration apply-twice behavior before marking this work complete.

**Blocking policy details:** ordinary sale payer = buyer for the full 2.50% fee; internal split = 50/20/20/10. Auction rate/payer/allocation remain unconfirmed and outside this implementation sequence.


## Buyer-paid 2.5% order snapshot — implementation checkpoint (2026-11-05)

**Implementation status on the working branch:** coordinated arithmetic, schema, API, idempotency, and storefront work has been authored and exact-head CI has passed on earlier implementation checkpoints. The current integrated design is:

- Policy: ordinary sale 250 basis points; payer = buyer for the entire fee; seller fee = zero; internal split = 50/20/20/10.
- Price semantics: `orders.total_minor` and `commission_basis_minor` remain merchant gross. Buyer fee, seller fee, commission total, and buyer payable total are separately snapshotted. The seller net snapshot remains merchant gross.
- Migration: `0153_buyer_paid_commission_order_snapshot.sql` keeps legacy rows uninitialized (flag 0 and NULL snapshots), requires a complete approved snapshot for new ordinary orders, and makes the snapshot immutable.
- Runtime: `placeOrder` writes stock reservation, order, buyer-paid commission snapshot and creation evidence in one D1 batch; prior and concurrent idempotent retries return the persisted fee/payable snapshot rather than recalculating it.
- Storefront: checkout displays merchant subtotal, separate buyer-paid 2.5% fee and buyer payable total. Unsupported currencies fail closed pending approved precision metadata.
- Regression coverage: pure arithmetic, SQLite migration guards, schema assertions, API security/adaptation checks and checkout copy assertions.

**Remaining gates (not complete):**
1. Confirm the latest exact-head CircleCI result after the most recent documentation/test commits.
2. Run the complete Bun suite and Wrangler local-D1 migration suite twice in a supported environment; no local run is claimed from this session.
3. Add a populated-database upgrade fixture and verify legacy order history remains unchanged after migration 0153.
4. Bind commission allocation/fulfillment to the immutable order payer/rate/split/gross snapshot; prove no path can allocate from a different price basis or recalculate under a later policy.
5. Run real Worker + D1 adversarial tests for order retries, concurrent stock claims, migration upgrade, and failure rollback. SQLite tests do not prove D1 concurrency.
6. Keep payment collection, receivable posting, reserve release, beneficiary payouts, historical restatement execution and public deployment disabled until their separate approval/evidence gates pass.

The historical 1% → 2.5% workstream now has a pure calculator, an owner-only paginated read preview, and an owner-only immutable preview-record writer. These are planning/evidence records only. They do not create receivables, cash collections, beneficiary payables or TAHAWY movements. Historical financial execution remains a separate blocked gate.


## Fulfillment-to-order-snapshot binding — API checkpoint (2026-11-05)

The fulfillment handler now loads the complete persisted buyer-paid commission snapshot and calls `hasValidBuyerPaidCommissionOrderSnapshot` before either a new fulfillment allocation or a fulfilled-order replay can proceed. The validator checks merchant unit price × quantity, merchant gross and commission basis, policy v4, ordinary-sale kind, 250bp rate version, buyer-full-fee payer version, buyer payer, 50/20/20/10 split version, fee totals, zero seller fee, buyer payable total and seller net. Missing/legacy/partial/mismatched snapshots fail closed before any financial allocation write.

The Worker/D1 fixture orders that exercise fulfillment now carry the same explicit snapshot. The exact working-branch head `8f9a3182a992ece7c7bc6a904317b7df9a449ac9` passed CircleCI, including the complete test suite and actual local Worker/D1 RPC harness.

**Still open:** add a database-level allocation/fulfillment trigger that cross-checks allocation rate/split/gross against the order snapshot (API validation exists; direct SQL bypass protection is not yet complete), and run production-like D1 concurrency tests. Legacy orders without a snapshot remain quarantined from new fulfillment until separately reconciled.


## Database allocation-to-snapshot binding — implemented (2026-11-05)

Added migration `0154_commission_allocation_order_snapshot_guard.sql`. For snapshot-required orders it rejects any commission allocation whose gross, currency, 250bp rate version, 50/20/20/10 split version, fee amount, buyer payer, seller-zero amount, buyer payable total, or seller net differs from the immutable order snapshot. A second trigger prevents a snapshot-required order from entering `fulfilled` unless a matching allocation exists. Legacy orders with flag 0 are not rewritten by this migration; the API continues to fail closed for them.

Regression coverage now includes a valid allocation/fulfillment path and a database-level tamper attempt that bypasses the snapshot immutability trigger in a disposable SQLite fixture, then proves the allocation guard still rejects the mismatch. Local D1 smoke checks assert both new triggers exist. Exact head `d31b3353b0446e897e40f3fb0e7668a61ab18226` passed CircleCI.

Remaining: live/production D1 concurrency, upgrade against a populated copy of production data, and a human-reviewed reconciliation path for legacy accepted orders without snapshots. No payout or payment collection is enabled.


## Legacy snapshot-gap inventory — owner-only reader (2026-11-05)

Added `getOwnerLegacyOrderCommissionSnapshotGapPreview`, a paginated owner-only read-only endpoint over legacy orders whose `commission_snapshot_required=0`. It returns status counts and privacy-minimized order/gross/allocation metadata without customer phone/address. It marks pending/accepted rows for manual review, leaves provenance as `legacy_unknown`, and performs no recalculation, financial write, fulfillment, collection or settlement. Cash evidence is null/unverified.

Exact branch head `4100b99ef1770c2a8a3bd6fb69c274afd28d5c9b` passed CircleCI, including full tests, adaptation checks and local Worker/D1 integration. This reader only inventories legacy gaps; it does not resolve them. Any legacy accepted order must be reviewed individually before fulfillment or financial treatment.


## Database-enforced fulfillment boundary — 2026-11-05

Added a second enforcement layer for the buyer-paid commission snapshot:

- API `updateOrderStatus` now validates every snapshot field against the merchant unit price, quantity, 2.5% gross fee, buyer payer, zero seller fee, split version, buyer payable total and seller net before the fulfilled path proceeds.
- Migration `0153_buyer_paid_commission_order_snapshot.sql` now adds `trg_orders_fulfillment_requires_buyer_commission_snapshot`. A direct SQL status update cannot set an order to `fulfilled` unless its full immutable buyer-paid v4 snapshot is internally consistent.
- Migration `0154_commission_allocation_order_snapshot_guard.sql` additionally binds the allocation row to the order's gross, currency, rate, payer, split, and fee snapshots, and blocks legacy accepted orders without a snapshot.
- Migration tests exercise a valid snapshot, legacy snapshotless order, and deliberately corrupted payable-total row. The local D1 smoke harness and adaptation guard require the new trigger to remain present.

The exact-head CircleCI result must be rechecked after these additions. Legacy accepted orders remain intentionally blocked pending a separately approved evidence-based reconciliation; no historical snapshots or money values are fabricated.

## Ordered-plan reconciliation — 2026-11-05 (supersedes stale checkpoints above)

**Active implementation branch:** `fix/commission-reserve-terminal-states`  
**Exact current head at this checkpoint:** `b8110e7eb9c5797103eb89928e1829badec6b28c` — CircleCI status was pending when this note was written. Do not describe this head as green until its exact status is rechecked.

### Completed since the earlier buyer-paid snapshot checkpoint

1. **Buyer-paid 2.5% snapshot:** migrations 0153/0154 now persist the immutable ordinary-sale buyer-paid snapshot, reject incomplete legacy fulfillment, bind allocations to the exact order snapshot, and prevent direct SQL fulfillment without the complete snapshot. Populated pre-0153 legacy upgrade fixture passed CircleCI at `08948de864be2c6667e73ba74618694277e81fea`; allocation/fulfillment guard and local D1 checks passed at `d31b3353b0446e897e40f3fb0e7668a61ab18226`. This supersedes earlier checklist items saying these fixtures/guards were not yet added.
2. **Local Worker/D1 verification:** the CircleCI workflow runs the complete Bun test suite, local D1 migration smoke test, Cloudflare Worker build, server transport check, and HTTP RPC security harness on this branch. This is disposable local D1 evidence only; remote/production D1 concurrency and populated production backup/restore remain open.
3. **Historical 1%→2.5% preview:** the project has a pure calculator, owner-only paginated read preview, and immutable preview-record writer. The source allocation remains immutable. A later correction removed page-level monetary totals across currencies because historical precision is `legacy_unknown`; the endpoint now reports counts by currency and per-allocation values only. CircleCI passed exact commit `00464a278ff5678838d061a5c4dce262650bf6a8`.
4. **Currency precision diagnostics:** CI pins Bun `1.4.4`, runs an 18-code source-labelled precision probe against local Wrangler/Workerd (`wrangler 4.151.1`), and stores a JSON artifact. Exact commit `578c95f4a9efb88121de8692a44348b7701355c6` passed. Artifact measurements have not been read back in this inspection session, so no runtime/source parity claim is made.
5. **Referral settlement schema:** migrations 0122/0123 and populated legacy fixtures are tested; additional adversarial SQL tests reject invalid component/destination pairing, wrong currency, fractional/unsafe/zero/negative amounts, and duplicate idempotency keys. No runtime settlement writer has been implemented.

### Current policy and financial boundaries

- New ordinary sales use 2.5% (250bp) of eligible gross value, separate from merchant-listed price; the buyer pays the fee. New allocations use 50/20/20/10. New writes using 1% are blocked. Historical 1% rows remain immutable source facts pending a separate append-only restatement.
- The restatement preview does not create receivables, collect cash, or create beneficiary payables. A retrospective buyer receivable additionally requires order-specific buyer acceptance of the applicable fee terms or another documented lawful basis. Owner approval of the new rate alone is insufficient.
- Currency precision remains a P0 gate. Current product/order creation is EGP-only. Historical records without source-time precision are `legacy_unknown`; do not use current Intl metadata to invent their historical exponent.
- Referral rewards remain held. No reserve release, cash payout, live-currency settlement, SWENETR issuance, historical balance mutation, or production deployment is enabled.

### Remaining sequence

1. Recheck exact-head CI after the current documentation commit; inspect the currency diagnostic artifact through an authenticated CircleCI session before recording measured Bun/Workerd values.
2. Finish the coordinated currency precision migration design and source/licensing review; do not seed or activate a registry until the source bytes, release identity, update/effective-date policy, and immutable source-time tuple are approved.
3. Port a narrow atomic referral settlement writer against the active 0136 journey model only after populated migration and adversarial SQL tests pass. Do not port the competing PR-stack route model or migration 0150/0151 wholesale.
4. Keep retrospective restatement execution blocked until per-order buyer-liability evidence, currency precision provenance, historical beneficiary/Association evidence, and an approved append-only receivable/distribution writer exist.
5. Rehearse populated backup/restore and production-like D1 concurrency in a permitted disposable environment before any production financial operation.

### PR/branch safety

The referral/settlement PR branches `#60–#72` remain Draft review material and are divergent from the active working branch. Migration prefixes 0150 and 0151 contain competing incompatible proposals across those stacks. No PR or branch was merged, retargeted, force-pushed, or deleted during this work. See `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md` for the exact comparison matrix.


## 2026-11-05 — Owner-confirmed four-subpath referral model

The owner confirmed two separate 20% mechanisms: vertical referral (10% merchant + 10% customer) and horizontal referral (10% merchant + 10% customer). If one subpath is absent, redistribute its share only to the other verified subpath within the same mechanism. If neither subpath has an eligible beneficiary, route that mechanism's full 20% to SWENETR Budget Surplus. Never transfer between vertical and horizontal pools. Invalid/incomplete evidence is not absence and must remain held for review.

Preserve vertical descending entitlement weights: each lower level receives half the immediately higher level (1:1/2:1/4… from root to leaf). The current splitter uses the opposite direction and requires correction. Preserve equal horizontal merchant distribution among prior eligible merchants, excluding the final executing merchant. Customer-horizontal and merchant-vertical attribution must each have independent trusted evidence.

Current-code audit: only customer registration ancestry and horizontal merchant-route attribution are present; merchant-vertical and customer-horizontal paths are not yet represented. The branch's V2 helper violates the clarified rule by transferring between vertical and horizontal pools; migration 0157 also requires that superseded V2. Preserve historical V1/V2 snapshots. Implement a new append-only rule version, four-path evidence model, corrected allocation/replay/audit logic and full tests before enabling new production writes. No production migration, settlement, payout or restatement is authorized.


### Owner clarification — vertical direction and horizontal attribution — 2026-11-05

The owner-approved directional rule is that descendants nearer the executor receive higher vertical referral shares; the explicitly recorded three-position ratio is **1:2:4** from root toward the nearer descendant. The owner example has four eligible ancestors before the executor, but the exact fourth weight is not unambiguously recorded. Do not assume 1:2:4:8 without confirmation. This supersedes the 4:2:1 direction for new policy design, but does not yet specify a complete four-ancestor algorithm.

Horizontal referral attribution is derived from the persisted **order journey/route**, not a referral code. The order-bound journey is the source of truth for participating merchants and their roles. Exclude the final executing merchant from horizontal merchant rewards. Do not require or invent a horizontal referral code. Where the journey does not establish a customer-path beneficiary or is incomplete/ambiguous, keep that subpath held for review; do not infer absence or invent attribution.


## 2026-11-06 — Superseding correction: no horizontal customer referral

The 2026-11-05 four-subpath section above is retained as historical context only and is superseded for all new V3 design and implementation. The controlling model has exactly three paths: vertical merchant ancestry, vertical customer ancestry, and horizontal merchant order-journey attribution. There is no horizontal customer path or customer sharing commission. The horizontal 20% pool is merchant-only, equally apportioned among verified prior route merchants, excluding the final executing merchant. Verified absence routes that mechanism's amount to its own Budget Surplus destination; incomplete/unverified evidence holds it. The vertical 20% mechanism retains its separate merchant/customer registration-ancestry logic. No value moves between vertical and horizontal mechanisms.

The current code/test contract is recorded in `src/lib/commerce/referral-v3-order-evidence.ts`, `src/lib/commerce/referral-v3-settlement-plan.ts`, and `tests/referral-channel-rule-version-migration.test.ts`: unsupported `horizontalCustomer` input is rejected and canonical snapshots contain only the three allowed paths. V3 persistence/writer/replay activation remains blocked; no payout, settlement, or production deployment is authorized.


## 2026-11-06 — P0-A follow-on: foreign-currency product display, separated from deal currency

The owner clarified that FX is needed only for a customer-facing indicative equivalent of a product/deal price in the customer's selected/home display currency. Commission, commission/financial reports, reserves, wallets, settlement and payout do not use FX; all commission entitlements remain in the deal currency and reports stay partitioned by currency.

The ordered work is:

1. Preserve the existing rule that deal currency is the legally applicable local currency for the place where the deal is concluded. Model customer display currency separately; do not infer that the buyer's home currency is the deal currency.
2. Complete the versioned currency precision registry and licensing/reuse review for currencies actually required. No seed or non-EGP financial writer activation before approval.
3. Extend product creation to accept only registry-approved currencies and persist immutable original price/currency/precision-release context.
4. Extend order creation to snapshot the product/deal currency and precision release while preserving stockout route evidence, idempotency, order/commission currency equality and the current 2.5% buyer-paid commission policy.
5. Add customer display-currency preference and an isolated indicative quote read path. It must not write `currency_conversions` or any financial ledger and must fail back to the original price when a quote is stale, missing or unsupported.
6. Validate source licensing, timestamp/freshness, pair coverage, fallback and display rounding; then add focused and populated-database tests.

The full design and the unresolved distinction between a foreign-currency display and a change to the transaction-currency policy are documented in `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md`. No code/schema/financial/history/provider/deployment change is authorized by this planning entry.


## 2026-11-07 — P0-A current implementation checkpoint

The older FX planning section above remains the ordered architecture plan, but its status is updated as follows:

- Financial reporting and generic comparison FX writes are retired. Application writer and migration 0158 both reject new writes; historical conversion records remain immutable/read-only.
- Storefront and merchant dashboard now use the shared fail-closed listed-price formatter. EGP retains the existing two-digit display; non-EGP values without approved precision are suppressed rather than shown as raw minor-unit integers.
- No customer display-currency preference, production-approved provider, display quote cache/read model, or live indicative converted price exists.
- Product creation and order placement remain EGP-only; migration 0153's EGP guards and migration 0154's order/allocation currency equality remain intact.
- Continue in this order: (1) source reuse/licensing and precision authority evidence, (2) immutable precision release/entry/activation design and populated migration tests, (3) explicit deal-currency policy reconciliation only if necessary, (4) customer display-currency preference, (5) isolated display-only quote/read model with freshness/fallback/provenance, (6) exact-head CI and review.
- Do not reuse `currency_conversions`, financial `exchange_rate_snapshots`, or TAHAWY FX helpers for display quotes. Do not enable non-EGP products/orders or remove EGP guards before the full registry-backed migration and tests are approved.
- The current documentation updates are not deployment authorization. CircleCI status for the final head must be checked before recording verification.


## 2026-11-07 — P0-A FX/precision current checkpoint and next dependency

The P0-A workstream remains **IN PROGRESS**, but its implementation boundary is now materially tighter. This checkpoint supersedes earlier P0-A notes wherever they describe reporting/comparison writers as active, TAHAWY FX claims as available, or the old runtime precision helper as an accounting authority.

### Verified implementation and safeguards

- Financial reporting and generic comparison conversion writes are retired. The application writer rejects both purposes before database access; migration 0158 blocks direct SQL inserts. Historical conversion rows remain immutable/read-only.
- The retired conversion writer no longer contains unreachable precision-resolution or insert logic. Its compatibility export is typed as permanently rejecting; historical conversion lookup is read-only.
- Runtime `Intl` precision is exposed only through `getRuntimeCurrencyFractionDigits` as diagnostic/presentation metadata. Legacy financial conversion idempotency and TAHAWY FX arithmetic modules are explicitly deprecated and are not approved production or display paths.
- Product creation remains EGP-only and uses two minor digits. Order placement rejects non-EGP products before price/commission calculation and before stock reservation. Shared storefront/dashboard formatting suppresses unapproved foreign minor-unit integers.
- New TAHAWY aggregation claims are EGP/two-digit only at both application and SQL boundaries: migration 0159 rejects FX evidence; migration 0160 enforces EGP plus exactly two minor digits. Both guards affect new claims only. Historical foreign-currency claims remain unchanged, and exact compensating reversals remain possible.
- Test coverage now includes the retired-writer no-DB boundary, historical read-only conversion lookup, stale reporting-service assertion correction, product/order EGP gates, migration 0160 positive/negative cases, and exact reversal of a historical foreign-currency TAHAWY claim.

**Exact-head evidence:** branch head `3f5de10a5b2cdf9f3503113b0261f2555445f31a`; CircleCI `ci/circleci: verify` = **success**: https://app.circleci.com/workflow/56679f70-a66c-4846-85f7-dcc39c8796a8/job/9233df23-c12b-4915-a848-2b47b55f82c3. This is configured CI evidence, not production D1 concurrency, legal readiness, or deployment acceptance. No local Bun execution is claimed.

### Remaining ordered P0-A gates

1. Obtain written reuse/licensing clearance for the chosen authoritative currency precision source and for the FX quote source/data rights. SIX remains the preferred technical authority for ISO 4217 maintenance; free download does not itself settle commercial embedding, redistribution, storage, or public API rights. CBE/Frankfurter source rights remain separate.
2. Only after gate 1, finalize the immutable precision release/entry/activation contract, including exact source hash/version, licence evidence, effective intervals, and owner approval. Keep historical rows without authenticated provenance in `legacy_unknown`.
3. Design the forward-only precision tuple propagation from product/order to allocation, commission children, reserves, referral/Association rewards, Budget Surplus and TAHAWY claims/reversals. Preserve the existing EGP gates, buyer-paid 250bp snapshot, 50/20/20/10 conservation, immutable history and reserve protections until the new contract and populated migration tests are approved.
4. Define and persist the customer's explicit display-currency preference without inferring settlement currency from IP, device language, or locale.
5. Implement a separate read-only indicative product-display quote/cache with approved source, pair coverage, direct/inverse/cross method, observation/fetch timestamps, freshness/stale handling, source attribution and original-price fallback. Never reuse `currency_conversions`, financial `exchange_rate_snapshots`, TAHAWY FX helpers, or financial ledgers.
6. Add precision-aware original-currency formatting and optional converted-equivalent display. The formatter must receive a server-validated `(currency, minorDigits, precision_release_id)` tuple; it must not resolve accounting precision itself. A missing/stale quote means original price only, not transaction or ledger conversion.
7. Re-run full migration, populated-history, commission/reserve, TAHAWY, order-race, and exact-head CI suites. D1-specific concurrency remains a separate gate. No deployment, public exposure, provider credential, settlement, payout, or historical backfill is authorized by this sequence.

**Current blocker:** gate 1 requires external written licensing/reuse evidence. Do not seed a registry, add precision-release columns, enable foreign-currency commerce, or activate an FX provider while that evidence is absent. Other unrelated implementation work must continue only if it does not bypass or reorder this P0 dependency.


## 2026-11-07 — P1 referral V3 atomic-fulfillment guard hardening checkpoint

**Scope:** Continue P1 referral-ledger preparation without changing the live V2 fulfillment path or enabling V3 settlement/payout.

**Completed in this checkpoint:**
- Added six-family legacy V2 materialization checks to the V3 enrollment preflight and repeated them in a `BEFORE INSERT` enrollment trigger in migration 0168. The V3 ownership handoff therefore fails closed if legacy settlement/reclassification/reward/referral-surplus facts already exist.
- Extended the referral reserve UPDATE lock to check both `OLD.allocation_id` and `NEW.allocation_id`. The global reserve identity guard in migration 0033 already prevents reassignment in the current schema; the V3 check is defense-in-depth and its isolated regression disables only the generic guard to prove the V3 guard independently blocks a destination move.
- Required distinct opaque TypeScript capabilities for all four atomic-batch guards: vertical ancestry, horizontal route, horizontal eligibility, and terminal invariant. The composer cannot accept a structurally ordinary D1 statement in any mandatory guard slot through normal typed code. Guard builders expose these branded return types and accept ordinary D1 `prepare().bind()` adapters.
- Corrected atomic-composer test fixtures to use canonical enrollment/evidence INSERT SQL and complete bind contracts.
- Audited TAHAWY-only referral entitlement coverage. Current V2 commission component accruals preserve component-level TAHAWY, but recipient-level transaction-referral TAHAWY is not represented in `transaction_referral_rewards` or accepted by the aggregation-book source contract. Zero-minor referral pools remain outside reserve-backed V3 enrollment. This is recorded as an unresolved accounting design gate; no entitlement or payout behavior was changed.

**Exact-head verification:** `fix/commission-reserve-terminal-states` at `853ae05f557860567fb7ee932e99c634a7221c4e`; CircleCI `ci/circleci: verify` = **success**. No local Bun run, hosted D1 concurrency test, production deployment, V3 live-handler integration, reserve mutation, payout, or issuance is claimed.

**Next ordered gates:** (1) close the TAHAWY-only referral entitlement design without inventing minor-unit reserve value; (2) complete hosted D1 concurrent-request validation; (3) build the production integration adapter around the existing `updateOrderStatus` SQL while preserving V2 compatibility; (4) run populated-migration and end-to-end rollback/replay tests; (5) only after all evidence and explicit release approval, consider V3 activation. Keep V2 live until these gates pass.

## 2026-11-08 — P1 V3 opt-in fulfillment adapter and replay-compatibility checkpoint

**Completed without changing the live default:** the shared `buildReferralV3FulfillmentBatchPlan` now composes the same accepted-order preflight, original source-pool allocation, V3 enrollment, eligibility/component writes, fulfillment transition, route evidence, reserve, evidence snapshot, and four mandatory SQL guards into the caller-owned fulfillment batch. `updateOrderStatus` uses this planner only when the protected Worker binding is exactly `"true"`; absent or noncanonical values retain the V2 path. An enabled V3 preflight/build failure rejects fulfillment before writes and does not silently fall back to V2.

**Compatibility correction:** fulfilled-order replay now detects a V3 enrollment and validates its immutable original vertical/horizontal minor and TAHAWY source pools against the original 50/20/20/10 calculation, allocation fields, rule versions, and bound evidence snapshot. It no longer reapplies V2's sole-available-path transfer to V3 source pools. Legacy non-enrolled allocations keep the existing V2 replay resolver.

**Verified in the SQLite migration fixture and exact-head CI:** verified-absent and verified-present two-hop routes use the shared planner; phantom-route, route-drift, and role-drift mutations abort and roll back the whole batch; V3 enrollment blocks legacy V2 referral writers and locks the reserve; settlement source pools and replay compatibility are regression-tested. CircleCI `ci/circleci: verify` passed on exact source head `293ee1458f4d75b24487ca2bafffa4de268ebb9e`; the subsequent audit-document update also passed on `25295160d6cf9853e5028564a43a7645e6829086`.

**Still blocked / not claimed:** the TAHAWY-only recipient-entitlement design gate remains open; hosted D1 transaction/concurrency behavior and deployed Worker execution have not been verified; no Worker binding was configured, V3 was not activated, and no reward payout or reserve release occurred.

**Next ordered gates:** (1) resolve the TAHAWY-only referral entitlement and aggregation-book contract; (2) run hosted D1 concurrent-request and rollback tests; (3) exercise the opt-in server-function branch in a controlled Worker/D1 environment with the binding still disabled by default; (4) complete populated-history/replay/rollback verification; (5) request explicit release approval before any activation. Keep V2 as the default live path.

### Follow-up evidence — local Worker RPC branch is now exercised — 2026-11-08

The opt-in server-function test gate in the prior checkpoint is now complete for the **built local Worker + disposable local D1 emulator**. The HTTP/RPC harness starts a second Worker using a dedicated test-only config with the exact V3 opt-in binding, fulfills a vertical-only referral fixture through the actual `updateOrderStatus` RPC, verifies original 5/5 source pools and V2/V3 ledger isolation, and successfully retries the fulfilled order without changing persisted state. CircleCI passed on `3058d73964f7b33984c94cec9e5f50177634e006`.

This does not close the separate hosted D1 concurrency/transaction-isolation gate or authorize production binding configuration. **Revised next order:** (1) resolve the TAHAWY-only referral recipient/aggregation-book design; (2) validate rollback and concurrent requests against hosted D1 or an adapter-faithful remote test environment; (3) complete populated-history migration/replay tests; (4) verify production Worker configuration remains default-off; (5) obtain explicit release approval before any activation. No production binding, payout, or reserve release is authorized.

### Local V3 Worker concurrency evidence — 2026-11-08

The built-Worker RPC harness now forces two opt-in V3 fulfillment requests to complete their accepted-order pre-read before either continues. Exactly one transition commits; the other request is rejected without duplicate or partial allocation/enrollment/evidence/reserve/component/audit writes. The 5/5 source pools and held reserve remain unchanged. Exact-head CircleCI passed on `81ac31577f4a9d2388e6f55d0186e16c92ab9f0a`.

This advances only the **local Worker + local D1 emulator** gate. Do not mark hosted D1 concurrency complete. The next release gates remain the TAHAWY-only recipient/aggregation design, hosted D1 isolation/concurrency, populated-history replay/rollback, production default-off configuration verification, and explicit owner release approval.

### Populated legacy V2 ownership boundary regression — 2026-11-08

Migration 0168 is now tested after seeding each of its six protected V2 materialization families. Each family independently blocks V3 enrollment while preserving the pre-existing row. CircleCI passed on `5ebf9e9492c5f4041b00b5cbab1f2fc2202fdce6`. This closes the SQLite migration-trigger coverage gap for pre-existing V2 referral facts; it is not a full historical migration rehearsal or hosted D1 proof.

### Default-off tracked Worker configuration verified — 2026-11-08

The feature-flag regression now asserts that every tracked non-test Wrangler configuration omits the V3 binding; only the dedicated local RPC test config sets exact `"true"` with the dummy D1 identifier. CircleCI passed on `a549978b5a77e575e42b10ea08962f34c4e2b481`. This does not inspect platform-generated deployment variables; preserve the production default-off boundary.

### Owner decision and implementation — V3 referral-line TAHAWY aggregation — 2026-11-08

Horizontal merchant-referral TAHAWY is approved for the same account-scoped TAHAWY aggregation book as vertical registration-referral TAHAWY. Migration 0171 extends the book with an immutable V3 settlement-line source identity and preserves historical claims/reversals. SQL guards require a committed V3 settlement, fulfilled order, reward disposition, exact recipient and exact dual-unit/currency facts, and an unreleased referral reserve. The account API derives these facts server-side. An owner-only preparation endpoint persists the settlement/evidence plan without paying or releasing anything.

The built local Worker RPC regression proves owner preparation, beneficiary claim, idempotent replay, cross-account denial, and preservation of the held referral reserve/component accruals and untouched referral Budget Surplus. CircleCI passed on `0676954922ad2297614648bf8d392e39704dc783`.

Next gates: hosted D1 concurrency/transaction-isolation evidence, platform-generated production variable inspection, and separate owner/legal/accounting approval before any reserve release, payout, issuance, or cash movement. Keep V3 non-live.


### V3 TAHAWY reserve-conservation guard — 2026-11-08

A second SQL-boundary check was added after the initial V3 source integration: a `referral_v3_settlement_line` claim now also requires the still-reserved referral reserve amount to equal the sum of the immutable vertical and horizontal source pools. This closes the direct-SQL/API-bypass gap; API-side checks alone are not the financial integrity boundary. Migration `0172_tahawy_v3_aggregation_reserve_conservation.sql` adds the guard, and `tests/tahawy-aggregation-v3-source.test.ts` proves that an underfunded reserve (499 against source pools totaling 500) is rejected without creating a claim. CircleCI `ci/circleci: verify` passed on exact test commit `db99f58cc510f1875caf8de307eb518c81d8be5e` (migration commit `185fae5575e8ead40fbc34286000e4e70b25d8ee` also passed).

The reserve remains held; this is a claim-integrity check, not reserve release or payout. Hosted D1 concurrency/transaction isolation and deployed Worker configuration remain unverified.


### V3 TAHAWY source-reserve lock — 2026-11-08

Migration 0173 now prevents a referral reserve linked to a claimed V3 TAHAWY aggregation source from being released, reclassified, reduced, reassigned, or deleted. Tests cover each attempted mutation and verify the original held reserve remains intact. Exact CircleCI `ci/circleci: verify` passed on `d401016e6c5b9fc1ac95ea04ac246188e38c4f09`. Hosted D1 semantics and production configuration remain separate unverified gates; V3 remains opt-in and no payout path is enabled.

### V3 TAHAWY reserve-lock regression expansion — 2026-11-08

The focused reserve-lock fixture now mirrors the production V3 settlement-to-reserve foreign key and exercises the full protected identity boundary after a beneficiary claim: release, amount reduction, bucket reclassification, reason mutation, allocation reassignment, primary-key replacement (rejected by the settlement foreign key), and deletion. Each attempted mutation is rejected and the original held reserve remains unchanged. Exact-head CircleCI `ci/circleci: verify` passed on `6e37d413ad4cff04f98406edb30852d4041e52d5`.

This remains SQLite migration/trigger evidence. It does not establish hosted D1 transaction isolation, production-generated Worker variable state, payout, reserve release, or V3 activation. Continue with populated-history/replay rollback coverage and obtain a hosted D1 or adapter-faithful remote concurrency result before considering any release gate.

### Populated TAHAWY aggregation-book V3 migration preservation — 2026-11-08

Migration 0171 is now exercised with both a pre-existing historical claim and its matching compensating reversal seeded before the table rebuild. The test compares every persisted aggregation-book column and row before and after the migration, verifies the reversal still references the original claim, and requires `PRAGMA foreign_key_check` to return no violations. CircleCI `ci/circleci: verify` passed on exact test head `27b980dc57237c1e3c7f0f928c8dc8cfb2ea27f4` (the initial claim/reversal fixture also passed on `5a8496063d84c1d3b7de44147e03f00cbb3d2052`).

This closes a focused historical-row preservation gap for the 0171 aggregation-book rebuild; it is not a full production-sized historical migration rehearsal and does not establish hosted D1 behavior. Next: extend the same populated-history approach to the V3 settlement/reserve migration chain and run migration rollback/replay plus hosted D1 concurrency validation. Keep V3 opt-in and V2 default.

### Populated V3 settlement/reserve migration guard preservation — 2026-11-08

The V3 reserve-guard regression now seeds a fulfilled order, committed settlement, beneficiary reward line, held referral reserve, and matching TAHAWY aggregation claim **before** applying migrations 0172 and 0173. It snapshots the complete rows in the reserve, settlement, settlement-line, and aggregation-book tables, applies both guard migrations, and asserts every row remains unchanged plus a clean foreign-key check. CircleCI `ci/circleci: verify` passed on exact test head `e0f7141cba95663b1c8ee7eff58b0b70469947fb`.

This is populated SQLite migration evidence for the 0172/0173 trigger additions; it is not a production-sized D1 rehearsal, migration rollback test, or hosted D1 concurrency result. Continue with replay/rollback safety and hosted D1/adapter-faithful remote validation. Keep V3 opt-in and V2 default.

### V3 TAHAWY guards included in the local D1 migration smoke test — 2026-11-08

Extended `scripts/test-d1-local.sh` to verify that Wrangler's local D1 migration run installs the TAHAWY aggregation book and V3 settlement/source tables, the required source-identity and amount columns, and the 0172/0173 reserve-conservation and post-claim reserve-lock triggers. The smoke test also inspects trigger SQL to confirm that conservation reconciles both vertical and horizontal source pools and that the reserve lock protects status, bucket, reason, allocation identity, and amount.

CircleCI `ci/circleci: verify` passed on exact head `f498a509c6a4c03b087b40a64e9089175725a829`; that workflow includes two consecutive local D1 migration applications, migration-ledger completeness checks, the full Bun test suite, the local D1 smoke test, and the Cloudflare Worker/production builds. This is **local D1 emulator** evidence only; it does not establish hosted D1 behavior, production data compatibility, or concurrency isolation. No remote database was targeted or modified.

### TAHAWY single-reversal invariant audit — 2026-11-08

A focused audit of the TAHAWY aggregation-book migration chain confirmed that migration 0171 already creates the unique index `uq_tahawy_aggregation_single_reversal` on `compensates_entry_id`. Therefore a second reversal for the same claim is already rejected at the database boundary, even when it uses a different idempotency key. The regression now explicitly attempts that duplicate and asserts the unique-index rejection; the local D1 migration smoke test also verifies that the named unique index is present after Wrangler applies the migration chain. No additional migration is required. A temporary redundant trigger experiment was removed before treating it as part of the implementation.

The reversal remains an append-only accounting fact and does not itself authorize reserve release; the post-claim reserve lock remains in force pending a separately reviewed compensating workflow. This audit does not establish hosted D1 concurrency or production configuration. V3 remains opt-in and V2 remains the default.

### TAHAWY compensating-reversal evidence completeness — 2026-11-08

A focused review of the existing exact-reversal trigger found that it matched account, route, source identity, both amount representations, currency precision, FX evidence, and policy version, but did not bind `choice_confirmed_at` to the original claim. Migration 0175 recreates the trigger with a null-safe equality check for that timestamp. The regression first attempts a reversal with an altered choice-confirmation timestamp and confirms rejection, then accepts the exact reversal and confirms the existing unique index rejects a second reversal for the same claim. The local D1 smoke test inspects the installed trigger SQL for the timestamp comparison.

No new payout or reserve-release behavior is introduced. The reserve remains locked after a claim; a reversal is an accounting correction, not release authorization. V3 remains opt-in; hosted D1 concurrency and production configuration remain separate unverified gates.

### V3 TAHAWY source-pool conservation enforced at the SQL commit boundary — 2026-11-08

A direct-SQL integrity gap was identified in migration 0167: its settlement commit trigger enforced exact minor-unit source-pool totals, but explicitly left exact TAHAWY source-pool conservation to the TypeScript writer. A caller bypassing that writer could therefore attempt to commit line rows whose TAHAWY totals did not equal the immutable vertical and horizontal source pools.

Migration 0176 replaces the commit guard and performs exact decimal-string addition in SQLite using a recursive digit-wise CTE. It does not cast TAHAWY amounts to SQLite INTEGER or REAL, so values beyond signed 64-bit range remain exact. The guard now rejects a commit unless both TAHAWY source pools reconcile independently, in addition to the existing minor-unit conservation and transfer-origin checks. For a full-pool transfer, it also rejects any source-origin TAHAWY line left in the source mechanism.

The regressions seed source pools larger than 64-bit and insert TAHAWY lines directly through SQL while preserving the minor-unit totals. A split of (10^36 − 1) plus 1 exercises carry across the full decimal width and is accepted only when the exact pool total is preserved; a deliberately over-accounted variant is rejected and leaves the settlement preparing and the reserve held. The local Wrangler D1 smoke test checks that the installed commit trigger contains the recursive arbitrary-precision guard. Adjacent writer regressions also reject a different conserved plan reusing an already-committed idempotency key, prove that committed settlement/transfer/line facts cannot be updated or deleted, and confirm that exact same-plan replay remains idempotent. Exact-head CircleCI `ci/circleci: verify` passed on `b22564d467dcfc48f8caeb7f2b28c9f2a20036a2`.

This closes the SQL commit-boundary conservation gap in the local migration/test evidence. It does not prove hosted D1 concurrency or production deployment behavior. V3 remains opt-in, V2 remains the default, and this change authorizes no payout or reserve release.

### TAHAWY-only referral entitlement — owner-approved implementation (2026-11-08)

The owner approved a dedicated TAHAWY hold ledger, separate from the cash commission_reserves table. TAHAWY remains a non-spendable accounting unit: creating a hold is not a payout, claim, FX conversion, or cash reserve.

**Implemented and CI-verified:**
- Migration 0177 adds append-only commission_referral_v3_tahawy_holds and commission_referral_v3_tahawy_hold_lines. Migration 0178 adds the settlement hold reference and its SQL integrity guard; migration 0179 requires that exact held TAHAWY source pool and source-mechanism line before a V3 aggregation claim can be inserted. Each hold binds one V3 enrollment, fulfilled order, immutable evidence snapshot/hash, allocation identity, policy version, and idempotency key.
- The hold header preserves the vertical and horizontal TAHAWY source pools as canonical decimal strings. Each positive source pool must have exactly one matching hold line; zero pools must have no line. The database commit guard rejects incomplete or extra lines before the hold can transition from preparing to held.
- Database triggers reject non-cashless allocations, mismatched allocation/enrollment/source values, missing or mismatched evidence, unfulfilled orders, legacy postings, and any attempt to mutate or delete held facts.
- V3 enrollment now accepts a positive TAHAWY source pool when both minor-unit pools are zero. It still rejects an allocation whose cash and TAHAWY source pools are all zero. No one-minor-unit placeholder or FX conversion is introduced.
- persistReferralV3TahawyOnlyHold writes the header, exact source lines, and held transition in one D1 batch; it uses exact readback to resolve retries and lost acknowledgements. It creates no cash reserve and posts no rewards.

**Mixed-unit integration added:** migration 0178 adds nullable tahawy_hold_id to the existing cash-backed V3 settlement header and requires an exact held TAHAWY ledger reference whenever either TAHAWY source pool is positive. The cash-backed settlement writer now creates the TAHAWY hold header, exact vertical/horizontal hold lines, and held transition in the same atomic D1 batch as the settlement, then verifies the immutable hold and reference on readback. A zero-TAHAWY settlement must not carry a hold reference. The existing cash reserve remains required only for the positive minor-unit pool; the TAHAWY hold remains a separate ledger and is never represented by cash.

**Claim/reversal linkage added:** migration 0179 replaces the V3 aggregation reserve-conservation guard so a claim from a cash-backed mixed-unit settlement line must resolve through the immutable line → committed settlement → held TAHAWY header → exact source-mechanism hold line, while also retaining the exact held cash-reserve check. The claim is therefore rejected if the hold is absent, not held, attached to another allocation/order, missing its source line, or carrying a different source-pool amount. Existing reversal constraints continue to require an exact compensating reversal of the original claim, including source identity, amounts, currency precision, FX evidence, policy version, and choice-confirmation timestamp. The cash and TAHAWY records remain independently immutable.

**Cashless TAHAWY-only settlement and claim path added:** migration 0180 creates dedicated append-only TAHAWY-only settlement headers, source-attributed beneficiary lines, and complete-pool transfer facts. It extends the existing account-scoped `tahawy_aggregation_book_entries` source contract with `referral_v3_tahawy_only_settlement_line`; a claim must preserve `source_amount_minor='0'`, the original EGP source currency, exact beneficiary identity, fulfilled order, committed cashless settlement, held TAHAWY source pool, and exact source-mechanism hold line. The reversal trigger continues to require exact compensation of the original claim, including its confirmation timestamp. No cash reserve, FX conversion, or placeholder minor unit is created.

**Fulfillment integration added:** V3 enrollment and the atomic fulfillment composer now accept a positive TAHAWY referral pool when both cash minor-unit pools are zero. The terminal invariant accepts this state only when the referral cash reserve is absent and the TAHAWY source pools remain positive and match the allocation. The existing opt-in owner settlement preparation branches to the cashless writer for this case; it persists evidence, hold, source-attributed lines, and committed settlement using exact decimal-string conservation. The authenticated beneficiary choice endpoint now reads these cashless lines and records them in the same account-scoped aggregation book used by other TAHAWY sources.

**Regression coverage added:** tests cover atomic cashless fulfillment acceptance, no-cash-reserve terminal invariants, exact source-line and transfer conservation, replay/idempotency, evidence-bound beneficiaries, same-account claim, cross-account rejection, exact reversal, and unchanged cash reserves. The local Worker RPC security harness now exercises a one-minor-unit EGP sale whose rounded cash commission is zero but whose exact TAHAWY commission is positive; it fulfills the order, prepares the cashless settlement, records the beneficiary claim, and verifies idempotent replay and cross-account denial. CircleCI `ci/circleci: verify` passed on exact code/test/RPC head `fb096b73704ea2eb346263faa832f2025f18b8f5`: https://app.circleci.com/workflow/110cc0b0-1254-46d1-bc2c-8aa81047d0ff/job/69be85d0-c0fa-4fd1-9bd8-c8c701615f2d. The configured full Bun suite, local Wrangler D1 migration/smoke checks, and local Worker RPC security harness passed.

**Verification boundary and remaining gates:** this is CI plus SQLite/local Wrangler D1 and local Worker RPC evidence, not hosted D1 concurrency/isolation or production deployment verification. TAHAWY claims remain internal accounting choices only: no SWENETR issuance, live-currency transfer, conversion, payout, cash-reserve release, or V3 activation is enabled. V3 remains opt-in and V2 remains the default. Hosted D1 concurrency, production Worker default-off configuration, populated-history migration/replay validation, legal/accounting readiness, and explicit owner release approval remain open. Earlier notes in this document describing the cashless recipient/claim path as unimplemented are historical checkpoints and are superseded by this section.


### Horizontal stockout entitlement and explicit merchant restock — implementation verified (2026-11-08)

The earlier P1 design status saying persistence and Worker integration were not implemented is superseded by the current branch:

- Migration 0162 implements merchant/canonical-product stockout episodes and append-only restock events. The database opens an episode only when aggregate inventory across the merchant's non-deleted listings reaches zero; cancellation stock restoration does not close it. A valid explicit merchant-restock or new-listing-stock event closes the episode; a later stockout receives the next episode number.
- `restockMerchantProduct` is a merchant-authenticated endpoint requiring ownership, positive integer quantity, and UUID idempotency key. Stock update and immutable event are committed in one D1 batch. The episode-close trigger binds the restock event to the exact merchant/canonical product.
- Migrations 0163–0164 persist horizontal eligibility decisions with the prior fulfilled-sales count, aggregate stock, stockout episode, count-before, sequence, result/reason, route hop, order/allocation, and immutable evidence snapshot. SQL independently checks current fulfilled sales, exact verified identity, route membership, aggregate inventory, open episode, remaining allowance, and sequence uniqueness.
- Fulfillment evaluates each prior merchant independently and excludes the final executing merchant. The exact canonical product and three prior fulfilled sales are required. The next three qualifying entitlement reservations are permitted during an open stockout episode; the fourth is rejected. Restock closes the episode and resets the next episode's count. The separate three-route-attempt cap is not reused as the entitlement counter.
- The eligibility decision row is the durable entitlement reservation event, committed atomically with the fulfilled order/allocation and held referral reserve. Owner-only V2 materialization and V3 settlement later create held reward destinations from that immutable beneficiary set. No payout or reserve release is implied by the decision or materialization.
- Tests cover aggregate stock across listings, cancellation restoration, explicit restock/new-listing closure, immutable restock evidence, three-sale qualification, three post-stockout slots, restock reset, executor exclusion, equal horizontal distribution, and settlement evidence. The local Worker RPC harness now tests restock success, exact replay, changed-payload rejection, cross-merchant denial, and episode closure.
- CircleCI `ci/circleci: verify` passed on exact code/test/RPC head `d8540df935b65752801bb4d5e6b0bb90ad847e85`: https://app.circleci.com/workflow/de17771a-13a9-417e-9137-2ff92e4958a0/job/9b30d3e2-c3bf-4060-bcb4-830e20563cde.

**Remaining gate:** hosted D1 concurrency/isolation for simultaneous entitlement reservations and restock/fulfillment races is not yet proven. Local SQLite/Wrangler D1 and Worker RPC evidence is not production acceptance. V3 remains opt-in; V2 remains default.


**Concurrent restock replay correction — 2026-11-08:** the local Worker RPC harness now sends two identical restock calls concurrently. This exposed a zero-affected-row path where the losing request did not throw and was incorrectly returned as failed. `restockMerchantProduct` now performs exact idempotency readback on that path and returns the already-committed event as `repeated: true`. CircleCI passed on exact code/test/RPC head `cf167ebf9694f3637a021fe5f218dbbca4f4d1a8`. This closes the local identical-request replay case only; hosted D1 concurrent transaction behavior remains a separate release gate.


### P0-A — Customer display-currency preference and provider-neutral FX quote boundary — 2026-11-08

**Implemented and CI-verified on the active branch; no FX source activated.**

- Customer-only display currency preference is stored independently from commerce/accounting currency. NULL means original merchant-listed price only. The allowlist is EGP plus the 18 direct CBE display currencies; role and allowlist constraints are enforced in migration 0181 and authenticated API handlers.
- The customer account page explicitly states that the preference does not change merchant price, order currency, commission, collection, settlement, or payout. Product cards continue to use the original merchant-listed currency/amount formatter; no converted amount is rendered.
- A provider-neutral, read-only quote contract validates the exact requested target, source ID, pinned HTTPS provider host, bounded metadata, exact BigInt rational rate, timezone-qualified publication/retrieval timestamps, retrieval ordering, source class, market session, freshness, and direct/non-derived status. Commercial source approval is checked before adapter invocation. CBE is the sole owner-approved display source; the remaining nine candidates stay blocked.
- Exact presentation arithmetic and lossless decimal-token-to-rational parsing are isolated pure helpers with focused tests. A future adapter must preserve the provider's original decimal token; it must not coerce a JS number back to text and claim lossless precision.
- ExchangeRate.dev is the strongest candidate found so far for display-only commercial use: its current Terms allow Free-plan commercial display with visible linked credit, while prohibiting raw/derived data redistribution without a separate agreement. EGP upstream provenance, EGP pair availability, caching conditions, and current plan-document consistency remain unverified; it is therefore blocked in the runtime policy.
- Daleelak Free lacks the commercial licence; ExchangeRate-API Open prohibits redistribution/programmatic exposure; CBE/Frankfurter/AllRatesToday remain blocked under their respective unresolved rights/provenance conditions.

**Verification:** CircleCI ci/circleci: verify passed on the latest architecture checkpoint preceding this note; the code/test changes are covered by exact-head CircleCI runs. No live provider request, key registration, cache, scheduled ingestion, customer conversion, financial writer, public deployment, or production FX path was enabled.

**Next ordered gates:** (1) obtain provider-written confirmation of ExchangeRate.dev EGP upstream provenance/rights and product-display caching conditions, or identify another source with explicit equivalent rights; (2) perform a bounded, authorized EGP/USD API response inspection only after source approval; (3) implement a server-only adapter preserving raw decimal tokens and provider observation metadata; (4) fixture-test EGP directness, stale/fallback/derived behavior, rate limits, attribution, and original-price fallback; (5) add customer-facing converted display only after the provider gate and UI review. Do not change order/commission/ledger/reserve/wallet/settlement/payout currency behavior.


A new source-level isolation regression scans the authenticated commerce API, currency-conversion writer, commission allocators, TAHAWY FX legacy helper, and V3 fulfillment/settlement modules. It rejects direct imports of any customer FX display quote, freshness, source-policy, or display arithmetic module. This is a guard against accidental future coupling; it does not replace runtime authorization or prove indirect dependency graphs.


### CBE display-result runtime gate closed by default

A final boundary audit found that the existing CBE-specific pure quote builder and amount composer predated the provider-neutral source-policy gate. The CBE transport reader remains available for isolated source inspection and parser tests, but the final customer-facing result composer now calls assertFxDisplaySourceApproved("cbe_official_page") before returning any converted amount. Since CBE remains blocked in the current commercial-rights policy, valid USD/JPY display-result attempts fail closed; unsupported/EGP identity targets still return no secondary amount, and stale observations are rejected. Tests were changed to assert this blocked state rather than imply that a customer amount is currently available. The separate CBE quote-shape and arithmetic tests remain for future approved-source work.


The customer account display-currency settings page now follows the site's persisted language preference (`swenetr-language`) and renders Arabic RTL or English LTR copy, including currency names, labels, explanatory text, save feedback, and navigation. Non-Arabic selections use the site's existing English fallback. This closes the earlier Arabic-only page gap without changing the stored preference/API contract or enabling converted prices.


The FX isolation regression's explicit scan set has been expanded to include the general currency-conversion engine, commission restatement previews/summaries, budget-surplus access, referral distribution and settlement evidence/plans/destinations, TAHAWY aggregation, FX conversion evidence, gold-reference conversion, fulfilled-order reporting conversion, and the V3 enrollment/evidence/fulfillment/settlement writers and planners. It still checks direct source imports only, not runtime dynamic loading or transitive module graphs.


## 2026-11-08 — Apply the user's owner-approved CBE display-only decision

The prior user decision was retrieved and applied to the runtime policy: treat CBE's public government-published data as available for SWENETR's limited indicative product-price display without waiting for separate written permission. This is an owner-accepted operational risk assumption, **not** a legal conclusion or proof that CBE grants a commercial redistribution licence. The permitted scope is only an indicative secondary price display; it does not authorize transaction pricing, binding quotes, orders, financial records, commissions, ledgers, reserves, wallets, settlement, or payouts.

The CBE official source policy is now the sole approved source (`cbe_official_page`, reason `owner_accepted_limited_indicative_display_risk`). Its existing CBE parser/provider and display quote/result path may be used for a direct EGP→foreign indicative display, using the already-established CBE Sell side and CLDR-49 target precision. All other nine reviewed provider candidates remain blocked.

**Explicit storage constraint from the same decision:** no caching and no persistent storage of CBE rate snapshots. A future customer display request must fetch one CBE observation for that request, validate its publication date and source evidence, compute the display amount in memory, return the result, and discard the observation. Do not add D1/KV/R2 storage, Cache API, edge cache, in-memory cross-request cache, scheduled ingestion, or rate snapshot tables unless the user separately authorizes that change. Avoid repeated fetches within one page load: one observation should serve all eligible EGP products in that response.

Current implementation status: source policy and pure display-result boundary now reflect the owner decision, and tests again verify CBE USD Sell-side and JPY-per-100 result composition. The product listing/API is **not yet wired** to fetch CBE or return converted prices. No customer-facing converted amount is currently rendered, and no cache/storage was introduced. Before wiring the page, add a server-only authenticated customer read path that fetches CBE once per request, returns optional display amounts only for the saved preference and eligible EGP products, and always falls back to the original merchant-listed price if the fetch/validation/target pair fails. Keep the CBE API key-free direct page reader as it is; do not introduce an aggregator key for this approved CBE path.


## 2026-11-08 — No-cache CBE customer product-display path wired

Implemented the first customer-facing display path under the owner-approved CBE-only scope:
- `listProducts` now checks the signed-in user's customer role and saved display preference. Anonymous users, merchants, suppliers, customers with NULL preference, EGP preference, or unsupported currency receive the original product rows only.
- For an authenticated customer with an approved foreign display preference, the server performs exactly one direct CBE official-rates fetch for that product-list request. The observation is held only in request memory and used for all eligible EGP products in that response; no rate cache, database table, KV/R2, Cache API, scheduled ingestion, or cross-request memory cache was added.
- The personalized response is marked `Cache-Control: private, no-store`. If the CBE fetch, freshness validation, target currency, rate selection, or arithmetic fails, the API returns the original product rows unchanged.
- A pure enrichment helper adds only optional `display_price_minor`, `display_currency`, `display_rate_date`, and `display_rate_side="sell"` fields. It preserves `price_minor` and `currency` exactly, skips non-EGP/unsafe/unsupported amounts, and rejects display amounts beyond JavaScript safe integer precision.
- The store card shows the original merchant-listed price as primary and a secondary “indicative CBE Sell-side” amount with the CBE source link and rate date. The order action still uses the original product price/currency; no converted amount is sent into checkout or any financial writer.
- Account display preference page now supports Arabic RTL and English LTR using the saved site language.

The financial isolation regression keeps the display enrichment and CBE quote modules out of commission, ledger, reserve, wallet, settlement, referral, TAHAWY, and financial conversion writers. The commerce API test asserts that the CBE fetch is confined to the product-list handler, occurs once per request, uses `private, no-store`, and introduces no writes or cache calls.

**Verification:** pending exact-head CircleCI for this wiring change. No visual browser/E2E test is claimed. CBE rate snapshots are not stored or cached.


## 2026-11-08 — Customer product-list CBE display integration

The customer storefront read path is now wired for the previously owner-approved, limited CBE display-only scope. `listProducts` first loads the original merchant-listed products, then checks the authenticated session and `customer` role, reads that customer's nullable display-currency preference, and exits unchanged for anonymous users, non-customers, NULL preference, EGP identity, or an unsupported code. For an opted-in customer with a supported foreign display currency, it sets `Cache-Control: private, no-store`, fetches the CBE Official Exchange Rates page exactly once for that server request, and enriches eligible EGP products in memory using the validated CBE Sell-side quote and CLDR-49 presentation precision. It does not persist or cache the rate observation. All original `price_minor` and `currency` fields remain unchanged; non-EGP products remain unchanged; unavailable, stale, unsupported, or invalid quotes omit only the secondary amount and retain the merchant price.

The home product cards now show the merchant-listed price as the primary amount and, only when the optional server result exists, a secondary approximate amount with CBE Sell-side attribution and publication date. The CBE source link points to the official CBE rates page. No checkout/order/commission/ledger/reserve/wallet/settlement/payout code was changed. The customer's preference remains a presentation setting only and is not copied into any transaction record.

Regression coverage now includes the pure enrichment helper (original-price immutability, non-EGP preservation, EGP identity/unsupported currency fallback, unsafe amount fallback, stale observation fallback) and a source-level API guard (single CBE fetch and enrichment call, customer-role gate, allowlist check, private no-store header, no database writes or Cache API). The exact-head CircleCI run for the current integration checkpoint must be recorded separately after the latest test change. No browser visual/E2E test or production deployment is claimed.

**Operational constraint:** direct CBE retrieval occurs once per opted-in customer product-list request, with no cross-request cache. Do not add shared cache, persistence, scheduled ingestion, rate tables, or aggregator provider without a separate owner decision. The display amount is informational only and must never flow into order placement or financial calculations.



## 2026-11-09 — Buyer-paid order snapshot integrity follow-up

**Phase placement:** Phase 2 (schema/migration integrity) and Phase 4 (commission facts and immutable ledgers). This is a focused hardening task; it does not authorize historical reconciliation or financial activation.

- Migration 0182 adds a defense-in-depth immutable guard for the buyer-paid order's product, merchant, quantity, unit price, gross total, commission basis, currency, referral code, and canonical product identity. The guard applies only to `commission_snapshot_required=1`; legacy rows remain unchanged.
- The regression test now correctly enumerates numbered SQL migrations, directly attempts canonical-product identity mutation, and verifies that the separate migration-0070 `customer_user_id` immutable identity guard also rejects account-link changes.
- Runtime validation of persisted buyer-paid commission snapshots now explicitly requires EGP, in addition to the migration's EGP insert guard and immutable currency protection. `updateOrderStatus` passes the persisted currency to the validator; a USD mutation fixture is rejected.
- CircleCI `ci/circleci: verify` passed for the test correction `400938c4256eceb1c208197dee2b9093513d5b1a`, customer-identity regression `ab2a1b2affd327996e7c8470ab164221d64aa918`, and currency-validation code/test head `961203f423a25b88378187e8716a1f79967512f6` (also documentation head `99b04010c087560b7b3c14332b625cde1e33c73b`).
- The latest documentation-only branch head is checked separately; never infer its CI status from an earlier code/test head.
- **Next ordered checks:** (1) verify the newest documentation head's CircleCI result; (2) continue read-only review of order creation/idempotency replay and the complete snapshot read path; (3) retain the legacy-order no-rewrite/reconciliation gate; (4) do not enable collection, reserve release, payout, production D1 migration, merge, or deployment without the separate owner approval.
- **Evidence boundary:** green CI covers the configured full Bun test suite, local D1 migration smoke harness, Worker build and configured RPC/security checks on the tested code head. It does not establish hosted/production D1 concurrency, payment collection, legal readiness, or production financial readiness.


## 2026-11-09 — Idempotent retry snapshot revalidation

Added a fail-closed check to the order-placement replay path. The prior-order lookup now retrieves all persisted buyer-paid snapshot fields; a retry for a row marked `commission_snapshot_required=1` must pass the same runtime validator used by fulfillment, including currency, gross, commission basis, rate/payer/split versions, fee, buyer payable total, and seller net. Invalid stored snapshots are rejected without recalculation or new order creation. Legacy rows with the flag off remain unchanged. Code commit `d6ff69cc0d98c68f049af69a5a464b6483ee1595`; CircleCI passed for this code commit and plan/documentation head `4330844abeb9c0c786ff1b43f8233e81d03a2f1b`. A dedicated RPC regression that injects a corrupted prior snapshot remains a follow-up. This is a read-only validation guard and does not change settlement or payment behavior.


## 2026-11-09 — Order idempotency identity immutability

Phase 3 follow-up: migration 0060's unique partial index prevents duplicate live keys but does not make a committed order's key immutable. Added migration 0183 to reject all changes to `orders.idempotency_key`; this prevents clearing/replacing the key from invalidating the original retry identity. The migration does not backfill legacy NULL values. The buyer-paid order integrity regression now inserts a non-NULL key and verifies replacement rejection. Commits `62d37936ac424dc7bca420063ef224440d5d0b44`, `3f00b81d8710e59b3df3c3ae49965850282633e6`, `385fdc157c091b03d0ee85700d4b01d41a0af552`; CircleCI passed for migration commit `62d37936ac424dc7bca420063ef224440d5d0b44`, trigger-test commit `3f00b81d8710e59b3df3c3ae49965850282633e6`, and non-NULL-key regression commit `385fdc157c091b03d0ee85700d4b01d41a0af552`.


### Registration referral rule-version snapshot check — 2026-11-09

The order's `referral_tree_rule_version` is independently frozen by migration 0161. Extended the order integrity regression to attempt a v1→v2 rewrite and require the database guard to reject it. Test commit `6e06b0856b3f462fa1f2cf1b8162260e568d9eac`; CircleCI passed for that test commit and documentation head `3d1bce676d13d05434e6bb1939ff20f578f89ec9`. This is regression coverage for the existing rule snapshot; it does not change the weighting algorithm or historical rows.


The 0183 regression also verifies that a legacy NULL `idempotency_key` stays NULL and cannot be initialized after insertion. Test commit `ea902366a4ef45895630e0389f597582df1b00e1` passed CircleCI; the later integrated Worker/D1 regression and documentation head `aca3b6c3020c34f2534ced93bc6e1eb1eb2f2402` also passed.


### Corrupted buyer snapshot retry through local Worker RPC — 2026-11-09

Added a test-only fault injection to `scripts/test-http-rpc-security.mjs`: after a same-key order is persisted, the disposable local D1 fixture drops the commission snapshot immutability trigger, tampers with the stored buyer fee, and retries the original `placeOrder` request. Acceptance requires a controlled failure and unchanged stock/order/event counts. This exercises the API replay validator through the built Worker, beyond pure arithmetic tests. Commit `ede708072de3a30f5b60040c665630b02f379cf3`; CircleCI passed on exact branch head `aca3b6c3020c34f2534ced93bc6e1eb1eb2f2402`, including this regression. The trigger drop/corruption is confined to the disposable local test database.


### 2026-11-09 — Cashless V3 TAHAWY hold/settlement immutable-fact coverage

Extended `tests/referral-v3-tahawy-only-settlement.test.ts` to attack all persisted source facts after the fixture reaches `held`/`committed`: hold header, hold lines, settlement header, and reward lines. Updates and deletes must fail under migrations 0177/0180, with foreign keys remaining valid. Test commit `c825957740ca1830b7fb0d82c037c4672df33a69`; CircleCI passed on exact branch head `ac4c2c310a97e82999af091071a2d76cac477132`. This is coverage only, not a settlement or payout change.


### TAHAWY V3 reversal compensation — ordered design gate (2026-11-09)

The current claim/reversal regression gates now cover cashless and cash-backed V3 referral lines, including competing idempotency keys. The next financial design gate is recorded in `docs/TAHAWY-V3-COMPENSATING-WORKFLOW-DESIGN.md`.

**Order:** (1) preserve current fail-closed triggers and unique source-claim index; (2) owner selects whether reversal permanently consumes the source, releases backing without reopening, or permits a new successor entitlement; (3) define independent authorization, append-only disposition ledger, exact cash/TAHAWY conservation, idempotency, recovery and audit; (4) add populated local D1 and Worker/RPC acceptance tests; (5) only then consider schema/API/UI implementation.

**Status:** design gate documented; owner outcome not selected; no implementation or financial state change authorized. Do not infer a release destination, reuse the original source identity, or reopen a reversed source.


## 2026-11-09 — Owner decision: TAHAWY V3 reversal compensation outcome B

**Decision recorded:** after a verified compensating reversal, release each backing instrument to its exact original entitlement destination without reopening the original source for another TAHAWY aggregation claim.

- Cash-backed V3: return the cash reserve only to its immutable original source entitlement ledger/account, and return the independent TAHAWY hold only to its exact originating TAHAWY source pool. These are separate accounting legs and must reconcile independently.
- Cashless V3: return only the independent TAHAWY hold to its exact originating TAHAWY source pool. Never create or mutate a cash reserve for a cashless source.
- The original source claim identity remains permanently occupied by the original claim; release does not restore claimability or create a successor entitlement.
- The released backing is not a wallet credit, payout, TAHAWY issuance, FX conversion, project-share transfer, merchant payable, or Budget Surplus posting.
- Missing destination identity, partial consumption, inconsistent source facts, stale approval, or failed reconciliation must block execution rather than select a fallback destination.

**Ordered dependencies:** (1) preserve existing fail-closed triggers and unique source-claim index; (2) specify requester/independent approver/accounting executor permissions; (3) define canonical approval snapshot/hash and append-only disposition/audit records; (4) define atomic D1 execution or recoverable outbox if a cross-system boundary exists; (5) build cash-backed and cashless populated local D1 + authenticated Worker/RPC acceptance tests for authorization, exact destination, conservation, idempotency, concurrency, retries, and crash recovery; (6) only after those gates consider schema/API/UI implementation.

**Status:** owner policy decision approved; detailed design and test planning authorized. Existing schema, endpoints, triggers, balances, reserves, holds, payout, issuance, and production state are unchanged. No financial movement, migration, merge, or deployment is authorized.


## 2026-11-09 — TAHAWY compensation design refinement: line-level return only

A read-only schema review of migrations 0177, 0179, and 0180 identified an important granularity constraint before implementation:

- The cash-backed V3 settlement has one aggregate commission reserve for the combined vertical and horizontal source pools, while its beneficiary reward lines carry individual amount_minor and amount_tahawy values.
- The independent TAHAWY hold is allocation-level; each hold line represents an entire mechanism source pool. Aggregation claims, however, reference individual settlement reward lines.
- Therefore a reversal for one beneficiary line may return only that exact line's cash amount (if cash-backed) and TAHAWY amount to their respective original entitlement destinations. It must not release the whole reserve or the whole TAHAWY mechanism hold.
- Other beneficiaries' active claims and unclaimed lines remain backed. The reserve and hold remain immutable evidence of the aggregate reservation; a separate append-only V3 compensation return journal must account for line-level returns and the remaining held/unallocated balances.
- Cashless V3 has no cash leg and must never create a commission reserve. The TAHAWY return is limited to the exact reversed line and its original vertical/horizontal mechanism.
- Existing reserve-lock and hold-immutability controls stay fail-closed. No direct reserve status update or hold mutation is authorized by the B decision alone.

**Next design dependency:** inspect the complete V3 reserve-balance projection and any existing beneficiary cash-entitlement destination before selecting exact tables/columns. If no compatible destination ledger exists, specify a dedicated append-only return ledger and its balance projection. The compensation case, per-instrument return legs, approval snapshot/hash, and accounting projection must be designed before migration/API work.



## 2026-11-09 — TAHAWY V3 compensation return-ledger specification

The detailed design is recorded in docs/TAHAWY-V3-COMPENSATION-RETURN-LEDGER-SPEC.md. It resolves the accounting granularity: a reversed aggregation claim refers to one beneficiary reward line, while the cash reserve is settlement-level and the TAHAWY hold is allocation-level. Therefore a return must be line-specific, not a release of the aggregate reserve/hold.

The proposed return journal records a cash-entitlement leg only for cash-backed lines (exact line amount_minor) and a TAHAWY source-pool leg for the exact vertical/horizontal mechanism (exact line amount_tahawy). Cashless lines create only the TAHAWY leg and must never create/touch commission_reserves. The original claim/source identity remains consumed. Existing reserve and hold rows remain immutable historical evidence; a V3-specific balance projection must show returned versus still-backed amounts without unlocking other lines.

The generic reserve reclassification path has not been proven compatible with V3 settlement identifiers and destination rules. Do not reuse it or modify reserve/hold triggers by inference. The next design task is to inspect and reconcile all V3 settlement-line totals and define the original cash-entitlement and TAHAWY pool destination identities. No schema/API implementation or financial movement is authorized yet.


## 2026-11-09 — V3 compensation preserves dual source-mechanism identity

Read-only inspection of the V3 source-aware persistence contract confirmed that each settlement line can retain distinct original source mechanisms for cash and TAHAWY, while also recording an effective mechanism after an approved sole-available-path transfer. The compensation journal must therefore route the cash return by source_mechanism_minor and the TAHAWY return by source_mechanism_tahawy. It must never route either leg by effective_mechanism. Cross-mechanism transfer fixtures are now a required acceptance case.


## 2026-11-09 — V3 compensation identity and owner authorization verified

The source-attribution helper independently projects minor-unit and TAHAWY origins, pairs native/transferred segments, and may persist multiple rows for one semantic beneficiary/subpath. Compensation must bind to the exact persisted source-line ID and must not aggregate sibling rows. Each return leg routes by its own source mechanism; effective mechanism is not authoritative for restoration.

The existing owner-only V3 settlement endpoint uses the authenticated actor ID, bindings().SWENETR_OWNER_USER_ID, and canReadBudgetSurplus. The compensation approval gate should reuse that fail-closed owner identity check. The ordinary customer/merchant/supplier role union is not an owner authorization source.


## 2026-11-09 — V3 compensation destination and event-sourcing refinement

The inspected V3 path does not currently materialize a separate beneficiary cash-entitlement ledger or mutable TAHAWY pool account. The proposed V3 compensation return journal must therefore act as the explicit source-linked entitlement-return ledger: cash keyed to exact beneficiary + persisted source-line identity, TAHAWY keyed to exact enrollment/allocation + original source mechanism. These are internal accounting destinations, not wallets.

The case header, approval, state-transition events, and return legs must be append-only. Derive current case state and returned/net balances from journals rather than rewriting immutable source/hold facts. Approval is owner-only through the existing SWENETR_OWNER_USER_ID + canReadBudgetSurplus guard; requester and approver must differ.


## 2026-11-09 — Compensation return legs follow positive persisted instrument segments

The V3 source-aware materializer independently projects cash and TAHAWY origins and may persist a segment with one instrument amount equal to zero. Compensation must create return entries only for positive instrument amounts; never insert zero-value legs. Cash-backed TAHAWY origin is source_mechanism_tahawy, cash origin is source_mechanism_minor; cashless TAHAWY origin is source_mechanism and cash must remain zero. Effective mechanism is never the return destination.


## 2026-11-09 — Compensation workflow must create reversal atomically

The audited commerce API contains the beneficiary claim writer but no production reversal writer; existing reversal behavior is represented by SQL/test fixtures. The compensation design therefore cannot depend on a reversal that the application cannot create. Add a beneficiary case-request endpoint and configured-owner approval/execution endpoint. The executor must create the exact reversal from persisted claim facts and all positive line-level return legs in one atomic D1 transaction. Any failure rolls back both; an existing reversal is an audit/reconciliation case, never a second reversal.


## Architecture-first reprioritization — 2026-11-17

**Owner direction:** Prioritize the coherent SWENETR system architecture and its dependency order over isolated implementation throughput. This is an execution-priority change; it does not delete approved product concepts, relax existing financial/security invariants, authorize production actions, or claim that documented architecture is implemented.

### Operating rule

Until the architecture baseline below is reconciled, do not start unrelated feature expansion or add another parallel subsystem merely because an implementation task is available. Continue only work that closes a verified safety defect, preserves an existing invariant, or is explicitly required to establish the architecture baseline. Existing commits and implementation evidence remain intact.

### Architecture priority queue

**A0 — Authoritative product/source baseline (P0; first).**
- Establish the authoritative application source, active branch/ref, platform bindings, migration history, and branch divergence. Keep `fix/commission-reserve-terminal-states` as the working branch; do not merge, mirror, reset, or treat `main` as equivalent without owner authorization.
- Reconcile the master plan, architecture execution order, AI-agent platform architecture, source inventory, execution register, business rules and IP registry. Identify stale, duplicated, contradictory and superseded statements; preserve historical evidence while publishing one current decision per invariant.
- Produce a source-to-architecture map: each existing domain, server entrypoint, database table/migration, route/UI surface, test and CI gate must be classified as implemented, partial, planned, blocked or unverified.
- Exit evidence: one dated architecture baseline and a discrepancy register; no unsupported completion percentages.

**A1 — Domain model and bounded contexts (P0).**
Define the canonical domain boundaries and ownership of facts before expanding features:
1. Identity, authentication, person/customer, merchant, supplier and business verification.
2. Merchant/store, canonical product/specification, channel, inventory and stock.
3. Customer intent, order, order lines/snapshots, fulfillment and returns.
4. Transaction route/journey, merchant handoff, substitution and stockout recovery.
5. Commission policy/version, attribution, eligibility, reserve, reward entitlement, reversal and settlement.
6. Association eligibility and distribution.
7. TAHAWY aggregation/compensation, live-currency wallet boundary and Budget Surplus.
8. Agent identity, capability, mission/task, approval, effect execution, verification and reconciliation.
9. Audit, disputes, legal jurisdiction, connector permissions and platform governance.
- For each context specify its authoritative writer, read models, immutable facts, lifecycle/state machine, cross-context events/commands and forbidden direct writes.
- Exit evidence: context map, canonical entity glossary, ownership matrix and context-interaction diagram.

**A2 — Cross-domain invariants and state machines (P0).**
- Specify order and inventory transitions; one active route per order; journey-scoped reroute caps; exact product identity; consent for material changes.
- Specify commission snapshot and lifecycle, 2.5% gross-sale basis, buyer-paid separation from merchant price, 50/20/20/10 allocation, referral path eligibility and equal horizontal split rules.
- Specify reserve/reward/hold/compensation conservation and terminal-state behavior; keep every financial instrument and ledger isolated.
- Specify agent mission/task/dispatch/lease/effect/review/reconciliation transitions, tenant scope, human approval and no-blind-retry rules.
- Exit evidence: state diagrams, invariant catalogue, transition authorization matrix and negative-path acceptance criteria.

**A3 — Financial and commercial architecture (P0).**
- Build one end-to-end funds-and-entitlements map from order snapshot through commission calculation, reserve, allocation, held entitlement, eligibility, reversal/compensation and any future settlement.
- Explicitly distinguish gross order value, merchant proceeds, project share, referral entitlements, Association, Budget Surplus, TAHAWY units and live-currency balances.
- Define integer precision, rounding, currency snapshots, idempotency, append-only journals, reconciliation ownership and exception handling.
- Keep collection, custody, payouts, live-currency movement, SWENETR issuance/mining and production settlement disabled until separately authorized and legally/accountingly reviewed.
- Exit evidence: ledger relationship diagram, conservation equations, authorization matrix and scenario matrix for success, cancellation, return, partial failure and replay.

**A4 — AI operating model and control plane (P1; depends on A0–A3).**
- Define the central orchestrator, specialist-agent responsibilities, capability registry, service identities, tenant isolation, task DAGs, dispatch/leases, approval tiers, effect adapters, independent verification, reconciliation and human escalation.
- Map each proposed agent action to an existing domain command owned by that domain; agents may not duplicate commerce rules or bypass authenticated server/domain boundaries.
- Separate read, recommend, prepare, request-approval and execute capabilities. Money movement, legal commitments, identity decisions, commission changes, public publishing and destructive actions require explicit policy/owner approval as applicable.
- Exit evidence: agent-to-domain capability matrix, autonomy tiers, failure/recovery model and end-to-end control-plane sequence diagrams.

**A5 — User roles, journeys and experience architecture (P1; depends on A1–A4).**
- Define direct role-specific entry and end-to-end journeys for customer, merchant, supplier/business, owner/admin and authorized human reviewer.
- Connect discovery → product/specification → price/commission disclosure → order → route/fulfillment → return/dispute → entitlement visibility.
- Connect merchant onboarding → verification → store setup → one-time product entry → stock/channels → order execution → dashboard/accounting.
- Define owner control plane separately from public/merchant/customer surfaces; preserve responsive Arabic/English foundations and the approved visual identity.
- Exit evidence: journey maps, screen inventory, permission matrix, service/API contracts and traceability from every screen action to a domain command/query.

**A6 — Integration, data and deployment architecture (P1).**
- Create a connector capability/permission matrix (official API, partner approval, manual/import/export fallback, unavailable/prohibited).
- Define D1/Worker boundaries, migration discipline, outbox/event needs, observability, backup/restore, key custody, staging isolation, rollback and cost controls.
- Treat provider-specific integrations, FX display, POS/barcode, shipping, payments and government services as gated adapters, not assumptions in the core domain.
- Exit evidence: deployment topology, data-flow/trust-boundary diagram, connector register and recovery/operational runbooks.

**A7 — Legal, security, assurance and release architecture (P0 gate before real use; design in parallel).**
- Map jurisdiction-specific privacy, consumer, tax, agency/referral, accounting, payment, retention and dispute obligations.
- Define threat model, least privilege, secret custody, tenant isolation, audit integrity, abuse/fraud controls, incident response and independent meta-audit.
- Define evidence-based acceptance gates for local tests, Worker/D1 integration, hosted D1, provider rehearsal, end-to-end journeys and production readiness.
- Exit evidence: risk register with owners, legal-review checklist, security control matrix, test-evidence matrix and explicit release authorization. Public release remains blocked without the existing owner release command.

### Immediate deliverables (architecture work only)

1. Reconcile the documents and decisions into a single current architecture baseline without deleting historical decisions.
2. Produce the bounded-context/domain ownership map and canonical entity glossary.
3. Produce the cross-domain invariant and state-machine catalogue.
4. Produce the financial/entitlement flow and conservation map.
5. Produce the agent capability-to-domain command map.
6. Produce role-based end-to-end journey maps and traceability.
7. Convert all identified gaps into one dependency-ordered execution register with explicit evidence and human-approval gates.

**Status at entry:** This reprioritization is documented. The deliverables above are not yet complete merely because they are listed here. Existing implementation/test evidence remains scoped to its exact commit and environment. No migration, production configuration, deployment, public exposure, payout or financial movement is authorized by this entry.


## A0 source-to-architecture baseline — first evidence pass — 2026-11-17

The current branch snapshot is mapped in [SWENETR-ARCHITECTURE-BASELINE-20261117.md](./SWENETR-ARCHITECTURE-BASELINE-20261117.md). This is now the dated source-to-domain baseline for A0 planning; it does not supersede the Master Plan's approved product vision, the Governance document's change-intake rules, or the Execution Register's detailed implementation evidence.

**Observed at snapshot commit `cf084ef6756d04b61a5241a9d024a35edee173fe`:**
- Recursive tree: 1,407 entries, 310 `src/` files, 155 `tests/*.test.ts` files, 234 numbered SQL migration files (highest observed prefix 0246), and 95 `docs/` files. The tree response was complete and not truncated.
- Existing commerce source: 80 helper files under `src/lib/commerce/`; the commerce server-function module contains 4,545 lines at this snapshot.
- Existing agent-control-plane source: 61 files under `src/lib/agents/`, 27 agent-named test files, the agent control-plane server-function module, and owner/reviewer routes.
- Current `main` tree is materially smaller (166 `src/` files, 8 test files, 4 migrations); GitHub compare reports the refs diverged. No merge, rebase, cherry-pick, mirror, reset or branch deletion is authorized by this inventory.
- D1 is declared in `app.manifest.json`; R2/KV/Durable Object are not declared. `wrangler.jsonc` describes itself as build/dev configuration with placeholder identity/resource values.

**A0 status:**

**Scoped A0 path audit complete:** all 182 Trade paths across source/tests/migrations/docs were compared with 809 GitHub paths. 158 shared blobs are identical, 15 shared blobs differ, 9 files are Trade-only and 636 are GitHub-only. See the parity register for the full list. Next A0 work is semantic review of the 15 changed files and object-level migration/schema comparison; do not treat the path audit as migration approval.
 first-pass repository/source map completed; authoritative external source parity, branch provenance/merge-base analysis, migration-to-domain ownership, export-level command/query classification, full schema-to-UI traceability and Knowledge/IP/brand registry reconciliation remain OPEN. README source-migration wording is not rewritten until external source parity and platform binding completeness are evidenced.

**Priority correction:** The dated 2026-11-15 no-agent-runtime inventory is historical and must be read with its own post-audit implementation delta. The current working branch contains a substantial agent control-plane foundation; this does not mean every specialist agent, commerce adapter, provider effect, schedule or production route is active.

**Next execution order:** (1) bounded-context ownership matrix; (2) migration-to-context dependency map; (3) commerce and agent API export classification; (4) cross-domain financial/state-machine invariants; (5) route-to-query/command journey traceability; (6) agent capability-to-domain adapter contract. Do not expand feature scope until these contracts are reconciled, except verified safety fixes.



## A1/A5 architecture artifacts — first source-traced pass — 2026-11-17

- [SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md](./SWENETR-BOUNDED-CONTEXT-OWNERSHIP-MATRIX-20261117.md) assigns primary ownership across identity, merchant/product, inventory, orders, routes, commission, vertical/horizontal referral, Association, TAHAWY, Budget Surplus, FX display, owner governance, agent control plane, notifications and audit. It also inventories current API exports and defines cross-context command/event contracts.
- [SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md](./SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md) traces the current public, account, merchant, owner, human-review and agent routes, distinguishes existing surfaces from planned journeys, and identifies the missing supplier/business and complete Store OS paths.
- Two finance-policy conflicts are explicitly OPEN and block new referral-policy writers/settlement changes: registration-tree v1/v2 weighting direction, and the total referral pool versus vertical/horizontal subpath wording. Preserve historical versioned rows; do not choose or rewrite either policy without direct owner reconciliation.
- The route audit identified an API-to-UI gap: `restockMerchantProduct` is exported by the commerce API but was not imported by the inspected `/dashboard` route. The API function's existence does not prove a merchant-facing restock workflow.
- The agent control plane has dedicated routes and a substantial API, but agent-to-domain command adapters remain a separate architecture gate.

**A1/A5 status:** first-pass maps are documented; migration-level ownership, complete export authorization/table-touch mapping, screen-level interaction traceability and all terminal/failure journeys remain open. No new business feature or financial behavior was implemented.


## A2 cross-domain invariants and state machines — first catalogue — 2026-11-17

[SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md](./SWENETR-CROSS-DOMAIN-INVARIANTS-20261117.md) records the current order lifecycle, inventory/stockout boundaries, commission/reserve invariants, Association eligibility, TAHAWY/wallet separation, agent mission/task/effect lifecycles, secret-quarantine fencing and cross-context command contracts.

**Critical owner gates:** referral-tree new-order weighting and total referral pool/subpath semantics are inconsistent across current documents and the latest prior owner direction available to this work. No new referral-policy writer, weighting-default change, V3 settlement policy change or reserve release work may proceed until those exact policies are reconciled. Non-financial architecture work continues.

**A2 status:** first source-backed catalogue created. Full table/trigger inventory, all legacy/V3 finance state transitions, returns/disputes/refunds, populated migration tests and end-to-end journey acceptance remain OPEN.


## A3 financial flow and ledger architecture — first source-backed map — 2026-11-17

[SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md](./SWENETR-FINANCIAL-FLOW-AND-LEDGER-ARCHITECTURE-20261117.md) maps the immutable buyer-paid order snapshot, 2.5% commission calculation, 50/20/20/10 component split, reserve/reclassification, V3 plan/hold, Association, TAHAWY, Budget Surplus, FX-display and retroactive-restatement boundaries.

**Current implementation distinction:** V3 fulfillment code is conditionally wired behind `SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED === "true"`; tracked non-test Wrangler configs omit the flag, while an isolated V3 RPC test config enables it. The owner-only V3 settlement preparation writes a plan and explicitly does not release reserves or pay beneficiaries. This is not production activation.

**Additional P0 owner gate:** V2 broad-mechanism allocation can transfer the combined referral pool to the only available vertical/horizontal mechanism, while the 2026-11-05 policy text says vertical and horizontal pools never transfer to each other. This joins the existing tree-weighting and referral-pool wording conflicts. No referral allocator change or V3 activation until the owner confirms the controlling rule.

**A3 status:** financial flow and ledger ownership are mapped at architecture level. Full SQL writer/trigger inventory, current live V2 vs opt-in V3 state diagram, compensation executor, restatement/receivable legal basis and end-to-end hosted D1 acceptance remain OPEN.


## A4 agent-to-domain authority map — first pass — 2026-11-17

[SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md](./SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md) maps the 14 specified agent families to allowed read/preparation scopes, owning business contexts, conceptual server-only command contracts and risk tiers R0–R5.

**Key finding:** the repository contains a substantial agent control-plane foundation, but its current API/UI is mainly registry, grant, approval, reviewer, health and credential administration. No complete set of operational specialist agents or approved commerce/finance domain adapters is evidenced. Agent execution must not fabricate browser sessions or write domain tables directly.

**A4 status:** capability-to-domain target map created. Current API export authorization/table-touch inventory, adapter implementation, production workload/grant provisioning and provider rehearsal remain OPEN.


## A6 integration, data and deployment boundaries — first pass — 2026-11-17

[SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md](./SWENETR-INTEGRATION-DATA-DEPLOYMENT-ARCHITECTURE-20261117.md) maps the current Worker/D1 topology, optional infrastructure declarations, connector inventory, data trust boundaries, migration/release sequence, secret/key custody and operational evidence gates.

**Key findings:** D1 is declared; R2/KV/Durable Objects are not. Wrangler config is build/dev-only with placeholder identity. CBE display primitives exist but customer-facing FX quote serving is not activated. No payment, shipping, supplier or external notification delivery connector is established. Root-key recovery is documented but not rehearsed. Hosted D1, production Worker, scheduled jobs and public release remain blocked/unverified.

**A6 status:** configuration/connector map created. Exact binding inventory, network-call audit, per-migration SQL ownership map, isolated staging topology and provider recovery drills remain OPEN.


## A7 legal, security, assurance and release gates — first register — 2026-11-17

[SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md](./SWENETR-SECURITY-LEGAL-RELEASE-GATES-20261117.md) defines jurisdictional legal/accounting review areas, identity/API/financial/secret security gates, the evidence ladder, current risk register and mandatory release checklist.

**Release state:** BLOCKED / NOT ACCEPTED. Legal/tax/accounting review, hosted D1, production bindings, root-key restore drill, full end-to-end journeys and explicit owner release authorization are not evidenced. This is a design/control register, not a legal opinion or security certification.

**A7 status:** gate register documented; qualified review and operational drills remain open.



## A0 source identity and parity evidence — 2026-11-17

The primary-source capability matrix is [SWENETR-TRADE-PRIMARY-SOURCE-CAPABILITY-BASELINE-20261117.md](./SWENETR-TRADE-PRIMARY-SOURCE-CAPABILITY-BASELINE-20261117.md). It confirms Trade is a basic commerce storefront with partial identity/product/inventory/order functionality; commission allocation, referral tree/route, Association, TAHAWY, Budget Surplus, customer account history, notifications, supplier onboarding and agent runtime are not present in its inspected source/migration set. Do not describe GitHub-only functionality as live Trade capability.


**Expanded A0 evidence:**

**Semantic migration/runtime finding:** Trade's `0002` differs only by three demo-product seed inserts; GitHub removes those IDs in migration `0007` under reference guards. GitHub's `0005_merchant_association_pool.sql` is a separate migration that bootstraps historical 1% / 50-40-10 commission allocation structures, not Trade's `0005_integrity_guards.sql` and not current policy. GitHub also adds scheduled mission/secret-cleanup handlers and protected owner/admin/root-key bindings. These are target-branch capabilities, not Trade runtime features. Full semantic review of the 15 changed shared files remains OPEN.
 Trade/GitHub inventories are 165/310 source files, 5/157 test files, 5/234 migrations and 11/15 route files. Selected migration hashes show `0002_commerce_core.sql` differs and the two `0005` files have different names/purposes. This is a P0 schema-lineage blocker: never copy or replay migration sequences between the two sources. The full comparison and exact hashes are in the parity register.


[SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md](./SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md) records the owner-approved hierarchy (Trade primary, Network backup, unpublished prototypes out of scope) and verified source divergence.

Trade's inspected source has 13 commerce server-function exports in a 187-line module and five migrations. GitHub's working branch has 40 exports in a 4,545-line module and a previously inventoried 234 migrations. The dashboard route and Master Plan also differ; only the manifest checked in this pass matched exactly. This is a material source gap, not a mirror.

**A0 status:** primary/backup identity confirmed and selected file-level differences evidenced; full file inventory, route graph, migration object comparison and source-to-target mapping remain OPEN. Do not sync source or migrations automatically.

## Canonical project knowledge records — 2026-11-17

[KNOWLEDGE-BASE-INDEX.md](./KNOWLEDGE-BASE-INDEX.md) is the navigation and source-of-truth index for product vision, architecture, roadmap, business/financial model, AI platform, deployment, release controls, tested-vs-untested evidence, brand history and IP records.

- [BRAND_TIMELINE.md](./BRAND_TIMELINE.md) preserves 2026-10-01 as the official birth-of-idea/name-selection milestone. 17 October is not substituted as the foundation date.
- [IP-REGISTRY.md](./IP-REGISTRY.md) establishes an evidence-based candidate asset inventory; it makes no unsupported claim of trademark registration, patent, copyright registration or complete chain of title.
- The index identifies the Master Plan, Execution Register, financial policy documents and dated architecture maps as separate sources with explicit precedence. Historical audits remain preserved.


## Commerce API export/authority inventory — 2026-11-17

[SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md](./SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md) classifies all 40 exports in the current commerce server-function module by responsibility, method and principal boundary. It identifies the 4,545-line API façade, 526-line fulfillment handler, 509-line merchant dashboard handler, the unconsumed restock API, disabled reporting FX conversion and public IP-rate-limited route journey.

**Additional authority distinction:** canonical product identity moderation is guarded by the protected `SWENETR_ADMIN_USER_ID` binding, which is distinct from `SWENETR_OWNER_USER_ID`. Preserve separate admin, owner and reviewer principals.

**Status:** export grouping/source authority first pass complete; exact SQL write-set, trigger, transaction and route-consumer audit remains OPEN.


## Architecture programme status — 2026-11-17

| Priority | Workstream | Current status | Remaining exit evidence |
|---|---|---|---|
| A0 / P0 | Authoritative source and repository baseline | FIRST PASS DOCUMENTED | Exact SWENETR trad → GitHub source-parity comparison; branch provenance/merge-base review; complete migration inventory |
| A1 / P0 | Bounded contexts and domain ownership | FIRST PASS DOCUMENTED | Per-export auth/write-set inventory; every migration assigned to one primary context; canonical entity glossary |
| A2 / P0 | Cross-domain invariants and state machines | FIRST PASS DOCUMENTED | Reconcile three referral policy conflicts; complete legacy/V3 reserve and compensation state diagrams; populated acceptance matrix |
| A3 / P0 | Financial flow and ledger architecture | FIRST PASS DOCUMENTED | Confirm pool/subpath and transfer policies; complete SQL conservation map; no settlement writer until approved |
| A4 / P1 | Agent control plane and domain adapters | TARGET MAP DOCUMENTED | Exact API export authority audit; typed server-only domain adapters; read-only adapter tests; no production agent activation |
| A5 / P1 | Role journeys and experience architecture | FIRST PASS DOCUMENTED | Screen-to-command/permission traceability; customer order/return/dispute; supplier onboarding; unified Store OS |
| A6 / P1 | Integration/data/deployment | FIRST PASS DOCUMENTED | All binding and network-call inventory; isolated staging topology; hosted D1 and provider recovery rehearsal |
| A7 / P0 release gate | Legal/security/assurance | GATE REGISTER DOCUMENTED | Qualified legal/tax/accounting review; security review; root-key restore; hosted D1; end-to-end staging; explicit owner release |

**Immediate architecture work sequence (no feature expansion):**
1. Complete the migration-to-domain inventory from SQL contents, including table/trigger/index dependencies and all historical prefix collisions.
2. Complete the exact write-set and authority audit for the 40 commerce API exports and agent control-plane exports.
3. Trace every current route/screen action to the owning query/command, role, audit event and terminal UX.
4. Reconcile referral policy decisions with the owner before touching referral allocation, V3 activation or settlement behavior.
5. Extract domain command boundaries incrementally only after the above source map is complete.

The labels “first pass documented” and “gate register documented” mean architecture artifacts exist; they do not mean the workstream is implemented, tested, legally accepted or production-ready.


## API authority inventory — commerce and agent exports — 2026-11-17

- [SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md](./SWENETR-COMMERCE-API-OWNERSHIP-INVENTORY-20261117.md) classifies all 40 commerce server-function exports and records the current large façade/write-set concentration.
- [SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md](./SWENETR-AGENT-CAPABILITY-TO-DOMAIN-MAP-20261117.md) now includes the 27 agent control-plane exports and distinguishes configured-owner authentication from tenant-scoped human reviewer grants.

**Finding:** the current two API modules expose 67 server functions in total. This is a source-export count, not a count of domain capabilities or fully accepted user workflows. The next required audit is exact per-export SQL write sets, state transition guards, idempotency, same-origin/CSRF and UI consumers.

## P0 architecture priority refresh — 2026-11-17 (source-backed semantic review)

The 15-path semantic review, 40-export writer inventory and core schema ownership anchors add the following implementation-level gates. These findings supersede any earlier wording that treated the 1:2:4 weighting or the latest 20% referral-pool model as already implemented.

### P0.1 — Canonical financial allocation schedule (BLOCKED)
- The latest owner direction describes a 20% total referral pool split 10% customer-side / 10% merchant-side, with the available path receiving 20% if the other path is authoritatively absent.
- Existing allocation writers, four-component accrual guard and 0246 reserve-reclassification trigger still encode the legacy project / referral-tree / transaction-referral / Association component model and commission-split-v2-50-20-20-10.
- The new full 100% component schedule leaves 20 percentage points unreconciled; the customer-side qualifying event is undefined.
- Exit evidence: one owner-approved schedule totaling 100%, event/beneficiary definitions, versioned calculation, reserve/surplus disposition and historical snapshot policy. Until then no new allocation writer, migration, reclassification, V3 settlement or payout.

### P0.2 — Registration-tree algorithm version (IMPLEMENTATION MISMATCH)
- Owner direction for new orders favors descendants nearer the executor; 1:2:4 is explicitly recorded for three positions. The exact fourth weight in the four-ancestor example remains unconfirmed; do not extrapolate 1:2:4:8.
- Current order creation explicitly writes REGISTRATION_TREE_RULE_V2; source defines V2 as parent-double-child / root-to-leaf 4:2:1. Migrations 0161 and 0166 only allow V1/V2.
- Do not relabel V2 or change historical rows. Add a distinct explicit algorithm version, schema support, immutable order snapshot, fulfillment/settlement support and tests only after review.
- Exit evidence: deterministic arithmetic tests, exact ancestry cardinality, new-version snapshots and end-to-end settlement evidence; no legacy rewrite.

### P0.3 — Customer-side V3 beneficiary restriction
- V3 code and compensation evidence still accept vertical_customer.
- Customer role is purchase-only; link sharing/product suggestion does not qualify. The 10% customer-side path's eligible event is not defined.
- Keep the customer path blocked/held; do not materialize a customer reward or treat uncertainty as verified absence. Define the qualifying event with the owner or explicitly remove/reconcile this path.

### P0.4 — Migration and schema compatibility
- Migration 0246's reserve-reclassification guard hard-codes commission-split-v2-50-20-10; migration 0161 permits only V1/V2 tree weighting.
- Migration 0245 rebuilds user_notifications; verify foreign-key integrity and exact migration runner order in an isolated synthetic D1 database.
- Exit evidence: table/trigger/index/FK chronology, migration-ledger replay, foreign-key check, second-apply no-op and API writer linkage. Never test against Trade live D1.

### P1.1 — Retry and role-journey continuity
- Merchant dashboard generates a fresh random idempotency key for each stockout-referral attempt; uncertain-response retries may not reuse the original intent. Persist a stable client intent key or add server-side reconciliation.
- Supplier registration currently redirects to the public home; customer /account is settings-only and has no order history. Keep these journeys explicitly incomplete until implemented and accepted.
- Language catalog breadth is not full localization: only Arabic/English copy maps exist and other selections fall back to English. Add locale-completeness criteria and honest fallback labels.

### P0.5 — Fulfillment orchestration ownership
- updateOrderStatus is the highest-coupling writer, coordinating order, inventory, route evidence, commission, Association, TAHAWY, reserves and Budget Surplus.
- Preserve the current atomicity and fail-closed guards while defining context-owned command contracts and exact write-set tests. Do not split financial writes into asynchronous best-effort operations.
- Exit evidence: table/trigger ownership, helper-write inventory, transaction contract, rollback/retry/concurrency tests and one independent reconciliation.

### Updated execution sequence
1. Finish full migration object chronology and trigger replacement audit.
2. Reconcile the full referral component arithmetic and customer-side qualifying event with the owner.
3. Define the new tree-weighting rule version and migration compatibility without changing historical rows.
4. Build isolated D1 migration replay and migration-to-writer-to-test traceability.
5. Complete the updateOrderStatus command/write-set and atomicity contract.
6. Fix stockout retry identity and close role journey/localization gaps.
7. Only after the above, consider implementation changes; then run exact-SHA CI and isolated D1/browser acceptance.

**Current status:** architecture and documentation updated; no code, migration, database, schedule, reserve, settlement, payout, Trade/Network source or production setting changed. Bun tests and D1 replay were not run.
### Migration declaration scan completion — 2026-11-17

- All 234 migration SQL files in the current GitHub branch have now been fetched and scanned for table create/alter/drop, trigger and index declarations. This completes the declaration-level inventory, not the full semantic migration audit.
- Six table rebuild migrations received direct structure review: 0121 Budget Surplus, 0133 commission allocations, 0171/0180 TAHAWY aggregation book, 0205 verifier credentials and 0245 notifications.
- The remaining migration exit gate is semantic: full column mapping, trigger replacement graph, data preservation, foreign-key enforcement, migration runner order and isolated D1 replay. In particular, verify that PRAGMA foreign_key_check output causes a hard failure rather than being silently ignored.
- No migration has been executed. The next technical gate is an isolated synthetic D1 replay; do not use Trade's live D1.

### Trigger-lineage review — 2026-11-17

- A focused source audit identified three same-name `CREATE TRIGGER IF NOT EXISTS` collisions that do not replace earlier definitions: 0005→0034 commission allocation immutability, 0014→0040 reserve terminal status, and the two 0118 stockout-notification migrations. The 0035 V2 guard, explicit 0119 replacement and current test contract were recorded as context.
- The reserve test contract confirms both `released` and `reversed` are expected terminal states; 0040's later narrower trigger text is not active because it does not drop the 0014 trigger first.
- Trigger inventory must parse bare `DROP TRIGGER` as well as `DROP TRIGGER IF EXISTS`; the first declaration scan alone was insufficient to map replacement chronology.
- Full 234-file effective-trigger graph and runtime verification remain open. No migration or test was run.


### D1 migration gate hardening — 2026-11-17

- The local-only D1 harness now includes a post-migration foreign-key violation assertion and checks the effective SQL bodies of two high-risk triggers (reserve terminal-state and stockout notification identity), not just their names.
- This is a test-harness source change only. It has not been executed. The next validation gate must run `bun run test:d1:local` in an isolated local environment and verify the exact Wrangler output/parser behavior before relying on it.


### Order lifecycle transaction boundaries — 2026-11-17

- Source review of `commerce.functions.ts` maps restock, placement, acceptance, cancellation and fulfillment around conditional writes, append-only events, failure sentinels and a single D1 batch per critical command.
- Preserve this atomic command boundary while extracting bounded-context planners and read-only replay verification. Do not split order fulfillment and commission writes into independent asynchronous operations without an outbox/idempotency/compensation design.
- The current fulfillment writer still persists the 50/20/20/10 split. The latest single-20% referral-pool direction remains a P0 policy/version gate. V3 fulfillment also requires a customer account ID when enabled; guest-checkout behavior needs explicit acceptance.


### Agent control-plane lifecycle review — 2026-11-17

- Preserve the effect gateway as the only external-side-effect path and keep authorization, execution attempt and independent verification as separate durable evidence boundaries.
- Cancellation remains a fenced lifecycle: source revision → invalidation → execution fence → current quiescence snapshot → finalization. No direct deletion shortcut is permitted.
- Add a full-chain migration regression for 0186→0216→0217→0222 to verify that dropping the eleven obsolete invalidation triggers does not remove upstream no-update/no-delete protections.
- Keep scheduled secret cleanup disabled until hosted D1 batch semantics, secret-store operation timeout/lease behavior, and the authoritative scheduler/deployment contract are verified.


## Architecture inventory checkpoint — 2026-11-18

The branch-specific architecture inventory and dependency reset is recorded in [ARCHITECTURE-INVENTORY-AND-PRIORITY-RESET-20261118.md](ARCHITECTURE-INVENTORY-AND-PRIORITY-RESET-20261118.md). It consolidates the current domain map, source-of-truth hierarchy, P0 blockers, and ordered gates without claiming runtime or test completion. Treat that checkpoint as a navigation/index layer; this execution plan, the governance document, owner policy addenda, and the Execution Register retain their respective authority.


## Priority amendment — source authority and domain readiness (2026-11-18)

Before interpreting the GitHub branch as the primary product implementation, apply the owner-designated source hierarchy in `SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md`: Trade is primary, Network is backup, and GitHub is an advanced development target whose parity is not established.

**Execution order refinement:**
1. Source authority and Trade↔GitHub semantic parity are A0 prerequisites to any adoption, migration, deployment or production claim.
2. Reconcile owner-approved commission/referral arithmetic and registration-tree weighting before any financial writer or snapshot changes.
3. Complete the focused migration and order-journey runtime gates, including populated 0245/0246 fixtures and the required stockout journey ID.
4. Define bounded-context command contracts for the high-coupling `updateOrderStatus` transaction without splitting its atomic write boundary prematurely.
5. Bind agent capabilities only to implemented, authorized domain commands; keep unsupported effects disabled.
6. Complete role-journey and UI gaps only after their domain commands, authorization and evidence contracts are stable.

The 2026-11-18 architecture inventory is the navigation and readiness index. It does not supersede the detailed owner policy addendum, migration map, API writer map, source parity register, or this execution queue.


### Atomic order command boundary — 2026-11-18

The source-backed `updateOrderStatus` command boundary and safe extraction contract are documented in [UPDATE-ORDER-STATUS-ATOMIC-COMMAND-BOUNDARY-20261118.md](./UPDATE-ORDER-STATUS-ATOMIC-COMMAND-BOUNDARY-20261118.md). Preserve one atomic D1 fulfillment batch while extracting typed/read-only domain planners. Do not split order, allocation, route evidence, reserves, referral or Association writes into independent batches. This is a source-review design only; no code or runtime test changed.


### Agent-to-domain authority gate — 2026-11-18

Before enabling autonomous commerce or financial effects, apply [AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md](./AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md). Agent identity, capability authorization, approval, effect intent, execution claim and verifier evidence are separate stages; none alone authorizes a business ledger write. Every active effect requires a typed server-only command owned by the target bounded context, exact tenant/resource scope, idempotent transaction boundary, independent evidence, recovery semantics and tests. Keep effects disabled when the bridge is absent.


### Agent task runtime delivery proof — 2026-11-18

Before claiming that the agent platform executes tasks, identify and verify the worker runtime and its authenticated dispatch transport. The current source-observed dispatch/claim/start/complete services persist lifecycle state; the inspected Worker scheduled entrypoint runs recovery and secret-quarantine cleanup, not task dispatch or execution. Follow Section 9 of [AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md](./AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md). If an external worker exists, document its deployment/repository/version/owner and prove delivery, lease fencing, result validation, cancellation, crash recovery and replay. Do not build a duplicate worker until the external-runtime question is resolved.


Agent-control-plane unit/source-contract tests do not replace built Worker transport tests. The inspected HTTP-RPC and server-transport harness target lists omit agent control-plane functions. Before operational activation, add isolated local Worker/D1 transport tests for authentication, owner/reviewer grants, tenant/resource/operation scope, sensitive cross-origin mutations, one-time secret delivery and replay/concurrency. See Section 10 of [AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md](./AGENT-DOMAIN-EFFECT-AUTHORITY-BOUNDARY-20261118.md). This is a coverage gap, not a confirmed vulnerability.


### Role/UI journey consistency gate — 2026-11-18

Before broad UI expansion, close the source-observed route-to-role gaps in Section 7 of [SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md](./SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md): customer navigation must not expose internal reviewer navigation; supplier registration must be clearly gated/pending until its onboarding and verification lifecycle exists; merchant restock must be reachable only through the existing merchant-owned idempotent restock command; customer order history/detail must use customer-owned read contracts. Keep these as GitHub-target changes until Trade↔GitHub parity and adoption are established.


### Multi-currency checkout/commission activation gate — 2026-11-18

Current GitHub source supports the buyer-paid 2.5% preview and unpaid-order request only for EGP. Server-side order placement rejects non-EGP products before reserving stock. FX display is presentation-only and does not establish foreign-currency checkout. Before adding another transaction currency, approve minor-unit precision, rounding, safe bounds, immutable order/commission snapshots, allocation conservation, replay/migration semantics and currency-specific D1 tests. Keep non-EGP checkout disabled until these gates pass.


Before exposing restock in the merchant dashboard, test the existing `restockMerchantProduct` server command against migrated local D1: owner and role denial, invalid payload, immutable event, idempotent replay, concurrent duplicate, batch failure, matching stockout episode closure and next-episode sequence. Migration-level trigger tests do not prove the command's end-to-end behavior. See Section 7.7 of the role journey document.


### BLOCKING OWNER DECISION — referral pool basis

Do not modify commission allocation, referral writers, reserve reclassification, settlement plans or V3 activation until the owner resolves the mismatch documented in Section 7.8 of `SWENETR-ROLE-JOURNEY-ARCHITECTURE-20261117.md`: source uses 20% tree + 20% transaction referral, while the later owner clarification states 20% total referral pool (10% customer + 10% merchant) and no horizontal customer referrals. V3 transfers only redistribute its supplied pools and do not change their combined basis. Preserve existing snapshots and continue only independent non-financial review until this decision is made.


### Registration tree weighting activation gate

Current source calls V2 4:2:1 owner-approved and V1 1:2:4 historical; the latest owner correction recorded for this project requires 1:2:4. Do not alter persisted order/enrollment snapshots or settlement replay. First map all new-order snapshot writers and readers, then introduce a versioned future-order activation while preserving historical replay. Resolve this with the total referral-pool decision before financial writer changes; see Section 7.9 of the role journey architecture.


### Referral policy owner confirmation and remaining implementation gates — 2026-11-18

The owner confirmed two independent pools within the 2.5% gross-sale commission: 20% horizontal transaction-route merchant referral (equal shares among eligible merchant referrers/participants) and 20% vertical referral (10% for each transaction party's account tree, weighted root-to-nearest-executor 1:2:4:8; nearest ancestor gets weight 8). Neither transaction party may receive either referral commission. No horizontal customer referrals exist. This confirms the 50/20/20/10 total commission split and resolves the previous total-referral-pool ambiguity.

Before touching financial writers or migrations: inventory all snapshot writers and replay consumers; introduce a new immutable 1:2:4:8 rule version for future eligible orders only; preserve historical snapshots; define short-tree, party-overlap, no-eligible-recipient and unallocated-pool disposition; define minor-unit rounding/residual assignment; and prove conservation with unit and isolated D1 integration tests. Do not redirect one pool into the other without explicit owner policy. See Section 7.8 of the role journey architecture.


### Referral policy implementation audit — 2026-11-18

After the owner confirmed independent 20% horizontal and 20% vertical pools and 1:2:4:8 weighting, source inspection found the remaining gates in Section 7.9 of the role-journey architecture: current V1 produces 1:2:4:8 only for exactly four ancestors and extends beyond four; current V3 accepts only V1/V2; both transaction parties are not cross-excluded from all beneficiary sets; current V3 has broad cross-mechanism transfer behavior not explicitly reconfirmed by the owner; and horizontal remainder handling differs between V3 and the legacy splitter. Do not change writers/migrations until these semantics are resolved and the full snapshot/replay inventory is complete. Preserve all historical snapshots and settled records.


### New-order weighting snapshot correction — 2026-11-18

The active new-order insert explicitly selects V2 (4:2:1); V1 is the migration's compatibility default and only yields 1:2:4:8 for exactly four ancestors. V3 enrollment and settlement currently accept only V1/V2. The confirmed owner rule therefore is not active for new orders. Do not flip the order writer to V1 without resolving whether the chain is capped at four or extends geometrically. Add a distinct immutable policy version and propagate it across order insert, allocation, enrollment, reward, settlement, replay, migration and tests. Preserve all old snapshots. See Sections 7.9 and the versioned rollout design.


### Unbounded vertical ancestry weighting — owner decision 2026-11-18

Resolved: weights continue doubling without a policy maximum depth (root-to-nearest executor: 1,2,4,8,16,32,64,...; weight=2^depthFromRoot). Executor excluded. Do not interpret the current 64-level source/loader guards as policy caps or silently truncate a deeper chain. New immutable rule version required; exact BigInt arithmetic, complete ancestry/cycle validation and documented platform resource handling are required. Preserve old V1/V2 snapshots. Remaining financial activation gates: both-party exclusion across every path, absent-mechanism pool transfer disposition, horizontal remainder handling, writer/reader/replay propagation and isolated D1 tests.


### Additional V3 ancestry guard — 2026-11-18

The V3 ancestry batch guard rejects >64 edges and requires a policy-level redesign for unbounded geometric depth. It also needs an explicit invariant proving both order principals are excluded from every beneficiary list. The 64 cap is an implementation guard, not policy. No silent truncation; fail closed if complete ancestry cannot be established.


### Superseding owner direction — consolidate the existing vertical-referral implementation — 2026-11-18

This entry supersedes the earlier proposal to build a separate future weighting path. The owner instructed that the existing referral implementation be corrected and consolidated, not duplicated. The final vertical weights are root-to-nearest-executor 1,2,4,8,16,... with no policy depth cap; executor excluded. The 20% vertical pool is split into merchant-tree 10% and customer-tree 10%; if one role path is authoritatively absent, its 10% joins the other present role path; if both are absent, the vertical pool goes to SWENETR Budget Surplus; if either path is unverified, hold the vertical pool. The horizontal merchant-only 20% remains independent and must never be funded by or transfer value to/from the vertical pool.

The common BigInt weighting primitive is now uncapped by policy. The old and V3 ancestry loaders and V3 batch guard now share a 1024-edge operational budget, require proof of a terminal edge query, and fail closed beyond the budget. This is not a business eligibility cap.

Do not create another settlement route or duplicate ledger. Refactor the existing fulfillment/allocation/settlement/replay lifecycle to consume both role-bound vertical ancestry snapshots, apply the shared weighting primitive separately to each subpath, exclude both transaction principals from every beneficiary set, and persist/read back both subpath identities and amounts. Preserve every persisted historical order, allocation, enrollment, reward, and settlement version. Keep V3 broad-mechanism transfer behavior out of the consolidated new-policy path; historical V3 snapshots must not be reinterpreted.

Current blocker is implementation integration, not missing owner policy: active order writer still snapshots tree V2 and the legacy attribution planner still carries one ancestry chain. Do not flip the order snapshot alone; integrate both 10% subpaths and the 20%/20% independent pools atomically through the existing writer first. Then update replay/read-back and isolated D1 tests. No financial writer or migration was changed in the current ancestry-budget slice.


### Implementation continuation — consolidate the existing vertical referral path — 2026-11-18

The implementation must remain on the existing order/allocation/settlement/replay route. Do not introduce a new financial route or activate V3 as a parallel settlement system. The existing V1 weighting function already matches the final 1,2,4,8,... root-to-nearest rule for all finite ancestry lengths; preserve V2 solely for persisted historical snapshots. Keep the active new-order snapshot unchanged until the dual vertical role paths are integrated atomically.

Completed source slice: common BigInt weighting remains shared; legacy and V3 planners now cross-exclude both order principals from their beneficiary sets; the pure ancestry resolver shares the 1024-edge fail-closed operational budget. Focused tests were updated but not run.

Next dependency-ordered work: (1) load complete, role-bound merchant and customer ancestry on the existing order lifecycle; (2) persist both subpath evidence snapshots with the existing allocation; (3) split the existing 20% vertical pool into 10% + 10%, with the confirmed sole-present-path fallback and absent/unverified handling; (4) combine both reward sets under the existing ledger contract without losing role-path provenance; (5) update idempotent writer, replay, and read-back validation; (6) only then select V1 for new orders. Preserve V2 historical rows and do not alter horizontal 20% or move funds between horizontal and vertical channels.


### Newly confirmed schema/source blockers — 2026-11-18

The active legacy channel loader and settlement preview still load only customer ancestry; merchant ancestry is not yet in that lifecycle. The legacy loader also does not enforce migration 0165's role-at-creation snapshots, so legacy NULL-role edges cannot be accepted as merchant/customer evidence. Finally, migration 0167 still constrains persisted V3 depth_from_root to 0..64 despite the 1024 operational loader budget. Add a forward-only migration and populated upgrade coverage before deep V3 lines are eligible for persistence. Do not edit historical migrations, weaken the guard, or change order snapshots before the consolidated existing writer/replay/read-back path is complete.
### Referral consolidation source-state correction — 2026-11-18

The latest source pass supersedes the older blockers in Sections 1370, 1375 and 1418–1427 where they describe the current active path as a single customer tree or as selecting geometric V2. Current `placeOrder` snapshots geometric `REGISTRATION_TREE_RULE_V1` together with independent-pool `REFERRAL_DISTRIBUTION_POLICY_V2`. Standard V2 fulfillment captures both merchant and customer role-bound ancestries in one immutable order/allocation-bound snapshot and rechecks them inside the atomic batch. Standard V2 preview/replay reads that snapshot; the existing versioned attribution planner and settlement destinations retain both role paths. The separate V3 enrollment path remains gated and is not a second active settlement route.

The final policy is 50/20/20/10: 20% vertical and 20% horizontal merchant route are independent. The vertical 20% is 10% per role path when both are verified-present; an authoritatively absent role path transfers only its 10% to the other present vertical path; both absent goes to Budget Surplus; any unverified role path holds the vertical pool. The horizontal 20% is equal-share among eligible prior route merchants, with the executor excluded. No cross-transfer between vertical and horizontal pools.

The geometric V1 rule is the final unbounded 1:2:4:8:... policy; geometric V2 remains historical-only. The shared 1024-edge reader budget is operational and fails closed without truncation. Horizontal equal-share residuals are currently floored into Budget Surplus in both planners, but the owner has not separately confirmed that residual rule. Migration 0161 allows either geometric version on insert and has no V1-only database guard; the visible `placeOrder` handler is source-tested for V1. Do not add a DB guard before cross-version/worker writer inventory and branch parity review. Do not add a new referral route or ledger, and do not activate V3's broad-mechanism transfer resolver for this policy.

New tests now cover four ancestors on both existing vertical paths in both planners, current order-writer V1 selection, and explicit V2 migration compatibility. They are authored but not executed; CircleCI remains pending and GitHub Actions has no run. Remaining work is the populated D1 end-to-end fulfillment→snapshot→preview→materialization→replay→owner-audit regression, held-edge availability decision, horizontal residual-policy confirmation, and cross-version writer inventory before any DB insert guard. No financial or historical data changed.

### Resolution update — 2026-11-19: V3 depth persistence mismatch

The 0167 depth 0..64 storage blocker identified above now has a forward-only correction authored in migration 0250. V3 settlement-line storage is raised to 0..1023, matching the shared 1,024-edge operational ancestry reader (depth indices 0 through 1023). The geometric weighting policy itself remains uncapped and uses BigInt; the reader budget remains an explicit fail-closed service resource boundary, not a policy maximum. Migration 0167 is preserved unchanged. A focused migration regression and full-chain schema assertion have been added but are NOT EXECUTED; this blocker is therefore source-corrected but not yet verified by the Bun suite or CI. No new referral path or ledger was introduced.


### Owner-approved resolution — unverified V2 vertical ancestry (2026-11-19)

The owner approved **fulfill the otherwise valid sale while retaining unverified vertical ancestry as an explicit held state**. The system must not interpret an incomplete evidence read as authoritative absence, must not create a referral reward or Budget Surplus destination from that uncertainty, and must not transfer any vertical amount into the independent horizontal pool.

Source implementation:
- Migration 0251 extends the immutable V2 fulfillment snapshot guard to accept role-bound `unverified` evidence only when `authoritativeComplete=false`, `snapshotDigest=null`, and all beneficiary/edge path arrays are empty. Verified-present and verified-absent paths retain their existing evidence and digest requirements.
- The V2 snapshot builder now persists the unverified state. The atomic fulfillment ancestry guard validates both principals and any verified path, but does not assert that an unverified path is absent. It supports either or both role paths being unverified.
- The owner settlement/audit path preserves `unverified_ancestry` and rejects materialization before creating reward or surplus destinations. The reserve remains held.

Conservative ledger limitation: the existing V2 schema has one aggregate referral reserve and the writer commits both components atomically. Therefore, while vertical evidence is unverified, the entire aggregate referral reserve remains held, including the independently identified horizontal component. No cross-pool transfer occurs, but horizontal-only payout is not enabled in this state. A later bounded ledger change must split the reserve accounting before horizontal settlement can proceed independently of an unresolved vertical pool. Do not weaken the current atomic commit guard or release a partial reserve without a forward migration, exact read-back, replay protection, and conservation regression.

Verification state: implementation and populated SQLite regression source are committed; Bun suite and migration chain are **NOT EXECUTED**. CI must pass on exact branch HEAD before implementation acceptance. Production settlement, payout, reserve release, and V3 remain disabled.


## V2 settlement implementation — independent vertical hold (2026-11-19)

The owner-approved behavior is now encoded as a separate append-only V2 held-component ledger, not as a V3 enrollment or resolver. If either vertical role ancestry path is unverified, the full vertical referral component is held under commission_referral_held_components. The horizontal component remains separately accounted and may be settled to verified route merchants or its own Budget Surplus destination. The two component totals must independently reconcile to their immutable allocation snapshots, and their combined accounted amount must equal the original held referral reserve.

The owner settlement writer inserts the held component and horizontal destinations in the same atomic batch. The exact read-back verifier includes the held component row; the owner audit reports reclassifiedMinor, heldMinor, totalAccountedMinor, and component-level totals. The source reserve remains reserved; no payout, cash movement, or reserve release is enabled. The held component is immutable pending a separately designed and authorized evidence-resolution/release workflow.

Migration 0252 and regression tests are authored but NOT EXECUTED. Acceptance remains blocked on exact-head CI and runtime migration/test evidence. V3 remains gated.


Verification refresh (2026-11-19 20:13 UTC): exact source HEAD c8c4502ee8293ab3a050bb33b4259cd8ea2b6dbd has CircleCI pending. GitHub Actions fails before job steps start (empty steps, runner_id 0); no test logs were available. Bun and full migration-chain execution remain unavailable/not executed. Migration 0252 also exposes a read-only held-component balance view. The held component is immutable and reserved; a future evidence-resolution/release workflow remains a separate unimplemented item.


Verification note (2026-11-19 20:18 UTC): CircleCI on source HEAD 4ad5976b30497c7c3d0c0d08acc8e95206a29d6d is FAILURE; its failure detail is unavailable, so root cause is unknown. GitHub Actions run 44606892836 failed before steps (empty steps, runner_id 0). Bun and full migration-chain execution were not run locally. Acceptance is blocked until actionable CI logs and passing exact-head tests are obtained.


### Follow-up gate — V2 held-component resolution (2026-11-19)

Migration 0252 has now been source-inspected at its exact path: `migrations/0252_referral_v2_vertical_held_component_ledger.sql`. Its current contract is an immutable one-per-allocation vertical held component, bound to the V2 policy and fulfillment attribution digest; a read-only balance view; a guard against vertical reclassification overlap; and a settlement commit guard that independently conserves vertical, horizontal, and aggregate referral amounts. This is source inspection, not execution evidence.

The next architectural step is **not** a payout or reserve release. First, preserve the current held amount as an unresolved historical fact and establish the evidence-resolution contract against fulfillment-time evidence only. The new design gate is `docs/P1-V2-HELD-COMPONENT-RESOLUTION-DESIGN.md`. A current live referral-tree query cannot retroactively prove the order-time path. Missing, conflicting, or unverifiable proof remains held. Verified-present routing must use the original tree-rule and currency/precision snapshots. Verified-absent Budget Surplus treatment remains an explicit policy gate until owner confirmation.

Regression source now covers invalid held amounts, overlap, component-pool mismatch, safe-integer overflow, and the installed migration 0252 table/view/trigger structure. These tests are AUTHORED / NOT EXECUTED. Acceptance still requires Bun execution, the complete ordered migration chain on populated disposable data, exact-head passing CI, and independent-client hosted D1 contention evidence. Do not add migration 0253 or a resolver until the historical evidence source and the verified-absent destination policy are confirmed. Keep reserve release, payout, live-currency movement, production migration, merge, deployment, and V3 disabled.

## Execution-mode decision — 2026-11-20

The owner has explicitly reprioritized work from repeated review-only cycles to implementation of the approved target architecture. Continue implementation on `fix/commission-reserve-terminal-states`; this does not authorize merging to `main`, synchronizing the primary Trade source, applying migrations to hosted D1, public deployment, or financial operations.

**Active implementation track: bounded-context decomposition (A1/A2 foundation).**

1. Extract shared server-side identity/session context without changing cookie, session lookup, database binding, or principal semantics.
2. Move identity-owned transport operations behind the identity API boundary while routing registration ancestry through an explicit referral-domain command (do not let identity write referral tables directly).
3. Extract product/store, inventory, order, route, finance and referral services one vertical slice at a time. Existing `commerce.functions.ts` exports remain compatibility façades until consumers are migrated.
4. Preserve each command's existing authorization, idempotency, SQL write set, batch/transaction boundary, audit events and historical policy snapshots.
5. Add targeted regression coverage with each slice. Mark CODED separately from TESTED; CI/runtime evidence remains independently scoped.
6. Do not modify referral percentages, tree weighting, financial allocation, reserve settlement or payouts as part of structural decomposition. Those require the latest owner-approved policy contract and dedicated versioned implementation.

**First implementation slice:** `src/lib/server/identity-context.server.ts` now owns `PublicUser`, `cookieValue`, `setSessionCookie`, `requireDb` and `currentUser`; `commerce.functions.ts` imports these primitives. The 44 existing `requireDb` call sites and 35 `currentUser` call sites were retained. Source refactor is CODED at commit `6c76838a9173d275074a4446026256b928a6a84c`; tests/build have not yet run.


### TAHAWY compensation evidence continuity — 2026-11-20

The cash-backed and cashless V3 compensation-source loader now snapshots the original settlement preparer identity alongside settlement, source-line, hold, and order evidence. This completes the audit link between who prepared the immutable V3 plan and a later beneficiary compensation request. The preparer field remains nullable for legacy rows; historical identity is not guessed. A focused source-boundary test was added. This is CODED / SOURCE-CHECKED only; Bun execution, complete migration-chain tests, and exact-head CI are still required. The change does not alter owner-only independent approval, cash-reserve or TAHAWY-hold state, or payout/issuance boundaries.


### Cashless settlement read-back defect correction — 2026-11-20

The TAHAWY-only settlement writer's read-back query returned `enrollment_id`, but its expected header omitted that field. Since the writer compares the exact ordered persisted header against the expected header, this mismatch made successful cashless persistence appear unverified. The expected header now contains `enrollment_id` in the same order as the query. Regression fixtures assert the preparer, hold, enrollment, status and source pools. This is CODED / SOURCE-INSPECTED; Bun runtime verification remains outstanding.

### Owner TAHAWY compensation review — 2026-11-20

The TAHAWY compensation flow now has an owner-only bounded review queue and a /developer approval surface. Queue reads are private/no-store and revalidate each case's current source snapshot before display. Approval requires a written reason and typed phrase; the same reason and evidence digest are persisted in approved/completed events and checked on idempotent replay. Migration 0264 enforces those conditions in SQLite. The flow remains a linked reversal plus exact source return ledger only; reserve/hold release, payout, live-currency movement, and issuance remain disabled. Source and test definitions are committed; only the isolated migration micro-test (5/5) has executed. Bun and full-chain verification remain open.

### Owner TAHAWY compensation review — 2026-11-20

The TAHAWY compensation flow now has an owner-only bounded review queue and a /developer approval surface. Queue reads are private/no-store and revalidate each case's current source snapshot before display. Approval requires a written reason and typed phrase; the same reason and evidence digest are persisted in approved/completed events and checked on idempotent replay. Migration 0264 enforces those conditions in SQLite. The flow remains a linked reversal plus exact source return ledger only; reserve/hold release, payout, live-currency movement, and issuance remain disabled. Source and test definitions are committed; only the isolated migration micro-test (5/5) has executed. Bun and full-chain verification remain open.

### Phase 1 — CircleCI Worker checkout harness / commission launch-gate alignment — 2026-11-21

Static review found a mismatch between the server's required `commissionLaunchEnabled` input and the Worker/D1 security harness: 22 `placeOrder` RPC calls omitted that boolean, while the isolated Wrangler test config left the protected launch binding unset (correctly default-off). The same harness expected the post-launch 250bp order snapshot, so its test setup did not express the scenario it intended to exercise.

Corrected the isolated test path only: `wrangler.http-rpc-test.jsonc` explicitly enables `SWENETR_COMMISSION_LAUNCH_ENABLED="true"` for the disposable local Worker, and `scripts/test-http-rpc-security.mjs` routes all 22 order RPC calls through a helper that sends `commissionLaunchEnabled: true`. The production server gate, default-off behavior, and deployment settings were not changed.

**Exact-head evidence:** CircleCI `ci/circleci: verify` passed on code/test commit `dcb21054e04b3e9510ea9794a444949667493f71` (Worker/D1 harness included by the active branch filter): https://app.circleci.com/workflow/888b608f-8406-4e4f-a306-21b6c3e8e0a1/job/06ade723-647c-40e9-afcf-804ded55d774. The subsequent documentation correction commit `8fd29c1f4d44e27162d9f2e14fc652cc2d5cbabe` also passed: https://app.circleci.com/workflow/cffc9445-ade3-43e3-974e-6c9a1b503542/job/cdb76896-85b6-45ca-bc50-605e1663dc00.

**Disposition:** the test harness is now aligned and the exact-head CircleCI run is green. This verifies the configured isolated local Worker/D1 scenario and repository CI at those commits only. It does not change the rule that commission remains off until explicit launch, prove the deployed Worker binding value, authorize payment collection, or establish hosted/production D1 behavior. Continue Phase 1 by checking the latest exact head after each code change; do not switch on the production launch binding.

### Phase 1 — identity registration boundary / referral-domain command extraction — 2026-11-21

Moved `registerAccount` from the `commerce.functions.ts` compatibility façade into `identity.functions.ts`. Registration-code lookup and referral-edge statement construction now live in `src/lib/commerce/registration-referral-command.ts`; the identity handler owns IP throttling, email/password validation, user creation, initial session creation, and the single D1 batch.

Preserved the original transaction boundary and SQL contract: user row, 30-day session, verified registration edge, and the fail-closed missing-edge guard are submitted in the same `db.batch`. Invalid/inactive referral codes still reject before account persistence. The commerce façade re-exports `registerAccount` for compatibility, so existing consumers need no import-path change.

Added `tests/registration-referral-command.test.ts` covering no-code registration, invalid/inactive code rejection, verified-edge statement construction, and the atomic rollback guard. Exact code/test head `371082bd46e653ab9e7eea28a3211d43ba37e762` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/3766a633-f66b-4494-8ae1-077d4156b33e/job/8f033b12-cab7-46f7-bc5f-6f0a81be4cd3.

**Disposition:** IDENTITY REGISTRATION EXTRACTION CODED / TARGETED REGRESSION INCLUDED / EXACT-HEAD CI SUCCESS. No referral policy, registration eligibility, role, rate-limit threshold, session lifetime, commission rule, database migration, or financial behavior was changed. Continue with the next identity-owned operation only after checking its authorization and atomicity boundary.

### Phase 1 — commerce compatibility façade cleanup — 2026-11-21

After identity registration moved to `identity.functions.ts`, reduced `commerce.functions.ts` to re-exports only. Removed stale server-function, database, identity, password/rate-limit, commission/referral helper imports and obsolete local account/product/order types from the façade. All existing exported operation names and their module destinations remain unchanged; the facade continues to provide the legacy import surface.

Exact code head `e58d0e2b3e215ed92854ca3348c3fa748dcfc6a8` passed CircleCI `ci/circleci: verify`: https://app.circleci.com/workflow/6dda027d-d29a-402f-a70e-f1afa143dfeb/job/78077b66-58da-42b8-8059-583b55a0d70f.

**Disposition:** COMPATIBILITY FACADE NOW EXPORT-ONLY / EXACT-HEAD CI SUCCESS. Next, map remaining consumers and confirm no direct imports bypass the intended domain modules before choosing the next vertical slice.

### Domain API consumer migration checkpoint — 2026-11-21

- Commit `f7c41b0c0cc5e817544c74b607b3b97dabf7b81d` moved the six previously identified UI consumers to their domain modules directly; a subsequent exact-SHA check reports CircleCI `ci/circleci: verify` **success**.
- Branch read-back confirms `src/lib/api/commerce.functions.ts` is now a re-export compatibility facade, not the implementation owner. The checked route/component files import domain modules directly: `src/routes/index.tsx`, `src/routes/login.tsx`, `src/routes/dashboard.tsx`, `src/routes/account.tsx`, `src/routes/developer.tsx`, and `src/components/public-page.tsx` (the last file is included in commit `f7c41b0`).
- This is a bounded consumer check, **not** a repository-wide proof that no other imports remain. Keep the facade until every consumer and any intentional test/adaptation references are inventoried on this feature branch. Do not remove it based on default-branch code search.
- No commission, referral, order, inventory, migration, production binding, or release policy was changed by this extraction.

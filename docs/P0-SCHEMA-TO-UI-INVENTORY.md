# SWENETR — P0-A Schema-to-UI Inventory (Initial Evidence Pass)

**Date:** 2026-10-27  
**Branch reviewed:** `fix/commission-reserve-terminal-states`  
**Initial source baseline:** `c361f51eab1366db43cfc78c514ecff3226fb2d9`\n**Latest documentation checkpoint reviewed:** `7ae56cc8bcc8adf70b287ef861d0f3ab9ea3805a`  
**Status:** Initial repository-source inventory; not an end-to-end acceptance report.  
**Scope:** Record the visible schema → server/service → ledger/helper → test/UI evidence, identify confirmed gaps, and preserve the dependency order. No production data or deployment changes.

## 1. Confirmed source-of-truth layers

| Domain | Schema/migrations observed | Server/helper observed | Tests observed | Evidence status / gap |
|---|---|---|---|---|
| Commerce orders, stock, immutable snapshots | `0002_commerce_core.sql`, `0009_order_snapshot_integrity.sql`, `0010_order_state_machine.sql`, `0060_order_request_idempotency.sql`, `0061_commission_basis_matches_merchant_sale_total.sql`, `0062_order_snapshot_immutable.sql`, `0098_order_snapshot_guard_exception.sql` | `src/lib/api/commerce.functions.ts` includes `placeOrder`; `src/lib/commerce/merchant-listed-price.ts` and `included-price.ts` | `order-placement-stock-claim.test.ts`, `order-stock-concurrency.test.ts`, `order-fulfillment-idempotency.test.ts`, `commission-basis-invariants.test.ts` | Schema and focused tests exist. Must still prove clean full migration chain plus disposable local Worker/D1 behavior and concurrent order/cancel/fulfillment races. |
| Commission calculation and component ledgers | `0043_commission_allocation_split_rule.sql`, `0064_fixed_commission_components_and_referral_ledgers.sql`, `0065_versioned_commission_split_guard.sql`, `0067_referral_component_caps.sql`, `0103_referral_rewards_share_pool_conservation.sql`, `0104_budget_surplus_referral_share_conservation.sql` | `src/lib/commerce/commission-allocation.ts`, `commission-tahawy.ts`, `referral-distribution.ts`; server imports both legacy and fixed split helpers | `commission-allocation.test.ts`, `commission-fixed-split-v2.test.ts`, `commission-reserve-terminal-states.test.ts`, `budget-surplus-ledger.test.ts`, `commerce-ledger-sqlite.test.ts` | Both legacy 50/40/10 compatibility and authoritative 50/20/20/10 paths exist. The helper explicitly says legacy remains until consumers migrate atomically; verify every live call site and persisted schema path before removing compatibility. |
| Budget Surplus | `0063_budget_surplus_unearned_commission.sql`, `0081_budget_surplus_exact_safe_integer.sql`, `0104_budget_surplus_referral_share_conservation.sql` | `src/lib/commerce/budget-surplus-access.ts`; `commerce.functions.ts` imports owner-access guard | `budget-surplus-access.test.ts`, `budget-surplus-ledger.test.ts` | Owner-only helper and ledger tests exist. Still require server-route authorization proof and confirmation that no client/UI path leaks entries. |
| TAHAWY source accrual and aggregation | `0068_exact_tahawy_component_accrual_ledger.sql`, `0069_association_reward_tahawy_ledger.sql`, `0072_tahawy_aggregation_book.sql`, `0074_tahawy_aggregation_fx_snapshot_consistency.sql`, `0075_tahawy_aggregation_source_owner_guard.sql`, `0077_tahawy_aggregation_active_source_guard.sql`, `0079_tahawy_source_reversal_requires_compensation.sql`, `0080_tahawy_source_terminal_states_immutable.sql`, `0116_tahawy_aggregation_source_reservation.sql`, `0117_tahawy_claim_requires_fulfilled_order.sql`, `0119_tahawy_aggregation_source_amount_required.sql` | `src/lib/commerce/commission-tahawy.ts`, `tahawy-aggregation.ts`, `tahawy-fx-conversion.ts`, `tahawy-units.ts`; API imports currency-context summarization | `commission-tahawy.test.ts`, `tahawy-aggregation-book.test.ts`, `tahawy-aggregation-context-integrity.test.ts`, `tahawy-currency-context-reversals.test.ts`, `tahawy-fx-conversion.test.ts` | Schema and arithmetic/test coverage exist. The aggregation helper explicitly does not issue, settle, value, or authorize routes. Runtime end-to-end source ownership, atomic claim choices, and compensation remain to be proven. |
| Product identity, stockout rerouting, Association | `0049_association_reward_eligibility_database_guard.sql`, `0108_stockout_referral_routes.sql`, `0114_stockout_referral_notifications.sql` | `canonical-product-identity.ts`, `stockout-referral-eligibility.ts`, `commerce.functions.ts` product creation path | `stockout-referral-eligibility.test.ts`, `stockout-referral-routes-migration.test.ts`, Association ledger and TAHAWY pool tests | Pure exact-match/eligibility guards and migration tests exist. Do not infer durable reroute orchestration, notification delivery, or complete server-side eligibility from helper tests alone. |
| Identity/session/security | Commerce API contains account registration/login/logout, session cookie handling, rate limiting and role checks; `.circleci/config.yml` defines lint/typecheck/tests/security transport checks | `src/lib/api/commerce.functions.ts` | `commerce-security.test.ts` and targeted account/referral tests exist in repository | Must verify current CI and perform endpoint-level authorization, CSRF/origin, tenant isolation, and local Worker/D1 integration. Static review is not a security sign-off. |
| User interface / owner control center | UI source exists in repository; this pass did not yet trace each screen to a live server contract | Not fully mapped in this pass | UI/contract checks are configured in `package.json` and CircleCI | **Unverified.** Do not call finance dashboards, owner controls, wallets, or stockout screens operational without a traced route, server authorization, data contract, and interaction test. |

## 2. Confirmed policy and compatibility notes

- Current approved new commission split is **50% project / 20% registration-referral tree / 20% transaction referral / 10% Association**. Older 50/40/10 code and tests are labeled compatibility/history; do not change them independently of all call sites, migrations, and tests.
- The project-share owner exception is policy metadata only; it does not authorize money movement or change the commission formula.
- TAHAWY source currency and minor-unit precision must remain partitioned; nominal amounts from different currencies must not be summed without an approved timestamped FX basis.
- No SWENETR buying/selling, issuance, redemption, payout, or settlement is authorized by the existence of schema or pure helper functions.
- Budget Surplus remains separate from the TAHAWY aggregation book, wallets, Association, and referral ledgers.
- The historical first project milestone remains **2026-10-01 — birth of the idea and choosing the name**.

## 3. Immediate dependency-ordered gaps

1. **P0: CI evidence.** Current branch head observed at the start of this inventory is `c361f51eab1366db43cfc78c514ecff3226fb2d9`. GitHub Actions API results are not evidence of the latest CircleCI result for this branch. Check the exact CircleCI run/commit before declaring status; no inferred failure cause.
2. **P0: Migration and runtime proof.** Run the full ordered migration chain on a disposable local database, then local Worker/D1 tests. Record exact command, commit, and result.
3. **P0: Security and transaction proof.** Verify authorization, ownership scoping, idempotency, concurrency, rollback, and terminal-state invariants through the actual server/database path.
4. **P1: Commission call-site reconciliation.** Enumerate every use of legacy and v2 allocation helpers, persisted allocation schema, referral component writers, and reads before any compatibility migration.
5. **P0-A remaining: UI trace.** Map each wallet, ledger, owner-only Budget Surplus, merchant product/order, and stockout control to its server function, authorization check, schema source, and tests.\n6. **P1 financial policy gaps:** specify (a) owner-only project-share disposition beyond metadata-only policy toggling and (b) a separate threshold-level TAHAWY choice ledger. Preserve the currently fail-closed behavior until those designs and tests exist.\n7. **P1 referral settlement gap:** trace the full verified ancestry and stockout/transaction attribution into `referral_tree_rewards` and `transaction_referral_rewards`, including status transitions and conservation against the 40% combined held reserve. Until that exists and is tested, the current held reserve is a safe intermediate state, not completed referral payout logic.

## 4. Follow-up source audit — project-share exception and aggregation choices

**Reviewed source:** `src/lib/api/commerce.functions.ts`, `src/lib/commerce/commission-tahawy.ts`, `src/lib/commerce/tahawy-aggregation.ts`, migrations `0064`, `0068`, `0116`, and their targeted tests. This was static source inspection only.

- **Project-share exception endpoint exists:** `updateOwnerProjectShareException` is owner-authorized, requires an explicit confirmation phrase, idempotency key, reason, and audit record. Its own code comment explicitly says it updates policy metadata only and does not move funds or bypass ledger guards.
- **Policy-to-implementation gap:** the approved owner exception says the project share must be free of TAHAWY-unit/SWENETR-currency restrictions and remain an owner/developer UI option. The `/developer` route does expose an owner-only draft/reason/confirmation/save control and an audit view. However, the endpoint only stores an enabled flag/version/audit trail; no safe owner-only financial disposition path consumes the flag. Therefore, the UI and policy-metadata foundation exist, but the exception is **not fully implemented**.
- **Aggregation choice gap:** `recordMyTahawyAggregationChoice` currently rejects `direct_live_currency` and says a separate threshold-level decision ledger is required. The status endpoint marks the SWENETR denomination as unreconciled and disables the threshold choice. This is correctly fail-closed today, but it means the user's requested future choice flow is **not complete**.
- **Important boundary:** no change should simply remove these guards. The next design task is to specify a distinct owner-only project-share disposition path and a threshold-level user choice ledger, with source reservation, idempotency, audit, reversals, currency/FX context, and UI contract. Keep SWENETR issuance and live-currency settlement disabled until separately authorized and verified.
- **UI trace result:** `src/routes/developer.tsx` renders the project-share exception control and private Budget Surplus view, backed by owner-authorized server functions. The UI controls policy metadata only; it does not enable a financial disposition. `src/routes/dashboard.tsx` also contained stale `50/40/10` commission copy; this was corrected to the approved 50/20/20/10 components and a regression test was added. The test has not yet been executed.


## 6. Follow-up — distinguish existing registration ancestry from missing sale attribution

This corrects/clarifies the scope of the earlier referral gap note after tracing the full current `src/lib/api/commerce.functions.ts` file.

- **Registration-code ancestry does exist:** `registerAccount` resolves an active code, then atomically inserts the account, initial session, and a verified `referral_tree_edges` row. A guard insert forces rollback if the edge cannot be recorded. This foundation should be preserved; do not recreate it.
- **What remains absent from fulfillment:** the order completion path does not write `referral_tree_rewards` or `transaction_referral_rewards`. It calculates the 20% + 20% split, stores exact TAHAWY accrual components, and holds the combined minor-unit referral amount in `commission_reserves` pending verification. The pure `referral-distribution.ts` functions require verified ancestry/eligible merchants as input; they do not resolve those inputs.
- **Stockout-route gap:** migrations `0108`–`0115` define durable route records and strict SQL guards, while `stockout-referral-eligibility.ts` is explicitly a pure guard module. The current API module has no stockout route creation/notification handler. Thus the DB contract and eligibility helpers exist, but the user-facing/server orchestration is not established by this source review.
- **Safe implementation order:** (1) build a server-only verified ancestry resolver with cycle/maximum-depth and disabled/reversed-edge handling; (2) prove sale-referral attribution from immutable order and route evidence rather than free-text `orders.referral_code`; (3) implement route creation and notification as an idempotent, authorization-checked atomic workflow; (4) create held reward rows with snapshots; (5) reconcile each of the two 20% pools and their held reserves/surplus under the existing aggregate 40% conservation triggers; (6) keep all payout status changes blocked until dedicated review, reversals, and audit tests exist.
- **No runtime change in this pass:** financial write behavior was not changed because ancestry/reroute provenance and transaction boundaries must be designed and tested together.

## 7. Evidence discipline

- This document records source files and tests observed on the stated branch. It does **not** assert that those tests passed during this review.
- No local test runner was available through the GitHub source-reading operations used for this pass; CI results must be checked separately.
- No code runtime, migration, deployment, merge, or financial operation was executed by this documentation pass.
- Advance each gap only after attaching the exact commit and observed test/CI evidence.

## 8. Referral ancestry helper added; settlement remains intentionally unwired

- Added `src/lib/commerce/referral-ancestry.ts` and `tests/referral-ancestry.test.ts`.
- The pure resolver accepts trusted ancestry rows, follows only `verified` edges, returns the chain root-to-leaf, excludes the sale customer, rejects duplicate child edges, fails closed on held/rejected/reversed edges, detects cycles, and caps traversal at 32 ancestors.
- This helper is **not wired into order fulfillment** and does not establish transaction-referral eligibility, attribution provenance, or payout authorization. It is a tested-in-source building block only; the test file has not been executed in this review.
- **Confirmed settlement integration blocker:** current fulfillment inserts a single held `commission_reserves` row for the combined 40% referral amount. The aggregate conservation triggers in `0103_referral_rewards_share_pool_conservation.sql` and `0104_budget_surplus_referral_share_conservation.sql` sum referral reward rows, reserves, and surplus together without filtering reserve status. Therefore simply adding reward rows while the full 40% reserve remains would double-count the pool and be rejected. Existing release/reversal controls intentionally block reserve disposition until reviewed controls exist.
- Do not weaken the conservation triggers or bypass the reserve guards. The next financial design must introduce a reviewed, atomic reclassification/consumption contract so every minor unit is represented exactly once across active reserve, held beneficiary rewards, and Budget Surplus, with compensating/reversal evidence. Test both component-level 20% caps and aggregate 40% conservation under insertion order, duplicate requests, and rollback before connecting this resolver to fulfillment.
- Stockout route creation/notification remains a separate server-orchestration gap. The helper does not claim to solve it.


## P0-A refresh — current financial source and UI trace (2026-11-03)

**Reviewed branch:** `feat/immutable-partial-ledger-reversals-20261103`  
**Reviewed head before this documentation commit:** `ba1688de388c9cc1b79c33fe182c5f92335df147`  
**Method:** GitHub source inspection of the current branch; no local runtime or database was executed in this pass.

### Confirmed current server-side write/read paths

- `src/lib/api/commerce.functions.ts` contains the fulfillment path that inserts the immutable `commission_allocations` row using the order's currency and commission basis, then inserts four `commission_component_accruals` rows from the allocation's TAHAWY component snapshot.
- The same fulfillment path writes `association_pool_rewards` (minor-unit held rewards), `association_reward_tahawy` (exact TAHAWY rewards), and association reserve / Budget Surplus remainder rows. The SQL schema guards verify allocation/product/membership identity and keep reward status held.
- When referral attribution is not yet settled, fulfillment writes the combined referral component to `commission_reserves` with reason `held_for_review`. The separate `commission_referral_settlements` and `commission_reserve_reclassifications` schema in migration `0122` is the append-only accounting boundary; PR #70 adds the server settlement writer and post-fulfillment invocation, with all destinations held.
- The current API file contains the authenticated `recordMyTahawyAggregationChoice` handler. It derives entitlement facts server-side and writes `tahawy_aggregation_book_entries`; the book schema snapshots source currency, source minor digits, source amount and optional FX context. This is a claim/evidence ledger only, not proof of live-currency settlement or SWENETR issuance.
- The API file contains authenticated stockout referral creation/candidate handlers; `src/routes/dashboard.tsx` calls them and exposes merchant product/order and reroute interactions. This supersedes the earlier inventory note that no route-creation handler was found at the earlier source checkpoint. Durable notifications and route constraints remain subject to the existing migration/test gates.
- `getOwnerBudgetSurplusLedger` is owner-authorized in the API and consumed by `src/routes/developer.tsx`; the UI is an owner-only read surface, not evidence of a disposition/payout path.

### Schema facts relevant to P0-B / reversal ordering

- Migration `0064` defines `referral_tree_rewards` and `transaction_referral_rewards` with amount, currency and attribution snapshots, but neither source row has immutable `source_minor_digits`.
- The source-schema audit in `docs/PARTIAL-REVERSAL-SCHEMA-DESIGN.md` confirms the same missing precision snapshot on `commission_reserves` and `association_pool_rewards`. `association_reward_tahawy` stores exact TAHAWY integer strings and currency but does not itself snapshot source minor digits.
- Migration `0072` does snapshot `source_minor_digits`, source amount and FX context on TAHAWY aggregation-book claims. Its existing reversal is one exact full compensation per claim, enforced by a unique index and equality trigger; this cannot be weakened to simulate partial reversals.
- `src/lib/commerce/commission-allocation.ts` still exports the deprecated historical 1% / 50-40-10 helper alongside the current 250-basis-point fee and fixed 50/20/20/10 allocator. Keep the historical helper for persisted compatibility until all consumers and migrations are reconciled; do not treat it as the current policy.
- `src/lib/commerce/tahawy-aggregation.ts` labels the 100,000,000-per-planned-unit ratio and 100-unit threshold as provisional planning constants, not a canonical denomination or activation rule.

### UI trace and unresolved gaps

- Confirmed visible routes in this branch include `/dashboard` and `/developer`; the route tree has no dedicated wallet route. The dashboard contains merchant products/orders and stockout-referral controls. The developer route contains the owner-only Budget Surplus read and project-share policy metadata control.
- No end-to-end user wallet / TAHAWY source-context UI was identified in the current route tree. Treat wallet choice, mixed-currency balances, SWENETR threshold status and any payout controls as **not exposed / not accepted**, even though server-side evidence tables and helper functions exist.
- The current source audit is not yet a complete schema → every writer → read model → every UI consumer map. In particular, all historical writers/consumers for each source family and all currency-precision origins still need exhaustive enumeration before adding precision columns.
- No new reversal persistence, schema migration, status transition, payout, production database change, or money movement was performed in this refresh.

### Next dependency-ordered work

1. Finish the P0-A inventory for each source family: exact migration/table, every insert/update/read call site, trusted source of currency precision, API authorization, UI consumer and test coverage.
2. Resolve the source precision origin at the immutable order/deal snapshot layer. Do not accept caller-supplied precision or infer legacy precision from mutable currency metadata.
3. Only after the inventory and P0-B source-context contract are accepted, add precision snapshots to new source facts and update every writer/test. Legacy rows without authoritative evidence remain fail-closed.
4. Resume the P1 partial-reversal schema/writer only after those P0 dependencies are satisfied. PR #71 remains Draft and no financial activation is implied.


## P0-B currency precision origin — verified source trace (2026-11-03)

- `createProduct` currently validates price using `majorToMinorUnits(price, 2)` and inserts currency as hard-coded `EGP`. This is the present source of the two-digit assumption, but the exponent and currency-definition version are not persisted on the product.
- `placeOrder` reads product price/currency and writes the order's integer minor-unit commercial snapshot; it does not persist the currency exponent.
- Migration `0062_order_snapshot_immutable.sql` freezes the current commercial fields but has no precision/version fields to freeze.
- Fulfillment copies order currency and gross minor units into `commission_allocations`; it does not copy a source precision snapshot.
- Minor-unit reserve/reward families inherit allocation currency without source precision: `commission_reserves`, `referral_tree_rewards`, `transaction_referral_rewards`, and `association_pool_rewards`.
- FX `currency_conversions` rows have source/target minor digits, but that is conversion-specific context and cannot replace the order's original precision snapshot.
- The full contract and dependency sequence are now recorded in `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`. It keeps historical rows nullable/fail-closed, prohibits reconstructing precision from mutable metadata, and retains EGP-only product creation until broader currency support is explicitly approved.


## P0-A/B downstream referral settlement writer trace — 2026-11-03

- Exact-branch inspection confirms `src/lib/commerce/referral-settlement-writer.ts` is the referral reserve settlement writer. It builds one atomic D1 batch; `addBulk` inserts `commission_reserve_reclassifications`, `budget_surplus_entries`, `referral_tree_rewards`, `transaction_referral_rewards`, `referral_tree_reward_path_contributions`, and `transaction_referral_reward_route_participants` from server-built JSON payloads.
- The first P0-B list was incomplete. Additional amount-bearing tables now explicitly included in the propagation matrix: `budget_surplus_entries`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions`. The latter is child evidence, not a payout destination.
- `commission_referral_settlements` is a currency-bearing header with no amount; `transaction_referral_reward_route_participants` is role evidence with no amount. They still require identity/currency linkage but do not need an independent minor-unit exponent column.
- This additional scan is captured in section 5 of `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`. No runtime writer or migration was changed.


## P0-A/B writer-path enumeration checkpoint — 2026-11-03 21:23 UTC

**Reviewed exact branch:** `feat/immutable-partial-ledger-reversals-20261103`  
**Method:** source inspection of the branch's current `commerce.functions.ts` and `referral-settlement-writer.ts`; no runtime, migration, or tests executed in this pass.

### Product and order source writes

- `createProduct` (`src/lib/api/commerce.functions.ts`, approximately lines 214–219) is the only confirmed product-price writer in this inspected API module. It converts major units with exponent 2 and writes `currency='EGP'` inline; no precision or currency-definition version is persisted.
- `placeOrder` (approximately lines 325–355) performs stock decrement, order insert, order event, and optional route snapshot writes in one D1 batch. The order snapshots unit price, total, commission basis, and currency from the selected product, but no minor-digit exponent or definition version. Migration `0062` therefore cannot currently freeze those absent fields.
- The product → order precision handoff is the first required P0-B schema/writer slice. New fields must be server-derived and inserted atomically; existing rows remain nullable and fail closed.

### Fulfillment allocation and direct ledger writes

- `updateOrderStatus(status='fulfilled')` is the confirmed fulfillment/allocation writer. It creates `commission_allocations` with 250bp commission and 50/20/20/10 component snapshots, then inserts four `commission_component_accruals` TAHAWY rows.
- The same fulfillment batch creates `commission_reserves` (referral hold and Association hold/remainder), `association_pool_rewards`, `association_reward_tahawy`, and Association `budget_surplus_entries`. The inspected SQL statements currently inherit currency/amount from allocation but do not carry an immutable minor-digit/definition-version snapshot.
- Fulfillment also writes order/audit and route-fulfillment evidence. Those evidence rows are not independent monetary sources, but their source allocation/order linkage must remain intact when precision columns are added.
- `recordMyTahawyAggregationChoice` writes `tahawy_aggregation_book_entries`. It currently derives `source_minor_digits` through `getCurrencyMinorDigits(source.currency)` at claim time. This records the current metadata lookup, not necessarily the immutable order-time currency definition; P0-B must change the source query to load and validate the originating allocation/order snapshot instead of reconstructing it from current metadata.

### Referral settlement writer and amount-bearing descendants

- `src/lib/commerce/referral-settlement-writer.ts` builds the complete expected settlement from verified primary reads and emits one atomic D1 batch. Its `addBulk` inserts include:
  - `commission_reserve_reclassifications` — amount + currency;
  - `budget_surplus_entries` — amount + currency;
  - `referral_tree_rewards` — amount + currency;
  - `transaction_referral_rewards` — amount + currency;
  - `referral_tree_reward_path_contributions` — amount + currency, child/path evidence;
  - `transaction_referral_reward_route_participants` — role evidence, no amount.
- `commission_referral_settlements` is a currency-bearing header without a monetary amount. `commission_referral_settlement_audit_events` is audit evidence. Neither needs an independent amount exponent, but both must remain linked to the same allocation and settlement identity.
- The referral writer currently loads allocation currency and referral amounts, but not a precision snapshot. Its expected payload types and all bulk column lists must be extended in the same migration/writer change; updating only the API fulfillment inserts would leave the downstream branch incomplete.

### P0-B propagation matrix — expanded and mandatory

The authoritative chain is: `products` → `orders` → `commission_allocations` → all amount-bearing descendants. The descendants to enumerate/update together are `commission_reserves`, `association_pool_rewards`, `referral_tree_rewards`, `transaction_referral_rewards`, `budget_surplus_entries`, `commission_reserve_reclassifications`, and `referral_tree_reward_path_contributions`. TAHAWY accrual/reward rows (`commission_component_accruals`, `association_reward_tahawy`) must retain traceable allocation/order source context even though their amount unit is TAHAWY, not source minor units. Settlement headers and route-role/audit evidence require identity/currency consistency but no independent minor-unit exponent.

### Newly confirmed issue to carry forward

The aggregation-choice handler currently resolves precision from a mutable currency definition at claim time. This is not an acceptable source of historical sale precision once order snapshots exist. The handler must use the source entitlement's linked allocation/order precision snapshot, validate equality across the chain, and reject legacy source rows without authoritative precision. Do not backfill or infer an exponent from EGP or the current registry.

### Remaining P0-A work

This pass enumerated the primary writer paths, not every historical migration seed, fixture, consumer query, or read-model join. Before schema edits, still enumerate all insert/update/select call sites and tests for each listed family, including migrations and test fixtures, then record exact source paths and test coverage. No code/schema behavior changed in this checkpoint.


## P0-A migration and fixture audit checkpoint — 2026-11-03 21:25 UTC

### Migration ordering finding

- The branch contains 155 SQL migration files. Full filenames are unique, and the existing `tests/schema.test.ts` sorts the full filenames lexically before applying them in SQLite.
- Repeated numeric prefixes are already an explicit tested historical condition: `0116` (2 files), `0117` (2), `0118` (3), `0119` (2), `0122` (2), and `0123` (2). The schema test asserts this exact set. Do not rename or reorder historical migrations. New migration naming must preserve the repository's lexical application behavior and be verified through the full schema test.

### Existing schema contracts that a precision migration must extend

- `0050_commerce_currency_code_shape.sql` validates three-letter uppercase codes only; it deliberately does not establish supported-currency precision.
- `0055_commerce_money_safe_integer_bounds.sql` and `0083`–`0085` enforce integer minor-unit bounds, but do not persist currency exponent/version.
- `0062_order_snapshot_immutable.sql` freezes product/order commercial fields. Any new order precision and currency-definition-version fields must be added to its immutable comparison in a later migration; do not edit historical migration files.
- `0151_commission_rate_250bp_versioned.sql` demonstrates the correct historical-snapshot pattern: old allocations retain the 100bp default/version; new allocations explicitly write the approved 250bp version. Currency definition versioning should follow this additive, immutable snapshot pattern, not rewrite prior facts.
- `0018_currency_conversion_snapshots.sql` stores source/target minor digits for FX conversions. Those fields describe the conversion snapshot and are not a substitute for the original sale's order-time currency definition.
- `0072_tahawy_aggregation_book.sql` already stores `source_minor_digits` as a required claim-context field and requires reversal equality. The missing piece is provenance: the claim handler currently derives this value from the live registry instead of the immutable source order/allocation.

### Focused fixture/test impact identified

- `tests/schema.test.ts` applies every migration in sorted filename order and contains shared commerce seed helpers. It also explicitly tests the duplicate-prefix set above.
- `tests/commission-basis-invariants.test.ts` contains numerous direct product/order/allocation fixtures across legacy and current rate-version scenarios; this is a high-impact fixture file for new NOT NULL-on-new-write snapshot requirements.
- `tests/order-fulfillment-idempotency.test.ts` directly seeds products, orders, allocations, and reserves across fulfillment/replay/failure cases.
- `tests/referral-settlement-writer-sqlite.test.ts` seeds product/order/allocation/reserve facts for the settlement writer's SQLite integration coverage.
- `tests/tahawy-aggregation-book.test.ts` seeds product/order/allocation, referral and Association entitlements, and TAHAWY book claims; it must prove precision is read from the linked source snapshot and reject mismatches/legacy nulls.
- `tests/tahawy-aggregation-context-integrity.test.ts` also seeds a referral entitlement and validates source ownership, lifecycle, and precision-preserving reversals.
- `tests/order-placement-stock-claim.test.ts` has intentionally minimal product/order fixtures for stock-claim and conditional-write guards. New source precision columns must not accidentally make unrelated stock-only fixtures require fake financial facts; use nullable legacy-compatible columns and explicit constraints only where a monetary source is created.
- `tests/merchant-dashboard-attribution.test.ts` uses intentionally partial product/order rows for read-model attribution; keep those non-financial projections compatible with legacy nullable snapshots.
- `tests/currency-minor-units.test.ts` and `tests/major-to-minor-units.test.ts` test runtime arithmetic/metadata behavior, not immutable source provenance. Add separate tests for versioned currency definitions and snapshot propagation rather than overloading arithmetic tests.

### Implementation guardrails sharpened

1. Preserve historical migration files and duplicate prefixes; add one new additive migration using a unique full filename and verify lexical order through `tests/schema.test.ts`.
2. New product creation must persist server-controlled `currency_minor_digits` and `currency_definition_version`; current product support remains EGP-only and must be explicit (EGP exponent 2) unless the owner approves broader support.
3. New order creation copies those fields from the selected product under the same stock/order atomic batch. The order immutable trigger must freeze them.
4. Fulfillment copies the exact order snapshot to `commission_allocations`; no current-registry lookup or caller-provided exponent is authoritative at that stage.
5. All amount-bearing minor-unit descendants and their parent-consistency guards must be included before declaring P0-B complete. Existing rows stay nullable and fail closed; do not infer historical precision.
6. Update production writers, fixture helpers, integration tests, schema guards, and readback comparisons together. A migration that adds columns without writer propagation is incomplete.

### Status

This audit is still a source/fixture inventory, not implementation. The exact product/order/fulfillment writer files and high-impact test files are identified; the remaining work is to inspect every fixture helper and every downstream amount-family insert/readback before authoring the migration. No production schema or runtime behavior changed in this checkpoint.


## P0-A downstream ledger and read-model audit checkpoint — 2026-11-03 21:28 UTC

### Minor-unit source and destination families

The migration review confirms the currency/precision snapshot cannot stop at `commission_allocations`. It must cover each amount-bearing fact and enforce parent consistency:

| Family | Current source/guard | Precision gap |
|---|---|---|
| `commission_allocations` | Unique order allocation; currency and commission facts immutable; created from fulfilled order | No order-time minor-digit or currency-definition version snapshot |
| `commission_reserves` | Allocation-linked amount, bucket/reason guards and immutable financial facts | No explicit precision snapshot; currency inherited through allocation only |
| `association_pool_rewards` | Allocation/order/product-linked amount; pool cap and currency match | No precision snapshot |
| `budget_surplus_entries` | Allocation-linked amount; bucket caps, conservation and currency match | No precision snapshot |
| `referral_tree_rewards` | Allocation/order/beneficiary-linked amount; component cap and currency match | No precision snapshot |
| `transaction_referral_rewards` | Allocation/order/merchant-linked amount; component cap and currency match | No precision snapshot |
| `commission_reserve_reclassifications` | Settlement/reserve/allocation-linked amount; destination existence, reserve bound and component cap | No precision snapshot; must match allocation and source reserve |
| `referral_tree_reward_path_contributions` | Settlement-linked evidence amount, reconciled against tree reward totals | No precision snapshot; child evidence must match its reward/allocation |

The following ledgers carry TAHAWY integer-text amounts rather than minor-unit amounts, but their currency/source provenance still needs to remain anchored to the same immutable allocation snapshot: `commission_component_accruals`, `budget_surplus_tahawy_entries`, `association_reward_tahawy`, `referral_tree_rewards.amount_tahawy`, and `tahawy_aggregation_book_entries`. Do not convert these values through SQLite numeric casts or floating-point arithmetic.

### Writer/readback map confirmed

- Product writer: `src/lib/api/commerce.functions.ts:createProduct` inserts EGP but persists neither exponent nor currency-definition version.
- Order writer: `placeOrder` reads the product's currency and writes it into the order inside the same stock/order batch. It must copy product precision/version in that same conditional insert; no client value is authoritative.
- Fulfillment writer: `fulfillOrder` creates the allocation and marks the order fulfilled in one batch. It must copy the order snapshot to the allocation before any downstream row can be written.
- Fulfillment descendants in the same batch: four `commission_component_accruals` components; referral reserve; Association minor-unit rewards; Association TAHAWY rewards; Association TAHAWY fractional-remainder surplus; Association reserve; Association Budget Surplus. These are not optional propagation points.
- Separate atomic referral writer: `src/lib/commerce/referral-settlement-writer.ts` writes referral reserve reclassifications, Budget Surplus, tree rewards, transaction rewards and path-contribution evidence. Its post-write readback verifies destination totals and reserve conservation; it must verify the precision snapshot too.
- Owner read model: `getOwnerBudgetSurplusLedger` reads minor-unit Budget Surplus rows and TAHAWY surplus rows separately. Minor-unit rows must expose the stored precision/version for unambiguous display; totals must group by currency plus precision/version until definitions are guaranteed unique.
- TAHAWY user read model: `getMyTahawyAggregationBook` returns source currency and source minor digits grouped by currency context. This is already the correct display shape, but the value must originate from the source allocation/order snapshot.
- TAHAWY claim writer: `recordMyTahawyAggregationChoice` currently resolves the source entitlement and then calls `getCurrencyMinorDigits(source.currency)` at claim time. This is the concrete provenance defect: a mutable/runtime registry is being used instead of the immutable sale-time source precision. The claim must join the exact source allocation (and, where relevant, order) and take its stored snapshot; missing legacy precision must reject the claim without writing.
- Source entitlement types currently supported by the claim handler are `referral_tree_reward` and `association_reward_tahawy`. The latter joins its matching `association_pool_rewards` record by order/allocation/merchant/currency; the precision source must still be the linked allocation/order, not the current registry.

### Guard design consequence

The additive migration needs a versioned server-controlled currency definition and nullable legacy-compatible snapshot columns. New writers must always supply the EGP definition version and exponent 2. Parent-child triggers should require equality across product→order→allocation→downstream amount families. Existing rows with NULL remain historical/unknown and fail closed for operations that require exact source precision; never backfill them from the current ISO registry. Update immutable-fact triggers to include new columns and preserve all existing reserve, referral, Association, surplus, and no-payout guards.

### CI checkpoint

The latest preceding PR #71 commit `05b416b20911771d55e23b290cc98bf6f860e26c` passed `ci/circleci: verify`. This is evidence for that exact SHA only. The next documentation commit will need its own status check; PR #70 remains the failing base dependency.


### UI/read-format consumers added to P0-A inventory

- `src/routes/developer.tsx` formats Budget Surplus minor-unit values using `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` at display time. That is current-runtime metadata, not a persisted source snapshot. Once precision/version snapshots are introduced, the API should return the stored precision and the owner ledger should format by that value; totals should group by currency + precision + definition version.
- `getOwnerBudgetSurplusLedger` currently groups minor-unit totals by currency and bucket only. This is safe only while one immutable definition exists per currency; make the grouping explicit over precision/version before supporting definition changes or multiple definitions for one currency.
- `src/routes/dashboard.tsx` formats listed product prices and order totals through a shared `money` helper using runtime currency formatting. For historical order totals, pass the order's stored precision/version to formatting rather than assuming the current currency registry. Product price formatting may use the product's own snapshot.
- `getMyTahawyAggregationBook` plus `summarizeTahawyAggregationByCurrencyContext` already keeps TAHAWY balances separated by `source_currency:source_minor_digits`. Preserve this behavior and add the definition version to the context key once it is persisted, so changed definitions cannot merge into one threshold.
- The current owner-facing route shows Budget Surplus minor-unit rows and TAHAWY rows separately; keep them separate. The TAHAWY display must remain exact integer text, not converted to JavaScript Number.

The remaining UI impact is formatting/projection propagation, not a reason to delay the first additive schema slice. It must be included in the implementation and tests before declaring currency precision fully propagated.


### Fixture impact — exact current branch files and responsibilities

The branch-level fixture sweep confirms these files need coordinated changes when snapshot columns become part of new financial writes:

- `tests/schema.test.ts`: shared schema seed helpers create products, orders, allocations, reserves, Association rewards and referral ledger fixtures; it also tests immutable allocation/order guards and must gain snapshot propagation/mismatch/immutability coverage.
- `tests/commission-basis-invariants.test.ts`: many direct order/allocation inserts exercise legacy-rate defaults, the 250bp version, exact split arithmetic, safe-integer bounds and immutable allocation facts. Keep explicit legacy cases nullable; new-current cases must seed valid currency precision/version.
- `tests/order-fulfillment-idempotency.test.ts`: product/order/allocation/reserve fixtures test replay, stale price/referral, conditional fulfillment and rollback. Extend its successful allocation cases to assert order→allocation snapshot equality and ensure failed allocation batches leave no partial facts.
- `tests/referral-settlement-writer-sqlite.test.ts`: seeds an already fulfilled order/allocation/reserve, then asserts referral reserve reclassification, Budget Surplus, settlement header and audit rollback. Add allocation precision to seed data and assert all amount-bearing settlement destinations preserve it.
- `tests/tahawy-aggregation-book.test.ts`: covers both referral-tree and Association TAHAWY claims, FX source context, threshold accounting, source status, and exact reversal behavior. Add source-allocation join assertions and fail-closed behavior for NULL/mismatched source snapshots.
- `tests/tahawy-aggregation-context-integrity.test.ts`: dedicated provenance/reversal guards. Extend the fixture's allocation with source precision/version and prove claim values cannot be overridden by a different current currency registry value.

The current API fulfillment writer writes minor-unit and TAHAWY descendants in one D1 batch, while the referral settlement writer is a separate atomic writer with a post-write conservation readback. Treat these as two independent transactional boundaries: tests must assert snapshot equality and rollback within each boundary, not just compare final totals.

### Remaining exact source/read consumers

- `getOwnerBudgetSurplusLedger` reads minor-unit Budget Surplus entries and groups totals by currency/bucket; it also returns separate TAHAWY surplus entries. Extend its response to include the stored definition version and exponent, and group by the full context.
- `getMyTahawyAggregationBook` returns source currency and exponent for TAHAWY claims; add definition version to the read model and grouping key.
- `recordMyTahawyAggregationChoice` has two entitlement source branches (referral-tree reward and Association TAHAWY reward). Both must resolve the exact allocation snapshot and fail closed if missing or inconsistent.
- Fulfillment conservation checks in `commerce.functions.ts` aggregate amounts across several minor-unit destination families. Keep those checks, and add precision/currency-context consistency checks rather than weakening or replacing monetary conservation.

This closes the known high-impact fixture list for the first precision propagation slice. A repository-wide final pass is still required for helper fixtures and any non-obvious insert paths before the migration is authored.


### Immutable-trigger and production-writer audit — 2026-11-03 21:34 UTC

#### Existing guards that must be extended, not bypassed

- `trg_order_commercial_snapshot_immutable` (migration `0062`) freezes product/order commercial fields. Add `currency_minor_digits` and `currency_definition_version` to both its UPDATE OF list and its OLD/NEW equality comparisons, including the narrowly permitted commission-basis initialization exception. That exception must also prove the two new snapshot fields are unchanged.
- `trg_commission_allocations_financial_facts_immutable` (migration `0034`) freezes the allocation currency and financial basis. Extend the trigger with both precision fields; preserve the separate no-delete guard.
- `trg_association_pool_rewards_financial_facts_immutable` (migration `0031`) must freeze both fields alongside amount/currency/eligibility facts.
- Referral reward immutability in `0064`, allocation/order/currency insert+update consistency in `0097` and `0100`, and referral route/path evidence in `0148`/ `0150` must gain precision/version equality to the exact allocation. The v2 route participant evidence remains non-financial role evidence; do not add synthetic amounts to it.
- `commission_component_accruals`, `association_reward_tahawy`, and `budget_surplus_tahawy_entries` each have allocation/currency guards in `0068`/ `0069`; extend them to the allocation's immutable definition context. Keep TAHAWY as canonical integer text.
- `commission_referral_settlements` source and commit guards in `0122` plus the attribution snapshot contract in `0149` must bind the settlement header's precision/version to the allocation; each reserve reclassification must match the same values.
- Preserve all current monetary caps/conservation triggers in `0103`, `0104`, `0123`, and later migrations. Precision equality is an additional invariant, not a replacement for amount conservation.

#### Exact production write/read sites verified

- `createProduct` in `src/lib/api/commerce.functions.ts` (currently around lines 204–220) validates EGP with hard-coded exponent 2 and inserts no persisted precision/version. It must resolve the server definition and write both columns.
- `placeOrder` (around lines 300–332) atomically decrements stock and inserts the order. Its stock predicate currently compares price/currency/canonical identity; add product precision/version to the predicate and copy both into the order INSERT in the same D1 batch.
- `fulfillOrder` (around lines 520–615) creates allocation and all fulfillment financial descendants. Allocation INSERT must copy the exact order snapshot. Every minor-unit and TAHAWY child INSERT in this batch must copy that allocation context, including component accruals, referral reserve, Association minor-unit/TAHAWY rewards, TAHAWY fractional surplus, Association reserve and Association Budget Surplus.
- `referral-settlement-writer.ts` bulk inserts settlement header, reserve reclassifications, referral rewards, Budget Surplus and tree path contributions from JSON rows. Add the two fields to the expected source snapshot, bulk column lists/payload builders, SQL guards, and authoritative readback equality checks. Preserve the atomic D1 batch.
- `getOwnerBudgetSurplusLedger` currently groups minor-unit totals by currency/bucket only and TAHAWY counts by currency/component only. Add both fields to returned rows and group by currency + exponent + definition version.
- `recordMyTahawyAggregationChoice` currently calls `getCurrencyMinorDigits(source.currency)` at claim time (around lines 1089–1098). This is a confirmed provenance defect. Both source queries must join the exact allocation, select its persisted exponent/version, compare reward currency and amount context, and reject NULL/mismatch before insert. Never replace this with current registry lookup.
- `src/routes/developer.tsx` currently infers fraction digits using runtime `Intl.NumberFormat`; replace it with the row's persisted exponent/version. `src/routes/dashboard.tsx` currently assumes EGP-style 2 digits in `money()`; product and order display must receive their own persisted snapshot context rather than rely on a universal 100 divisor.

#### Migration sequencing constraints

A single all-ledger migration would create an unnecessarily wide failure surface. Use additive stages: (1) currency definition + product/order snapshots and order guard; (2) allocation snapshot and allocation immutability; (3) fulfillment minor-unit and TAHAWY descendants; (4) referral settlement destinations and reclassification evidence; (5) TAHAWY claim-book provenance and owner/dashboard read models. Each stage must include its own fixture and rollback coverage before the next stage begins. Historical migrations remain untouched; new filenames must be unique and lexically later than `0151`.


### Direct SQL fixture sweep — additional risk discovered — 2026-11-03 21:35 UTC

A broader scan of the current branch's SQLite integration tests confirms that precision changes are not limited to the six core fixture files already listed. In particular, `tests/commerce-ledger-sqlite.test.ts` contains a large number of direct INSERTs across products, orders, allocations, reserves and Association rewards; `tests/referral-settlement-writer-sqlite.test.ts` directly seeds referral rewards, Association rewards, reserves, Budget Surplus and reclassification rows; `tests/order-fulfillment-idempotency.test.ts` has multiple order/allocation/reserve setup paths. Other affected direct-write suites include commission allocation/fixed-split, budget-surplus, Association eligibility, order placement/stock claim/concurrency, referral settlement atomic batch/attribution, and TAHAWY source/reversal tests.

This changes the safe implementation approach: do not add blanket NOT-NULL insert triggers for every legacy-compatible table in one pass. First introduce nullable columns and a versioned EGP definition without changing legacy fixture semantics; then update each production writer and its fixture helpers in a controlled sequence. For new production writes, application code must require the server definition and database parent/child guards must reject mismatches. Existing rows/fixtures that deliberately model legacy facts may remain NULL. Add explicit tests distinguishing legacy-NULL acceptance for historical rows from fail-closed behavior when a legacy row is used as a new precision-dependent source.

The direct fixture scan is not yet exhaustive across all 70 test files. The inventory is therefore a confirmed high-impact subset, not a declaration that every insert path has been found. No migration should be authored until the remaining direct SQL writers and shared fixture helpers have been inventoried.



## Exact-branch direct SQL fixture sweep — 2026-11-04 00:44 UTC

The following nine high-impact test files were fetched from the exact PR #71 head branch and scanned for literal `INSERT [OR ...] INTO <table>` statements. This is a targeted confirmed subset, not a complete repository-wide scan.

| Test file | Literal INSERT statements | Main tables exercised |
|---|---:|---|
| `tests/schema.test.ts` | 86 | users, products, orders, commission_allocations, commission_reserves, Association/canonical identity tables |
| `tests/commission-basis-invariants.test.ts` | 22 | users, products, orders, commission_allocations |
| `tests/order-fulfillment-idempotency.test.ts` | 29 | users, products, orders, commission_allocations, order_events, commission_reserves |
| `tests/referral-settlement-writer-sqlite.test.ts` | 6 | users, products, orders, commission_allocations, commission_reserves, canonical identity |
| `tests/tahawy-aggregation-book.test.ts` | 16 | products, orders, allocations, referral/Association rewards, TAHAWY claim book, FX snapshots |
| `tests/tahawy-aggregation-context-integrity.test.ts` | 7 | products, orders, allocations, referral rewards, TAHAWY claim book |
| `tests/commerce-ledger-sqlite.test.ts` | 187 | products, orders, allocations, reserves, Association rewards, referral settlement/reclassification, Budget Surplus and referral rewards |
| `tests/order-placement-stock-claim.test.ts` | 28 | products, orders, order events, stockout route intents |
| `tests/merchant-dashboard-attribution.test.ts` | 4 | products, orders |

Total confirmed literal INSERT statements in this subset: **385**. Counts are statement occurrences, not distinct fixture rows or runtime production writers. The scan also does not count dynamically constructed SQL, UPDATE/DELETE operations, or migration seed statements.

### Implementation consequences confirmed by this pass

1. The shared schema harness and the commerce ledger suite carry the largest fixture-update surface; they must be migrated deliberately rather than by broad search-and-replace.
2. The fulfillment and referral settlement suites represent separate atomic write boundaries and require independent precision propagation and rollback assertions.
3. TAHAWY claim tests must assert that source precision/version is read from the linked immutable allocation, with legacy NULL/mismatch rejection.
4. Stock-claim and merchant dashboard tests include product/order records outside the full financial-ledger fixtures; their source snapshot and display implications must be evaluated separately.
5. The nine-file sweep does not close P0-A. The remaining test files, shared helpers, dynamic SQL, production readers/writers, and migration seed paths still require review before the first schema migration is authored.

No migration, runtime writer, financial state, production data, payout, reserve release, or deployment changed in this checkpoint.



## Complete test-directory literal INSERT census — 2026-11-04 00:45 UTC

The exact PR #71 branch test directory was enumerated through GitHub Contents API: **70 test/spec files** were present. Each of the 70 files was fetched at the same branch ref and scanned for literal `INSERT [OR ...] INTO <table>` statements.

- Literal INSERT statement occurrences across all 70 files: **913**.
- Files containing at least one matching INSERT: 31.
- Files with no literal matching INSERT: 39.
- The earlier nine-file subset (385 occurrences) is included in the 913 total, not added again.
- Counts are lexical SQL statement occurrences, not distinct rows, not unique fixtures, and not a count of production writes.

### Important high-volume fixture files found in the complete pass

| Test file | Literal INSERT occurrences |
|---|---:|
| `tests/commerce-ledger-sqlite.test.ts` | 187 |
| `tests/commission-reserve-terminal-states.test.ts` | 165 |
| `tests/stockout-referral-routes-migration.test.ts` | 116 |
| `tests/schema.test.ts` | 86 |
| `tests/referral-reserve-reclassification-migration.test.ts` | 64 |
| `tests/referral-settlement-attribution-sqlite.test.ts` | 37 |
| `tests/order-fulfillment-idempotency.test.ts` | 29 |
| `tests/budget-surplus-ledger.test.ts` | 21 |
| `tests/commerce-security.test.ts` | 21 |
| `tests/currency-conversion-idempotency-sqlite.test.ts` | 20 |
| `tests/association-tahawy-pool-guard.test.ts` | 18 |
| `tests/tahawy-aggregation-book.test.ts` | 16 |
| `tests/included-price-commission-basis-migration.test.ts` | 14 |
| `tests/referral-tree-path-contributions-migration.test.ts` | 14 |

### Scope boundary

This closes the **test-directory literal INSERT inventory only**. It does not close P0-A as a whole. Dynamic SQL assembled through string interpolation/helpers, UPDATE/DELETE/UPSERT paths, shared fixture modules outside `tests/`, migration seed data, and production read/write call sites still need separate inspection. The 39 files with no literal INSERT may still exercise migrations, query builders, or production functions and must not be treated as irrelevant.

No test was executed by this lexical census. No schema migration, runtime code, production data, reserve state, payout, or deployment changed.



## Production source/write/read call-site findings — 2026-11-04 00:45 UTC

The following source files were fetched from the exact PR #71 branch and inspected around their financial reads/writes.

### Confirmed P0 precision defect: TAHAWY claim derives precision from current registry

In `src/lib/api/commerce.functions.ts`, `recordMyTahawyAggregationChoice` currently:
- Loads a `referral_tree_rewards` source by joining its order, or an `association_reward_tahawy` source by joining `association_pool_rewards` and orders.
- Derives `amount_tahawy`, `amount_minor`, and `currency` from that source query.
- Then calls `getCurrencyMinorDigits(source.currency)` at claim time and writes that result into `tahawy_aggregation_book_entries.source_minor_digits`.

This is not the immutable source-snapshot contract. The source query must join the exact `commission_allocations` row via the source's `allocation_id`, read the persisted `currency_minor_digits` and `currency_definition_version` from that allocation (after the upstream snapshot migration exists), and fail closed when either is NULL, malformed, or mismatched. It must not infer historical precision from the current currency registry. The claim-book schema and all readers must preserve the definition version as well.

### Confirmed context-loss in aggregation summary

`summarizeTahawyAggregationByCurrencyContext` in `src/lib/commerce/tahawy-aggregation.ts` currently groups only by `source_currency:source_minor_digits`. The future contract requires the immutable currency definition version to be part of the key and returned context, otherwise two different definitions for the same currency/exponent can be combined.

### Confirmed owner ledger grouping gaps

`getOwnerBudgetSurplusLedger` in `src/lib/api/commerce.functions.ts` currently:
- Reads minor-unit rows without their persisted precision/version.
- Groups `budget_surplus_entries` totals only by `currency,bucket_key`.
- Reads TAHAWY rows without a source currency definition version and groups counts only by `currency,component_key`.

After snapshots are introduced, row projections and both grouping keys must include the stored immutable precision/version. Do not use runtime `Intl` fraction digits as a substitute for row provenance.

### Reporting conversion remains registry-derived

`createOrderReportingConversion` currently reads the fulfilled order's currency and resolves source/target minor digits using `getCurrencyMinorDigits`; `persistCurrencyConversion` independently checks precision against the current runtime registry. This is a reporting/comparison path, not a settlement/payout path, but it still needs a clearly specified provenance rule before the currency-definition version contract is complete. Source precision should come from the referenced immutable order snapshot; target precision should come from the exact versioned rate-snapshot/target currency definition captured for that conversion. Do not silently reinterpret old orders through today's registry.

### Dynamic settlement insert helper

`settleHeldReferralReserve` uses a local `addBulk(table, columns, rows)` helper that interpolates table/column identifiers into SQL and binds row values through `json_each(?)`. All six current call sites inspected in this function pass literal table names and literal column lists; this is not user-controlled input at the current call sites. However, the helper signature accepts arbitrary strings. The implementation gate should narrow it to an explicit table/column allow-list (or typed per-table builders) and test rejection of unknown identifiers, while retaining the current bounded payload and expected affected-row checks.

### Required next implementation order

1. Extend source precision/version from product to order to allocation before changing the claim writer.
2. Add exact source-allocation joins and NULL/mismatch rejection for TAHAWY claims.
3. Add definition version to TAHAWY aggregation context type, grouping key, book schema, and owner projections.
4. Add precision/version to Budget Surplus minor-unit read rows and group totals.
5. Define version provenance for reporting conversion snapshots without enabling settlement conversion.
6. Narrow the settlement bulk-writer identifier contract and add negative tests.
7. Re-run all affected fixture, migration, rollback, idempotency, and concurrency tests on a synchronized branch.

These are source-inspection findings, not runtime changes. No migration or code was modified in this checkpoint.


## Immutable-trigger and migration-order dependency review — 2026-11-04 00:52 UTC

### Trigger dependencies inspected directly

- [x] `0034_commission_allocation_financial_facts_immutable.sql`: allocation identity, order, currency, gross/commission/share amounts, referral user, and rule version are immutable; allocation deletion is blocked. The future precision snapshot columns must be added to this immutable fact set in a new additive migration.
- [x] `0062_order_snapshot_immutable.sql`: order commercial fields are frozen before allocation creation, with one narrowly scoped legacy commission-basis initialization exception. Product-derived precision/version must be added to the order immutable snapshot guard without widening that exception.
- [x] `0068_exact_tahawy_component_accrual_ledger.sql` and `0069_association_reward_tahawy_ledger.sql`: current TAHAWY descendant guards verify allocation/order/currency/rule facts, but no currency exponent or definition version exists yet. New snapshot checks must preserve held-only/payout-disabled controls and append-only facts.
- [x] `0122_referral_reserve_reclassification_ledger.sql` and `0123_referral_reserve_net_pool_conservation.sql`: reclassification is bounded by the exact held reserve and component caps; destinations are tied to preparing settlement evidence; reward/reserve conservation is guarded. Precision/version additions must preserve these caps and not alter destination or release semantics.
- [x] `0149_referral_settlement_v2_route_snapshot_guard.sql`: settlement attribution is tied to exact legacy/v2 route evidence; the future settlement precision snapshot must be additive and must not weaken this evidence validation.
- [x] `0150_transaction_referral_target_and_route_roles.sql`: nullable terminal target is introduced by rebuilding the transaction reward table and reinstalling financial/immutability/payout guards. Any later migration touching this table must account for this rebuilt schema and all dependent triggers/indexes.
- [x] `0151_commission_rate_250bp_versioned.sql`: commission rate basis/version is stored separately from split-rule version and immutable; historical allocations default to 100bp and new allocations may store 250bp. Currency precision version must remain an independent dimension, not be conflated with either commission-rate or split-rule version.

### Migration runner and ordering verification — 2026-11-04

- [x] Confirmed the actual CircleCI D1 path in `.circleci/config.yml`: it runs `bun run test:d1:local` on every branch.
- [x] Confirmed `package.json` maps `test:d1:local` to `bash scripts/test-d1-local.sh`. The script fail-closes on a test-only Wrangler config and local-only D1 commands, applies migrations twice, lists the migration ledger, and checks that every checked-in `migrations/[0-9]*_*.sql` filename appears in `d1_migrations`.
- [x] Confirmed the locked Wrangler version is `4.151.1`. Its migration discovery uses `getD1MigrationFiles` and `compareMigrationPaths`: leading numeric prefixes determine order, with lexical filename order as the tie-breaker for equal prefixes. All current prefixes are zero-padded, so this agrees with the schema test's full lexical ordering for this migration set.
- [x] Confirmed `tests/schema.test.ts` independently sorts full migration filenames lexically and asserts unique full filenames plus the six known duplicate-prefix groups.
- [x] Resolved the apparent `0118` trigger collision: both files that create `trg_stockout_notification_identity_immutable` use `CREATE TRIGGER IF NOT EXISTS`. The later `0119` migration deliberately drops and recreates the trigger with the narrower stockout-only scope. This is not a migration-stop defect.
- [x] At the 2026-11-04 01:00 UTC checkpoint, exact-head CircleCI `ci/circleci: verify` was green for PR #70 (`36cc7398669da7267b62fdf62ffdc16c4c9133fb`) and PR #71 (`5dd249d608d18680ce5216082f7554ea62eeeace`). A subsequent identifier-contract change was committed to PR #71 and separately rechecked; see the latest checkpoint below. This confirms configured CI only, not production migration execution.
- [ ] The precision migration must use a unique full filename after 0151 and remain compatible with both Wrangler and schema-test ordering. Never rename or edit historical migrations.
- [ ] P0-A remains open: the migration ordering question is resolved, but the repository-wide fixture/helper/dynamic-SQL/production call-site audit is not complete.


### Production SQL identifier interpolation sweep — 2026-11-04

- [x] Scanned all 38 TypeScript commerce modules under `src/lib/commerce/`, the commerce API handler, and the server/binding entry modules for SQL-context template interpolation.
- [x] The only interpolated SQL table/column identifiers found in that production scope are inside the local `addBulk(table, columns, rows)` helper in `referral-settlement-writer.ts`.
- [x] Recounted the helper's actual call sites: six, not seven. Each supplies a literal table name and literal column list; row values remain bound through the JSON payload. No caller-supplied identifier reaches the helper in the six current call sites.
- [ ] Narrow the helper signature to a closed table/column contract and add negative coverage for unknown identifiers before treating the SQL-identifier boundary as closed.
- [ ] This scan does not complete P0-A: test helper modules, non-literal SQL construction patterns, migration seed/update/delete/upsert paths, and all production SQL read/write semantics still require their dedicated review.


### Test-suite SQL template interpolation sweep — 2026-11-04

- [x] Re-scanned all 70 `tests/*.test.ts` files on the exact branch for interpolated SQL template literals, separately from the earlier literal-INSERT census.
- [x] Eleven actual SQL template interpolations were found, all in `tests/commission-reserve-terminal-states.test.ts`; each is a test-only `DROP TRIGGER` statement used to isolate a specific invariant while temporarily removing and restoring guards.
- [x] The trigger identifiers are either selected from explicit test-local constant arrays or read from `sqlite_master` and escaped as quoted SQLite identifiers. No test request value or fixture row value is interpolated as a table/column identifier.
- [x] The only other SQL-keyword template interpolation is a source-code assertion string in `tests/schema.test.ts`, not an executed SQL statement.
- [ ] Continue auditing non-template SQL construction, shared helpers outside the test directory, migration seed/update/delete/upsert semantics, and production read/write provenance. P0-A remains open.

No migration, schema, runtime code, reserve, reward, payout, production data, or deployment was changed in this review.


## Follow-on audit and identifier-contract implementation — 2026-11-04 01:00 UTC

### Shared test fixture discovery

- [x] Enumerated the exact PR #71 Git tree and reviewed all paths matching test/testing/fixture/helper/script conventions. There is no standalone shared commerce database fixture/helper module outside `tests/` in the inspected tree; the commerce migration tests define local database factories in their own test files. `scripts/test-d1-local.sh` is the shared D1 migration smoke harness, not a row-fixture helper.
- [x] Inspected the D1 harness: all Wrangler D1 commands are constrained to `--local`; the config uses the test-only database name and zero UUID placeholder; migrations are applied twice; the script verifies the migration ledger and a set of schema/trigger sentinels. Its loop variables are fixed literal lists, not request or fixture input.

### Migration DML / trigger-replacement sample review

A targeted review was completed for representative early, financial-ledger, referral-settlement, and latest policy migrations. This is a focused sample, not yet a lexical census of every statement in all 155 migration files.

- [x] `0007_remove_manual_design_seed_products.sql` contains a seed/demo-product cleanup `DELETE`; this is a historical migration operation, not a runtime delete path.
- [x] `0150_transaction_referral_target_and_route_roles.sql` rebuilds `transaction_referral_rewards`: copies existing rows with `INSERT ... SELECT` into a replacement table, drops the old table, renames the replacement, and reinstalls its financial, immutability, payout, allocation, and target-projection guards.
- [x] `tests/transaction-referral-target-migration.test.ts` checks nullable target semantics, all expected reward guards, route-role evidence objects, `PRAGMA foreign_key_check`, and a historical-row fixture proving the old `referred_to_merchant_id` value and reward fields survive the rebuild.
- [x] `0122_referral_reserve_reclassification_ledger.sql` creates the settlement/reclassification ledgers and fail-closed commit, immutable-fact, and no-delete guards. `tests/referral-reserve-reclassification-migration.test.ts` checks these schema objects and the ledger guards.
- [x] Reviewed representative guard replacement migrations `0063`, `0104`, `0123`, `0148`, and `0149`; they deliberately drop/recreate selected triggers to tighten or extend invariants. These are schema-guard replacements, not financial row backfills.
- [ ] Complete the remaining 155-file migration census for every INSERT/UPDATE/DELETE/UPSERT, seed/backfill, table rebuild, trigger replacement, and dependent fixture. Do not infer that uninspected migrations contain no data changes.

### Production SQL identifier boundary — implementation

- [x] Added `src/lib/commerce/referral-settlement-sql.ts` with a closed table-to-exact-column-list contract for the six settlement bulk-insert destinations.
- [x] Changed `referral-settlement-writer.ts` so the bulk writer obtains SQL only from that validated builder. Arbitrary table names, unknown columns, omitted columns, and reordered columns are rejected before SQL preparation. JSON row payloads remain bound parameters; the existing 1.8 MB payload bound and expected affected-row checks remain in the writer.
- [x] Added `tests/referral-settlement-sql.test.ts` with positive SQL construction coverage and negative cases for unknown table, unknown column, incomplete list, and reordered list.
- [x] Latest PR #71 head after these three code/test commits: `a6d0b8492d20311d7f575776b3f4cee3a10768c9`. Exact-head CircleCI `ci/circleci: verify` returned `success` on that SHA.
- [ ] P0-A remains open: the full migration DML census, all non-template SQL builders, production reader/writer provenance, and the currency precision snapshot implementation gates remain outstanding.

No historical migration was edited. No production migration, payout, reserve release, reward release, live-currency transfer, or deployment was performed.



## Follow-on financial provenance audit — 2026-11-04 03:04 UTC

### Current PR-head reconciliation

- [x] Re-read PR #70 and PR #71 metadata and exact-head CI statuses. PR #70 remains Draft/open at `36cc7398669da7267b62fdf62ffdc16c4c9133fb`, with CircleCI success. PR #71 remains Draft/open at `5fb47564433566e5d7d7b3f017dfcbccb719f2df`, with CircleCI success.
- [x] Corrected the execution checkpoint for this review: the prior appendix's `a6d0b849...` head is no longer the current PR #71 head. Do not cite that older SHA as the current branch state.
- [x] PR #71 remains 48 commits ahead and 13 behind its PR #70 base branch at this checkpoint; no merge, rebase, base change, or force-push was attempted.

### Closed SQL identifier contract — source review

- [x] Reviewed the current `referral-settlement-sql.ts` allow-list: six table names each map to one exact ordered column list. The builder rejects unknown table names and any incomplete, reordered, or unknown column list before producing SQL.
- [x] Rechecked all six `addBulk` call sites in `referral-settlement-writer.ts`; each uses a literal table and literal ordered column list. JSON row values remain bound through `json_each(?)`; the writer's bounded payload and affected-row/readback checks remain in place.
- [x] Reviewed `tests/referral-settlement-sql.test.ts`: positive construction plus runtime rejection tests cover unknown table, unknown column, incomplete list, and reordered columns.
- [ ] Additional hardening opportunity: type the wrapper's table parameter as `ReferralSettlementBulkTable` and add one positive contract test for each of the six tables. Runtime validation is already present; this is type-level and coverage strengthening, not a currently observed identifier injection path.

### Confirmed P0 currency-provenance defects still open

- [ ] `recordMyTahawyAggregationChoice` still obtains `sourceMinorDigits` through `getCurrencyMinorDigits(source.currency)` at claim time. It does not join the source entitlement to its exact `commission_allocations` row to read immutable `currency_minor_digits` and `currency_definition_version`. The claim-book insert/readback also carries no source definition version. This remains a fail-closed provenance defect for historical precision and must be fixed before precision-dependent claims can be accepted.
- [ ] `getMyTahawyAggregationLedgerStatus` reads and groups claims by `source_currency` + `source_minor_digits` only. `summarizeTahawyAggregationByCurrencyContext` likewise keys by those two fields and has no `currency_definition_version`; distinct versioned definitions could therefore be conflated if the schema later admits them.
- [ ] `getOwnerBudgetSurplusLedger` currently selects minor-unit rows without stored precision/version, groups minor-unit totals by `currency,bucket_key`, and groups TAHAWY counts by `currency,component_key`. Its TAHAWY rows also omit source definition version. The owner projection and grouping contract must include the immutable source context.
- [ ] `createOrderReportingConversion` / `persistCurrencyConversion` currently resolve source and target minor digits through the runtime currency registry and validate against that current metadata. This is reporting/comparison only (settlement is rejected), but it is not yet a historical source-provenance contract. Source precision must derive from the order snapshot; target precision must derive from the exact versioned target-currency/rate context. Do not enable settlement conversion as part of this correction.
- [ ] The current source files confirm these are implementation gaps, not merely missing documentation. No precision migration has been authored or applied in this checkpoint.

### Migration audit boundary

- [x] The repository tree at current PR #71 head contains 155 SQL migration files.
- [ ] The full lexical DML census remains incomplete: all migration INSERT/UPDATE/DELETE/UPSERT statements, seed/backfill operations, table rebuilds, trigger replacements, and their populated-history fixtures must be enumerated before authoring the currency precision migration.
- [ ] Do not edit historical migrations or backfill legacy precision by assuming EGP has two minor digits. Legacy NULL precision/version must remain readable but fail closed for precision-dependent claims and reversals.

No code, schema, migration, ledger row, reserve, reward, payout, production data, or deployment was changed in this audit checkpoint.


### Focused migration DML and historical-data review — 2026-11-04

- [x] Performed a focused source scan of the 47 migration files matching the 0110–0151 sequence on the current PR #71 tree. This is a scoped recent-migration review, not the full 155-file census; DML tokens inside trigger bodies were distinguished from top-level migration data movement during follow-up inspection.
- [x] `0121_budget_surplus_referral_remainder_reason.sql` performs a real table rebuild of `budget_surplus_entries`: it copies existing rows with `INSERT ... SELECT`, swaps the table, then recreates the associated caps, immutability, no-delete, and amount guards. The preservation contract is exact row-field copying; this migration must be exercised against populated pre-migration fixtures, not only an empty schema.
- [x] `0146_stockout_route_chains_and_order_snapshots.sql` is additive for the new chain/order-snapshot evidence and explicitly does not backfill legacy product-level route attempts because they cannot prove source-to-previous-receiver lineage.
- [x] `0150_transaction_referral_target_and_route_roles.sql` rebuilds `transaction_referral_rewards` to permit NULL terminal targets while preserving historical reward values, then adds append-only route-role evidence and guards. `tests/transaction-referral-target-migration.test.ts` checks historical row preservation, target semantics, route-role objects, and foreign-key integrity.
- [x] `0151_commission_rate_250bp_versioned.sql` adds independent rate-basis-point and rate-version snapshots with legacy-compatible defaults (100bp / v1) and insert-time consistency plus immutability guards. It does not recalculate historical commission amounts; the new 250bp rate remains a distinct version for new allocations.
- [x] `0116_tahawy_aggregation_source_reservation.sql` adds claim/source-release guards only; it does not backfill source precision or establish a currency-definition version. This confirms the precision provenance gap cannot be considered solved by the existing reservation migration.
- [ ] The 47-file scan does not close the remaining 108 migration files or replace populated-database migration testing. Continue the full census before creating any new currency snapshot migration.



### Older migration data movement and financial guard review — 2026-11-04

Reviewed selected high-impact migrations in the 0001–0109 range on the current PR #71 head. This is a targeted review of migrations with seed/backfill/rebuild or financial-ledger implications, not a claim that every older migration has been individually inspected.

- [x] `0007_remove_manual_design_seed_products.sql`: conditional DELETE is restricted to three explicit design-seed product IDs and refuses deletion when orders, commission allocations through orders, or Association rewards reference the product. It is a destructive cleanup path, but guarded against known commercial references.
- [x] `0028_included_price_commission_basis.sql`: adds `orders.commission_basis_minor`, backfills rows whose new value is zero from historical `total_minor`, and replaces allocation/order financial-basis triggers. This is a material historical-data rewrite and must remain part of populated-history migration fixtures.
- [x] `0055_commerce_money_safe_integer_bounds.sql` and `0083_commission_allocation_exact_safe_integers.sql`: add insert/update guards for exact integer minor units and safe-integer bounds; no data backfill is performed by these two migrations.
- [x] `0063_budget_surplus_unearned_commission.sql`: creates the separate minor-unit surplus ledger and replaces Association/referral cap triggers so rewards, reserves, and surplus share the same allocation caps. No historical rows are migrated into the new table by this migration.
- [x] `0066_referral_tree_foundation_and_payout_gates.sql`: backfills a referral code for every existing user using a deterministic ID prefix with `INSERT OR IGNORE`; payout states remain blocked. The later `0105` migration explicitly repairs users omitted due to prefix collisions.
- [x] `0105_referral_code_collision_resistance.sql`: backfills missing user codes using random opaque values, then replaces the user-insert trigger. Existing assigned codes are preserved.
- [x] `0068_exact_tahawy_component_accrual_ledger.sql`: creates exact text-based TAHAWY component and surplus ledgers with allocation-matching guards; no historical accrual backfill is performed. Currency precision/version provenance is absent from these child rows.
- [x] `0072_tahawy_aggregation_book.sql`: creates an append-only claim/reversal book whose `source_minor_digits` is NOT NULL but whose source currency definition version is absent. This confirms the future versioned-precision change must preserve existing claim/reversal equality guards while adding provenance; legacy records cannot be assigned a version by inference.
- [x] `0106_owner_policy_settings_audit.sql`: seeds the owner project-share exception as disabled (version 0), and requires a matching append-only audit event for later setting updates. No policy is enabled by the migration.
- [x] `0108_stockout_referral_routes.sql`: creates route evidence with no direct financial entitlement; it is append-only apart from guarded status progression.

### Implications for currency precision migration design

- [ ] The currency snapshot migration must not rewrite historical order, allocation, reserve, reward, TAHAWY accrual, or claim amounts.
- [ ] New precision/version fields should be nullable for legacy rows. Existing `tahawy_aggregation_book_entries.source_minor_digits` values are historical facts of unknown provenance; do not assign a new definition version to them without authoritative source evidence.
- [ ] New product/order/allocation snapshot creation must be introduced additively and enforced for newly created financial facts. Existing allocations and their descendants remain legacy NULL-version records unless an authoritative immutable source can prove the definition.
- [ ] Tests must cover the `0028` historical order-basis backfill, `0066`/ `0105` referral-code collision repair, TAHAWY claim/reversal immutability, and all allocation conservation/cap guards when precision columns are introduced.

No historical migration was edited, and no database migration was executed in this review.



### Early commerce and FX migration / fixture audit — 2026-11-04

**Scope:** focused inspection of migrations `0001`, `0002`, `0005`, `0006`, `0008`–`0019), and `0021)–`0027), plus the corresponding schema, order-basis, FX idempotency, and gold-reference test files. This is not a complete census of the 155 migrations. Source inspection only; no test command or database migration was executed in this pass.

- [x] `0001_init.sql` is a comment-only schema placeholder; it creates no table and performs no data mutation.
- [x] `0002_commerce_core.sql` establishes the initial users/sessions/products/orders/order-events tables. Its foreign-key cascades (sessions → users and order_events → orders) are part of the initial data-lifecycle contract and must be considered in any later rebuild.
- [x] `0005_merchant_association_pool.sql` performs one existing-data backfill: `INSERT OR IGNORE` enrolls current merchant-role users into Association membership. A user-insert trigger enrolls future merchant accounts. The same migration establishes the historical 100bp allocation formula and 50/40/10 compatibility split, plus append-only financial facts and explicit no-payout/no-reserve-release guards. Do not reinterpret those historical allocation rows as the current 250bp policy.
- [x] `0006`, `0008`–`0017` are principally order/allocation/reserve consistency and state guards: fulfillment requires an allocation; allocation must match an accepted order; order quantity/price/total and allocated attribution are constrained; order/reserve state transitions are guarded; reserve rows begin Reserved; split caps and rounding reserves fail closed. No top-level historical financial-row backfill was found in these inspected files.
- [x] `0018_currency_conversion_snapshots.sql` creates immutable exchange-rate and conversion records. Conversion rows snapshot source/target minor digits and rounding/rule versions, and must match the referenced rate snapshot's currency pair. However, the exchange-rate snapshot itself has no currency minor-digit or currency-definition-version fields; the conversion's digits are therefore not independently bound to a versioned currency-definition snapshot. The conversion table permits the `settlement` purpose at schema level, so the separate settlement fail-closed guards and writer behavior remain essential; schema permission is not settlement authorization.
- [x] `0019_gold_reference_fx_fallback.sql` stores minor digits directly on immutable gold-price snapshots, and conversion rows reference both source and target snapshots. The later `0026` migration deliberately replaces the textual timestamp-equality trigger with an instant comparison using `julianday`, allowing equivalent timezone representations while requiring the same effective instant.
- [x] `0021`–`0027` add timestamp chronology, conversion identity/idempotency, rule-version, same-currency identity, effective-instant and millisecond-precision guards. `0026` is an intentional trigger replacement (`DROP TRIGGER` then recreate), not a row-data backfill.
- [x] `tests/schema.test.ts` applies the full migration directory in lexical filename order and checks schema sentinels. `tests/currency-conversion-idempotency-sqlite.test.ts` exercises duplicate/conflicting FX conversion identities, precision/rounding constraints, immutable FX/gold snapshots and conversions, chronology, gold effective-instant equality, same-currency identity, and gold-conversion idempotency. `tests/included-price-commission-basis-migration.test.ts` builds a populated pre-`0028` database and checks preservation of the historical order total through the later commission-basis backfill.
- [x] The inspected tests provide meaningful SQLite migration/guard coverage, but this review did not execute them and does not establish that every early migration has a dedicated populated-history fixture.
- [ ] P0 currency provenance remains open: FX conversion precision fields are not a substitute for immutable order-time currency definition provenance. The proposed product → order → allocation → descendant precision/version chain remains necessary; gold snapshots' current `minor_digits` field also needs a versioned definition contract if the gold bridge is to support multiple definitions over time.
- [ ] Continue the older-migration census for the files not individually inspected in this pass, including all top-level DML, seeds/backfills, rebuilds, trigger replacement dependencies, and populated-history fixtures. Do not mark the 155-file census complete.

No historical migration, runtime writer, schema, ledger row, reserve, reward, payout, production data, or deployment was changed in this audit.


### Follow-up fixture precision for the early migration audit — 2026-11-04

- [x] Rechecked the relevant test setup: `tests/schema.test.ts` applies the complete migration sequence to a fresh in-memory database, then inserts merchant users. Its Association test proves the post-migration user-insert trigger, but does not seed a merchant before `0005` and directly assert the existing-merchant `INSERT OR IGNORE` backfill.
- [x] `tests/currency-conversion-idempotency-sqlite.test.ts` creates a fresh fully migrated database and directly verifies FX/gold snapshot and conversion invariants; it is not a populated pre-`0018` migration-upgrade fixture.
- [ ] Add explicit populated-history regression coverage before relying on those two backfill/upgrade paths as proven: pre-`0005` merchant membership enrollment (including idempotent rerun semantics in the fixture) and pre-`0018` upgrade compatibility where historical schema/data exist. Do not rewrite the old migrations to make the tests easier.
- [ ] Existing `0028` populated-order fixture is a useful model for testing a migration against a database created at the immediately preceding schema point; extend that pattern only where the migration actually moves historical data.

This follow-up is test-inventory documentation only; no tests or migrations were changed.


### Older migration census continuation — 2026-11-04

**Scope:** inspected the remaining migration files with numeric prefixes 0001–0109 that were not individually covered by the earlier focused reviews. This completes a source-level pass across the 0001–0109 range; it does not complete the repository-wide 155-file census. The pass classified line-starting schema/DML/trigger statements and then opened selected migrations and fixtures for semantic review. It was not a local execution of the migrations.

#### Data movement and schema evolution findings

- [x] No additional top-level historical business-row INSERT/UPDATE/DELETE/REPLACE or table rebuild was identified in the remaining inspected 0001–0109 files beyond the already recorded backfills in `0005`, `0007`, `0028`, `0066`, and `0105`. Most remaining files add tables/columns, indexes, or guards.
- [x] `0064_fixed_commission_components_and_referral_ledgers.sql` adds referral subcomponent columns with `NOT NULL DEFAULT 0` and TAHAWY snapshot columns, then creates the v2 referral ledgers and immutable/currency guards. Its comments explicitly preserve historical 50/40/10 allocations. Existing rows receive zero-valued subcomponent defaults; those values must not be interpreted as a reconstructed historical 50/20/20/10 split. Readers must branch on the immutable allocation rule version and preserve the aggregate legacy referral share.
- [x] `0071_referral_tree_reward_tahawy.sql` adds `amount_tahawy TEXT NOT NULL DEFAULT '0'` to existing referral reward rows. That default is a schema compatibility value, not evidence that historic TAHAWY entitlement was calculated or accrued as zero. Historical records must not be retroactively recalculated from minor units without the original allocation/precision provenance.
- [x] `0018`–`0027` conversion guard evolution includes deliberate trigger replacement at `0020` and later additions for canonical identity, chronology, rule versions, same-currency identity and timestamp precision. The previously recorded FX precision/version provenance gap remains open.
- [x] `0030`, `0058`, `0065`, `0094`, `0098`, and `0102` deliberately drop and recreate selected triggers. The replacement sequence must be preserved in filename order; no historical migration should be edited to simplify a future migration.
- [x] The remaining reviewed migrations in this range add or tighten order, allocation, reserve, Association, referral, TAHAWY, currency-code, stock integer, idempotency, ownership, payout fail-closed, exact-safe-integer, terminal-state, conservation and stockout-route sequence guards. These are not substitutes for runtime authorization or a settlement writer.
- [x] `0051`–`0053` explicitly keep payout/release and currency-conversion settlement fail-closed at the database boundary. Later migrations add further guards; none of the inspected early migrations grants an executable payout path.

#### Test and fixture cross-check

- [x] `tests/schema.test.ts` applies all migrations to an empty in-memory database and tests final schema/trigger sentinels, including post-migration merchant enrollment and aggregate commission conservation.
- [x] `tests/commission-fixed-split-v2.test.ts` tests pure 50/20/20/10 arithmetic and conservation; it does not test populated historical rows across migration `0064`.
- [x] `tests/commission-tahawy.test.ts` tests exact TAHAWY arithmetic and the current 250bp formula; it is not a historical `0071` reward-column upgrade fixture.
- [ ] Add populated pre-`0064` allocation/reward fixtures proving historical aggregate 50/40/10 amounts remain unchanged and the newly added zero subcomponent defaults are not mistaken for an actual v2 split.
- [ ] Add populated pre-`0071` referral reward fixtures proving historical amount/currency/status/attribution facts remain unchanged and that the new `amount_tahawy='0'` default is treated as unknown legacy provenance, not a newly calculated entitlement.
- [ ] Continue targeted fixture review for trigger-replacement migrations where the old guard's exact semantics and the new guard's intended exception differ. The current final-schema test alone does not prove every intermediate migration's behavior against historical rows.

#### Scope and evidence boundary

- [x] Source-level inspection now covers every migration filename in the 0001–0109 numeric range, using this and the previously recorded checkpoints. This is not a claim that all 155 migrations, all runtime SQL, or all data-preservation cases are fully audited.
- [ ] The 0110–0151 set still requires a statement-by-statement pass for files not previously covered by the targeted review, with populated fixtures for each actual table rebuild/backfill.
- [ ] The currency precision/version migration remains blocked until the full 155-file data-movement census, production readers/writers, and the required historical fixtures are reconciled.

No historical migration was edited. No migration was executed against a database. No financial writer, ledger row, reserve, reward, payout, production data, or deployment was changed.


### Recent route / referral migration census continuation — 2026-11-04

**Scope:** inspected the remaining migration files in the 0110–0149 range not covered by earlier focused reviews. This is a source-level census of the remaining filenames in this range; it is not an execution report.

#### Stockout route and notification sequence

- [x] `0110`–`0113`, `0116`–`0117`, `0124`–`0129`, and `0147` add or tighten verified canonical identity, fulfilled-sale/year eligibility, sequential-attempt notification, receiver role, final-attempt hiding, notification audit immutability/no-delete, intent idempotency and product-chain exclusivity guards.
- [x] `0114_stockout_referral_notifications.sql` creates the user notification inbox table and index. It does not backfill historical notifications.
- [x] `0115_stockout_final_route_hides_origin_product.sql` is not a historical migration-wide UPDATE: its UPDATE executes only inside an AFTER UPDATE trigger when attempt 3 transitions to `listing_hidden`. It pauses and soft-hides the original product only when the original merchant/product/zero-stock/active-state conditions still match. This side effect needs a transaction-level regression test for the exact third-attempt transition and rollback behavior.
- [x] `0118_stockout_notifications_are_append_only.sql` adds immutable notification identity and no-delete guards. `0119_scope_notification_audit_guards.sql` intentionally replaces them with scoped guards; later `0126`–`0128` refine audit-field immutability and prevent notification reclassification.
- [x] `0120_stockout_route_order_evidence.sql` creates append-only order-intent and fulfilled-order evidence tables with source/identity guards. It does not backfill earlier product-level route attempts, because they cannot prove the full order lineage.
- [x] `0122`–`0124` and `0125`–`0129` are trigger replacement/refinement steps; preserve exact lexical order and test the final and intermediate invariants where later replacements narrow earlier scope.
- [x] Existing `tests/stockout-referral-routes-migration.test.ts` applies migrations up to configurable numeric checkpoints and seeds real users/products/fulfilled sales. It provides staged route-guard coverage, but this review did not execute it. Add a focused assertion for the `0115` third-attempt product pause/soft-delete side effect if not already present in the test's later sections.

#### Referral settlement and contribution evidence

- [x] `0130` adds reclassification-required reward update guards; `0131`/ `0132` refine reward identity immutability, including after settlement. `0134`/ `0135` enforce canonical commit timestamps and idempotency keys. `0136`, `0137`, and `0139` successively tighten attribution snapshot JSON, role evidence, and ancestry evidence contracts.
- [x] `0138` requires reward beneficiaries to appear in the immutable settlement snapshot. `0140` adds immutable reward IDs. `0141` enforces beneficiary cohort validity. `0143` creates the append-only actor audit ledger and requires audit evidence before settlement commit. `0144`/ `0145` tighten seller ancestry and multi-merchant ancestry snapshots.
- [x] `0148_referral_tree_path_contributions.sql` creates a distinct append-only path-contribution table and replaces the beneficiary-in-snapshot guard with a projection-aware guard. Its commit guard requires exact aggregate-to-path contribution equality. It does not migrate existing aggregate reward rows into path contributions; pre-existing aggregates without path evidence cannot be treated as fully reconciled path-level attribution.
- [x] `0149_referral_settlement_v2_route_snapshot_guard.sql` replaces the settlement attribution snapshot guard to enforce route snapshot evidence for the v2 settlement path.
- [x] Existing tests include `referral-tree-path-contributions-migration.test.ts`, `referral-reserve-reclassification-migration.test.ts`, and `transaction-referral-target-migration.test.ts`. The path-contribution fixture creates a fully migrated in-memory schema and tests exact contribution equality, ancestry, path identity and commit gating. The transaction-target test separately constructs a pre-`0150` populated database and proves scalar target/reward facts survive the table rebuild. The reserve migration test checks the settlement/reclassification schema and fail-closed guards.
- [ ] The path-contribution migration test is not itself a historical upgrade fixture proving treatment of pre-existing aggregate rewards when `0148` is applied. Preserve legacy aggregates as legacy/incomplete evidence; do not synthesize path contribution rows without verified ancestry and exact amounts.
- [ ] Add/confirm an explicit test for the `0115` product side effect and a populated historical route/notification fixture for the `0118`–`0128` guard replacement sequence. Current final-schema checks do not by themselves prove every intermediate guard transition.

#### Association and referral pool controls

- [x] `0118_association_tahawy_floor_remainder_surplus.sql` replaces the Association TAHAWY aggregate cap and adds a separate Budget Surplus cap using exact decimal-string digit arithmetic; it avoids SQLite INTEGER/REAL arithmetic for potentially large TAHAWY values.
- [x] `0122_association_requires_three_fulfilled_sales.sql` replaces both minor-unit and TAHAWY Association eligibility guards to require three fulfilled sales of the exact canonical product.
- [x] `0123_referral_reserve_net_pool_conservation.sql` adds reclassification-required guards and replaces insert/update component caps and Budget Surplus caps so held reserve, held rewards, and surplus are represented once in the same conserved pool. This is a critical guard replacement, not a historical data backfill.
- [x] `tests/association-tahawy-pool-guard.test.ts` exercises exact TAHAWY pool arithmetic, eligibility and cap failures; the referral reserve migration test checks reclassification guards and source requirements. Neither was executed during this source review.
- [ ] Ensure the next precision-version work preserves the exact decimal TAHAWY arithmetic, 3-sale Association eligibility, and the 40% referral reserve/reward/surplus conservation triggers. Do not relax them to make migration fixtures pass.

#### Current review boundary

- [x] The remaining migration filenames in the 0110–0149 range have now been source-inspected in addition to the previously documented targeted reviews. No additional top-level historical business-row backfill or table rebuild was identified in this remaining subset. Trigger-contained UPDATE behavior is documented above.
- [ ] The repository-wide audit is still not closed: remaining work includes full production read/write provenance, all currency-sensitive projections, test execution evidence on exact current heads, and a final cross-check that every historical rebuild has a populated pre-migration fixture.
- [ ] No currency precision migration may be authored or applied until the above is reconciled with the product → order → allocation → descendants → claim/read-model design.

No historical migration was edited. No migration or test was executed in this source-review pass. No financial data, reserve, reward, payout, or deployment was changed.

## Currency definition-version read-model follow-up — 2026-11-04

- [x] TAHAWY ledger grouping currently keys only by source currency and minor digits. Add immutable currency definition version to the grouping key and output; otherwise distinct definitions with identical exponents can be merged.
- [x] TAHAWY claim/replay projections currently omit the definition version. The claim source query must join the exact commission allocation and source the precision/version from that immutable allocation snapshot.
- [x] Owner Budget Surplus minor-unit totals currently group by currency and bucket only; TAHAWY entry counts group by currency and component only. Both projections need stored exponent/version context. Keep TAHAWY amounts as decimal text and never SQL-SUM them.
- [x] Reporting conversion reads order amount/currency and a rate snapshot, but source and target exponents are resolved from the current registry in both API and writer. Add order-sourced source precision/version and rate-bound target precision/version before using this for historical reporting. Settlement purpose remains explicitly rejected.
- [x] The partial-reversal pure validator now checks immutable currency definition version equality for the original earning, prior reversals and candidate; tests cover candidate mismatch, malformed original version and prior-reversal version drift. No persistence or state transition is implemented.
- [ ] Remaining exact-branch audit: all dashboard/owner projections outside the reviewed server functions, every exchange-rate snapshot creator, all reversal source readers, and shared fixture builders. This remains a source-inspection task; no tests are claimed from it.
- [ ] P0-A/P0-B remain open. Do not author or apply the precision migration until source writers, immutable triggers, historical fixtures and every consumer are reconciled.


### Exact-branch application source sweep — 2026-11-04

- [x] Enumerated the exact PR #71 branch tree and fetched/scanned 55 TypeScript/TSX application source files: all `src/lib/` modules plus storefront, merchant dashboard, and owner/developer routes.
- [x] No production source writer/creator for `exchange_rate_snapshots` was found in that bounded set. The production application reads snapshots in the order-reporting handler and conversion writer. Locate the actual snapshot provisioning/administration source before designing target precision/version propagation.
- [x] No source-specific partial-reversal database writer or reserve/reward reversal endpoint was found in the scanned application source. The partial-reversal module is pure validation only; TAHAWY claim/reversal rows are summarized read-only. Do not treat this as enabled reversal functionality.
- [x] Identified display precision consumers: storefront and merchant dashboard divide minor amounts by 100 and format to two fraction digits; owner/developer display derives digits from runtime Intl. These do not authorize financial precision. Keep current EGP-only product creation boundary; any future multi-currency enablement requires stored-exponent-aware display and legacy/invalid-context handling.
- [ ] The bounded scan does not establish where external/manual FX snapshots are provisioned, nor does it close all historical fixture or non-application consumers. P0-A/P0-B remain open; no migration until those dependencies are reconciled.
- No tests executed, runtime code changed, migration authored/applied, reserve/reward state changed, payout released, deployment performed, or PR merged.


### FX snapshot provisioning — 2026-11-04

- [x] Inspected `0018_currency_conversion_snapshots.sql`: schema and immutable/consistency guards only; no production snapshot seed/provisioning workflow.
- [x] Inspected later FX consistency migrations `0073` and `0074`: additional guards only, no snapshot creator.
- [x] Confirmed `tests/currency-conversion-writer.test.ts` inserts rate snapshots as test fixtures; fixture creation is not evidence of production provisioning.
- [x] Reconciled this with the 55-file application source scan: production handler/writer read snapshots but no creator was found.
- [ ] Identify the trusted FX source, authorized snapshot-capture boundary, validation/freshness policy, and audit controls before treating reporting FX as operational. No guessed endpoint or seed data should be introduced.


### 2026-11-08 — revalidation of historical migration fixtures and stockout side effects

A direct source read of the current branch test files closes three previously listed fixture follow-ups. This is a test-source inspection, not a local test execution.

- `tests/migration-historical-backfill.test.ts` now constructs a populated pre-`0005` database, inserts legacy merchants plus customer/supplier controls, applies `0005_merchant_association_pool.sql`, and verifies only existing merchants are backfilled. It then inserts a new merchant and verifies the post-migration trigger enrolls that merchant.
- The same test file constructs a populated pre-`0064` database with a legacy 50/40/10 allocation, applies `0064_fixed_commission_components_and_referral_ledgers.sql`, and verifies the original aggregate referral share remains 40, the newly introduced v2 subcomponents remain zero, TAHAWY snapshots remain NULL, and the legacy rule version is preserved.
- The same test file constructs a populated pre-`0071` database with a held referral reward, applies `0071_referral_tree_reward_tahawy.sql`, and verifies the original reward identity, amount, currency, attribution, and status remain unchanged. The added `amount_tahawy='0'` is a compatibility default only; the test also verifies that field cannot be rewritten.
- `tests/stockout-referral-routes-migration.test.ts` covers the `0115` third-attempt side effect: a third notified route may transition to `listing_hidden`, the origin product becomes paused and soft-deleted, and a fourth attempt is rejected. A separate injected product-update failure proves the route transition and origin listing update roll back together.

**Checklist reconciliation:** the earlier unchecked follow-ups for populated `0005`, `0064`, and `0071` fixtures and the `0115` pause/rollback test are superseded by the concrete test coverage above. The broader migration census remains open: this does not prove every trigger replacement, every historical rebuild, all 159 migration files, every production reader/writer, or Worker/D1 partial-reversal persistence.

**Verification boundary:** the preceding exact branch head `f706c7815be78c12c871ffbe767105047e7975b2` reports CircleCI `ci/circleci: verify = success`. The checked-in workflow declares adaptation checks, lint, typecheck, the full Bun test command, local D1 migration smoke test, HTTP/RPC security tests, and production build. The CI result applies only to that exact SHA; this documentation-only follow-up requires its own exact-head status check. No production schema, migration, runtime financial behavior, historical financial row, reserve, reward, payout, or deployment was changed by this review.

## 2026-11-08 — currency precision release identifier remains unapproved

The EGP currency code and minor-unit exponent 2 were observed from the official SIX List One XML during the source-validation pass. However, the production currency-definition release identifier has **not** been approved or activated. Identifiers such as `egp-v1` and `jpy-v1` in `rpc_test_*` D1 fixtures are synthetic test values only; they are not production registry releases and must not be copied into real order, allocation, reward, reserve, or TAHAWY claim rows. SIX's general website terms do not resolve commercial redistribution rights for the downloadable List One XML; until written clarification/legal review, the full source dataset must not be embedded or redistributed. Production source-time precision propagation remains gated on an approved internal registry release and the full product→order→allocation→source-family writer migration.


## 2026-11-08 — current currency read-model → UI trace (exact branch)

This pass traced the current storefront, merchant dashboard, owner Budget Surplus view, and their server functions. It is a source-contract review, not a runtime/UI test.

| Surface | Server source / returned fields | UI consumption | Precision/provenance finding |
|---|---|---|---|
| Public storefront product cards and order form | `listProducts` returns `price_minor,currency`; `placeOrder` reads the product snapshot and returns order `totalMinor,currency`. Product creation still writes `EGP` and converts with explicit 2 digits. | `src/routes/index.tsx` formats money by dividing minor values by 100 and fixes `maximumFractionDigits: 2`. | Correct only under the current EGP/two-digit creation boundary. No stored minor-digit or definition-release field reaches the UI. Do not widen currency support before the full tuple and formatter contract land. |
| Merchant dashboard | `getMerchantDashboard` returns products, orders, and aggregate `salesMinor`; the aggregate SQL sums fulfilled `orders.total_minor` without grouping by currency. | `src/routes/dashboard.tsx` formats all product/order/sales amounts by dividing by 100 and fixes two fraction digits; the sales total is rendered with the default EGP currency. | Current creation is EGP-only, so this matches today's supported write path. The aggregate is not safe for mixed-currency data and the read model carries no precision/release tuple. A future currency expansion must group by currency-definition identity and render each group independently. |
| Owner Budget Surplus | `getOwnerBudgetSurplusLedger` is owner-authorized server-side. Minor entries/totals return currency but not minor digits/release; totals group by currency and bucket. TAHAWY entries preserve decimal strings; counts group by currency/component. | `src/routes/developer.tsx` formats minor values using current runtime Intl digits and divides by `10 ** digits`; TAHAWY values are rendered as exact text. | Authorization is present and TAHAWY display avoids floating-point conversion. Minor-unit historical display still derives precision from mutable runtime metadata; totals cannot distinguish two definition releases sharing code/exponent. Do not use the display formatter as accounting authority. |
| User TAHAWY aggregation status | `getMyTahawyAggregationLedgerStatus` reads `source_currency,source_minor_digits` and groups with `summarizeTahawyAggregationByCurrencyContext`; response marks planned denomination as planning-only and issuance/live settlement disabled. | No separate live settlement/issuance UI is authorized by this read model; the status is provisional and fail-closed. | The grouping key has currency + digits but no immutable definition-release ID. A future registry must add release identity to source claims and grouping before distinct same-code/same-digit definitions can be reconciled. |

### Confirmed server and UI constraints

- The current `createProduct` validator accepts a decimal price converted with 2 digits and the INSERT hardcodes `currency='EGP'`; there is no product currency selector or product price/currency edit handler in this reviewed route/API surface.
- The storefront and merchant dashboard do not add commission to the merchant-listed price. This is consistent with the approved pricing policy.
- `placeOrder` uses a first-primary session and returns the immutable order amount/currency snapshot on exact idempotent retry. Product/order snapshots still do not carry an approved currency-definition release.
- Owner Budget Surplus access is server-guarded with the configured owner ID and fails closed when the actor does not match. This proves the read authorization in the inspected handler, not an owner financial disposition path.
- The current UI precision helpers are presentation code only. They must not be reused for amount parsing, rounding, ledger arithmetic, migration defaults, or historical backfill.

**Disposition:** this closes the bounded read-model/UI source trace for the four surfaces above, not the entire repository-wide P0-A audit. Still open: every remaining amount-bearing component/consumer and export/connector, all fixture builders, FX snapshot provisioning, approved currency-definition source authenticity/licensing, immutable release design, and hosted Worker/D1 evidence. No runtime code or financial behavior changed.


## 2026-11-08 — remaining commerce API amount-bearing surface classification

A second pass classified the remaining exported commerce server functions to avoid confusing financial read models with ordinary counts or policy metadata.

| API | Monetary fields / behavior | Classification |
|---|---|---|
| `getPublicStats` | Returns registration/product/order/completed counts only; no amounts or currency totals. | Not a currency formatter/read model. |
| `createOrderReportingConversion` | Derives fulfilled order amount/currency server-side, reads immutable FX snapshot, obtains source/target minor digits from runtime `getCurrencyMinorDigits`, then persists purpose `reporting`. | Reporting-only conversion writer; settlement remains rejected by existing writer/DB guard. It still lacks immutable source/target definition-release identity. |
| `recordMyTahawyAggregationChoice` | Derives beneficiary, amount, currency and source order from Referral Tree or paired Association sources; derives `source_minor_digits` from runtime `getCurrencyMinorDigits`; writes an append-only claim row with exact source amount/currency but no definition-release ID. | A claim/route-choice ledger writer, not a cash settlement. Its persisted precision is runtime-derived and cannot be treated as immutable source-time provenance. |
| `updateOwnerProjectShareException` | Changes owner policy metadata with explicit confirmation, idempotency, audit and readback; does not write monetary amounts. | Policy-control writer only; not a fund disposition or transfer. |
| `settleMyFulfilledReferralReserve` | Authenticated merchant call delegates to the held-reserve settlement routine through a first-primary session. | Reserve classification/settlement workflow already covered by the referral settlement writer contract; not an external payout. |
| `getOwnerBudgetSurplusLedger` | Returns owner-only minor-unit entries/totals grouped by currency/bucket and exact TAHAWY decimal strings/counts. | Owner-only read model; no precision/release tuple in minor-unit response and no financial disposition path. |

### Read/write boundary conclusions

- Public aggregate stats are counts, not monetary aggregates.
- The only currently exposed order FX conversion endpoint is explicitly `reporting`; it cannot be reinterpreted as settlement or a user cash conversion.
- The TAHAWY choice endpoint creates an append-only claim record after verifying the source is held, the order fulfilled, beneficiary matches, and source amount/currency are server-derived. It nevertheless snapshots the minor-digit exponent using mutable runtime metadata and has no currency-definition release ID. This is an open provenance defect to address only after an approved registry release; do not infer a release ID or backfill.
- Owner project-share exception endpoint mutates policy metadata, not ledger balances. It must not be described as permission to move or withdraw project funds.
- The referral reserve endpoint records the already-reviewed held-reserve settlement classification; it is not a payout path.

**Remaining P0-A scope:** this API classification is bounded to the exported functions in `src/lib/api/commerce.functions.ts` and the inspected routes. Continue with every database amount-bearing table's readers, exports, fixtures, tests and any non-route consumers. No runtime code changed.


## 2026-11-08 — test evidence mapped to amount-bearing API consumers

Inspected the relevant checked-in test suites on the active branch. Coverage is substantial at the ledger/helper/migration layer, but it is not equivalent to exercising the exported server functions end to end.

| Surface | Existing evidence | Remaining boundary |
|---|---|---|
| Product/order/commission currency and immutable order snapshot | `tests/commerce-ledger-sqlite.test.ts` covers product/order/allocation currency shape, order snapshot immutability, stale-price rejection, allocation currency matching, integer bounds, reserve conservation and payout fail-closed behavior. | It does not add minor digits or currency-definition release IDs to product/order rows or prove multi-currency UI formatting. |
| Budget Surplus | `tests/budget-surplus-ledger.test.ts` covers currency mismatch, over-allocation, duplicate/immutable facts, fractional/unsafe minor amounts and pool conservation. | No server-handler/UI end-to-end test was found for `getOwnerBudgetSurplusLedger`; response still omits stored precision/release identity. |
| FX reporting conversion | `tests/currency-conversion-writer.test.ts` covers exact/concurrent replay, lost acknowledgement, snapshot mismatch, precision mismatch, bounds, unsupported purposes, settlement rejection and direct SQL immutability. | No route-level test was found for `createOrderReportingConversion`; writer persists digits/rule versions but not definition-release IDs. |
| TAHAWY claim/source context | `tests/tahawy-claim-source-context.integration.test.ts` and `tests/tahawy-aggregation-context-integrity.test.ts` cover source beneficiary, source amount/currency, order fulfillment, source family, claim/reversal context and terminal-state rules. | These are migration/helper integration fixtures, not direct authenticated Worker calls to `recordMyTahawyAggregationChoice`; source minor digits are still runtime-derived and no release ID is persisted. |
| Merchant dashboard | `tests/merchant-dashboard-attribution.test.ts` verifies ownership/attribution scoping. | No direct dashboard monetary-format/read-model test was found; sales aggregation remains a single ungrouped `SUM(total_minor)`, valid only under the current EGP-only write boundary. |
| Public storefront | `tests/order-placement-*` plus commerce SQLite tests cover order creation and snapshots. | No direct rendered UI test validates currency precision; current formatter is hardcoded to two digits. |

**Test classification:** existing SQLite/D1 tests validate selected database invariants and pure writer contracts. They do not prove authenticated Worker endpoint integration, full production D1 deployment, or a multi-currency read/write lifecycle. The next test tranche should use the actual Worker handlers against a disposable D1 database and verify returned amount/currency/precision identity end to end, but only after an approved definition-release contract exists. No production code or test files changed in this pass.


## 2026-11-08 — runtime precision resolver and TAHAWY context key verified

Read `src/lib/commerce/currency-minor-units.ts` and its tests directly. `getCurrencyMinorDigits` validates a three-letter uppercase code, reads `Intl.supportedValuesOf("currency")`, then obtains `maximumFractionDigits` from `Intl.NumberFormat(...).resolvedOptions()`; it fails closed for unavailable/unsupported codes and exponents outside 0–4. Tests prove USD=2, JPY=0, KWD=3, malformed-code rejection and unsupported-code rejection.

This is a useful runtime capability check, but it is **not** an immutable historical definition source: the resolved exponent can change with runtime ICU/CLDR data, and the function returns only a number, not a definition-release ID or evidence hash. Current call sites in `createOrderReportingConversion` and `recordMyTahawyAggregationChoice` persist that number. Migration 0072 then requires a reversal to copy the original claim's currency and digit count exactly, but that only preserves the first claim's snapshot; it does not establish that the first snapshot matched the source-time authoritative currency definition.

The pure TAHAWY summary helper `summarizeTahawyAggregationByCurrencyContext` groups on `currency:minorDigits`. Its tests intentionally separate the same currency code with 2 vs 3 digits, but the key cannot distinguish two approved definition releases that share the same code and exponent. This is the remaining schema/API gap; do not patch it by using a guessed release ID.

**Disposition:** runtime metadata validation is tested; source-time definition provenance is not. No code change or test execution in this review.


## 2026-11-08 — FX snapshot producer audit

Repository-tree and source inspection found `exchange_rate_snapshots` schema/immutability guards and downstream read/validation helpers, but no production provider ingestion handler, scheduled capture job, adapter, seed, or writer that inserts live quotes. `createOrderReportingConversion` only reads a pre-existing snapshot and writes a reporting-purpose conversion. The source allowlist and freshness helpers explicitly do not authenticate provider responses or prove ingestion provenance.

This is an operational completeness gap: no claim should be made that a live, refreshed government/bank FX feed is already connected. Before enabling a provider, SWENETR needs a trusted server-side adapter, source authenticity/provenance capture, effective-time/freshness checks, immutable quote write + first-primary readback, and tests for stale/spoofed/replayed/conflicting/unavailable inputs. The conversion writer's reporting/comparison-only boundary remains intact; no settlement. Detailed findings recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md`.


## 2026-11-08 — latest cross-workstream control reconciliation

- Association TAHAWY projection: migration 0157 blocks the first `association_reward_tahawy → reversed` transition for both claimed and unclaimed rows until paired minor-unit/TAHAWY controls exist. The full-migration test in `tests/tahawy-aggregation-book.test.ts` proves both projections remain held and a claim-reversal attempt rolls back. This is a fail-closed guard, not a compensation writer.
- FX provider evidence: `docs/FX-CBE-QUOTE-INGESTION-DESIGN.md` now specifies a design-only ingestion contract. Existing snapshot schema has no rate-side, published-unit, response-digest, parser-version, or source-attribution columns; the proposed separate evidence relation is not implemented.
- Hosting: current `app.manifest.json` opts into D1 only; deployment regenerates Wrangler config and does not trust the local root config. No Cron Trigger is provisioned, so scheduled quote ingestion is not available under the current repository deployment contract.
- The latest P0-A boundary remains unchanged: no source-time currency-definition release IDs, no production provider ingestion, no currency registry activation, no multi-currency UI, and no financial settlement conversion. No backfill or live-money movement.


## 2026-11-08 — fixture lineage and presentation-consumer reconciliation

This pass read the current branch versions of the storefront, merchant dashboard, owner dashboard, and the principal populated SQLite fixture builders. It is source inspection only; no local tests were executed.

### UI consumer confirmation

- `src/routes/index.tsx` has one storefront money formatter and consumes `price_minor` plus `currency` for product cards and the order form. The formatter uses `Intl.NumberFormat`; the product card/order form still receives no stored minor-digit or immutable definition-release identity.
- `src/routes/dashboard.tsx` formats merchant product and order values through a two-fraction-digit EGP-oriented formatter. The merchant sales aggregate remains a scalar `salesMinor`, so it cannot safely represent multiple currencies or distinct currency-definition releases.
- `src/routes/developer.tsx` derives minor digits from the current runtime `Intl.NumberFormat` metadata when rendering owner Budget Surplus minor-unit entries/totals. This is display-only and does not establish historical precision provenance.
- The storefront's public-statistics widgets display counts only; they are not monetary read models.

### Fixture lineage findings

- `tests/migration-historical-backfill.test.ts` builds populated legacy databases for migrations 0005, 0064 and 0071. Its inserted product/order/allocation/reward facts preserve historical currency and amount fields, but do not carry an immutable currency minor-digit + definition-release tuple. These fixtures validate legacy preservation, not a future currency registry contract.
- `tests/commerce-ledger-sqlite.test.ts` creates a full-migration SQLite database and seeds EGP products, orders and allocations. The fixture and Association-sales seeder use currency/amount facts but no immutable minor-digit or definition-release identity. Existing currency and amount immutability assertions therefore do not prove precision-release immutability.
- `tests/tahawy-aggregation-book.test.ts` seeds Referral and Association source entitlements through product → order → commission allocation → reward rows. The claim fixture defaults `source_minor_digits` to `"2"`; neither the source entitlement rows nor the claim schema fixture carries an immutable currency-definition release ID. Its source-context and immutability tests must not be interpreted as validating an authoritative source-time release.
- `tests/partial-ledger-reversal-sqlite-prototype.test.ts` defines a separate synthetic schema with `currency_definition_version` and tests mismatched currency/precision/version rejection. This is deliberately isolated prototype evidence. Values such as `egp-v1` and `jpy-v1` are synthetic test identifiers, not approved production registry releases and must not be copied into production rows.
- The above fixtures cover meaningful amount, currency, immutability, lineage, and rollback constraints, but the production schema/writer path still lacks the immutable definition-release tuple. Test fixture support cannot substitute for that missing production contract.

### P0-A disposition

The bounded UI and fixture pass confirms the current EGP/two-digit product-creation boundary is the only reason the storefront/dashboard formatting is presently coherent. It does not authorize multi-currency writes, a registry seed/release, runtime precision changes, or historical backfill. The remaining dependency order is unchanged: establish approved source authenticity/licensing and immutable registry release → propagate the exact tuple from product through order, allocation, every monetary descendant and read model → reconcile fixture builders and direct authenticated Worker/D1 tests → only then revisit production partial-reversal persistence/writer. No runtime code, migration, financial state, payout, reserve release, deployment, or merge was changed in this pass.


## 2026-11-08 — numbered migration currency/precision triage

A recursive tree read at the current branch checkpoint found **161 numbered SQL migration files through 0157**, representing **154 distinct numeric prefixes**. Duplicate prefixes are 0116×2, 0117×2, 0118×3, 0119×2, 0122×2 and 0123×2. All 161 migration blobs were retrieved and triaged for table definitions, amount/currency fields, precision/release identifiers and trigger presence. This is a structural inventory pass, not a claim that every trigger body or parent/child invariant has completed semantic review.

### Confirmed precision-bearing exceptions

- Migration 0018 stores `source_minor_digits` and `target_minor_digits` on immutable `currency_conversions` rows. The linked `exchange_rate_snapshots` store currency pair/rate/source/timestamps but no currency-definition release identity. The conversion digits are not a registry release.
- Migration 0019 stores `minor_digits` on immutable `gold_reference_price_snapshots`; the corresponding conversion row links to two price snapshots but has no definition-release ID.
- Migration 0072 stores `source_minor_digits` on TAHAWY aggregation claims/reversals and requires reversal equality against the original claim. It does not store an authoritative currency-definition release ID, and exact copying of an initial runtime-derived exponent does not prove source-time authority.

### Confirmed production lineage gap

The reviewed commerce and financial descendants carry amount/currency facts and numerous immutability, cap, reserve, terminal-state and parent-identity guards, but no immutable currency-definition release tuple was found in the numbered migration tree for:
- product/order snapshots and commission allocations;
- commission reserves, Association minor-unit rewards and Association TAHAWY accruals;
- referral-tree and transaction-referral rewards, including path-contribution rows;
- commission component TAHAWY accruals and Budget Surplus minor-unit/TAHAWY entries;
- referral settlement headers and reserve-reclassification destinations.

Migrations 0150–0155 add transaction-referral route/role evidence, commission-rate versioning and customer/terminal-executor attribution constraints; they do not add currency precision provenance. Migration 0151's 100bp/250bp commission-rate version is intentionally independent from the 50/20/20/10 split version and is not a currency-definition release. Migrations 0156 and 0157 are fail-closed source-terminal/Association-paired-projection guards, not reversal writers.

No immutable currency-definition registry/release table or production release seed was found in the 161-file migration inventory. No migration or historical backfill was added.

### Remaining semantic review

The triage narrows the schema work but does not close P0-A. Next review must inspect the exact trigger bodies and all writer/read-model parent-child joins for each amount-bearing descendant, including historical rebuilds and duplicate-prefix migration ordering. Then the approved source artifact/legal gate and owner-approved immutable release design must precede any coordinated source-time tuple propagation. Do not infer that the presence of `minor_digits` on FX/TAHAWY rows solves the missing product→order→allocation→descendant provenance. No runtime code, migration, financial state, payout, reserve release, deployment or merge changed in this pass.


## 2026-11-09 — targeted shared-component monetary-consumer check

A bounded exact-branch source read inspected these eight shared/media components: `public-page.tsx`, `asset-library.tsx`, `user-generations.tsx`, `generation-card.tsx`, `history-grid.tsx`, `media-card.tsx`, `generation-detail.tsx`, and `composer.tsx`. No commerce currency, minor-unit amount, commission, ledger, Budget Surplus, TAHAWY, or order-total fields/formatters were found in these files. Their inspected responsibilities are public/media presentation, generation history/details, asset selection, and prompt composition rather than the commerce financial read models.

**Scope limitation:** this is an eight-file targeted component pass, not an exhaustive scan of every component, generated client, external consumer, or export surface. It does not change the existing conclusion that the three commerce routes (storefront, merchant dashboard, owner/developer dashboard) are the confirmed monetary presentation surfaces in the reviewed route set. No formatter, API, schema, migration, fixture, or financial behavior changed; no tests were run in this static review.


### Credit-cost UI primitive distinction — 2026-11-09

A follow-up component read found `PromptBox.Generate` in `src/components/prompt-box/prompt-box.tsx` exposes optional `cost` and `oldCost` ReactNode slots explicitly documented as generation-credit cost/promo display. The primitive does not calculate, fetch, or format a currency/minor-unit amount; it only renders caller-supplied nodes. No commerce currency, order, commission, or ledger contract is present in this component. The route wrapper and nearby Composer/custom-UI files inspected in this pass did not show an active SWENETR commerce-money call site for this slot. Treat generation credits as a separate product-usage/billing domain if a future caller supplies values; do not fold them into the EGP commerce ledger inventory without an explicit accounting relationship. Static inspection only; no code or financial behavior changed.


### Separate generation-provider credit wallet boundary — 2026-11-09

A targeted read of the `@higgsfield/fnf` profile/cost modules establishes a distinct usage-credit domain:

- `ProfileWorkspaceWallet` carries `subscriptionBalance`, `subscriptionTotal`, `creditsBalance`, and `onDemandCredits`; the mapper reads provider wallet fields such as `subscription_balance`, `total_credits`, `credits_balance`, and `on_demand_credits`.
- `calculateProfileCredits` retains raw integer balances and normalizes the displayed credit quantities by dividing by 100. The type documentation describes these as backend credit-cents, not a live-currency minor unit.
- `estimateCost` returns a `credits` estimate from a per-model credit calculator or provider adapter. It does not return EGP, a currency code, or a commerce commission amount.
- The generic `PromptBox.Generate` cost slot can render such credit values, but it does not define their monetary conversion.

**Accounting boundary:** provider usage credits, subscription balances, and top-up balances are not SWENETR EGP, TAHAWY, SWENETR units, commission entitlements, or Budget Surplus. Keep them outside the commerce currency precision/ledger model unless a separately designed and approved purchase/recharge integration establishes a precise accounting relationship. This is a bounded package-source review, not an audit of the external provider's wallet backend or every UI caller. No runtime/schema/financial behavior changed; no tests were run.


### Full route-file monetary consumer pass — 2026-11-09

A complete pass over every route source file under `src/routes/` on the exact PR branch covered `__root.tsx`, `about.tsx`, `app.tsx`, `contact.tsx`, `dashboard.tsx`, `developer.tsx`, `index.tsx`, `login.tsx`, `policies.tsx`, `suggestions.tsx`, and the text/SEO routes. The only route files with commerce-money reads or formatters are:

- `index.tsx`: public product price display using `price_minor` / currency and local `money()` formatter; order total display and commission disclosure copy.
- `dashboard.tsx`: merchant sales aggregate, product/order money display, and local `money()` formatter.
- `developer.tsx`: owner Budget Surplus ledger rows/totals and local `formatMinor()` formatter.

The remaining seven application routes and two generated text/SEO routes contained no currency, minor-unit, commission, ledger, Budget Surplus, TAHAWY, or order-total references in the inspected source. This closes the route-file scope only; it does not claim all package code, runtime-generated UI, external clients, or export/download surfaces have been audited. Static source read only; no route behavior or formatter changed and no tests were run.


## 2026-11-09 — Canonical release field and prospective product edit correction

The precision tuple vocabulary is standardized by the registry plan: use `currency_minor_digits` and `currency_definition_release_id`; older `currency_definition_version` references in this inventory are conceptual draft terminology and must be normalized before a migration is authored. Do not add both fields.

The product is the current merchant listing, not an immutable transaction record. Its current price/currency/definition tuple may be changed prospectively through an authorized edit. The immutable boundary is the order commercial snapshot and all financial descendants. Order placement must atomically copy the product's current verified tuple under the stock/price compare-and-swap; later product edits must not rewrite existing orders. A legacy product with unknown precision must fail closed for new precision-dependent orders until a reviewed prospective product edit/revalidation establishes the tuple. No blanket product precision immutability after first order is permitted.

The active order guard is the commercial-snapshot trigger recreated by migration `0098`, which replaces the definition from `0062`. A future additive migration must extend that effective guard (or add a conjunctive one) with the canonical release field and exponent, while preserving the exact legacy commission-basis exception and requiring the tuple to remain unchanged during that exception. Allocation immutability must likewise cover both canonical tuple fields.


## Gold-reference FX settlement fail-closed correction — 2026-11-10

- Migration 0019 originally allowed gold_reference_conversions.purpose='settlement'; unlike direct FX conversion rows, no later SQL trigger blocked that purpose.
- Added migration 0169_gold_reference_settlement_fail_closed.sql to reject new gold-reference settlement rows at the database boundary, aligned with the existing reporting/comparison-only writer posture and migration 0052.
- Added a SQLite regression test using valid same-instant gold snapshots to prove a settlement-purpose insert is rejected and leaves no row.
- This closes only the SQL-purpose bypass. It does not establish trusted gold quote ingestion, provider authentication, currency-definition release provenance, a production conversion writer, or settlement authorization. Those remain separate open gates.
- Awaiting exact-head CI; no local test execution or production financial operation is claimed.

# Commission Party-Fee v2 — Forward Migration Design

**Status:** Phase 1 schema foundation is implemented and exact-commit CI-tested; dependent v2 child ledgers, order-creation quote integration, fulfillment switch, and all financial activation remain incomplete and blocked.
**Baseline:** branch `feat/commission-party-fees-20261030`, based on the referral-settlement work branch.

## Why a rate-only patch is unsafe

The current 1% assumption is enforced in multiple layers:

1. `migrations/0005_merchant_association_pool.sql` creates `commission_allocations` with a table CHECK:
   `commission_minor = CAST((gross_minor + 50) / 100 AS INTEGER)`.
   This enforces the legacy 1% rounded fee even if application code changes.
2. `src/lib/commerce/commission-allocation.ts` contains both a legacy 1% + 50/40/10 helper (`calculateCommissionAllocation`) and a separate fixed 50/20/20/10 component helper (`calculateFixedCommissionComponents`). The current fulfillment handler calls the legacy helper only to calculate the 1% total, then immediately applies the 50/20/20/10 helper to that total. Do not mistake the old helper's 50/40/10 output shape for the actual current fulfillment allocation.
3. `src/lib/commerce/commission-tahawy.ts` defines `COMMISSION_RATE_BASIS_POINTS_TAHAWY = 1_000_000n`, exactly 1% at 100,000,000 TAHAWY per minor currency unit; `splitCommissionTahawy` divides that amount 50/20/20/10.
4. `src/lib/api/commerce.functions.ts` creates the commission allocation on fulfillment using the legacy 1% total calculator, applies 50/20/20/10 to the combined total, and computes the matching 1% TAHAWY pool. Thus the live fulfillment writer is currently **1% total with 50/20/20/10 internal allocation**, not 2.5% party-paid.
5. `migrations/0006_fulfillment_ledger_invariant.sql` requires a commission allocation for a fulfilled order.
6. `migrations/0061_commission_basis_matches_merchant_sale_total.sql` fixes the commission basis to the merchant-listed sale total. This remains correct and should not be weakened.

## Existing dependent ledgers and constraints

The allocation row is a parent identity for multiple immutable ledgers and guards. The audit identified at least:

- `association_pool_rewards`
- `commission_reserves`
- `budget_surplus_entries`
- `referral_tree_rewards`
- `transaction_referral_rewards`
- `commission_component_accruals`
- `budget_surplus_tahawy_entries`
- `association_reward_tahawy`
- `commission_referral_settlements`
- `commission_reserve_reclassifications`

Their constraints include currency/identity consistency, per-component pool caps, conservation, immutable attribution, idempotency, terminal-state rules, reserve reclassification requirements, and fail-closed settlement. The stockout evidence table `stockout_route_fulfilled_evidence` also has a direct FK to `commission_allocations` and an insert trigger joining the fulfilled order to that exact allocation. Replacing only the commission allocation insert would strand these references or bypass accounting invariants.

## Preferred migration direction to evaluate

Do not edit the historical `0005` migration or rewrite existing 1% rows.

Evaluate a forward-only, versioned v2 parent ledger (for example `commission_allocations_v2`) rather than attempting an unsafe in-place edit of the old table CHECK. It must snapshot, in integer minor units:

- order ID, gross sale basis, currency, transaction type, and idempotency key;
- policy version and exact total rate (250 bps standard or 1,000 bps auction);
- buyer rate/fee (125 bps standard or 500 bps auction);
- seller rate/fee (125 bps standard or 500 bps auction);
- one combined commission total that equals buyer fee + seller fee;
- standard-sale internal allocation (50/20/20/10) exactly once across the combined pool;
- auction internal allocation only after a separate owner-approved mapping exists;
- rounding rule and immutable timestamps/status facts.

A v2 parent needs versioned child ledgers for each existing downstream relationship. Do not silently point old v1 children at the new parent or change the meaning of their `allocation_id`. Preserve the v1 parent and all historical child rows untouched.

## Proposed v2 data shape (design target, not migration SQL)

Use two versioned layers rather than changing the meaning of the historical `commission_allocations` table:

### `commission_party_fee_events` — one event per order
- `id`, `order_id` (unique), `idempotency_key` (unique), `gross_minor`, `currency`.
- `transaction_type` (`standard` or `auction`), `policy_version`, `rounding_rule_version`.
- `total_rate_basis_points`, `buyer_rate_basis_points`, `seller_rate_basis_points`.
- `total_commission_minor`, `buyer_fee_minor`, `seller_fee_minor`.
- TAHAWY exact-precision total/buyer/seller facts and a TAHAWY rule version.
- Status/timestamps and immutable financial-fact guards.
- Database checks must bind standard to 250/125/125 bps and auction to 1000/500/500 bps; require buyer + seller = total; enforce exact safe integer amounts and deterministic total-first rounding. The event records party fee facts even when settlement is disabled.

### `commission_allocations_v2` — one internal allocation per eligible standard event
- `id`, `fee_event_id` (unique FK), `order_id`, `idempotency_key`, `gross_minor`, `commission_minor`, `currency`, `rule_version`.
- Standard-sale components: project 50%, registration tree 20%, transaction referral 20%, Association 10%, with exact largest-remainder conservation.
- Auction events must not receive this standard allocation until the auction-specific internal allocation is explicitly approved. Keep an auction event held rather than inventing beneficiaries.
- The v2 allocation is the parent for versioned downstream standard-sale ledgers. Preserve all v1 parent and child rows untouched.

### Required v2 child-ledger family
Create explicit v2 counterparts, with the same or stronger guards, for every v1 child relationship identified in the source/migration audit:

- `commission_reserves_v2`
- `association_pool_rewards_v2`
- `budget_surplus_entries_v2`
- `referral_tree_rewards_v2`
- `transaction_referral_rewards_v2`
- `commission_component_accruals_v2`
- `budget_surplus_tahawy_entries_v2`
- `association_reward_tahawy_v2`
- `commission_referral_settlements_v2`
- `commission_reserve_reclassifications_v2`
- `stockout_route_fulfilled_evidence_v2`

Each v2 child must reference the v2 allocation/event identity explicitly; do not overload an `allocation_id` that still points to the legacy table. Recreate currency/identity consistency, aggregate pool caps, conservation, append-only facts, terminal states, reclassification proofs, idempotency, and no-payout guards. Add migration tests that verify all legacy v1 foreign keys and rows remain intact.

### Buyer/seller quote snapshot fields on orders

For newly created policy-versioned orders, preserve the merchant-listed product subtotal and party-fee quote as distinct immutable facts:

- `commission_policy_version`: nullable only for historical/legacy rows; new party-fee orders snapshot the exact policy version string.
- `commission_transaction_type`: `standard` or `auction`; immutable and never inferred from a later UI selection or retry.
- `buyer_fee_quote_minor`, `seller_fee_quote_minor`, and `total_commission_quote_minor`: integer minor units calculated from the immutable `commission_basis_minor`; buyer + seller must equal the one total.
- `buyer_payable_total_quote_minor`: merchant-listed product subtotal plus buyer fee. Do not change `unit_price_minor` or silently fold the buyer fee into the merchant-listed product price.
- Seller fee remains a separate seller-side liability quote; it is not a collected withholding or payout fact while payment integrations are disabled.
- Quote columns and policy identity must be immutable after order insertion. A policy-versioned order must have all quote columns populated and satisfy the exact policy arithmetic; a historical row with NULL policy version remains on its original v1 path.
- New standard order creation must persist these snapshots in the same atomic order-creation transaction as stock reservation and idempotency. A retry must return the original policy/version/quote, not recalculate under a newer policy.
- The party-fee event created at successful fulfillment must match the order's immutable quote values exactly. It is the accounting event, not a new quote.

### Order snapshot contract
Add immutable `commission_policy_version` and `commission_transaction_type` fields to orders. New standard orders snapshot the v2 standard policy; future auction orders must be created only by an auction-specific server flow. The order/fulfillment guard must select exactly one required ledger path from this immutable snapshot and reject both missing and duplicate fee events/allocations.

## Exact current writer audit — 2026-10-30

This audit corrects an easy-to-miss distinction in the legacy helper names:

- The database table `commission_allocations` still has the hard 1% CHECK from migration `0005`: `commission_minor = CAST((gross_minor + 50) / 100 AS INTEGER)`. This blocks a 2.5% standard commission regardless of application-side arithmetic.
- The current `updateOrderStatus(... status='fulfilled')` handler imports both `calculateCommissionAllocation` and `calculateFixedCommissionComponents`. It calls the former to derive only the legacy 1% rounded total, then calls the latter to apportion that total 50/20/20/10. It persists the 50/20/20/10 rule version and four TAHAWY components.
- The current TAHAWY writer still calls `calculateCommissionTahawy(grossMinor)`, whose rate is 1%, and then `splitCommissionTahawy`, whose internal split is 50/20/20/10.
- Therefore, **current fulfilled-sale behavior = 1% total commission with 50/20/20/10 internal allocation**. The new party-fee calculator's 2.5% / 10% figures are not wired into order fulfillment, and buyer/seller party fee facts are not persisted by the current writer.
- `migrations/0065_versioned_commission_split_guard.sql` already accepts both the historical `commission-split-v1-50-40-10` and `commission-split-v2-50-20-20-10` versions. The v1 50/40/10 helper remains in the module for compatibility, but it is not the split helper used by the inspected current fulfillment path.
- `stockout_route_fulfilled_evidence.allocation_id` directly references the legacy allocation table. Its insert guard verifies that the referenced allocation belongs to the exact fulfilled order and route intent; this needs a separately versioned v2 evidence relationship.

This audit is based on the checked-in SQL and TypeScript at the branch head, not a live D1 execution. It is source inspection evidence only.

## Required order and fulfillment contract changes

1. Snapshot transaction type and commission policy version on order creation so a retry cannot switch standard/auction fee policy.
2. Store the buyer and seller fee quote as immutable order facts before any payment integration is enabled.
3. Keep the buyer fee separate from the merchant-listed product price in checkout/UI.
4. Record the seller fee as a liability/deduction fact; do not pretend it has been collected or withheld while payout/payment integrations are disabled.
5. At confirmed fulfillment, create exactly one v2 commission event and its v2 internal allocation/child-ledger facts atomically with the fulfillment transition.
6. Update the fulfillment guard to require the correct v1 or v2 allocation based on the order's immutable policy version.
7. Ensure cancellation, non-fulfillment, partial fulfillment, dispute, refund, and replay paths do not create duplicate or payable fees.
8. Keep all actual collection, settlement, and payout fail-closed.

## Guard inheritance map to audit during v2 migration

The migration must explicitly review and either preserve or replace the following v1 guard families; creating v2 tables without their equivalent protections is not sufficient:

| Existing migration(s) | Invariant family | V2 requirement |
|---|---|---|
| 0005, 0008, 0028, 0061 | 1% legacy table CHECK, accepted-order basis/currency match, immutable order financial basis | New fee-event rate checks; exact immutable gross basis/currency; preserve v1 history |
| 0006 | Fulfilled order requires commission allocation | Policy-version-aware fulfillment guard for exactly one v1 or v2 path |
| 0016, 0032, 0057 | Reserve and Association pool caps | Rebuild caps against v2 allocation and all v2 reward/reserve/surplus rows |
| 0034, 0035, 0043, 0064, 0065 | Immutable allocation facts; 0065 explicitly accepts historical 50/40/10 v1 and 50/20/20/10 v2 allocation versions | V2 immutable event/allocation facts and standard-sale 50/20/20/10 only |
| 0044–0047, 0051–0053, 0058–0059 | Terminal states, reconciliation gate, positive amounts, payout disabled | Equivalent v2 status and no-payout guards |
| 0049, 0069, 0085, 0101–0102 | Association eligibility, TAHAWY pool cap, reward conservation/reclassification | V2 exact identity/three-sale checks, caps, and immutable surplus routing |
| 0055, 0082–0084 | Exact safe integer money/TAHAWY amounts | Safe integer minor units plus exact BigInt TAHAWY snapshots |
| 0066–0067, 0086–0088, 0095–0100, 0103–0105 | Referral ancestry, component caps, attribution immutability, aggregate pool conservation | V2 referral-tree and transaction-referral attribution and aggregate caps |
| 0068–0071, 0079–0081, 0091–0094 | TAHAWY accruals, reversal compensation, terminal states, settlement disabled | V2 TAHAWY source/accrual/surplus entries with currency isolation and fail-closed payout |
| 0097, 0100 | Referral reward allocation identity and update consistency | V2 child rows must match v2 event/allocation/order/currency |
| 0120 | Stockout fulfilled evidence references allocation | V2 stockout evidence must reference the v2 allocation without rewriting v1 evidence |
| 0122–0123, 0130–0132, 0134–0135 | Referral settlement/reclassification source and commit guards; net-pool conservation; mandatory reclassification before reward mutation; immutable attribution; canonical commit timestamp and idempotency key | V2 settlement/reclassification chain with exact source identities, net-pool conservation, mandatory reclassification, immutable attribution, canonical timestamp, idempotency, and append-only proofs |

This list is a starting inventory, not proof that every trigger has been fully ported. Before writing SQL, inspect each named migration's actual trigger definitions and add a test for every inherited invariant.

### Additional source-level dependency findings

- `budget_surplus_entries` is allocation-parented and has aggregate referral/Association pool caps; v2 needs equivalent caps across rewards + reserves + surplus, not only per-table limits.
- Referral tree and transaction referral rewards have component caps tied to the v2 20% sub-pools, child-not-beneficiary / distinct-merchant checks, and aggregate conservation across both reward tables, reserves, and Budget Surplus.
- `commission_referral_settlements` references the allocation, order, and reserve; `commission_reserve_reclassifications` references the settlement, allocation, reserve, and destination. The derived `commission_referral_reserve_balances` view and its net-pool calculation must be rebuilt for v2 identities.
- Reclassification is not optional bookkeeping: migrations 0123 and 0130 enforce reclassification before referral reward/surplus changes can consume a held reserve. V2 must preserve the full source→settlement→destination proof chain.
- Stockout fulfilled evidence is a separate allocation-linked child and must retain its route-intent/order/allocation identity checks in v2.
- This source audit confirms the table/FK and trigger relationships in the listed migration files; it does not yet prove that all trigger bodies have been exhaustively ported or exercised against D1.



## Implementation evidence — 2026-10-30

- [x] Phase 1 foundation added in `migrations/0136_party_fee_v2_foundation.sql`: immutable order quote snapshot columns/guards, held-only party-fee event parent, and standard-only 50/20/20/10 v2 allocation parent. The legacy `commission_allocations` table, v1 children, and current fulfillment writer were not changed.
- [x] Added `tests/party-commission-v2-migration.test.ts` for standard and auction fee arithmetic, immutable quote/event facts, standard split enforcement, auction allocation blocking, and preservation of populated legacy allocation/reserve rows with a foreign-key check.
- [x] Exact-SHA CircleCI `verify` passed for commit `84141d952107773184cdb008c7adac77d864e41d`.
- [x] Phase 2A partial child-ledger foundation added in `migrations/0137_party_fee_v2_tahawy_ledgers.sql`: immutable held-only four-component TAHAWY accruals, Association TAHAWY reward eligibility guard (verified exact canonical product identity + three fulfilled sales), and separate held-only TAHAWY Budget Surplus entries. Exact-SHA CircleCI passed for `8f995a7ab7cecc1e5015e1472fade3fe2c079819`.
- [x] Phase 2B minor-unit pool ledgers added in `migrations/0138_party_fee_v2_minor_unit_pool_ledgers.sql`: held-only v2 reserves, Association pool rewards with exact verified-product/three-sale eligibility, and Budget Surplus entries with currency, reason/bucket, and cross-ledger reserve/reward/surplus pool caps. Regression tests cover referral/Association cap conservation and immutable/append-only behavior. Exact-SHA CircleCI passed for `ec742807537bf0fb34d6ed7c136e10424da270bb`.
- [x] Phase 2C referral reward ledgers added in `migrations/0139_party_fee_v2_referral_reward_ledgers.sql`: tree rewards require a verified matching ancestry edge, both reward classes are immutable/held-only, and the two referral sub-pools share the aggregate 40% cap. Transaction-referral reward insertion is fail-closed until a v2 fulfilled-route evidence row exists.
- [x] Phase 2D referral reserve settlement/reclassification schema added in `migrations/0140_party_fee_v2_referral_settlement.sql`: exact held reserve source, component totals, destination identities, full pool conservation, one-way preparing-to-committed transition, append-only reclassification facts. No runtime writer or payout enabled.
- [x] Phase 2E v2 stockout route/order-intent/fulfilled-evidence tables added in `migrations/0141_party_fee_v2_stockout_route_evidence.sql`; transaction-referral rewards now require exact fulfilled v2 route evidence, v2 party-fee event and v2 allocation linkage.
- [x] Exact-SHA CircleCI passed for `e5c95212610bd776b38ac091fd797b95ecfdea36` (0139), `04c7539a8f6fecd822d27bad09e9f6ea75ed4837` (0140), and `3e9283a1f85e159f4513c77479f81c983104ea70` (0141 + route-evidence tests).
- [x] Phase 2F TAHAWY beneficiary mirrors added in `migrations/0142_party_fee_v2_tahawy_beneficiary_mirrors.sql`: per-beneficiary tree/transaction referral TAHAWY rows and TAHAWY surplus entries must exactly mirror their source minor-unit rows using the fixed 100,000,000 TAHAWY-per-minor-unit factor; Association TAHAWY rows now also require an exact minor-unit source reward. Exact-SHA CircleCI passed for `d634cac9c63bd3762e3e0aac1d2511ea3c155dc3`.
- [x] Phase 2G–2H source integrity hardened in `migrations/0143_party_fee_v2_tahawy_source_uniqueness.sql` and `migrations/0144_party_fee_v2_association_tahawy_source_guard.sql`: each TAHAWY mirror can reference a given minor-unit source only once, and Association TAHAWY source identity cannot be rewritten. Exact-SHA CircleCI passed for `fa4f2c5578b90b1f4fa174e52214f5feec73976d`.
- [x] Populated-v1 forward-migration regression now applies every migration from `0136` through `0144` over a database containing a legacy allocation and held referral reserve, then compares both legacy rows and runs `PRAGMA foreign_key_check`. Exact-SHA CircleCI passed for `52e3f8487bb02dcb3bda95df3d481f648336e6e4`.
- [x] Added `src/lib/commerce/referral-settlement-attribution-v2.ts`, a read-only v2 resolver that derives registration ancestry and stockout route merchant participants exclusively from held v2 allocations/reserves, v2 fee events, verified ancestry edges, and v2 fulfilled-route evidence. Its fail-closed behavior is covered by adapted attribution tests. Exact-SHA CircleCI passed for `0cfab88541a1f5f6df7d35e9a7a0e766da468387`.
- [x] Phase 2I net referral reserve accounting added in `migrations/0145_party_fee_v2_net_referral_reserve_accounting.sql`: pending reclassifications remain held in the reserve pool; exact destination insertion replaces pending amounts without double-counting; settlement commit requires the full reserve to be consumed into verified held destinations. Exact-SHA CircleCI passed for `747a5b8a699638b86322e44910a842b86a477721`.
- [x] Added a positive SQLite settlement integration test: a full held referral reserve is predeclared into two component reclassifications, fully assigned to a single no-attribution Budget Surplus destination, and committed only after exact net-pool conservation. The test fixture also inserts a legacy allocation solely to satisfy the still-active global fulfillment guard; it does not represent a production dual-write. Exact-SHA CircleCI passed for `925a9c208a1c1588d7ab678160dd87f4fa8d97cc`.
- [x] Added a second positive SQLite settlement case with one verified registration-tree reward and the remaining transaction-referral component routed to held Budget Surplus. It verifies the net-reserve math permits only the predeclared reward and surplus destinations and commits the exact 50/50 component totals. Exact-SHA CircleCI passed for `20e3470a6b32f7a1e7cdf1bdd29d00ab70ab5d29`.
- [x] Added positive SQLite integration for v2 stockout routing: three real fulfilled origin sales, verified canonical identity, route notification, pending order intent, accepted order party-fee event, held v2 allocation/reserve, fulfilled v2 route evidence, read-only attribution resolution, transaction-referral reward insertion, and settlement commit with the remaining tree component assigned to held surplus. Exact-SHA CircleCI passed for `478afa3b217ef64248f121b97b030e5a5eef091f`. This fixture includes a legacy allocation only to satisfy the unchanged global fulfillment invariant; no production dual-write is implied.
- [x] Added SQLite atomic rollback coverage: a settlement with complete reclassification rows but a missing destination fails its commit guard, and the enclosing transaction rolls back the settlement header and every reclassification row while leaving the full referral reserve untouched. Exact-SHA CircleCI passed for `4b02b6e6ab8c0cb04404ad43a5314b7728e7f846`.
- [x] Added multi-merchant stockout route settlement integration: two distinct verified route merchants are evidenced by separate fulfilled orders across attempts 1 and 2 for the same original product/canonical identity; the resolver returns both deterministically and the transaction-referral pool is split equally (25/25 minor units) with exact destination reclassification and full reserve conservation. Exact-SHA CircleCI passed for `f18d88570d3c5a7c61a72af0b2993715c9883dff`. This remains a SQLite contract test, not a production settlement writer.
- [x] Expanded legacy-preservation fixture now snapshots and verifies the v1 allocation, held reserve, referral-tree reward, transaction-referral reward, and Association Budget Surplus row across migrations `0136`–`0145`; no FK violations. Exact-SHA CircleCI passed for `37f0f35c27153d74c7e9a8f85074a7a08d119a63`.
- [x] Expanded populated-v1 preservation now includes Association minor-unit rewards, Association TAHAWY, referral-tree TAHAWY, referral codes and verified edges, a `preparing` settlement with its reclassification rows, and a separate `committed` settlement with both referral destination records. The test applies migrations `0136`–`0145` and verifies the historical settlement remains committed with its child rows present; exact-SHA CircleCI passed for `92f41543f55efa2401afb545aab79d0de4857182`.
- [x] Added SQLite schema-introspection coverage for the unique constraints on v2 settlement allocation/order/reserve/idempotency identities and v2 reclassification idempotency/destination identities. Exact-SHA CircleCI passed for `5949e2a7c64a5753ca45fa7e541ca4d00a2b7e85`.
- [ ] Remaining gaps: application-level replay must return the original settlement on an exact retry and reject mismatched payload reuse; concurrent retries and atomicity still require D1-specific verification; cross-ledger conservation needs broader exhaustive cases. The v2 attribution resolver remains read-only; no v2 writer is connected to fulfillment.
- [!] Two exploratory database replay assertions failed CircleCI (`258a5a60ec202ae0510ac53ccb635b4342a73253` and `d4b77b924292b42ddc3546d907d208bc9c281083`) and were reverted. Their job logs are not accessible through the connected GitHub view, so the failure cause is not established; do not claim replay/idempotency coverage.

## Safe implementation sequence

Do not ship a partial migration that changes fulfillment while child ledgers still point to the old parent. Implement in dependency-ordered, independently testable phases:

1. **Schema foundation only:** add nullable order policy/quote snapshot columns, immutable snapshot guards, `commission_party_fee_events`, and `commission_allocations_v2` with exact rate/split checks. Do not change the existing fulfillment writer or its required v1 allocation path yet.
2. **Dependent v2 ledgers:** add all v2 reserve, Association, referral, component-accrual, TAHAWY, Budget Surplus, settlement/reclassification, and stockout evidence tables and recreate their complete guards against v2 identities. Keep payout/settlement fail-closed.
3. **Historical and dual-path fixtures:** test migration from an empty DB and populated legacy DB containing v1 allocations plus every child row. Assert all v1 values, foreign keys, triggers, and behavior remain unchanged; test NULL-policy legacy orders and policy-versioned v2 orders separately.
4. **Order quote snapshot:** update order creation to calculate and persist buyer/seller fee quotes with stock reservation and idempotency in one transaction. Prove retries preserve the first quote and immutable policy.
5. **Atomic fulfillment switch:** replace the current 1% v1 writer only after all v2 child tables/guards exist. Select exactly one ledger path from immutable order policy. Standard sales create one party event + one 50/20/20/10 v2 allocation and required children; auction creates only a held party event until its internal allocation is separately approved.
6. **Exact-commit verification:** run full Bun tests, lint, typecheck, adaptation checks, migration fixtures, and CircleCI on the exact commit. D1 concurrency and populated deployed-D1 migration remain separate acceptance gates.
7. **Activation gate:** collection, seller withholding, wallet credit, settlement, payout, deployment, and public release stay disabled until separate legal, security, payment, reconciliation, and explicit owner-authorization gates pass.

A phase is not complete because its design is documented or its migration file exists. It requires implementation, tests against the stated fixtures, and exact-commit verification.

## Required test gates

- Migration bootstrap from an empty database and from a populated v1 fixture with all dependent ledger rows.
- Foreign-key check after migration; verify every old allocation and dependent row is byte-for-byte/field-for-field unchanged.
- Exact 2.5% standard and 10% auction calculations; buyer/seller halves; total conservation; deterministic one-minor-unit remainder.
- No stacking of standard and auction commission.
- Policy version and transaction type remain immutable across retries.
- Fulfillment, cancellation, refund/reversal, idempotency, and concurrent retry contracts.
- V2 internal 50/20/20/10 conservation and all Association/referral/reserve/surplus caps.
- TAHAWY conversion at 2.5% standard and 10% auction with no float arithmetic, plus source-currency isolation.
- UI/adaptation checks and exact-commit CircleCI verification.
- D1-specific concurrency remains a separate gate; SQLite tests do not prove live D1 concurrency.

## Auction implementation inventory

- The current repository has no auction route, bid model, auction order state machine, or auction fulfillment handler in the inspected `src/routes` and `src/lib/api/commerce.functions.ts` paths. The auction rate calculator is therefore a policy-ready pure helper only; no auction fee can be generated by the current commerce flow.
- A future auction feature must identify the authoritative winning bid, winner/seller identities, reserve/close/cancel rules, anti-sniping or extension behavior if any, and successful completion event before the 10% fee can be attached to an order. Do not infer these auction mechanics from the standard-sale order flow.

## Explicitly out of scope until separately approved

- Auction internal allocation to project/referrals/Association.
- Live payment collection, seller withholding, disbursement, wallet credit, or payout.
- Production D1 migration, deployment, public release, or changing historical financial facts.

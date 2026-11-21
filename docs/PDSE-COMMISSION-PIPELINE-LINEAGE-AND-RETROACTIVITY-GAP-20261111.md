> **Superseding implementation and owner-policy note — 2026-11-21:** No sales or completed transactions have occurred. The active rate is **2.5% (250bp) from public launch**, beginning with the first transaction, allocated **50/20/20/10**. There is no historical 1% delta, buyer/project liability, or retroactive correction. Any 1% / 100bp / 50-40-10 material in this dated inventory is historical schema/test-fixture evidence only, not a current operational path. On 2026-11-21 the deprecated 1% operational calculators were removed, current-policy tests/source guards replaced their old arithmetic tests, and migration 0171's 250bp admission trigger was added to local D1 smoke assertions. See the current commission policy and execution register for exact evidence.

> **Owner clarification — 2026-11-21 (controls over this dated audit/design):** No sales or completed transactions have occurred. The only active commission policy is **2.5% (250bp) of eligible gross sale value**, applied prospectively from SWENETR public launch beginning with the first transaction, with the existing **50/20/20/10** allocation. No retroactive 1.5% difference, historical buyer receivable, project liability, ledger correction, reserve adjustment, or collection is required or authorized. Any 1% / 100bp / 50-40-10 content below is historical policy, schema-migration compatibility, or synthetic test evidence only; it is not an active procedure and must not be used for new transactions.

# PDSE Commission Pipeline Lineage and Retroactivity Gap — 2026-11-11

## Status

**Evidence-backed source trace; no production changes.** This is not approval to recalculate, debit, credit, release, or settle any existing financial record. It does not approve a PDSE consumer mapping. It records what the current branch implements and where that behavior diverges from the owner-approved policy captured in project decisions.

Inspected branch: `docs/parallel-development-engine-20261110`  
Inspected HEAD: `bab2790133c1ea82a30987f234d5862e94583ec7`

## 1. Executive finding

The current implementation uses **2.5% (250 basis points) for new commission accruals** and the **50/20/20/10** split for new allocation paths. The database migration and its tests explicitly preserve historical 1% (100-basis-point) allocation snapshots. The historical commission helper also remains exported as a deprecated 1% / 50-40-10 compatibility path.

The owner clarified on 2026-11-21 that no sales or completed transactions have occurred. Therefore there is no historical 1% transaction population to reconcile and no policy/implementation divergence on retroactive sales. The 2.5% policy is prospective from public launch. The historical design discussion below is retained as a dated engineering record only and is not an active work item.

## 2. Direct commission accrual path

### 2.1 API command and calculation

Source: `src/lib/api/commerce.functions.ts`, blob `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c`.

The merchant's `updateOrderStatus` server function handles transition from accepted to fulfilled. Before the write batch it:

1. Calculates the current commission from `order.commission_basis_minor` using `calculateCurrentCommissionFee`.
2. Calculates four fixed components using `calculateFixedCommissionComponents`.
3. Calculates TAHAWY commission and its component split.
4. Derives Association candidates only where canonical identity is verified, membership is active, the candidate has at least three fulfilled sales of the exact canonical product, and the candidate is not the seller.
5. Inserts a versioned `commission_allocations` row, transitions the order to fulfilled, and writes route fulfillment evidence in the same D1 batch.

The commission basis is the stored customer-payable/merchant-listed total snapshot, not a floating-point display amount. The writer records the rate basis/version and split rule version in the allocation row.

### 2.2 Pure arithmetic modules

- `src/lib/commerce/commission-allocation.ts`, blob `629db015db49337e02f9fe61d9e7d2f899d86f8f`: `calculateCurrentCommissionFee` uses 250 basis points and integer/BigInt half-up rounding; `calculateFixedCommissionComponents` apportions the commission as 50/20/20/10 with largest-remainder conservation.
- The same module still exports `calculateCommissionAllocation` and `COMMISSION_RATE_BASIS_POINTS = 100`, explicitly marked deprecated historical 1% / 50-40-10 compatibility. The helper is not the current new-order path, but its continued export means the old rule remains available to callers.
- `src/lib/commerce/commission-tahawy.ts`, blob `a06407c08f54293d41d3a674ce2ef33e8dc6a62e`: current TAHAWY commission rate constant is 2,500,000 scaled basis points; the 1% TAHAWY rate remains explicitly deprecated historical compatibility. Component split uses the same 50/20/20/10 weights.

### 2.3 Database policy boundary

- `migrations/0064_fixed_commission_components_and_referral_ledgers.sql` adds the two referral subcomponents and TAHAWY snapshots; it requires their sum to equal the aggregate referral share and makes the financial subcomponents immutable.
- `migrations/0151_commission_rate_250bp_versioned.sql`, blob `cc69cebc5c3a981799372409e2f3af94bea296e7`, explicitly states that 2.5% is for **new order allocations** and that historical rows retain the 1% default/version and are never recalculated. New rows must match their versioned rate. Rate basis/version cannot be updated.
- `migrations/0034_commission_allocation_financial_facts_immutable.sql` protects allocation financial facts from edits.
- `migrations/0046_commission_allocation_reconciliation_guard.sql` protects status transitions; other terminal/immutability migrations add further controls.

### 2.4 Buyer-facing disclosure and current payment boundary

- `src/routes/index.tsx` displays the merchant-listed price without adding SWENETR commission. The order confirmation explicitly labels the request as unpaid and states in Arabic and English that the buyer bears a separately disclosed 2.5% commission when payment is enabled; no online payment is collected in the current flow.
- `src/routes/dashboard.tsx` states the merchant-entered price remains separate and shows the 2.5% buyer-paid fee and the 50/20/20/10 split. This is disclosure copy, not evidence of a payment capture path.
- `tests/commission-policy-ui-copy.test.ts` asserts the buyer-paid disclosure and explicitly asserts that the storefront does not claim payment is enabled.
- No payment-provider capture, commission fee collection, refund/chargeback reconciliation or buyer-fee payment ledger was established by this source trace. The fee-collection workflow remains a release blocker.

## 2.5 Tests that establish the behavior

- `tests/commission-fixed-split-v2.test.ts`: pure 50/20/20/10 arithmetic, largest-remainder behavior, invalid amounts, and conservation.
- `tests/commission-basis-invariants.test.ts`: includes a test explicitly named “commission rate migration preserves legacy 1% snapshots and enforces new 2.5% snapshots”; it asserts 100 bp / v1 remains the legacy default and that new 250 bp / v2 rows are accepted while rate edits are rejected.
- These are source-level test definitions; no local test command was executed during this audit. CI status is tracked separately.

## 3. Referral and Association downstream path

### 3.1 Referral allocation and settlement

The allocation writer stores the referral aggregate as the sum of tree and transaction-referral components. The settlement path is not a caller-supplied amount/beneficiary write:

1. `loadVerifiedReferralSettlementAttribution` in `src/lib/commerce/referral-settlement-attribution.ts` validates a fulfilled order, reserved source, allocation, order snapshot, merchant ancestry and route fulfillment evidence. It excludes customer registration ancestry.
2. `buildReferralSettlementPlan` in `src/lib/commerce/referral-settlement-plan.ts` builds merchant-only vertical beneficiary aggregates and horizontal beneficiary amounts from verified route evidence. The final receiving/executing merchant is retained as route evidence but excluded from the horizontal beneficiary cohort.
3. `settleHeldReferralReserve` in `src/lib/commerce/referral-settlement-writer.ts` builds the expected settlement, writes referral tree rewards, transaction rewards, route-role evidence, reserve reclassifications and any Budget Surplus remainder, then verifies readback. It is designed for idempotent retry and rejects unauthorized actors or invalid source attribution.
4. `migrations/0064_fixed_commission_components_and_referral_ledgers.sql` establishes the two referral reward ledgers.
5. `migrations/0103_referral_rewards_share_pool_conservation.sql` and `0104_budget_surplus_referral_share_conservation.sql` enforce aggregate conservation across tree rewards, transaction rewards, reserves and referral Budget Surplus.
6. `migrations/0150_transaction_referral_target_and_route_roles.sql` records exact source/receiver route roles and first outgoing target; `0155_transaction_referral_excludes_terminal_executor.sql` enforces that horizontal beneficiaries equal the verified source merchants and exclude the terminal executor.
7. `tests/referral-settlement-writer-sqlite.test.ts`, `tests/transaction-referral-route-roles.test.ts`, and the referral settlement/attribution test family cover atomicity, retry, ownership, attribution and route roles.

### 3.2 Association

- The API selects only verified canonical product candidates with active membership and at least three fulfilled sales by the receiving merchant; it excludes the seller.
- `distributeAssociationPool` performs equal distribution among distinct candidate merchants and leaves indivisible remainder undistributed for explicit ledger treatment.
- `migrations/0122_association_requires_three_fulfilled_sales.sql` independently enforces the three fulfilled sales of the exact canonical product for both minor-unit and TAHAWY reward ledgers.
- `tests/association-tahawy-pool-guard.test.ts` covers three-sale eligibility, exact pool caps, decimal arithmetic, remainder handling, paired reversal controls, and no-replace evidence protection.

## 4. Policy-document reconciliation

The previously approved `docs/commerce/universal-pricing-multi-currency-policy.md` contained stale 1% and 50/40/10 language and an outdated gold-reference FX fallback. It has now been superseded in place with the current 2.5% / 50-20-20-10 policy, the buyer-paid separate-fee rule, the retroactive adjustment requirement, and the USD↔EGP display-only FX boundary. The revised policy explicitly records that retroactive reconciliation and buyer-fee collection are not yet implemented.

The updated policy preserves original order/allocation facts and requires separate compensating entries for any retroactive delta. It does not authorize a financial write or payment collection.

## 5. Explicit gap: retroactive 2.5% policy

| Dimension | Current source behavior | Owner policy requirement | Result |
|---|---|---|---|
| New accrual rate | 250 bp | 250 bp | Aligned |
| New component split | 50/20/20/10 | 50/20/20/10 | Aligned |
| Historical rate snapshots | Preserve 100 bp / v1 | Apply 250 bp retroactively | **Divergence** |
| Historical financial facts | Immutable; no direct rewrite | Revise historical financial outcome | Requires approved adjustment mechanism |
| Existing split snapshots | Versioned and immutable | Prior work to be revised where 1% procedures persist | Requires scoped reconciliation inventory |
| Deprecated 1% helper | Still exported for compatibility | Cancel all active 1% procedures | Requires caller search and safe deprecation/removal plan |

The owner instruction “retroactive” is not equivalent to changing only the rate applied to new orders. Conversely, rewriting historical financial facts in place would destroy the audit trail and conflict with the current immutability model. The source evidence supports treating this as a **blocked policy migration gap**, not as a completed 2.5%-retroactive implementation.

## 6. Dedicated adjustment contract

The implementation-neutral read-only design is now specified in `docs/PDSE-RETROACTIVE-250BP-COMMISSION-ADJUSTMENT-CONTRACT-20261111.md`. It builds on the allocation-scoped reconciliation contract and owner-approved reversal authorization policy; it does not create a competing ledger model.

The contract distinguishes the target 250-basis-point policy calculation from a payable/collectible delta. In particular, it blocks assumptions that historical buyers can be charged after checkout, refuses to split legacy combined referral amounts without verified route evidence, and requires missing historical currency provenance to remain unverifiable. It specifies a read-only report and future acceptance matrix before any source-specific append-only adjustment design.

## 7. Required follow-up before any retroactive financial action

1. Enumerate all persisted allocation rows with 100 bp / `commission-rate-v1-100bp`, including status, order status, currency, gross basis snapshot, historical split version, prior reversals, reserves, payouts and ledger destinations.
2. Distinguish completed/settled, pending/reserved, cancelled, reversed, refunded, disputed and unpaid transactions. Do not assume every historical row is eligible for the same adjustment.
3. Calculate a read-only proposed delta per eligible order using its immutable original gross basis and the approved 2.5% rate, with explicit rounding and currency-minor-unit rules.
4. Reconcile the delta against the four components and all already-recorded reward/reserve/surplus destinations; prevent duplicate accrual and double counting.
5. Define owner-approved adjustment/compensating entries, actor authorization, idempotency key, evidence snapshot, audit event, dispute/refund treatment and reversal rules.
6. Obtain explicit approval of the retroactive reconciliation semantics and effective date before any write or settlement.
7. Add migration, writer, readback, concurrency, retry, conservation, access-control and rollback tests; prove them through CI before enabling the workflow.

Until these steps are completed, the safe implementation state is: new accruals use 2.5%; historical records retain their original 1% snapshots; retroactive adjustment is not implemented and must not be claimed as done.

## 8. Candidate PDSE source relationships — not approved mappings

| Candidate consumer | Direct evidence in this trace | Mapping status |
|---|---|---|
| FIN | Rate/split helpers, commission allocation writer, referral settlement and Association calculations | Candidate direct consumer; review incomplete |
| DB | Versioned allocation tables, immutable-fact and conservation triggers, migrations | Candidate direct consumer; review incomplete |
| BE | `updateOrderStatus` and settlement writer call chain | Candidate direct consumer; review incomplete |
| API | Exported server function, Zod validator, response behavior | Candidate direct consumer; review incomplete |
| SEC / GOV | actor role/ownership checks and owner-only Budget Surplus access helper | Candidate indirect/direct boundary; authorization review incomplete |
| QA / INT | named tests and SQLite migration harness | Evidence consumers; exact complete coverage not established |
| UI / UX | merchant-facing policy copy tests exist, but full route/surface lineage not traced here | Unreviewed |

Do not update `schemas/pdse-contract-consumer-map.json` from this table. The registry remains `inventory_pending`; all 15 consumers remain `unreviewed`; the legacy gate remains authoritative; implementation authorization remains false.

## 9. Verification

- Branch HEAD inspected: `bab2790133c1ea82a30987f234d5862e94583ec7`.
- Source blobs and migration/test paths are recorded above.
- CI for the preceding source-inventory commit `bab2790133c1ea82a30987f234d5862e94583ec7`: success at [CircleCI](https://app.circleci.com/workflow/700f403d-61da-41b6-a71f-9637a8693cf8/job/30fe7a53-58fb-4b9a-9bae-da91effc5e70).
- No local test execution, hosted database query, financial recalculation, ledger write, deployment, or public release was performed in this audit.


## Follow-up evidence crosswalk (2026-11-11)

The read-only source-family review is now documented in:
- `PDSE-RETROACTIVE-250BP-SOURCE-FAMILY-INVENTORY-20261111.md`
- `PDSE-RETROACTIVE-250BP-MIGRATION-CROSSWALK-20261111.md`

The migration crosswalk confirms immutable reason-specific Budget Surplus rows, the referral/Association conservation caps, TAHAWY Association payout guards, and the limited TAHAWY aggregation source types. It also records the exact writer-owned child-row shapes for referral rewards, path contributions, transaction rewards, route participants, reserve reclassifications and surplus entries.

The current master plan still explicitly marks real payment collection, escrow, payouts and real commission settlement as not implemented. Internal referral settlement remains ledger reclassification with readback, not evidence of external cash movement. Refund/return/dispute/chargeback/provider-capture/payout/withdrawal sources remain unmapped.

These documents do not close P0-A currency release provenance, authorize a production scan, or authorize historical financial writes.

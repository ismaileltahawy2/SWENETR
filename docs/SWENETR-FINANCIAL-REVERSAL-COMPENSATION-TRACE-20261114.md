# SWENETR — Financial Reversal and Compensation Ownership Trace

**Document ID:** SWN-ARCH-FIN-015  
**Date:** 2026-11-14  
**Status:** Source/migration reconciliation; not a reversal authorization  
**Scope:** Commission allocation/reserves, Referral Tree, Transaction Referral, Association, TAHAWY aggregation, Budget Surplus and reporting conversions.

## 1. Governing rule

A reversal is not a negative edit to an immutable earning. It is a separately identified, source-linked compensating fact. Every source family must define: original source identity, eligible reversal reason, exact amount and currency/precision context, cumulative cap, linked destination compensation, state transition ordering, idempotency, audit actor, and exact primary readback.

The pure helper `src/lib/commerce/partial-ledger-reversal.ts` validates exact decimal amounts with `BigInt`, currency, source precision and currency-definition release identity, and prevents cumulative reversal from exceeding the original. It explicitly does not persist, authorize, or settle. No generic runtime reversal writer is inferred from this helper.

## 2. Source-family matrix

| Source family | Immutable source / destination evidence | Reversal/compensation guard found | Current architectural conclusion |
|---|---|---|---|
| Commission allocation | `commission_allocations`, component accruals, reserve rows | Allocation facts and terminal states guarded; no-replace in 0164/0165 | Allocation is a source fact. A complete general allocation-reversal command was not established in this pass. |
| Commission reserve | `commission_reserves`, `commission_reserve_reclassifications`, referral settlement header | Reserve identity/status/amount and reclassification constraints; no-replace in 0163/0164 | Reserve reclassification is not reversal or payout. Must reconcile each reserve bucket's terminal/compensation protocol before extraction. |
| Referral Tree reward | `referral_tree_rewards`, path contributions, settlement audit | Claimed TAHAWY source cannot transition to cancelled/reversed without a compensating aggregation-book reversal (0079); reward updates require exact reserve reclassification (0130); no-replace (0164); payout disabled (0180) | A narrow claim-compensation guard exists. It does not prove a complete end-to-end reversal writer for the reward, reserve and beneficiary destination. |
| Transaction Referral reward | `transaction_referral_rewards`, route participants, horizontal entitlement | Exact settlement/reclassification and route evidence; horizontal entitlement cap/trigger (0174); no-replace (0164/0166); unverified reversals blocked (0179) | Route-linked reward reversal must preserve route/fulfillment evidence and entitlement semantics. No generic reversal writer established. |
| Association minor-unit reward | `association_pool_rewards`, pool conservation and surplus | Eligibility, exact-product, pool caps and no-replace (0164); legacy reconciliation guard (0039) | Reversal is fail-closed unless paired reconciliation controls exist; do not treat a TAHAWY-only reversal as sufficient. |
| Association TAHAWY reward | `association_reward_tahawy`, paired minor-unit projection, aggregation-book claims | 0079 protects claimed TAHAWY rows; 0157 blocks every new first transition to reversed until paired minor-unit and TAHAWY controls can be applied atomically; no-replace (0164) | Current first-time Association TAHAWY reversal is explicitly blocked. This is a hard safety boundary, not a missing UI action. |
| TAHAWY aggregation claim | `tahawy_aggregation_book_entries` claim/reversal pair | 0079 requires exact compensating reversal before source entitlement cancellation/reversal; no-replace (0164); source reservation/claim guards (0116–0119, 0152, 0181–0183) | Claims are source-linked, currency/precision-aware entries. Reversal must reference the exact claim and preserve source context; no conversion or cash payout is implied. |
| Budget Surplus | `budget_surplus_entries`, `budget_surplus_tahawy_entries` | Share conservation and exact-safe-integer constraints; no-replace (0164/0165) | Surplus destinations are immutable. A correction requires a separately specified linked compensation protocol; direct replacement/deletion is prohibited. |
| FX/reporting conversion | `exchange_rate_snapshots`, `currency_conversions` | Purpose/reference/rate snapshot uniqueness and no-replace (0168) | Reporting conversion is valuation evidence, not a financial settlement. Correction should append a new linked valuation/correction record; no generic reverse-conversion path was confirmed. |
| Owner policy | `owner_policy_settings`, `owner_policy_audit_events` | Audited state update protocol; no-replace and no-delete for settings (0168) | Policy correction is a versioned audited transition, not a ledger reversal. |

## 3. Evidence-backed control details

### 3.1 TAHAWY source claim compensation

Migration 0079 blocks cancellation/reversal of a Referral Tree reward or Association TAHAWY reward if a TAHAWY aggregation claim exists without a matching aggregation-book reversal referencing that claim. This is a source-side guard; it does not itself create the compensating row or prove the two writes are atomic.

Migration 0152 additionally requires the aggregation claim to match the exact held beneficiary. Migrations 0181–0183 harden paired projection locks, exact source snapshots and source currency precision. The aggregation planner in `tahawy-aggregation.ts` is arithmetic-only and explicitly does not mint, settle, value or authorize.

### 3.2 Association paired-projection block

Migration 0157 states that Association earnings have two authoritative projections: minor-unit pool rewards and TAHAWY precision rewards. It blocks a first transition to `reversed` on `association_reward_tahawy` until both projections can be compensated and transitioned atomically under a source-scoped contract. The presence of migration 0079 does not override this later fail-closed control.

### 3.3 Referral destination reclassification

Migration 0130 requires an exact `commission_reserve_reclassifications` row for updates to held v2 Referral Tree and Transaction Referral reward amount/currency/allocation/order fields while the referral reserve is held. The settlement writer records reclassification and destination evidence, not a beneficiary payout. This constraint is a reclassification protocol, not a general compensation protocol.

### 3.4 No-replace is not full immutability proof

Migrations 0163–0168 add explicit `BEFORE INSERT` no-replace guards for the listed ledgers and evidence tables to protect against SQLite `INSERT OR REPLACE` when recursive delete triggers are disabled. These complement other UPDATE/DELETE guards. They do not, by themselves, prove every source family has complete compensation, reconciliation or readback behavior.

## 4. Required source-to-test evidence before any reversal implementation

For each family, the implementation dossier must identify:
1. The authoritative source row and all downstream projections/destinations.
2. Every INSERT/UPDATE/DELETE trigger that controls source state, amount, identity and terminal transitions.
3. Exact source-currency precision/release identity and safe integer/decimal arithmetic.
4. Idempotency key scope and uniqueness constraints.
5. Atomic batch boundaries, including paired projections and any cross-family reserve reclassification.
6. Primary-session readback queries and ambiguous-commit recovery behavior.
7. Actor/tenant authorization and immutable audit evidence.
8. Tests for duplicate request, partial reversal, cumulative over-reversal, currency mismatch, stale source state, concurrent reversal, ambiguous commit and incomplete paired compensation.

Existing test names must be mapped to exact assertions before they are counted as coverage. A filename alone is not proof that every branch above is tested.

## 5. Open gaps and sequencing

- Complete table-by-table trigger inventory for all 213 migration files; a broad automated sweep did not complete, so no claim of exhaustive trigger coverage is made.
- Trace all source writers and correction writers for allocation, reserves, Referral Tree, Transaction Referral, Association, TAHAWY and both Budget Surplus families.
- Establish whether a production writer exists for the pure partial-reversal validator; do not infer one.
- Resolve the paired Association reversal design before any attempt to enable that transition.
- Define compensation for Budget Surplus and reporting valuation corrections without mutating original facts.
- Map each trigger invariant to a named SQLite test and each production D1 behavior to an explicit deployment acceptance check.

## 6. Non-authorization

This document changes no commission percentage, beneficiary split, eligibility rule, TAHAWY denomination, Association rule, currency, ledger, reserve, status, payout or runtime behavior. It authorizes no reversal, compensation, migration, schema change, deployment or financial action.


## 7. Cross-ledger conservation and TAHAWY book invariants — 2026-11-14

### 7.1 Referral share is one aggregate allocation boundary

Migration 0103 implements aggregate conservation for the referral share of a single `commission_allocations` row. The database sums all four consuming families before accepting a new or increased entry:

- `referral_tree_rewards`;
- `transaction_referral_rewards`;
- `commission_reserves` where `bucket_key='referral'`;
- `budget_surplus_entries` where `bucket_key='referral'`.

The combined amount plus the proposed insert/update must not exceed `commission_allocations.referral_share_minor`. The migration installs guards for insert and amount/allocation updates on both reward families, and insert/update on referral reserve rows. Migration 0104 replaces the Budget Surplus referral insert guard so it counts both reward families as well as reserves and prior surplus. This is a shared-pool invariant, not four independent per-table budgets.

Migration 0097 additionally binds Referral Tree and Transaction Referral reward inserts to the exact allocation's order and currency; migration 0100 extends that consistency to updates of allocation, order and currency. These controls make allocation identity and aggregate pool conservation complementary: one prevents cross-order/currency attribution, the other prevents overconsumption of the common referral share.

**Scope caveat:** the reviewed 0104 migration defines the Budget Surplus referral INSERT guard. This inspection alone does not establish every later UPDATE path, every other bucket's conservation, or all write paths across the complete migration history. Those require separate trigger/source tracing.

### 7.2 TAHAWY aggregation is a distinct append-only claim book

Migration 0072 creates `tahawy_aggregation_book_entries` as an append-only record of an account holder's selected route for an eligible TAHAWY source entitlement. The row captures source entitlement type/id, account, route choice, TAHAWY amount, source minor-unit amount, currency and precision, optional complete FX snapshot context, confirmed choice time, policy version and idempotency key.

Database uniqueness enforces one claim per source entitlement regardless of route choice and at most one reversal per original claim. A reversal must exactly match the original claim's account, route, source identity, amount, currency/precision, FX context and policy version. UPDATE and DELETE are rejected; correction is by a new compensating row.

The migration's own boundary is explicit: this book does not issue SWENETR, move live currency, mint, pay out, or convert. It does not itself authorize an account holder, establish source eligibility, or implement the settlement workflow. Those remain separate trusted-server/legal/accounting gates. This preserves the distinction between TAHAWY source accounting and live-currency settlement or Budget Surplus.

### 7.3 Order snapshot and financial allocation remain separate facts

Migration 0098 preserves the order's commercial snapshot, including `canonical_product_id`, and allows only the legacy commission-basis initialization from zero to the order total before any allocation exists. Referral reward allocation consistency then binds each reward to the exact allocation/order/currency. Architecturally, the order snapshot is the historical commercial fact; commission allocation is a separately identified financial calculation derived from that fact; downstream rewards/reserves consume bounded allocation shares and must not rewrite the order snapshot.

### 7.4 Architectural ownership implications

- Order Management owns the order lifecycle and immutable commercial snapshot.
- Commission Allocation owns the per-order commission allocation fact and its component-share ceilings.
- Referral Tree and Transaction Referral own their distinct beneficiary reward evidence while consuming one shared referral allocation pool.
- Reserve & Settlement owns held reserve and reclassification evidence; reserve is not payout.
- Budget Surplus owns a separate destination ledger while consuming only the remaining eligible share.
- TAHAWY Aggregation owns source-linked route-choice claims/compensations; it is not a live-currency wallet or minting service.

These are logical bounded-context responsibilities, not a claim of separate deployed services or new runtime write APIs.

### 7.5 Verification boundary

The findings above are migration-source inspection only. Tests were not executed in this session; the full 213-migration trigger/write audit is not complete; and production D1 applied-migration state remains unverified. No commission policy, allocation percentage, ledger, reserve, entitlement, settlement or runtime behavior was changed.


### 7.6 Association pool conservation is a separate aggregate ceiling

Migrations 0101 and 0102 guard updates to `association_pool_rewards` by summing the other Association rewards, Association reserves and Association Budget Surplus entries against `commission_allocations.association_pool_minor`. Migration 0102 specifically replaces the earlier update trigger to include already-assigned Association Budget Surplus. This is a distinct allocation bucket from the shared referral share in 0103/0104; the two must not be collapsed into one generic pool.

The reviewed migration pair establishes the Association reward UPDATE guard and the later Referral Budget Surplus INSERT guard. It does not, by itself, prove all Association insert/reserve/surplus write paths or every Budget Surplus update path; those remain in the exhaustive writer/trigger inventory.

### 7.7 Owner policy is a versioned audited state transition

Migrations 0106/0107 establish a narrow owner-policy setting with an initially disabled state, monotonically incremented version, actor and timestamp. The audit event is append-only. A setting UPDATE is rejected unless a matching audit event already exists, and an audit event is rejected unless its prior enabled/version state matches the current setting. This is a two-sided database invariant for an audited policy transition, not a generic authorization layer and not permission to perform a financial action.


## 8. Runtime held-referral settlement and compensation boundary — 2026-11-14

The earlier migration-only picture is now reconciled with the actual runtime writer: src/lib/commerce/referral-settlement-writer.ts, called from the merchant API surface in src/lib/api/commerce.functions.ts. This is a real, narrow writer—not merely a future schema. It accepts an authenticated merchant and allocation ID; the API uses a first-primary D1 session and resolves actor identity on the server. All financial amounts, source reserve, beneficiary identities, attribution, route evidence, currency and destinations are reconstructed from database records.

The writer performs a single ordered D1 batch: preparing header; immutable source-to-destination reclassification rows; referral surplus destinations; Referral Tree and Transaction Referral reward destinations; path/route evidence; actor audit; then commit. The batch is protected by source, component-cap, exact destination, attribution, currency, horizontal-entitlement and commit guards. Exact readback verifies the complete expected row sets, the matching actor audit/timestamp, the reserve's gross/consumed/pending amounts, total referral share conservation and path contribution totals. Stable identifiers/idempotency keys plus primary-read recovery prevent a blind retry after an ambiguous commit.

Crucial distinction: a successful settlement commits the reclassification and held destination facts but does not change the reserve to released, does not promote reward rows to payable/paid, and does not transfer money. The reserve remains reserved; its full amount is consumed in the reclassification ledger, pending becomes zero, and the corresponding destination records remain held. Migration 0180 separately blocks Referral Tree payout. The API's success text explicitly states assignment to held destinations without disbursement. This workflow must not be named or treated as payout.

The transaction boundary is intentionally split from order fulfillment: the order and commission allocation are first committed and verified; referral reserve settlement then runs as a second atomic operation. If the second operation is unavailable or cannot be verified, the order remains fulfilled and the API reports settlementPending; it does not roll back or misreport the already-completed sale. This is a recoverable two-stage business process, not one cross-stage atomic transaction.

Compensation implications: migrations 0179 and related terminal-state guards prohibit status-only referral reward cancellation/reversal. The pure partial-ledger-reversal.ts arithmetic validator is not the settlement writer and does not supply a persisted compensation workflow for referral destinations. Any future reversal must coordinate immutable source/destination/reclassification/audit evidence through an explicitly designed compensating transaction; never rewrite or delete committed settlement facts, and never infer that changing a reward status reverses money. No such generic compensation writer is established by this trace.

No runtime code or financial behavior was changed in this documentation pass. Tests were not run; production migration application state remains unknown.


## 9. Commission allocation, Association and TAHAWY claim write path — 2026-11-14

The fulfillment handler in commerce.functions.ts is the allocation command owner found in this trace. It calculates the 2.5% current gross-sale fee and 50/20/20/10 components, inserts the allocation, four held TAHAWY component accruals, referral reserve and Association outcomes, and transitions the accepted order to fulfilled in one D1 batch. A terminal guard checks four accrual rows and conservation of referral and Association minor-unit pools. Referral is held for separate later attribution/settlement; Association rewards, Association reserves and Association Budget Surplus are determined in the fulfillment batch with exact canonical-product, active membership, listing availability and three-sale checks at the write boundary.

The same command creates Association TAHAWY reward/surplus facts using exact integer-string quantities and floor division; fractional TAHAWY remainder is written to its own TAHAWY surplus ledger. Association TAHAWY claims later require the matching minor-unit reward to remain held and have identical currency precision. The TAHAWY claim command appends a source-linked immutable claim with beneficiary, exact amount, original minor-unit amount, currency, precision and idempotency snapshot. It verifies the exact row after insert or on conflict/replay. This is an aggregation choice record only: issuance and live-currency settlement are explicitly disabled. Migrations 0072/0079/0157 protect append-only claim evidence and require exact compensation controls before source reversal; 0157 additionally protects the paired Association minor-unit/TAHAWY transition.

FX conversion writer is a distinct reporting/comparison concern and is not evidence of commission or wallet movement. Its type surface contains a settlement purpose value; this audit has not yet established that any production call site enables that purpose, so capability must be determined from call sites and database guards, not the union type alone.

The legacy calculateCommissionAllocation helper and 1% / 50-40-10 constants remain exported in commission-allocation.ts but are explicitly deprecated/historical. The current fulfillment path observed uses calculateCurrentCommissionFee (250bp) and calculateFixedCommissionComponents (50/20/20/10). Legacy unit tests continue to validate the compatibility helper. Full production-caller exhaustion is not yet complete; removal or modification is not justified by this trace.

No source behavior changed; tests were inspected as evidence only and not executed. Production D1 migration state remains unknown.


## 10. FX fail-closed evidence and partial-reversal prototype classification — 2026-11-14

Call-site inspection found one production invocation of persistCurrencyConversion: commerce.functions.ts passes purpose=reporting and an order reference after fulfillment. The writer accepts reporting/comparison only and performs a runtime purpose guard; migration 0052 rejects settlement-purpose inserts at the database boundary. Migrations 0018, 0073 and 0168 preserve immutable snapshots/conversion records and canonical/no-replace identity. Although the base table CHECK and row type retain the literal settlement, this is not an available settlement capability. FX records represent valuation evidence only, not money movement.

The partial reversal SQL test files are explicitly prototypes. Their SQLite schemas are disposable and do not demonstrate production migration coverage or a production persistence command. The TAHAWY legacy bridge test explicitly injects its partial-compensation table/view/triggers as test-only SQL after production migrations 0072/0079/0157. Consequently these tests must not be cited as proof that production supports partial compensation. The production helper validates arithmetic only; production TAHAWY source reversal is still guarded by exact legacy full compensation and Association paired controls. A production partial-compensation writer/table/trigger protocol remains a design gap, not an implemented feature.

No runtime changes; tests were not run; production D1 migration state remains unknown.


## 11. Historical commission compatibility and TAHAWY read/choice limitations — 2026-11-14

The active fulfillment handler imports current 250bp and fixed 50/20/20/10 helpers only. The deprecated calculateCommissionAllocation helper (100bp and 50/40/10) is not called by that handler. Migration 0171 blocks every new allocation that does not carry the current rate/split versions, while its migration test preserves a v1 historical allocation inserted before the admission migration. The legacy helper remains in the module for historical test/compatibility arithmetic; its complete repository-wide production caller graph is not yet proven empty, so deletion is not warranted.

The TAHAWY choice endpoint's schema accepts a direct_live_currency enum value but the handler rejects it before any write. The only accepted route currently records swenetr_threshold choice evidence; it does not issue, release, pay or convert. In addition, the account aggregation summary refuses to present a non-empty claim book because the persisted claim schema lacks a trusted currency-definition release identifier needed by the newer context summarizer. This is a fail-closed read limitation, not proof of missing source claims. A compatible, versioned currency-definition evidence model is a prerequisite to safely exposing a populated cross-context balance summary.

No runtime/schema changes; tests were inspected but not run; production migration application state unknown.

## Current branch migration-tail and writer recheck — 2026-11-21

Current-branch source inspection confirms the production commerce API still has no call to `validatePartialLedgerReversal` and no partial-reversal command/endpoint. The pure validator does not persist, authorize, or settle. The generic TAHAWY and minor-unit reserve partial-reversal SQL prototypes remain isolated test schemas.

Migration 0227 adds three explicit terminal-insert/update guards: Association TAHAWY reversed insert; TAHAWY component accrual reversed insert; and TAHAWY component accrual first transition to reversed. These complement the existing 0156/0157/0160/0179 protections. Added `tests/commission-reserve-terminal-states.test.ts` coverage asserts all three 0227 trigger names and SQL predicates exist after the complete migration chain. Exact code/test commit `a531863ec1f39a0750eb31b5f47a39a25d675166` passed CircleCI.

This verifies the fail-closed database guard installation only. It does not prove a production reversal writer, requester/approver/executor enforcement, source-time currency-definition provenance, Association paired compensation, Referral Tree path-child compensation, Transaction Referral route-role compensation, component-to-surplus reconciliation, or hosted D1 concurrency. Preserve all existing guards; no source status transition or financial row was changed.
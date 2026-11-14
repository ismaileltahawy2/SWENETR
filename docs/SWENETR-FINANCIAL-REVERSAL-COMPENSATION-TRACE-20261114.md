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

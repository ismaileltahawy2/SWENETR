> **ARCHIVED — 2026-12-07.** Superseded payer-split implementation checkpoint; current payer contract is in canonical policy baseline.
> This file is preserved unchanged below as historical evidence only. It is not an active policy, architecture, priority queue, implementation status or authorization source. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

> **Current gate amendment — 2026-11-28:** The historical v2 payer-split correction below is superseded by the active v3 TAHAWY implementation and the default-closed launch-gate contract. The 1.25% buyer / 1.25% seller split applies only to new orders created while the protected gate is explicitly ON; OFF orders have no commission basis or payer snapshot and cannot be fulfilled. See [COMMISSION-PAYER-TAHAWY-EQUAL-SPLIT-CORRECTION-20261127.md](./COMMISSION-PAYER-TAHAWY-EQUAL-SPLIT-CORRECTION-20261127.md) and [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md).

> **Superseded implementation notice — 2026-11-27:** This document preserves the 2026-11-26 v2 design checkpoint. Its migration `0278_tahawy_order_payer_snapshot.sql`, helper `commission-tahawy-order-snapshot.ts`, and v2 payer rule are superseded and are not part of the reconciled implementation. The active exact payer rule is v3, integrated through migrations 0296–0299 and `commission-payer-tahawy.ts`. The active contract and verification evidence are recorded in `COMMISSION-PAYER-TAHAWY-EQUAL-SPLIT-CORRECTION-20261127.md`. Historical v4/v5 snapshots remain unchanged.

# Ordinary-sale commission payer split correction — 2026-11-26

## Controlling owner decision

For new ordinary-sale orders, the total SWENETR commission remains 2.50% of immutable merchant gross sale value. The buyer and seller bear the commission equally, but the split is performed in TAHAWY, not in whole minor currency units.

TAHAWY is the same internal subunit already defined by `tahawy-subunit-v1`:
- 1 smallest conventional currency unit (for example, one Egyptian piastre or one US cent) = 100,000,000 TAHAWY.
- TAHAWY is an exact internal accounting unit, not an independently spendable or externally payable currency.
- Every amount remains bound to its parent currency and precision/rule version. TAHAWY amounts in different currencies must not be mixed or compared.

## Exact commission and payer split

Calculate the 2.50% commission in TAHAWY using exact integer arithmetic (BigInt), without first rounding the fee to a whole piastre/cent. For the current 2.50% rate, the existing TAHAWY calculation is `grossMinor * 2,500,000` TAHAWY.

For a commission pool of `C` TAHAWY:
- buyer share = `floor(C / 2)` TAHAWY;
- seller share = `floor(C / 2)` TAHAWY;
- payer-split remainder = `C - buyer share - seller share` TAHAWY.

The payer-split remainder is mathematically either zero or one TAHAWY. It is never charged to either party, rounded up to a piastre/cent, or discarded. No whole minor currency unit is donated by the buyer or seller. Importantly, with the current 2.50% formula, `C = grossMinor * 2,500,000` is always even, so the payer-split remainder is always exactly zero for every valid current ordinary-sale order. The odd-pool examples below exercise the generic split helper's conservation behavior; they are not reachable from the current 2.50% gross calculation. If a future version can produce an odd pool, its one-unit remainder must be credited to the existing private Budget Surplus ledger in the same atomic posting.

Examples:
- 100 TAHAWY: buyer 50, seller 50, Budget Surplus 0.
- 101 TAHAWY: buyer 50, seller 50, Budget Surplus 1.
- 1 TAHAWY: buyer 0, seller 0, Budget Surplus 1.

All three amounts must conserve the original commission pool exactly. The Budget Surplus amount is a disposition of the original pool, not an additional fee. Ledger design must prevent counting the same TAHAWY both in the 50/20/20/10 commission component allocation and again as a second surplus credit.

## Separate commission component distribution

The 50% project / 20% vertical referral / 20% horizontal merchant transaction referral / 10% Association distribution is a separate axis from who bears the fee. Keep the existing exact TAHAWY component-allocation rule and its conservation invariant. Do not use whole-minor-unit arithmetic for payer allocation or component allocation. The two accounting views must reconcile to one original commission pool without duplication or loss.

## Snapshot, database and lifecycle invariants

For new orders under the new versioned payer policy:
- merchant gross and commission basis remain unchanged and immutable;
- buyer payable amount = merchant gross + buyer's TAHAWY commission share, represented exactly in the order's currency/TAHAWY snapshot;
- seller net = merchant gross - seller's TAHAWY commission share, represented exactly in the same currency/TAHAWY snapshot;
- buyer share + seller share + payer-split remainder = total commission pool;
- all TAHAWY amounts are integer BigInt values in application arithmetic and exact decimal/integer text in persistence where SQLite INTEGER cannot safely represent them;
- payer split, Budget Surplus attribution, commission allocation, audit evidence and state transition must be atomic and idempotent;
- refunds and partial cancellations must use immutable original TAHAWY snapshots and append-only compensating entries; never rewrite the original order snapshot;
- no payment collection, payout or live settlement is enabled by this policy change.

Existing orders and historical snapshots under prior policy versions remain unchanged. Do not edit historical migrations 0153 or 0154. Any runtime/database integration requires a new append-only migration and a new policy version, with coordinated changes to order creation, snapshot validation, database guards, fulfillment/replay validation, customer/merchant reads, UI, surplus ledger, refunds/partial cancellation and regression tests.

## Implementation status

The branch contains a pure TAHAWY payer-split function, an exact order-snapshot builder/validator, migration 0278, and focused regression tests. Migration 0278 currently limits this staged snapshot to EGP, ties gross TAHAWY to the immutable order `total_minor`, verifies the 2.50% gross commission by arbitrary-precision decimal division, verifies the exact equal payer halves, and protects the snapshot fields from updates. The application validator also checks buyer payable and seller net arithmetic. The new snapshot is not yet wired into order placement or fulfillment. Migration 0278 now independently verifies, using digit-wise decimal text arithmetic, that gross TAHAWY matches the order's EGP total_minor, the commission is exactly 2.50% of gross, the buyer and seller payer shares are the exact equal halves with the mathematically correct remainder, buyer payable equals gross plus the buyer share, and seller net equals gross less the seller share. It also makes the snapshot fields immutable. The application validator independently checks the same conservation and total arithmetic. Budget Surplus ledger writes, commission component reconciliation, refunds/partial cancellations and UI remain unintegrated. Focused and full-suite verification on the exact current head are pending; only isolated arithmetic CTE behavior has been checked in a local SQLite harness, not the complete migration. No financial collection or settlement is authorized.

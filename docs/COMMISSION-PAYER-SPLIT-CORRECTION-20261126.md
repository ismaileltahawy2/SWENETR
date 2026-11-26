# Ordinary-sale commission payer split correction — 2026-11-26

## Owner decision

For new ordinary-sale orders, the total SWENETR commission remains 2.50% of the immutable merchant gross sale value. The commission is borne equally by the buyer and seller: 1.25% each, calculated from the single rounded 2.50% order-level commission amount.

All calculations use integer minor currency units. Calculate the total 250-basis-point commission once against the complete order gross using the existing half-up rule. Then split that integer amount:
- buyer share = floor(total commission minor units / 2)
- seller share = floor(total commission minor units / 2)
- indivisible remainder = total commission minor units - buyer share - seller share

The indivisible remainder is assigned to neither buyer nor seller. It must be credited to the existing private Budget Surplus ledger as a distinct, auditable, immutable amount, linked to the same commission allocation and currency. It must not be silently rounded toward either party, discarded, included in either party's share, or treated as an Association/referral remainder.

## Snapshot and accounting invariants

For newly created orders under the new policy:
- merchant gross and commission basis remain unchanged and immutable;
- buyer payable total = merchant gross + buyer commission share;
- seller net = merchant gross - seller commission share;
- total commission = buyer share + seller share + Budget Surplus remainder;
- the 50/20/20/10 project/referral/transaction-referral/Association split applies to the full total commission, not to either payer share;
- the Budget Surplus remainder is a separate disposition of an indivisible minor unit and must not be mixed with the four commission component pools;
- creation, fulfillment allocation, surplus entry, audit evidence and state transition must be atomic and idempotent;
- no payment collection, payout or live settlement is enabled by this policy change.

Existing orders and historical snapshots under prior policy versions remain unchanged. Existing migrations 0153 and 0154 must not be edited. The correction requires a new append-only migration and a new versioned policy identifier, plus coordinated changes to pricing, order snapshots, database guards, fulfillment/replay validation, customer/merchant reads, UI copy, reserve/refund/partial-cancellation handling and regression tests.

## Implementation status

This file records the owner's explicit rounding-remainder decision. It does not claim that the runtime, database migration, UI or ledger writer has been updated or tested. Those changes remain pending until implemented and verified together.

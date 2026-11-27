# Equal commission payer split in TAHAWY — 2026-11-27

## Approved rule

The ordinary-sale commission remains 2.5% of merchant gross. Payer responsibility is exactly 1.25% buyer and 1.25% seller. Compute each payer share independently in TAHAWY precision:

- 1 currency minor unit = 100,000,000 TAHAWY.
- 1.25% of gross minor units = gross minor units × 1,250,000 TAHAWY.
- Buyer and seller TAHAWY shares are equal.
- The two shares conserve the exact 2.5% commission in TAHAWY.
- Do not round the 2.5% commission to an integer minor unit before splitting it.
- Do not assign an indivisible whole piastre/cent to either payer or to Budget Surplus.
- Only a genuinely unallocatable fractional TAHAWY remainder may be represented as Budget Surplus dust.

## Demonstrating the defect in the existing v5 implementation

For gross = 1,000 currency minor units, 2.5% is 25 minor units. The existing v5 implementation assigns 13 minor units to the buyer and 12 to the seller. That is not an equal 1.25% / 1.25% split.

The exact TAHAWY calculation is:

- Buyer: 1,250,000,000 TAHAWY.
- Seller: 1,250,000,000 TAHAWY.
- Total: 2,500,000,000 TAHAWY.
- Budget Surplus payer-split remainder: zero.

## Code checkpoint

Added a pure precision primitive in `src/lib/commerce/commission-payer-tahawy.ts` and focused tests in `tests/commission-payer-tahawy.test.ts`.

**Not integrated yet:** the existing order snapshot, migrations 0278/0279, pending-vault schema and payload, canonical payer journal projection, customer/merchant order read models, idempotency replay, and partial-cancellation snapshots still use integer minor-unit payer fields. They must be migrated together under a new immutable payer-rule version. Historical v4 snapshots remain unchanged.

## Acceptance gates

1. Add versioned TAHAWY payer fields to immutable order snapshots and database insert/update/fulfillment guards.
2. Carry exact payer TAHAWY values through pending-vault payload, idempotency digest, and canonical ledger source hashes.
3. Ensure buyer payable and seller net projections do not imply a rounded payer allocation that contradicts the TAHAWY shares.
4. Update replay, concurrency, cancellation, refund and reversal contracts without rewriting original snapshots.
5. Add populated SQLite/D1 migration tests and run the focused Bun suite plus full executable verification.
6. Keep all collection, payout, settlement, reserve release and deployment gates closed until separately approved.

No live migration, payment, collection, payout, settlement, or deployment is authorized by this document.

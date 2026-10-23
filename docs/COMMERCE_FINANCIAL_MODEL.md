# SWENETR Commerce Financial Model — Implementation Gate

Status: **design gap identified; implementation intentionally not enabled yet**  
Branch: `fix/order-idempotency`

## Approved commercial rules to preserve

1. Merchant registration and the basic store-management system are free.
2. SWENETR's platform revenue model is a transparent **1% uplift on the merchant's base selling price**, reflected in the displayed customer price (illustrative example: EGP 500 base price → EGP 505 customer-facing price). It must not appear as a hidden checkout fee.
3. Referral rewards are separate from SWENETR's platform revenue. A previously discussed possible case is 5% of profit to the referring/originating merchant. Do not conflate it with the platform's 1% uplift or apply it until the eligible beneficiary, profit definition, and trigger are mapped.
4. Money calculations use integer minor units (piastres for EGP), with a stored order-price snapshot.

## Verified implementation gap

The current commerce schema stores one `products.price_minor` and snapshots it into `orders.unit_price_minor` / `orders.total_minor`. The order API calculates totals from that one price. There is no explicit base-price vs. customer-facing-price separation.

Referral processing currently changes `orders.commission_status` between `pending`, `eligible`, and `cancelled`. This is a workflow flag only: it does **not** record a monetary amount, beneficiary, calculation basis, settlement reference, or payment status. It must never be described as a payable balance or completed payout.

## Safe implementation sequence

- [ ] Define and store merchant base price separately from customer-facing price.
- [ ] Centralize the 1% uplift calculation using integer minor units and define rounding. Receipts and merchant reports must show base price, SWENETR amount, and customer total explicitly.
- [ ] Snapshot every price component on each order so later catalog changes cannot rewrite historical accounting.
- [ ] Define referral rules separately: qualifying source, beneficiary identity, whether the 5% basis means net profit or another explicit amount, cancellation/return handling, and when a reward becomes final.
- [ ] Add an immutable commission/reward ledger with unique order/rule keys to prevent duplicate accrual; distinguish accrued, reversed, payable, paid, and failed states.
- [ ] Make state transitions transactional and idempotent; add SQLite and API-level tests for retries, cancellation, refunds, rounding, and repeated settlement attempts.
- [ ] Reconcile merchant sales reports, SWENETR revenue reports, and referral-ledger totals against the same order snapshots.

## Guardrails

- Do not silently reinterpret the existing product price as a base price or add 1% to customer totals until the data model and merchant-facing explanations are updated together.
- Do not create a payable referral amount merely because `commission_status='eligible'`.
- Do not claim the financial model is complete until the ledger, reconciliation, and duplicate-settlement tests exist.

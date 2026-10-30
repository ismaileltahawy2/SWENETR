# Merchant-Listed Price and Separate Commission Policy

**Status:** Accepted product rule. This document reflects the current owner-approved behavior and supersedes the earlier customer-price markup proposal for new order flows.

## Customer-facing price

- The storefront and merchant dashboard display the price entered by the merchant.
- SWENETR does not automatically add its commission to the displayed price or checkout total.
- Quantity changes the payable total by multiplying the merchant-listed unit price; it does not add a SWENETR fee.
- Fees charged by external marketplaces are disclosed and presented according to each marketplace's own applicable policy. SWENETR must not silently fold an external platform fee into the merchant-listed price.

## Commission accounting

- The SWENETR commission is calculated separately from the merchant-listed sale basis at the currently approved rate of 1% of eligible gross sale value.
- The approved allocation of the calculated commission is 50% SWENETR, 40% referral systems, and 10% Association (جمعية التجار).
- All monetary calculations and ledger records use integer minor currency units. Do not use floating-point arithmetic for ledger values.
- The order stores an immutable commission basis. Allocation creation must match that basis, the order currency, and the accepted order; duplicate allocations are rejected.
- Allocation shares must conserve the commission amount exactly. Any rounding remainder is assigned deterministically using the documented largest-remainder rule in the accounting helper.
- Commission allocation is accounting logic; it does not change the price the customer sees or pays.

## Compatibility with historical records

Migration `0028_included_price_commission_basis.sql` introduced a separate commission-basis field to support the earlier pricing proposal and preserve historical order semantics. Its filename and historical records do not authorize applying a markup to new orders. The current order handler must continue using `calculateMerchantListedOrderPrice`, and current storefront/dashboard code must display the stored merchant-listed amount.

## Implementation guardrails

- Keep `src/lib/commerce/merchant-listed-price.ts` as the single price/commission-basis helper for new orders.
- Keep `src/lib/commerce/commission-allocation.ts` as the deterministic 1% / 50-40-10 accounting helper.
- Keep the relevant regression checks in `scripts/check-adaptation.mjs`, `tests/included-price-commission-contract.test.ts`, `tests/commission-basis-invariants.test.ts`, and `tests/commerce-security.test.ts`.
- Do not change this rule or reinterpret legacy data without an explicit owner decision and a migration plan.

## Latest owner-approved commission update — 2026-10-30

The earlier 1.00% total rate in this document is historical and is superseded for new transactions by the owner-approved policy:

- Ordinary sale: 2.50% total; 1.25% charged separately to the buyer and 1.25% charged to the seller.
- Keep the merchant-listed product price unchanged. Show the buyer's 1.25% fee as a separate, explicit checkout line before confirmation; do not hide it in the listed price.
- Record the seller's 1.25% contribution separately as a deduction from gross seller proceeds.
- The total 2.50% commission retains the internal 50/20/20/10 allocation documented in `COMMISSION-ENTITLEMENT-CORE.md`.
- Auction: 10.00% total, 5.00% buyer and 5.00% seller, with 100% project allocation. It replaces ordinary commission for that auction and is not cumulative.
- Historical orders/allocations remain unchanged. No collection, payout, or settlement is enabled by this policy update.

The new calculator is a pure foundation only. Order-level fee snapshots, checkout display, fulfillment allocation, schema guards, and D1/Worker verification remain required before the policy is operational. See `COMMISSION-POLICY-2.5-AUCTION-2026-10-30.md`.

## Runtime integration note — 2026-10-30

New ordinary-sale order placement now saves the 2.50% policy snapshot separately from the merchant-listed gross price. The buyer's 1.25% fee and estimated total are shown before submitting the unpaid order request. The seller's 1.25% share and estimated net are stored and shown in the merchant dashboard. Fulfillment consumes the saved policy version; legacy orders without a snapshot retain their historical rate. This source change remains draft and unverified until exact-head CI passes. No payment is collected.

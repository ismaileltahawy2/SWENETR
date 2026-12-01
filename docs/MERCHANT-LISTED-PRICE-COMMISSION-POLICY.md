# Merchant-Listed Price and Separate Commission Policy

**Status:** Accepted product rule. This document reflects the current owner-approved behavior and supersedes the earlier customer-price markup proposal for new order flows.

## Customer-facing price

- The storefront and merchant dashboard display the price entered by the merchant.
- SWENETR never embeds its commission inside or silently increases the merchant-listed unit price. The total 2.5% commission is split equally between buyer and seller (1.25% each) and is accounted for separately.
- Quantity changes the payable total by multiplying the merchant-listed unit price; it does not add a SWENETR fee.
- Fees charged by external marketplaces are disclosed and presented according to each marketplace's own applicable policy. SWENETR must not silently fold an external platform fee into the merchant-listed price.

## Commission accounting

- The SWENETR commission is calculated separately from the merchant-listed sale basis at the owner-approved rate of 2.5% (250 basis points) of eligible gross sale value.
- The approved allocation of the calculated commission is 50% SWENETR, 20% horizontal transaction referral, 20% vertical merchant-registration referral, and 10% Association (جمعية التجار). Horizontal and vertical pools are independent; an absent path in either pool routes that pool's share to SWENETR Budget Surplus, never to the other referral pool.
- All monetary calculations and ledger records use integer minor currency units. Do not use floating-point arithmetic for ledger values.
- The order stores an immutable commission basis. Allocation creation must match that basis, the order currency, and the accepted order; duplicate allocations are rejected.
- Allocation shares must conserve the commission amount exactly. Any rounding remainder is assigned deterministically using the documented largest-remainder rule in the accounting helper.
- Commission allocation does not change the merchant-listed price or merchant sale basis. The buyer and seller commission responsibilities are separate from the listed sale price and must not be silently embedded in it.

## Compatibility with historical records

Migration `0028_included_price_commission_basis.sql` introduced a separate commission-basis field to support the earlier pricing proposal and preserve historical order semantics. Its filename and historical records do not authorize applying a markup to new orders. The current order handler must continue using `calculateMerchantListedOrderPrice`, and current storefront/dashboard code must display the stored merchant-listed amount.

## Implementation guardrails

- Keep `src/lib/commerce/merchant-listed-price.ts` as the single price/commission-basis helper for new orders.
- Use `calculateCurrentCommissionFee` for the current 2.5% fee and `calculateFixedCommissionComponents` for the 50/20/20/10 split. The legacy `calculateCommissionAllocation` helper remains for historical 1% / 50-40-10 compatibility only.
- Keep the relevant regression checks in `scripts/check-adaptation.mjs`, `tests/included-price-commission-contract.test.ts`, `tests/commission-basis-invariants.test.ts`, and `tests/commerce-security.test.ts`.
- Do not change this rule or reinterpret legacy data without an explicit owner decision and a migration plan.


## Current implementation status — 2026-11-05

The shared-payer 2.5% policy is approved (1.25% buyer + 1.25% seller), but the current request-only prototype does **not** yet implement commission-gate payment evidence or sale completion:

- `src/routes/index.tsx` states that no electronic amount is collected; its checkout submits the order request and displays the returned merchant-listed total only. The storefront displays the merchant's recorded price without adding a fee.
- `placeOrder` uses `calculateMerchantListedOrderPrice` and persists `orders.total_minor` as the merchant-listed subtotal; `commission_basis_minor` is the same eligible gross basis. The order row has no separate commission-fee amount or buyer-payable-total snapshot.
- The 2.5% fee is currently calculated later in `updateOrderStatus(..., fulfilled)` when the commission allocation is written. This proves the accounting allocation path, not a buyer charge, payment capture, invoice, or cash collection.

**Commission gate:** sale completion is blocked until the required commission has been paid and recorded. If the gate is closed, order creation may proceed but the existing order remains held in the store; reopening the gate activates that same order, not a replacement order. A customer receipt is not issued before commission payment evidence exists. Persist the buyer and seller 1.25% responsibilities separately from the immutable merchant-listed price; cancellation and partial cancellation must reverse only the affected item-level commission. No live collection, payout, settlement, or deployment is authorized by this policy correction.

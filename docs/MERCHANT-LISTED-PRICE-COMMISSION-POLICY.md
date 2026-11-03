# Merchant-Listed Price and Separate Commission Policy

**Status:** Accepted product rule. This document reflects the current owner-approved behavior and supersedes the earlier customer-price markup proposal for new order flows.

## Customer-facing price

- The storefront and merchant dashboard display the price entered by the merchant.
- SWENETR does not automatically add its commission to the displayed price or checkout total.
- Quantity changes the payable total by multiplying the merchant-listed unit price; it does not add a SWENETR fee.
- Fees charged by external marketplaces are disclosed and presented according to each marketplace's own applicable policy. SWENETR must not silently fold an external platform fee into the merchant-listed price.

## Commission accounting

- The SWENETR commission is calculated separately from the merchant-listed sale basis at the owner-approved rate of 2.5% (250 basis points) of eligible gross sale value.
- The approved allocation of the calculated commission is 50% SWENETR, 20% referral-code tree, 20% transaction referral, and 10% Association (جمعية التجار).
- All monetary calculations and ledger records use integer minor currency units. Do not use floating-point arithmetic for ledger values.
- The order stores an immutable commission basis. Allocation creation must match that basis, the order currency, and the accepted order; duplicate allocations are rejected.
- Allocation shares must conserve the commission amount exactly. Any rounding remainder is assigned deterministically using the documented largest-remainder rule in the accounting helper.
- Commission allocation is accounting logic; it does not change the price the customer sees or pays.

## Compatibility with historical records

Migration `0028_included_price_commission_basis.sql` introduced a separate commission-basis field to support the earlier pricing proposal and preserve historical order semantics. Its filename and historical records do not authorize applying a markup to new orders. The current order handler must continue using `calculateMerchantListedOrderPrice`, and current storefront/dashboard code must display the stored merchant-listed amount.

## Implementation guardrails

- Keep `src/lib/commerce/merchant-listed-price.ts` as the single price/commission-basis helper for new orders.
- Use `calculateCurrentCommissionFee` for the current 2.5% fee and `calculateFixedCommissionComponents` for the 50/20/20/10 split. The legacy `calculateCommissionAllocation` helper remains for historical 1% / 50-40-10 compatibility only.
- Keep the relevant regression checks in `scripts/check-adaptation.mjs`, `tests/included-price-commission-contract.test.ts`, `tests/commission-basis-invariants.test.ts`, and `tests/commerce-security.test.ts`.
- Do not change this rule or reinterpret legacy data without an explicit owner decision and a migration plan.

# Merchant-Listed Price and Party-Paid Commission Policy

**Status:** Owner-approved product rule; runtime migration remains in progress.
**Updated:** 2026-10-30

## Customer-facing product price

- The storefront and merchant dashboard display the price entered by the merchant.
- SWENETR does not silently add its commission to the merchant-listed product price.
- Quantity multiplies the listed unit price; it does not alter the unit price.
- The buyer-side platform fee is disclosed as a separate line from the product subtotal.
- The seller-side platform fee is a separate seller liability/deduction fact; it is not silently embedded in the listed price.

## Standard completed sale commission

- Total platform commission: **2.5%** of eligible gross sale value.
- Buyer bears **1.25%**.
- Seller bears **1.25%**.
- Buyer and seller amounts are two funding sides of one commission event. Their sum must equal the total commission exactly; do not create two independent pools.
- Internal allocation of the combined standard-sale commission pool remains **50% project / 20% registration-code referral / 20% transaction/sale referral / 10% Merchant Association**.
- Apply the internal split once to the combined 2.5% pool. Do not apply it separately to each party charge.

## Auction commission

- Total auction commission: **10%** of eligible completed auction sale value.
- Buyer bears **5%** and seller bears **5%**.
- Auction commission replaces the standard 2.5% commission for that transaction; never stack the two rates.
- Auction commission is recognized/released only after successful transaction completion. A failed, cancelled, or unfulfilled auction is not commission-eligible.
- Auction internal allocation and ledger routing remain unspecified pending a separate explicit owner-approved accounting decision. Do not assume the standard-sale 50/20/20/10 split applies to auctions.

## Rounding and accounting

- All monetary calculations and ledger records use integer minor currency units; do not use floating-point arithmetic.
- Calculate and round the single total commission once using the documented half-up rule, then split it equally. If an indivisible minor unit remains, assign it deterministically to the buyer. Buyer fee + seller fee must equal the total fee exactly.
- Preserve the immutable order gross basis, currency, transaction type, total rate, each party's rate and amount, policy version, rounding rule version, and internal-allocation rule version.
- Reversals/refunds/corrections require append-only compensating entries; do not rewrite historical financial facts.
- Standard-sale internal shares must conserve the total commission exactly under the fixed largest-remainder rule.
- All actual collection, seller withholding, settlement, wallet credit, and payout remain disabled until their separate legal, security, payment, reconciliation, and owner-authorization gates pass.

## Historical compatibility and current implementation state

- The former 1% standard-sale fee and older 50/40/10 allocation are historical policy/runtime facts only; do not rewrite existing orders or ledger rows.
- The current fulfillment handler and original `commission_allocations` schema still implement the legacy 1% amount constraint. The new 2.5% / 10% calculator is isolated and the storefront shows an explicitly illustrative, unpaid estimate only.
- The new calculator is not yet wired to order fulfillment or financial ledgers. Do not represent the new policy as live collection or settlement behavior until the forward-only v2 migration, all dependent ledger guards, and exact-commit tests pass.

## Implementation guardrails

- Keep `src/lib/commerce/merchant-listed-price.ts` as the single merchant-listed order price/basis helper.
- Use `src/lib/commerce/party-commission.ts` for the new integer-safe standard/auction party-fee arithmetic; it is currently isolated pending schema migration.
- Preserve `src/lib/commerce/commission-allocation.ts` and `src/lib/commerce/commission-tahawy.ts` historical v1 behavior until the v2 ledger migration is ready. Do not change the old rate in isolation.
- The standard-sale v2 internal allocation must use the fixed 50/20/20/10 accounting helper and preserve the project entitlement.
- Never activate auction internal allocation until its separate owner-approved mapping exists.
- Do not change historical records or apply a migration to a shared/production database without a forward-only plan and explicit authorization.

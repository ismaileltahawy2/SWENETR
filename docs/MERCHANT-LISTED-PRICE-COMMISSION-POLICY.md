# Merchant-Listed Price and Separate Commission Policy

**Status:** Accepted product rule. This document reflects the current owner-approved behavior and supersedes the earlier customer-price markup proposal for new order flows.

## Customer-facing price

- The storefront and merchant dashboard display the price entered by the merchant.
- SWENETR never embeds its commission inside or silently increases the merchant-listed unit price. Under the approved buyer-pays policy, checkout must show the 2.5% commission as a separate, explicit line item and include it in the buyer's payable total.
- Quantity changes the payable total by multiplying the merchant-listed unit price; it does not add a SWENETR fee.
- Fees charged by external marketplaces are disclosed and presented according to each marketplace's own applicable policy. SWENETR must not silently fold an external platform fee into the merchant-listed price.

## Commission accounting

- The SWENETR commission is calculated separately from the merchant-listed sale basis at the owner-approved rate of 2.5% (250 basis points) of eligible gross sale value.
- The approved allocation of the calculated commission is 50% SWENETR, 20% referral-code tree, 20% transaction referral, and 10% Association (جمعية التجار).
- All monetary calculations and ledger records use integer minor currency units. Do not use floating-point arithmetic for ledger values.
- The order stores an immutable commission basis. Allocation creation must match that basis, the order currency, and the accepted order; duplicate allocations are rejected.
- Allocation shares must conserve the commission amount exactly. Any rounding remainder is assigned deterministically using the documented largest-remainder rule in the accounting helper.
- Commission allocation does not change the merchant-listed price or merchant sale basis. The buyer-facing payable total is the merchant-listed subtotal plus the separately disclosed commission line item.

## Compatibility with historical records

Migration `0028_included_price_commission_basis.sql` introduced a separate commission-basis field to support the earlier pricing proposal and preserve historical order semantics. Its filename and historical records do not authorize applying a markup to new orders. The current order handler must continue using `calculateMerchantListedOrderPrice`, and current storefront/dashboard code must display the stored merchant-listed amount.

## Implementation guardrails

- Keep `src/lib/commerce/merchant-listed-price.ts` as the single price/commission-basis helper for new orders.
- Use `calculateCurrentCommissionFee` for the sole current 2.5% fee and `calculateFixedCommissionComponents` for the 50/20/20/10 split. No legacy 1% calculator is available to the active allocation path.
- Keep the relevant regression checks in `scripts/check-adaptation.mjs`, `tests/included-price-commission-contract.test.ts`, `tests/commission-basis-invariants.test.ts`, and `tests/commerce-security.test.ts`.
- Do not change this rule or reinterpret legacy data without an explicit owner decision and a migration plan.


## Current implementation status — 2026-11-05

The buyer-pays 2.5% policy is approved, but the current request-only prototype does **not** yet implement buyer fee presentation or collection:

- `src/routes/index.tsx` states that no electronic amount is collected; its checkout submits the order request and displays the returned merchant-listed total only. The storefront displays the merchant's recorded price without adding a fee.
- `placeOrder` uses `calculateMerchantListedOrderPrice` and persists `orders.total_minor` as the merchant-listed subtotal; `commission_basis_minor` is the same eligible gross basis. The order row has no separate commission-fee amount or buyer-payable-total snapshot.
- The 2.5% fee is currently calculated later in `updateOrderStatus(..., fulfilled)` when the commission allocation is written. This proves the accounting allocation path, not a buyer charge, payment capture, invoice, or cash collection.

**Release gate:** do not state or display that the buyer has paid/been charged the commission until a separately approved checkout/collection workflow exists. The next design must specify when the fee becomes due (order placement vs accepted/fulfilled sale), how it is collected while electronic payments are disabled, how the fee and buyer-payable total are snapshotted and replayed, and how cancellation/refund/partial completion reversals affect the fee. Preserve the merchant-listed price as a separate immutable amount throughout. This is an implementation gap, not a change to the approved 2.5% rate or buyer-pays responsibility.


## Owner clarification — launch-time application (2026-11-21)

The owner confirms that **no sales or completed transactions have occurred**. The 2.5% policy change is a prospective operational rule for the public launch: when SWENETR is launched and published and transactions begin, the system must calculate **2.5% of eligible gross sale value from the first transaction**. No retroactive transaction correction is required or authorized because there are no completed transactions to correct. Do not create buyer receivables, project liabilities, fee differences, backdated adjustments, reserve changes, or collection/payout actions for a supposed 1% → 2.5% difference. References to the former 1% policy in dated historical documentation, migrations, compatibility metadata, or synthetic tests are retained as software history and are not evidence that a real sale occurred.


## Database enforcement — 2026-11-21

The current schema already contains the INSERT-only admission guard in migration \`0171_commission_allocation_current_policy_admission.sql\`. It requires every allocation created after that migration to carry 250 basis points, \`commission-rate-v2-250bp\`, and \`commission-split-v2-50-20-20-10\`. Migration 0151 retains 100bp/v1 column defaults for historical compatibility, but 0171 rejects any new insert that inherits or explicitly selects that legacy pair. Migration 0151 separately checks exact gross-basis arithmetic and rate/version consistency. Existing historical rows are not rewritten by 0171.

The gap found on 2026-11-21 was confined to \`tests/commission-basis-invariants.test.ts\`, whose database helper deliberately excluded migration 0171 and thereby allowed a synthetic legacy insert in the current-policy test environment. The helper now applies the complete migration chain. \`tests/commission-current-policy-guard.test.ts\` seeds a synthetic historical 100bp row before 0171, applies 0171 and the remaining migration tail, verifies that the row remains unchanged, and proves new legacy inserts are rejected. No additional production migration was needed or retained.

The owner confirms no real pre-launch sales or completed transactions exist. The active business policy remains 2.5% from the first public-launch transaction, with no historical adjustment, buyer receivable, project liability, collection or payout workflow.

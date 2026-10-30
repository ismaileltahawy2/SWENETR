# SWENETR Commission Policy — Owner Approved Update

**Decision date:** 2026-10-30  
**Status:** Owner-approved policy; calculator foundation only. Runtime checkout, auction workflows, database snapshots, collection, and settlement are not yet integrated or enabled.

This record is the latest authority for commission rates and payer responsibility. It supersedes earlier 1.00% total-rate statements and any earlier proposal that SWENETR commission is not separately charged to the buyer or seller. It does **not** erase historical allocations or authorize retroactive repricing.

## Ordinary completed sale

- Total SWENETR commission: **2.50% of gross eligible sale value**.
- Buyer contribution: **1.25%**.
- Seller contribution: **1.25%**.
- The buyer contribution is disclosed as a separate fee before order confirmation; it must not be hidden in the merchant-listed product price.
- The seller contribution is separately recorded and deducted from the seller's gross sale proceeds in the settlement calculation.
- The internal allocation of the total commission remains the previously owner-approved **50% project / 20% registration-referral tree / 20% transaction referral / 10% Merchant Association**. This split applies to the total 2.50% fee, not independently to each payer's half.

## Auction transaction

- Total SWENETR auction commission: **10.00% of the auction transaction gross value**.
- Buyer contribution: **5.00%**.
- Seller contribution: **5.00%**.
- **100% of the auction commission belongs to the SWENETR project.** No referral-tree, transaction-referral, or Association share is created.
- Auction commission replaces ordinary-sale commission for that transaction; the two rates must never be stacked.

## Integer-minor-unit rounding

- Calculate and round the total transaction commission once, using half-up rounding in the currency's integer minor unit.
- Split that rounded total as evenly as possible between buyer and seller. If the total is an odd number of minor units, the buyer receives the one-unit remainder by a deterministic rule. The payer amounts must sum exactly to the total commission.
- Apply the existing deterministic largest-remainder allocation to ordinary-sale internal components. Every component must reconcile exactly to the total commission.
- Currency minor-unit metadata must be used; do not assume all currencies have two decimals.

## Historical and operational boundaries

- Existing orders and immutable commission allocations retain their original rate, amounts, and rule versions. No historical order is repriced.
- New ordinary-sale and auction transactions must store immutable rate, payer-share, amount, currency, transaction-kind, and policy-version snapshots at the appropriate order/auction acceptance boundary before any payment or fulfillment depends on them.
- A policy change applies only to new transactions after its explicit effective point. Any future change requires direct owner approval and a new policy version.
- Do not activate real-money collection, payout, escrow, or settlement through this calculator. Those remain blocked until schema/service integration, D1/Worker verification, reconciliation, and legal/accounting/payment-provider review are complete.
- Auction workflow is not claimed to exist or be implemented by this calculator. The auction result is a policy/calculation foundation for that future module.

## Evidence status

- Added a pure TypeScript integer-arithmetic calculator and focused tests for ordinary sales, auctions, payer split conservation, component conservation, invalid inputs, and safe-integer boundaries.
- This PR does not change order placement, fulfillment, UI, migrations, financial ledgers, or payment flows.
- No local Bun execution is claimed. CI must verify the exact resulting commit before this calculator is marked tested.

## Schema foundation — order policy snapshots

- Additive migration `0137_commission_policy_order_snapshots.sql` adds nullable, immutable order fields for transaction kind, policy version, rate basis points, total commission, buyer/seller shares, buyer payable total and seller net.
- New-policy snapshot rows are checked for rate correctness, half-up total rounding, exact payer conservation, and buyer/seller total arithmetic.
- Commission allocations can reference the exact saved order policy version and are rejected when their gross basis, total fee, currency, or ordinary-sale allocation version does not match.
- Legacy orders and allocations remain nullable historical records; no backfill or repricing occurs.
- **Status:** migration and focused SQLite migration tests are authored. Runtime order placement/fulfillment has not yet begun writing these fields; the new policy is not live.

## Runtime integration update — 2026-10-30

- New ordinary-sale order placement now calculates the 2.50% total policy and stores the immutable version, rate, total fee, buyer fee, seller fee, buyer payable total and seller net.
- Idempotent retries return the previously stored buyer-fee snapshot rather than recalculating under a potentially changed policy.
- Fulfillment uses the saved policy snapshot for new orders. Orders without the new snapshot continue through the legacy 1.00% calculation and are not repriced.
- The storefront order modal displays product subtotal, the buyer's 1.25% fee and estimated buyer total before confirmation. The merchant dashboard explains the seller's 1.25% share and shows its amount/net estimate on new-policy orders.
- No payment is collected. Seller net is an accounting snapshot, not a payable balance or payout.
- Auction calculation and schema support exist, but no auction lifecycle/order route is implemented; ordinary-sale allocation logic is not reused for auction settlement.
- **Verification status:** implementation is committed on a draft branch and awaits exact-head CI. No local Bun run, production migration, payment, payout or deployment is claimed.

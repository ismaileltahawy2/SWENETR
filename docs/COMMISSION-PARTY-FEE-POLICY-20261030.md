# SWENETR — Commission Charged to Both Sale Parties

**Status:** Owner-approved rate and payer split; implementation and settlement remain gated.
**Decision date:** 2026-10-30

## Standard completed sale

- Total platform commission: **2.5%** of eligible gross sale value.
- Buyer share: **1.25%** of the gross sale value.
- Seller share: **1.25%** of the gross sale value.
- The two party amounts must sum exactly to the total commission. Neither party may be charged the full 2.5%.
- The merchant-listed product price remains unchanged. The buyer-side platform fee is displayed separately from the merchant's listed price and product subtotal; it must not be silently folded into the product price.
- The seller-side fee is a separately recorded seller liability/deduction. Do not assume it can be collected or withheld until a legally and technically approved payment/settlement method exists.
- This 2.5% rule supersedes the former 1% standard-sale rate for new policy-versioned transactions. Historical order and allocation facts must not be rewritten.

## Existing internal entitlement split

For the standard-sale commission pool, preserve the currently approved internal allocation:
- 50% SWENETR/project share.
- 20% registration-code referral.
- 20% transaction/sale referral.
- 10% Merchant Association.

The internal split is applied once to the **combined 2.5% commission pool**, not independently in a way that doubles the pool. The two party charges are funding components of the same commission event and must reconcile to one gross commission amount. The owner/project entitlement remains outside TAHAWY/SWENETR conversion restrictions as already documented.

## Auction transaction

- Total auction commission: **10%** of the eligible completed auction sale value.
- Buyer share: **5%**.
- Seller share: **5%**.
- Auction commission replaces the standard-sale commission for that transaction; do not stack 10% on top of 2.5%.
- Auction fee recognition/release is tied to successful transaction completion. Failed, cancelled, or unfulfilled auctions must not become payable commission.
- The auction-specific internal allocation and ledger mapping are not inferred from the standard-sale 50/20/20/10 split. They require an explicit owner-approved accounting mapping before any implementation can post auction proceeds to beneficiaries.
- No payout, transfer, or settlement is authorized by this document.

## Arithmetic and persistence requirements

- Store all amounts in integer minor currency units. Never use floating-point ledger arithmetic.
- Use deterministic rounding and a documented remainder rule. Buyer fee + seller fee must equal the total fee exactly.
- Snapshot, per transaction: gross eligible basis, currency, transaction type (standard/auction), rate, buyer rate/amount, seller rate/amount, total commission, internal-allocation rule version where applicable, rounding rule version, and immutable policy version.
- Use idempotency keys and uniqueness constraints so retries cannot charge either party twice.
- Reconcile the buyer and seller fee facts to the single commission event. Never create two independent commission pools from the same sale.
- Refunds, cancellations, partial fulfillment, disputes, chargebacks, and reversals require explicit compensating ledger entries; never edit historical financial facts in place.
- Keep all reserve and payout workflows fail-closed. This policy does not authorize real collection, disbursement, or live settlement.

## Migration and rollout gates

1. Add a new forward-only policy version; preserve historical 1% and 50/40/10 rows as historical facts.
2. Audit every application calculation, server handler, database trigger, UI label, report, and test that currently assumes 1%.
3. Add party-fee schema and guards without weakening accepted-order, fulfillment, idempotency, immutability, reserve, or terminal-state invariants.
4. Add unit, SQL, adaptation, and end-to-end contract tests for both sides, rounding boundaries, retries, cancellation, and auction-vs-standard exclusivity.
5. Run local test and migration suites, then exact-commit CI. Production D1 concurrency, legal review, payment collection, and settlement remain separate gates.
6. Enable only after owner review and an explicit release/settlement authorization.


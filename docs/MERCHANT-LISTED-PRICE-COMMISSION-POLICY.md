# Merchant-Listed Price and Separate Commission Policy

**Status:** Accepted product and financial rule. The owner-approved 2.5% rate supersedes the former 1% rate retroactively; the merchant-listed price remains separate from commission.

## Customer-facing price

- The storefront and merchant dashboard display the price entered by the merchant.
- SWENETR does not automatically add its commission to the displayed price or checkout total.
- Quantity changes the payable total by multiplying the merchant-listed unit price; it does not add a SWENETR fee.
- Fees charged by external marketplaces are disclosed and presented according to each marketplace's own applicable policy. SWENETR must not silently fold an external platform fee into the merchant-listed price.

## Commission accounting

- The SWENETR commission is calculated separately from the merchant-listed sale basis at the owner-approved rate of 2.5% (250 basis points) of eligible gross sale value, including historical eligible sales under the approved retroactive restatement policy.
- The approved allocation of the calculated commission is 50% SWENETR project, 20% registration/referral tree, 20% transaction referral, and 10% Association (جمعية التجار).
- All monetary calculations and ledger records use integer minor currency units. Do not use floating-point arithmetic for ledger values.
- The order stores an immutable commission basis. Allocation creation must match that basis, the order currency, and the accepted order; duplicate allocations are rejected.
- Allocation shares must conserve the commission amount exactly. Any rounding remainder is assigned deterministically using the documented largest-remainder rule in the accounting helper.
- Commission allocation is accounting logic; it does not change the price the customer sees or pays.

## Compatibility with historical records

Migration `0028_included_price_commission_basis.sql` introduced a separate commission-basis field to support the earlier pricing proposal and preserve historical order semantics. Its filename and historical records do not authorize applying a markup to new orders. The current order handler must continue using `calculateMerchantListedOrderPrice`, and current storefront/dashboard code must display the stored merchant-listed amount.

## Implementation guardrails

- Keep `src/lib/commerce/merchant-listed-price.ts` as the single price/commission-basis helper for new orders.
- Keep `src/lib/commerce/commission-allocation.ts` as the deterministic 2.5% gross-rate calculator. Keep gross-rate versioning separate from component-split versioning; the current component split is 50/20/20/10.
- Keep the relevant regression checks in `scripts/check-adaptation.mjs`, `tests/included-price-commission-contract.test.ts`, `tests/commission-basis-invariants.test.ts`, and `tests/commerce-security.test.ts`.
- Historical source allocations and order snapshots are immutable evidence and must not be overwritten or deleted. Apply the retroactive 2.5% policy through idempotent append-only restatement entries linked to each eligible source order/allocation.
- Restatement must separately identify additional buyer receivables, cash actually collected, beneficiary entitlements, held reserves, amounts already paid, Association eligibility, referral-tree versus transaction-referral attribution, and TAHAWY precision. Never count an uncollected retrospective receivable as cash received.
- Where legacy records do not contain sufficient evidence to assign the revised referral channels or beneficiaries, quarantine the affected delta for review rather than inventing attribution.
- Production restatement requires a verified backup, full dry-run reconciliation, duplicate/replay protection, exact-SHA CI success, and explicit operational authorization.


## Database rate provenance

- Migration `0133_versioned_commission_rate_rebuild.sql` introduces `commission_rate_rule_version` separately from the existing component-split `rule_version`.
- Historical allocation rows are preserved as `commission-rate-v1-100bp` source facts. New fulfillment writes explicitly persist `commission-rate-v2-250bp`.
- The active `commission-split-v2-50-20-20-10` allocation is rejected unless paired with the 250bp rate version. This prevents the current component split from silently using the former 1% rate.
- The legacy v1 rate identifier remains only to preserve and audit historical source facts and legacy fixtures. It is not the current policy and must not be used by new production writers.
- The migration must pass the full SQLite/D1 migration chain, `PRAGMA foreign_key_check`, local D1 smoke test, and exact-head CI before it is considered verified or release-ready.

## New-write policy enforcement

Migration 0133 now rejects new commission allocations unless they use `commission-split-v2-50-20-20-10`; the independent rate guard requires `commission-rate-v2-250bp` for that split. Historical 1% / 50-40-10 allocations remain preserved as source evidence and are not re-created as new allocations. Historical regression fixtures are kept on the pre-0133 schema; migration-level tests exercise the current schema and legacy-to-current upgrade boundary.
## Removal of legacy calculation helper

The production TypeScript helper for the old 50/40/10 split has been removed. Current commission code exposes the independent 2.5% gross-fee calculator and the approved 50/20/20/10 component splitter only. The historical v1 schema/rule identifiers remain solely to preserve immutable source records and support the explicit migration/reconciliation preview; they are not a supported new allocation path.

## Fulfillment and replay integrity — 2026-11-05

- Fulfillment must commit the order transition, unique commission allocation, four TAHAWY component accruals, reserve/reward/surplus facts, and one `commission_allocated` audit event in one atomic database batch.
- The final database guard must reject a missing or duplicate commission audit event, incomplete component accruals, or any mismatch in the minor-unit referral/Association pools. Failure must roll back the entire batch.
- Association TAHAWY child rows must either be absent while the parent component remains held, or conserve the exact parent amount through equal floor shares and the exact fractional remainder in `budget_surplus_tahawy_entries`. Partial distribution is not an accepted terminal state.
- A retry after the order is fulfilled is verification-only. It checks immutable allocation/rate/split facts, all four exact held component accruals and their idempotency identities, reserve/reward/surplus conservation, Association TAHAWY child distribution, audit uniqueness, and stockout-route evidence. It must not write or repair financial facts during replay.
- CI success does not authorize production deployment, settlement, payout, reserve release, or historical restatement. Live D1 concurrency remains a separate acceptance gate.


## Owner clarification — buyer pays the separate commission (2026-11-05)

This dated clarification supersedes the earlier Customer-facing price bullets that said SWENETR commission is not added to the checkout total or that the customer pays only the merchant-listed amount. Those statements describe the earlier payer proposal and are no longer the active ordinary-sale rule.

- The merchant-listed unit price and gross subtotal remain unchanged and must be displayed separately.
- The buyer bears the **entire 2.50% commission** as a separate, explicit checkout fee. The seller's commission contribution is zero.
- Buyer payable total = merchant gross subtotal + the separately calculated buyer commission. Do not hide the fee in the listed price or calculate it from seller profit.
- Calculate the fee once against the complete gross order basis using integer minor units and half-up rounding.
- Preserve `orders.total_minor = unit_price_minor * quantity` as the merchant gross subtotal. Store buyer commission and buyer payable total in separate immutable order snapshot fields; do not repurpose `total_minor`.
- The internal 50/20/20/10 allocation applies to the total commission and is independent of payer responsibility.
- The current `merchant-listed-price.ts` helper is only the gross/basis calculator; its existing `payable*` property names are legacy naming and do not mean that the buyer's final fee-inclusive payable total has been calculated. Use `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md` for the coordinated integration contract.
- No payment collection or payout is enabled. The approved historical 1.00% → 2.50% adjustment remains append-only and separately gated; do not rewrite old order or allocation facts.

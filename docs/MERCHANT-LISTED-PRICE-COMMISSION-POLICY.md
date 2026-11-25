## Owner decision superseding prior commission wording — 2026-11-24

For future qualifying ordinary sales, commission is **2.5% of gross sale value**, borne **1.25% by buyer and 1.25% by seller**, separately from the merchant-listed price. Allocation is **50% project / 10% Merchant Association / 20% horizontal merchant transaction referrals / 20% vertical registration referrals**; the vertical 20% consists of two 10% transaction-side paths. This decision supersedes earlier buyer-pays-all and 50/20/20/10 or 20%-total-referral-pool language for future policy.

Historical orders, immutable snapshots and legacy implementation records must not be rewritten. Existing source/schema behavior remains unverified against this decision. Do not activate or alter financial writers until the 58 operating corrections are complete and a separately approved implementation/reconciliation plan is in place. Automated tests remain paused by owner instruction. No collection, payout or production activation is authorized.

---

# Merchant-Listed Price and Separate Commission Policy

**Status:** Accepted product and financial rule. The owner-approved 2.5% rate replaces the former 1% rate for future qualifying transactions at launch. No qualifying sales/completed transactions have occurred, no commission has been collected, and no historical restatement is due. The merchant-listed price remains separate from commission.

## Customer-facing price

- The storefront and merchant dashboard display the price entered by the merchant.
- SWENETR does not automatically add its commission to the displayed price or checkout total.
- Quantity changes the payable total by multiplying the merchant-listed unit price; it does not add a SWENETR fee.
- Fees charged by external marketplaces are disclosed and presented according to each marketplace's own applicable policy. SWENETR must not silently fold an external platform fee into the merchant-listed price.

## Commission accounting

- At launch, the SWENETR commission is calculated separately from the merchant-listed sale basis at the owner-approved rate of 2.5% (250 basis points) of eligible gross sale value. Before explicit launch, no commission is calculated for collection, charged, accrued, reserved, or added as a price difference.
- The approved allocation of the calculated commission is 50% SWENETR project, 20% registration/referral tree, 20% transaction referral, and 10% Association (جمعية التجار). This rate-only update preserves the existing implementation and versioned snapshots; it does not resolve the separate referral-pool conflict documented in `docs/SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md` or authorize a change to component allocation.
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
- Preserve historical source allocations and order snapshots as immutable evidence; do not overwrite or delete them. Because no qualifying historical sales/completed transactions exist, no 1%→2.5% restatement, correction entry, buyer receivable, project receivable, reserve, or backdated entitlement is due or authorized.
- Do not create synthetic historical orders or financial adjustments to simulate retroactive application. The 2.5% rate applies to qualifying transactions only after explicit project launch.
- If a genuine pre-launch qualifying transaction is later discovered, stop and request owner review; do not infer that it should be repriced or restated.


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
- CI success does not authorize production deployment, settlement, payout, reserve release, commission collection, or price adjustment. Live D1 concurrency remains a separate acceptance gate.


## Owner clarification — buyer pays the separate commission (2026-11-05)

This dated clarification supersedes the earlier Customer-facing price bullets that said SWENETR commission is not added to the checkout total or that the customer pays only the merchant-listed amount. Those statements describe the earlier payer proposal and are no longer the active ordinary-sale rule.

- The merchant-listed unit price and gross subtotal remain unchanged and must be displayed separately.
- After explicit launch and activation of the approved checkout flow, the buyer bears the **entire 2.50% commission** as a separate, explicit checkout fee. The seller's commission contribution is zero. This payer rule is dormant before launch; it does not authorize a current charge.
- After launch, buyer payable total = merchant gross subtotal + the separately calculated buyer commission. Do not hide the fee in the listed price or calculate it from seller profit. Before launch, buyer payable total contains no SWENETR commission.
- Calculate the fee once against the complete gross order basis using integer minor units and half-up rounding.
- Preserve `orders.total_minor = unit_price_minor * quantity` as the merchant gross subtotal. Store buyer commission and buyer payable total in separate immutable order snapshot fields; do not repurpose `total_minor`.
- The internal 50/20/20/10 allocation applies to the total commission and is independent of payer responsibility.
- The current `merchant-listed-price.ts` helper is only the gross/basis calculator; its existing `payable*` property names are legacy naming and do not mean that the buyer's final fee-inclusive payable total has been calculated. Use `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md` for the coordinated integration contract.
- No payment collection or payout is enabled. The 1.00% → 2.50% change is a forward launch-policy replacement only; there are no completed sales to restate. Do not create an append-only restatement or rewrite historical order/allocation facts.

> **Controlling owner amendment — 2026-11-28, reconciled 2026-12-03:** The protected commission launch gate is default-OFF. Ordinary commercial order creation and merchant acceptance continue with immutable merchant unit price, quantity, merchandise gross, currency, precision and currency-definition version. While OFF, hide the commission preview, set `commission_snapshot_required=0`, and persist no commission, payer, split, destination or TAHAWY snapshot. Where the current schema guard requires it, `commission_basis_minor=0` is a storage sentinel only—not a commission basis, merchant gross, fee or entitlement. All other commission/payer/destination/TAHAWY snapshot fields remain absent. Fulfillment remains blocked while OFF. After explicit owner-authorized gate opening, the next authorized fulfillment attempt activates the **same accepted order in place** from its original immutable commercial snapshot, attaching the current 2.50% / 1.25% buyer + 1.25% seller and exact TAHAWY payer snapshots. Preserve order ID, idempotency key, merchandise gross, quantity, currency definition, customer/referral attribution and stock reservation; never create a replacement order or require the customer to reorder. Gate ON does not authorize collection, payout, settlement, funded posting, pending-vault promotion, deployment or public release. See [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md).

# Merchant-Listed Price and Separate Commission Policy

## Historical owner checkpoint — shared payer and gate-lifecycle transition (2026-11-24)

This dated checkpoint records the payer split decision, but its initial gate-lifecycle statements are subordinate to and superseded by the controlling 2026-11-28 amendment above and `COMMISSION-LAUNCH-GATE.md`. It must not be used to infer that OFF orders have a commission snapshot or can be fulfilled.

- Total ordinary-sale commission remains 2.50% of merchant gross sale value.
- Payer split for the current shared-payer policy: buyer bears 1.25%; seller bears 1.25%. The exact TAHAWY payer snapshot is authoritative when the gate is ON; legacy whole-minor fields are compatibility projections only.
- Merchant-listed gross price remains unchanged. Buyer payable snapshot = gross + buyer 1.25% share. Seller net snapshot = gross − seller 1.25% share. Save all amounts, currency, policy/rate/payer/split versions immutably.
- The launch gate is default-OFF and does not block ordinary order creation or merchant acceptance; while OFF, commission preview and all commission/payer/TAHAWY snapshots remain absent and fulfillment is blocked. After explicit gate opening, the same accepted order is activated in place from its immutable commercial snapshot before fulfillment; no replacement order is created.
- Once an authorized order is fulfilled under the open gate, the pending commission vault and V4 evidence-bound entitlement plans follow their separate staging and promotion controls. Gate opening or fulfillment does not itself authorize collection, payout, settlement, reserve release, or pending-vault promotion.
- Snapshot existence does not authorize fee display, collection, payout, or public launch. Buyer-facing disclosure/payment behavior remains subject to the separate launch and payment approvals.
- Historical v4 buyer-paid-full-fee snapshots remain immutable and are not rewritten.
- Owner-approved current destination allocation is 50% project / 10% Association / 20% horizontal merchant-only / 20% vertical, initially split 10% per transaction side. The two vertical sides may resolve absence only within the vertical pool; an absent horizontal route sends only the horizontal pool to Budget Surplus. Unverified evidence remains held. Migration 0280/V2 destination snapshots are historical compatibility facts; current V4 currency-minor and exact-TAHAWY pending plans are integrated into fulfillment under their own commit markers. They remain unfunded pending accounting: canonical funded posting, promotion, reserve release, settlement and payout are separate incomplete acceptance gates.

Detailed gate-closed lifecycle: COMMISSION-PENDING-VAULT-DESIGN-20261124.md.


**Status:** Accepted product and financial rule. The owner-approved 2.5% rate replaces the former 1% rate for future qualifying transactions at launch. No qualifying sales/completed transactions have occurred, no commission has been collected, and no historical restatement is due. The merchant-listed price remains separate from commission.

## Customer-facing price

- The storefront and merchant dashboard display the price entered by the merchant.
- SWENETR does not automatically add its commission to the displayed price or checkout total.
- Quantity changes the payable total by multiplying the merchant-listed unit price; it does not add a SWENETR fee.
- Fees charged by external marketplaces are disclosed and presented according to each marketplace's own applicable policy. SWENETR must not silently fold an external platform fee into the merchant-listed price.

## Commission accounting

- At launch, the SWENETR commission is calculated separately from the merchant-listed sale basis at the owner-approved rate of 2.5% (250 basis points) of eligible gross sale value. Before explicit launch, no commission is calculated for collection, charged, accrued, reserved, or added as a price difference.
- The owner-approved destination allocation of the calculated commission is 50% SWENETR project, 10% Association (جمعية التجار), 20% horizontal merchant-only transaction referral, and 20% vertical referral split 10% per transaction side. The field mapping may retain the legacy 50/20/20/10 component columns, but new orders require a distinct destination-policy version and V4 independent-mechanism settlement semantics. Historical V3 snapshots and transfer facts remain immutable.
- All monetary calculations and ledger records use integer minor currency units. Do not use floating-point arithmetic for ledger values.
- The order stores an immutable commission basis. Allocation creation must match that basis, the order currency, and the accepted order; duplicate allocations are rejected.
- Allocation shares must conserve the commission amount exactly. Any rounding remainder is assigned deterministically using the documented largest-remainder rule in the accounting helper.
- Commission allocation is accounting logic; it does not change the price the customer sees or pays.

## Compatibility with historical records

Migration `0028_included_price_commission_basis.sql` introduced a separate commission-basis field to support the earlier pricing proposal and preserve historical order semantics. Its filename and historical records do not authorize applying a markup to new orders. The current order handler must continue using `calculateMerchantListedOrderPrice`, and current storefront/dashboard code must display the stored merchant-listed amount.

## Implementation guardrails

- Keep `src/lib/commerce/merchant-listed-price.ts` as the single price/commission-basis helper for new orders.
- Keep `src/lib/commerce/commission-allocation.ts` as the deterministic 2.5% gross-rate calculator. Keep gross-rate versioning separate from destination-policy versioning. Existing component columns retain the numeric 50/20/20/10 mapping (project/tree/horizontal/Association), but new orders require a separate destination-policy version for the 50/10/20/20 owner semantics and V4 independent-pool settlement.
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


## Historical v4 payer rule — superseded for new orders (2026-11-05)

This dated clarification supersedes the earlier Customer-facing price bullets that said SWENETR commission is not added to the checkout total or that the customer pays only the merchant-listed amount. Those statements describe the earlier payer proposal and are no longer the active ordinary-sale rule.

- The merchant-listed unit price and gross subtotal remain unchanged and must be displayed separately.
- After explicit launch and activation of the approved checkout flow, the buyer bears the **entire 2.50% commission** as a separate, explicit checkout fee. The seller's commission contribution is zero. This payer rule is dormant before launch; it does not authorize a current charge.
- After launch, buyer payable total = merchant gross subtotal + the separately calculated buyer commission. Do not hide the fee in the listed price or calculate it from seller profit. Before launch, buyer payable total contains no SWENETR commission.
- Calculate the fee once against the complete gross order basis using integer minor units and half-up rounding.
- Preserve `orders.total_minor = unit_price_minor * quantity` as the merchant gross subtotal. Store buyer commission and buyer payable total in separate immutable order snapshot fields; do not repurpose `total_minor`.
- The internal 50/20/20/10 allocation applies to the total commission and is independent of payer responsibility.
- The current `merchant-listed-price.ts` helper is only the gross/basis calculator; its existing `payable*` property names are legacy naming and do not mean that the buyer's final fee-inclusive payable total has been calculated. Use `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md` for the coordinated integration contract.
- No payment collection or payout is enabled. The 1.00% → 2.50% change is a forward launch-policy replacement only; there are no completed sales to restate. Do not create an append-only restatement or rewrite historical order/allocation facts.

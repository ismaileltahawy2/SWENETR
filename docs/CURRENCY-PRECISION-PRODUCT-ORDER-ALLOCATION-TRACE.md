# Currency Precision Provenance — Product to Order to Allocation Trace

Date: 2026-11-08  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Code baseline reviewed: `21208c4c31692782823a43dab0b3eb17fadc9b55`  
Status: bounded static trace; no schema or runtime changes

## Executive finding

The current production write path has no persisted currency-definition release identity from product through order and commission allocation. The current product writer is EGP-only and converts major-unit input with a literal two-digit exponent. Order creation correctly snapshots the product's integer price and currency under a compare-and-swap condition, but it does not snapshot the precision authority. Fulfillment copies the order currency into the commission allocation, but likewise has no source precision/release tuple.

This is a concrete end-to-end provenance gap, not merely a missing field on the TAHAWY aggregation claim.

## Evidence by layer

### Product creation

File: `src/lib/api/commerce.functions.ts`, `createProduct` (reviewed branch baseline).

- Product currency is written as the literal `'EGP'`.
- `price_minor` is created with `majorToMinorUnits(data.price, 2)`.
- The product schema stores `price_minor` and `currency`, without `currency_minor_digits` or `currency_definition_release_id`.
- The current path is EGP-only; it must not be mistaken for a multi-currency registry implementation.

Implication: the current two-digit exponent is an application constant, not a versioned source-backed definition.

### Order creation

File: `src/lib/api/commerce.functions.ts`, order placement handler.

- It loads `price_minor`, `currency`, owner, stock, and canonical product identity from the database; the client does not supply the monetary basis.
- It computes the payable integer minor amount from the stored product price and quantity.
- Its stock compare-and-swap includes the loaded `price_minor` and `currency`, then inserts the order by selecting only if the stock update changed one row.
- The order snapshots `unit_price_minor`, `total_minor`, `commission_basis_minor`, and `currency`.
- Migration 0009 guards quantity × unit price and makes allocated attribution immutable. Migration 0050 checks only three-letter uppercase currency shape.

Implication: price/currency race protection and amount snapshotting exist, but the precision definition and release are not copied into the order. The current immutable snapshot is incomplete for reproducible currency interpretation.

### Fulfillment and commission allocation

File: `src/lib/api/commerce.functions.ts`, fulfillment branch of `updateOrderStatus`.

- Allocation is created from the fulfilled order and its `currency`, commission basis, and computed split values.
- Migration 0034 makes core allocation financial facts immutable; migration 0083 enforces exact safe-integer minor-unit amounts.
- No precision exponent or currency-definition release ID is included in the allocation insert or its immutable financial facts.
- Child reserve, Association, surplus, referral, and settlement rows consequently cannot inherit a source-time precision release from the allocation today.

Implication: allocation is the financial snapshot for the sale, but its currency context is not yet reproducible at the precision-definition level.

## Existing protections to preserve

- Order stock compare-and-swap and exact price/currency match.
- Order amount arithmetic and immutable allocated attribution.
- Commission allocation amount bounds and immutable financial facts.
- Existing commission split/rate versions remain distinct from currency-definition version.
- Existing reserve, Association, referral, settlement, and terminal-state guards.

No change in this audit weakens or replaces those protections.

## Minimum additive design direction

This is a design recommendation, not an implementation authorization:

1. Product must persist `currency_minor_digits` and `currency_definition_release_id` with the current price. For the current EGP-only path, values must come from an explicitly approved and activated registry entry; do not silently translate the literal `2` into a made-up release.
2. Order creation must copy the product's exact currency/digits/release tuple in the same guarded operation as price, quantity, total, and stock decrement. The compare-and-swap must include the tuple so a concurrent product precision-context change cannot create a mixed snapshot.
3. Commission allocation must copy the order tuple exactly in the fulfillment batch, and immutable facts must include the tuple.
4. Every financial descendant must inherit the allocation tuple exactly. No child writer may independently call `Intl` or select the current active release.
5. Historical products/orders/allocations without source-time evidence remain legacy-unverified. Do not backfill EGP/2 or a release ID from current code or runtime metadata.
6. New product/order/allocation writes requiring precision-dependent interpretation remain gated until the registry source artifact, release lifecycle, legal/source-use review, and explicit owner activation are complete.

## Remaining Stage 0 inventory work

This trace is intentionally limited to the principal product → order → allocation path. Before schema implementation, continue a repository-wide audit of:

- all monetary columns and derived projections, including FX snapshots/conversions, reserves/reclassifications, Budget Surplus, Association pool and TAHAWY rows, referral reward/path rows, component accruals, TAHAWY aggregation claims/reversals, and owner/merchant read models;
- every writer, update, retry/readback path, direct SQL fixture, trigger, and migration that touches those records;
- UI formatters, exports, dashboards, and aggregation keys;
- clean-install and populated-database migration behavior.

The existing `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` remains an IN PROGRESS inventory and contains prior checkpoint notes. This document adds a focused current-branch source-chain trace; it does not upgrade the older inventory to exhaustive/complete status.

## Verification and non-actions

Static inspection of the named source and migrations only. No tests were executed as part of this audit. The preceding exact head `21208c4c31692782823a43dab0b3eb17fadc9b55` had CircleCI `ci/circleci: verify` success; this document-only commit must be checked independently. No production schema, writer, endpoint, currency registry, seed, activation, historical backfill, financial record, payout, reserve release, deployment, merge, or money movement was changed.

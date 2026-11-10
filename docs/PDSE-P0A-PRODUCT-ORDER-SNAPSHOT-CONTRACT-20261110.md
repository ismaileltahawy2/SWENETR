# PDSE P0-A — Product-to-Order Precision Snapshot Contract

**Checkpoint:** 2026-11-10  
**Status:** source-backed contract and acceptance criteria; implementation not authorized  
**Upstream gate:** currency source/legal clearance and release-governance freeze  
**Canonical monetary identity:** `(currency, currency_minor_digits, currency_definition_release_id)`

## 1. Current source facts

Inspected `src/lib/api/commerce.functions.ts` at blob `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c` on the PDSE source branch.

- Product creation currently writes literal `EGP` and computes `price_minor` with `majorToMinorUnits(data.price, 2)`. The product row has no immutable currency-definition release identity or persisted minor-digit snapshot.
- `placeOrder` uses a `first-primary` database session and snapshots unit price, total, commission basis and currency into the order.
- The product read and order write are protected by a compare-and-swap over product identity, owner, stock, status, `price_minor`, `currency` and canonical product identity.
- That CAS does not currently include a precision digit or currency-definition release ID because those fields are not present in the product snapshot.
- Existing order idempotency replay compares the request against stored order facts, but the current order shape has no source-time precision/release tuple to compare.
- The existing order immutability protections can protect persisted commercial values; they cannot protect precision provenance that was never captured.
- Runtime `getCurrencyMinorDigits` uses the current environment's Intl metadata. It is a fail-closed runtime helper, not a historical source-time release registry.

This is a provenance gap, not evidence that current EGP-only orders are already mixing currencies. Do not infer or backfill historical EGP/2 as a verified release.

## 2. Required prospective product contract

After the canonical registry, source/legal review and owner release approval are complete:

1. A new product must resolve one approved release for the exact operational purpose before accepting a major-unit price.
2. The product persists the complete tuple: currency code, minor digits and immutable release ID.
3. The entered major-unit amount is converted using the product's pinned tuple, not a runtime Intl lookup.
4. A verified existing product remains pinned to its exact release when another release is superseded. Supersession alone does not re-pin or suspend it.
5. A prospective price/currency edit must resolve and validate the intended tuple explicitly. The edit affects new orders only; existing orders and descendants remain unchanged.
6. An unknown legacy product remains readable/auditable but is ineligible for a new precision-dependent order until the separately approved prospective revalidation path succeeds.
7. Product display and API DTOs expose the tuple or an explicit unknown state. They must not display a guessed decimal precision.

## 3. Required order snapshot and CAS contract

At order placement, resolve the product row and its pinned tuple from the authoritative first-primary session. The order must snapshot, atomically with the existing commercial facts:

- product ID and merchant ID;
- unit price in minor units, quantity, total and commission basis;
- currency code;
- currency minor digits;
- currency-definition release ID;
- any required release/purpose identity used to prove the release is valid for this transaction.

The order creation compare-and-swap must include the complete product tuple in its predicate, in addition to the existing owner/stock/status/price/currency/canonical-identity conditions. The order insert must copy that exact tuple from the same authoritative product read. A zero-row CAS must create no order, no created event, no route intent/snapshot and no stock decrement.

The release eligibility check must be consistent with the order's serialized commit point. A release suspended for the relevant scope must not produce a new order after the suspension's effective serialized point. The precise event/eligibility mechanism remains blocked on the open governance semantics; do not implement a best-effort check outside the authoritative write boundary.

## 4. Idempotency and immutable-history contract

- Same idempotency key + same normalized request + same immutable product/price/currency/precision/release snapshot returns the original order only after complete readback verification.
- Same key with a changed product tuple, release identity, price, quantity, customer or route payload is a conflict; never silently return an order created under different commercial or precision facts.
- Lost acknowledgement recovery must read back the complete tuple and associated creation evidence before reporting success.
- Order immutability guards must include currency code, minor digits and release ID alongside existing commercial snapshot fields.
- Product edits never update prior orders. Registry supersession, suspension or later correction never rewrites historical order snapshots.
- Downstream allocation, reserve, rewards, Association, Budget Surplus, FX, gold and TAHAWY records must inherit the source order/allocation tuple where applicable. No descendant may independently resolve a newer precision from current Intl.

## 5. Required acceptance tests

| Scenario | Required result |
|---|---|
| Create product under approved release R1 | Price conversion and persisted tuple both use R1 |
| Supersede R1 with R2 | Existing verified product remains pinned to R1 |
| Prospective edit to R2 | Only product's future-order tuple changes; historical orders unchanged |
| Legacy unknown product | Readable, but order placement fails closed |
| Product tuple changes between read and CAS | CAS fails; no stock decrement/order/event/route evidence |
| Release becomes suspended at order boundary | Serialization determines one unambiguous winner; no order after effective suspension |
| Same-key exact retry | Original order returned after full tuple/readback equality |
| Same-key changed release or digits | Conflict; no duplicate order or false success |
| Lost acknowledgement | Full persisted tuple and created evidence are re-read before success response |
| Historical order with unknown tuple | Excluded from precision-dependent calculations; no guessed backfill |
| Fulfillment and descendants | Exact source tuple propagates without runtime precision substitution |
| Migration over populated data | Historical rows remain explicitly unknown unless independently evidenced; no assumed EGP/2 |
| Runtime Intl differs from stored release | Stored release controls the historical order and its descendants |

## 6. Verification boundary and blockers

The source review is static. It does not establish hosted Cloudflare D1 first-primary concurrency, production migration behavior, or lost-ack behavior under multiple Worker instances.

Before this contract can be implemented, close:
- authoritative source-use/legal clearance and exact initial release approval;
- canonical release and purpose schema/event payload;
- suspension scope/effective-time and event ordering semantics;
- canonical persisted legacy-unknown state;
- full source-to-descendant DTO and read-model tuple mapping.

**Not authorized:** registry schema/migration, product/order writer changes, backfill, release import/activation, FX/gold/TAHAWY changes, UI/API changes, financial writes, merge or deployment.

This document adds no commission, entitlement, reserve, payout, or currency policy. It is a prospective precision-provenance contract only.

# SWENETR — Inventory Quantity Write Ownership Inventory

**Document ID:** SWN-ARCH-INV-016  
**Date:** 2026-11-14  
**Status:** Source-backed static inventory; repository-wide search remains bounded by inspected branch files and search coverage  
**Scope:** Quantity writes to `products.stock`, restock event creation, listing availability and stockout route evidence.

## 1. Canonical ownership rule

Inventory & Availability is the logical owner of stock quantity and restock history. The current schema has not completed that separation: `products.stock` physically lives on the Product Listing row. Until all writers and triggers are migrated under an approved protocol, the existing order/listing transaction boundaries remain authoritative.

Do not add a parallel stock table or route existing writes through a new service until a dual-write/reconciliation and rollback design is approved and tested.

## 2. Confirmed quantity mutation inventory

| Source | SQL / mechanism | Logical owner(s) | Atomicity / guard | Evidence |
|---|---|---|---|---|
| Merchant listing creation | `INSERT INTO products (...,stock,...)` | Product Listing + Inventory initialization | Merchant session/role check; schema stock bound; separate identity admission precedes listing insert | `src/lib/api/commerce.functions.ts:createProduct`; `migrations/0002_commerce_core.sql` |
| Order placement | Conditional `UPDATE products SET stock=stock-?` | Order Management + Inventory | Same D1 batch as order row, creation event and optional route intent/snapshot; predicate rechecks active/non-deleted listing, stock, owner, price, currency, precision and canonical identity; sentinel and primary readback/replay | `commerce.functions.ts:placeOrder`; `tests/order-placement-stock-claim.test.ts`; `tests/order-placement-idempotency.test.ts` |
| Order cancellation | `UPDATE products SET stock=stock+(SELECT quantity FROM orders ... status='cancelled')` | Order Management + Inventory | Same guarded batch as pending/accepted → cancelled and actor event; `changes()=1` prevents restore unless order transition committed; cancellation readback validates exactly one event and original stock restoration | `commerce.functions.ts:updateOrderStatus`; `tests/commerce-security.test.ts`; `tests/product-inventory-restock-events.test.ts` |
| Explicit merchant replenishment | Insert into `product_inventory_restock_events`; AFTER INSERT trigger updates `products.stock` | Inventory & Availability | Merchant ownership, active/non-deleted listing, exact previous stock, resulting stock ≤1,000,000, merchant+canonical-identity epoch, unique idempotency key; event immutable/append-only | `restock-event-sql.ts`; `migrations/0172_product_inventory_restock_events.sql`; `tests/product-inventory-restock-events.test.ts` |

### 2.1 Quantity writes distinguished from listing availability writes

- `deleteMerchantProduct` updates `status='paused'` and `deleted_at`; it does not change quantity.
- Stockout route triggers may hide/pause a source listing after route-hop evidence reaches the configured terminal route condition; this is listing availability, not a stock decrement or replenishment.
- Product price, currency, canonical identity and other listing edits must not be classified as quantity writers unless they update `stock`.

The inspected `commerce.functions.ts` has two direct `UPDATE products SET stock` statements: order decrement and cancellation restore. Restock quantity is applied by the migration trigger, not by an application `UPDATE products` statement. This is an inspected-file finding, not a proof that every repository SQL string, maintenance script or future deployment operation has been searched exhaustively.

## 3. Restock event and epoch contract

Migration 0172 creates `product_inventory_restock_events` with:
- exact product, merchant, actor and canonical identity;
- previous quantity, increment, resulting quantity and bounded safe stock range;
- `inventory_replenished` versus `restock_epoch_started` event kind;
- merchant + canonical identity scoped epoch and unique idempotency key;
- BEFORE INSERT validation against current product stock, ownership, active status and expected next epoch;
- AFTER INSERT quantity application;
- UPDATE and DELETE rejection.

The shared SQL in `src/lib/commerce/restock-event-sql.ts` derives previous stock and epoch from the selected product row and caps resulting stock at 1,000,000. The API reads by idempotency key before insert and performs exact event readback after insert; on an ambiguous write error it queries the primary session before returning a retry-safe result.

A zero-to-positive replenishment starts the next epoch. Additional positive-stock replenishment preserves the current epoch. Epochs are scoped across duplicate merchant listings of the same canonical identity, not per listing row.

Migration 0173 snapshots the source restock epoch on new route hops and legacy routes. Historical NULL epochs remain unknown and are not reconstructed. The legacy-to-normalized hop compatibility trigger requires exact epoch equality.

Migration 0174 ties horizontal entitlement evidence to beneficiary merchant + exact canonical identity + restock epoch, and caps entitlements at three per epoch. A route attempt or notification alone does not count as an entitlement; the entitlement is tied to committed reward, route, snapshot and fulfillment evidence.

## 4. Cancellation is not replenishment

Cancellation restoration deliberately bypasses `product_inventory_restock_events`. It restores the quantity reserved by that order only when the order makes its one allowed transition to cancelled. It does not create a merchant restock event and must not advance the restock epoch.

This separation is important: a cancellation is reversal of an order reservation, not evidence that a merchant physically replenished stock. Treating it as restock would incorrectly reset stockout-route and horizontal-entitlement eligibility windows.

## 5. Tests mapped to invariants

| Test file | Evidence covered by source inspection |
|---|---|
| `tests/order-placement-stock-claim.test.ts` | Insufficient stock, rollback after order insertion failure, failed creation event, stale price/owner/currency/canonical identity snapshot, idempotency-key race |
| `tests/order-stock-concurrency.test.ts` | Conditional last-unit claim; second claim cannot decrement below zero; inactive listing cannot be claimed |
| `tests/order-placement-idempotency.test.ts` | Exact replay identity, complete creation/route evidence, lost acknowledgement readback, unavailable readback fail-closed |
| `tests/commerce-security.test.ts` | Server-side accepted/fulfilled/cancelled transitions and guarded stock restoration source contract |
| `tests/product-inventory-restock-events.test.ts` | Epoch start/continuation, duplicate listing shared epoch, forged previous stock/epoch rejected, event immutability/idempotency, order/cancellation does not advance epoch, order/restock batch rollback |

These test files were inspected as source evidence only. No local Bun execution is claimed in this update. A filename or source assertion is not proof that a live D1 deployment has applied the matching migration.

## 6. Remaining evidence gaps

1. Search every tracked TypeScript, SQL, migration, seed, script and operational file in this exact branch for all writes to `products.stock`, including dynamically assembled SQL and trigger bodies. The current API-file inventory is not a whole-repository proof.
2. Enumerate every trigger that changes `products.stock` or listing availability across the full migration chain, including historical trigger replacement/drop order.
3. Inspect the complete order-cancellation implementation and all readback helpers against the latest migrations; map exact assertions for cancellation races and ambiguous acknowledgement.
4. Trace stockout route status triggers that pause/hide listings and confirm they never alter stock quantity.
5. Establish production D1 applied-migration state and a staging-only migration rehearsal before any schema change.
6. Add a single checked-in inventory write registry or source-level contract test only after all writers are discovered; do not encode an incomplete inventory as an exhaustive invariant.

## 7. Non-authorization

This inventory changes no stock limit, order rule, route eligibility, restock epoch, horizontal entitlement, commission or financial policy. It authorizes no stock table, writer refactor, migration, backfill, production database operation, deployment or public release.


## 8. Route-triggered listing availability writes — verified distinction

A targeted migration review found two route-triggered writes to `products` that change availability but not quantity:

- `migrations/0115_stockout_final_route_hides_origin_product.sql`: after the third attempt reaches `listing_hidden`, it pauses and soft-deletes the original listing only when it is still active, undeleted and stock is zero.
- `migrations/0146_stockout_route_chains_and_order_snapshots.sql`: the normalized/legacy compatibility path applies the equivalent pause/soft-delete effect after the final attempt when the expected legacy-hop link is absent/present according to its guard. It also preserves the root product/merchant binding.

These are availability state transitions, not inventory quantity writes. They must be owned/coordinated with Route & Fulfillment and Product Listing, while the quantity remains unchanged. Migration 0172 is the only quantity-applying trigger identified in this targeted migration set: `trg_product_inventory_restock_event_apply` sets stock to the event's exact resulting quantity after the event validation trigger has accepted it.

This targeted review covered the stock/product/route-named migration subset and selected order migrations, not all 213 files. Historical trigger drop/recreate ordering still requires a complete migration-chain review.


## 7. Cross-check against the canonical identity and database guard chain — 2026-11-14

The source reinspection confirms the quantity-writer inventory in `src/lib/api/commerce.functions.ts`:

1. Listing admission inserts the initial stock value into `products`. Canonical identity admission occurs before the listing insert, so the two writes are not one atomic operation.
2. Order placement performs a conditional stock decrement and, in the same D1 batch, inserts the order snapshot, creation event and optional route intent/snapshot. The decrement predicate rechecks listing status, deletion, stock, merchant ownership, price, currency, precision and canonical identity.
3. Cancellation restores the order quantity only after the guarded order transition to `cancelled`; `changes()=1` gates the restore and the batch/readback checks the expected event and state.
4. Merchant replenishment inserts an event using `INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL`. Migration 0172 validates merchant/actor ownership, active listing, exact previous stock, matching canonical identity, resulting quantity, idempotency and next epoch. Its AFTER INSERT trigger applies the resulting stock. Event update/delete are rejected.

Migration 0056 independently constrains stock values on product insert/update to SQLite integers between zero and JavaScript's maximum safe integer. It is a range/type guard, not a universal ownership guard: the actual write ownership and business invariants still depend on the specific command and event triggers.

Migration 0173 requires every newly inserted normalized or legacy stockout route to carry the current persisted source restock epoch. It explicitly leaves historical rows NULL because their prior epoch is unknown; no reconstruction from current stock is permitted. Migration 0202 independently requires at least three fulfilled orders for both source and receiving merchants for the exact canonical identity. Migration 0180 requires an active, non-deleted, in-stock exact matching product for Association reward insertion.

### Architectural boundary reinforced
Inventory quantity remains physically stored on `products.stock`, while Inventory & Availability logically owns quantity semantics. Product Listing owns listing identity/merchant offer attributes; Order Management owns reservation/decrement and cancellation restoration; Inventory owns explicit replenishment event/epoch; Route & Fulfillment consumes immutable route/epoch evidence. This is a logical ownership split over the existing modular monolith, not a claim that separate runtime services or tables already exist.

### Remaining caveats
- A repository-wide exhaustive search of every SQL statement, migration, script and maintenance operation that could write `products.stock` is not complete.
- The local test files were inspected but not executed in this session.
- The database migration state applied to production D1 is unknown.

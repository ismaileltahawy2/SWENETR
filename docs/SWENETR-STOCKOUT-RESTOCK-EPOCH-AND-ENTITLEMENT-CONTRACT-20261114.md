# SWENETR — Stockout Restock-Epoch and Horizontal-Entitlement Contract

**Document ID:** SWN-ARCH-INV-017  
**Date:** 2026-11-14  
**Status:** Source-backed migration and query trace; no runtime or policy change  
**Scope:** Durable replenishment epochs, stockout route snapshots, horizontal entitlement admission, and exact fulfilled-sale evidence.

## 1. Architectural contract

A restock epoch is a durable, merchant-scoped lifecycle boundary for one exact canonical product identity. It is not a per-listing counter and is not advanced by order cancellation, route attempts, notifications, or a positive-stock quantity increase. A new epoch begins only when a qualifying replenishment event transitions the merchant/product identity from zero stock to positive stock.

The epoch is evidence used by route and horizontal-entitlement controls. It is not itself a commission entitlement or a payment instruction.

## 2. Source-of-truth chain

| Stage | Authoritative record or mechanism | Guard / effect | Source |
|---|---|---|---|
| Replenishment admission | `product_inventory_restock_events` | Exact product, merchant, actor, canonical identity, previous stock, resulting stock, event kind, epoch and unique idempotency key; merchant-owned active listing required | `migrations/0172_product_inventory_restock_events.sql` |
| Quantity application | `trg_product_inventory_restock_event_apply` | AFTER INSERT applies event's resulting stock to the exact merchant-owned listing only when stock still equals previous stock | Migration 0172 |
| Event immutability | `trg_product_inventory_restock_event_immutable`, `trg_product_inventory_restock_event_no_delete` | UPDATE and DELETE rejected | Migration 0172 |
| Route epoch snapshot | `source_restock_epoch` on normalized hop and legacy route | New rows must equal the latest durable epoch for source merchant + canonical identity; historical NULL remains unknown | `migrations/0173_stockout_route_restock_epoch_snapshot.sql` |
| Legacy compatibility | `stockout_route_legacy_hop_links` validation | Route and normalized hop must match source/receiver product and merchant, canonical identity, manufacturing year, and exact non-null epoch | Migration 0173 |
| Entitlement evidence | `stockout_horizontal_entitlements` | One append-only evidence row per committed transaction-referral reward, tied to allocation, order, beneficiary, exact product identity, epoch, route, chain, hop, order snapshot and fulfillment evidence | `migrations/0174_stockout_horizontal_entitlement_epoch_cap.sql` |
| Entitlement admission | BEFORE/AFTER triggers on `transaction_referral_rewards` | Horizontal reward requires exactly one matching route/fulfillment evidence path; cap is three per beneficiary merchant + canonical identity + epoch; accepted reward inserts its immutable entitlement evidence | Migration 0174 |

## 3. Epoch derivation

The event validator computes the next epoch as follows:

- If `previous_stock = 0`, the event kind must be `restock_epoch_started` and the epoch is `MAX(previous epochs for merchant + canonical identity) + 1`.
- If `previous_stock > 0`, the event kind must be `inventory_replenished` and the epoch remains the current maximum.
- The event must agree with the listing's current stock, owner, actor, canonical identity, active state and non-deleted state.
- The event's resulting quantity is exact: previous stock plus quantity added, bounded to the schema's one-million-unit ceiling.

The application SQL in `src/lib/commerce/restock-event-sql.ts` derives the same epoch and quantities from the selected product row. The database trigger remains the final integrity guard; application-side derivation is not a substitute for it.

## 4. Horizontal entitlement cap and proof

Migration 0174 enforces a maximum of three entitlement records for a beneficiary merchant, exact canonical identity and restock epoch. The count is not per route attempt, notification, listing row or order. The reward record is the event that causes the entitlement evidence row to be inserted.

The admission chain requires matching:
- transaction-referral reward identity, allocation and order;
- beneficiary merchant as the hop's source merchant;
- exact source product, canonical product identity and source restock epoch;
- route-to-hop compatibility link;
- order snapshot, snapshot hop and fulfillment evidence;
- verified identity and the legacy route's stockout/eligibility state.

The reward trigger also checks that the qualifying route evidence count is exactly one. The entitlement table rejects updates and deletes and prevents replacement of an existing entitlement identity/reward identity.

## 5. Fulfilled-sale eligibility is enforced at two layers

Migration `0202_stockout_route_hop_requires_three_fulfilled_sales.sql` adds a database trigger requiring at least three fulfilled orders for **both** the source merchant and the receiving merchant, scoped to the exact canonical product identity, before a new route hop can be inserted.

This is a distinct guard from the historical eligibility fields on the legacy route row. It is not sufficient to rely on an application-provided counter or a listing-level count. The source SQL uses `orders.merchant_id`, `orders.canonical_product_id`, and `orders.status='fulfilled'`.

The count is across all listings owned by each merchant for that canonical identity. It is not limited to the source listing ID.

## 6. Association is a separate eligibility family

Migration `0180_association_requires_in_stock_matching_product.sql` independently requires the matched product to be:
- owned by the reward merchant;
- active and not soft-deleted;
- currently in stock (`stock > 0`).

This applies to both `association_pool_rewards` and `association_reward_tahawy`. Historical fulfilled sales alone do not qualify an out-of-stock listing for a new Association share. This guard is not a stockout horizontal-referral entitlement and must remain separately modeled.

## 7. Read model and authorization boundary

`src/lib/commerce/stockout-route-queries.ts` is a route-option read model and revalidation query. It explicitly does not create routes, reserve inventory, place orders or mutate route/financial state. A public route option is not an authorization token: submitted route IDs are revalidated against route, hop, chain, root, identity verification and receiving-listing availability.

The route read path is therefore a projection/revalidation boundary. Route creation and financial reward admission remain separate command/database boundaries.

## 8. Architecture implications and unresolved evidence

1. Inventory owns replenishment history and epoch; Route & Fulfillment owns route-chain evidence; Attribution & Commission owns reward eligibility/allocation; Financial Ledger owns reserve and settlement. The entitlement evidence is a cross-context integrity record, not a reason to merge these owners.
2. Product Listing remains the physical location of `products.stock` in the current schema. This is a legacy persistence arrangement, not approval for Product & Catalog to own stock semantics.
3. Historical route rows with NULL `source_restock_epoch` are explicitly unknown. Do not backfill epochs from current stock, route status, or notification timestamps.
4. The migration review here is targeted to 0172–0174, 0180 and 0202 plus the named source modules. It is not an exhaustive review of all 213 migrations or every trigger that affects listing availability.
5. Production D1 applied-migration state is not established by repository source. No production/staging migration rehearsal is claimed.
6. The current code and schema use both normalized route chains/hops and legacy route compatibility records. A future consolidation requires a separately reviewed compatibility, historical-data and rollback plan.

## 9. Non-authorization

This document changes no commission percentage, referral split, three-entitlement limit, fulfilled-sale threshold, Association eligibility, stock quantity, restock behavior, financial ledger, migration, application code, database or deployment. It authorizes no payout, backfill, schema change, service extraction, merge or public release.

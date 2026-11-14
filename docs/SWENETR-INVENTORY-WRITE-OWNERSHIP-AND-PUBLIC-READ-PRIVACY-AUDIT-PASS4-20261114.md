# SWENETR Inventory Write Ownership and Public Read-Model Privacy Audit — Pass 4
Date: 2026-11-14
Branch: `docs/core-architecture-boundary-map-20261114`
Inspected source baseline: `07bf0e7a29604ea9aede53ea818e654c3f648894`

## 1. Scope and evidence limits

This pass combines (a) a focused scan of every stock-related write expression in the current `src/lib/api/commerce.functions.ts` composition root, the dedicated restock SQL and its migration trigger, and (b) source-level review of the four unauthenticated public GET read models. It is not a claim that every writer in every source file, migration trigger or operational script has been exhaustively discovered. GitHub code-search results were not used as canonical branch-head evidence; the checked-out branch file and exact imports were used.

No tests, build, D1 migration application or hosted database inspection was performed.

## 2. Inventory write ownership — all stock expressions found in the inspected API module

| Operation | Source path | Physical write | Logical owner / coordinator | Guard and durable evidence |
|---|---|---|---|---|
| Create merchant listing | `commerce.functions.ts`, `createProduct` | Initial `products.stock` value in the listing INSERT | Product & Catalog creates listing; Inventory owns stock semantics | Merchant identity is server-derived; the initial stock is a product-row field. Canonical identity insert and product insert are separate statements, so orphan/reusable identity lifecycle remains a separate open decision. |
| Place order | `commerce.functions.ts`, `placeOrder` | Conditional `UPDATE products SET stock=stock-?` | Order Management coordinates Inventory reservation | First-primary session; exact listing owner/price/currency/precision/canonical snapshot and sufficient stock predicates; same D1 batch as order, created event and optional route snapshots; exact readback/idempotency. |
| Cancel order | `commerce.functions.ts`, `updateOrderStatus` | Conditional restoration from the cancelled order quantity | Order Management coordinates Inventory compensation | Same batch first changes eligible order state, then restores stock only when `changes()=1`, then writes the exact actor-owned cancellation event; allocated orders are blocked by migration 0012; readback requires exactly one matching cancellation event. |
| Merchant restock | `restock-event-sql.ts` | INSERT into `product_inventory_restock_events`; no direct API stock UPDATE | Inventory & Availability | Before-insert trigger verifies merchant/actor/product/current stock/canonical identity/restock epoch; after-insert trigger applies `products.stock=NEW.resulting_stock`; append-only update/delete guards. Stable idempotency key and event readback. |

### Exact inventory conclusions

1. In the inspected API module, the stock-bearing write sites are listing creation, order decrement and cancellation restoration. Merchant replenishment is a separate event insert whose database trigger updates stock. No other direct stock assignment was found by scanning the complete module for stock assignments and product inserts.
2. This is a scoped source finding, not a global proof that no other repository writer, SQL migration, test fixture, admin path or operational script can affect stock.
3. `products.stock` remains physically co-located with the listing row even though Inventory & Availability is its logical owner. Listing creation and Order Management reservation/compensation are deliberate cross-context coordinators.
4. Cancellation restoration is deliberately not a restock event and must not advance a restock epoch. Migration 0172 explicitly excludes cancellation restores from durable merchant restock history.
5. Route creation's third-hop trigger changes the root listing's status/deletion state; it does not change stock. The listing pause/hide side effect is a separate Product & Catalog fact coordinated by Route & Fulfillment.
6. A future Inventory write API must preserve the current atomic order reservation and cancellation compensation semantics. Replacing either with an independent stock service call would introduce a split-transaction race unless an equivalent reservation/commit protocol is proven.

### Relevant checked-in database enforcement

- `0172_product_inventory_restock_events.sql`: durable restock event schema; exact current-stock/merchant/actor/epoch validation; after-insert stock update; immutable and no-delete guards.
- `0173_stockout_route_restock_epoch_snapshot.sql`: route evidence captures the durable source restock epoch.
- `0174_stockout_horizontal_entitlement_epoch_cap.sql` and follow-on guards: entitlement scope/cap is bound to the restock epoch.
- `0117_stockout_route_notification_status_guard.sql`: route cannot become `restock_notified` until both route-linked merchant notifications exist.
- `0202_stockout_route_hop_requires_three_fulfilled_sales.sql`: both ends of each route hop require three fulfilled sales of the exact canonical product.
- `0178_horizontal_entitlement_required_for_settlement_commit.sql`: committed transaction-referral rewards require exact route, fulfillment, restock-epoch and horizontal-entitlement evidence.

## 3. Public read models — exact handler and projection contracts

All four public handlers are unauthenticated GET server functions that pass `requireDb()` directly to read-only query modules. The query modules type their database dependency as `Pick<D1Database,"prepare">`, limiting their declared capability to prepared reads. This type restriction is useful but is not a runtime database permission boundary.

### 3.1 Public catalog — `listProducts`

Query module: `src/lib/commerce/catalog-queries.ts`

Returned shape: `{ products: PublicCatalogOffer[] }`, where each offer contains:
- `id`, `title`, `description`, `category`;
- `price_minor`, `currency`, `currency_minor_digits`;
- exact `stock`, `status`, `created_at`.

Query filters to active, non-deleted products, orders by owner-null then newest, and limits to 60. It does not return owner ID, merchant email/phone, customer data, canonical identity ID or verification internals. It does expose exact available stock and listing ID. Exact stock exposure is a product/business policy decision to retain or replace with a coarser availability band; this audit does not change it.

### 3.2 Public merchant directory — `listPublicMerchants`

Query module: `src/lib/commerce/public-merchant-queries.ts`

Returned shape: `{ merchants: {full_name, product_count}[] }`. It selects merchant-role users with at least one active non-deleted product, groups by account identity, orders by active count/name and limits to 100. It exposes the merchant's full display name and public active listing count; it does not expose account ID, email, phone, address, private dashboard metrics or transaction details. Whether `full_name` should be a separately configured public display name is an unresolved profile/privacy policy decision.

### 3.3 Public aggregate counters — `getPublicStats`

Query module: `src/lib/commerce/public-stats-queries.ts`

Returned shape: `{registrations,products,orders,completed}`, all numeric aggregate counters. Product count includes active non-deleted products; order count includes all orders; completed counts fulfilled orders. It returns no entity rows or identifiers. Registration and order counters are global totals; this is aggregate disclosure rather than row-level disclosure. Whether all-time totals should be public is a product policy choice.

### 3.4 Public stockout route options — `listPublicStockoutRouteOptions`

Query module: `src/lib/commerce/stockout-route-queries.ts`

Returned shape: `{routes: {route_id,receiving_product_id,original_product_title,original_merchant_name,attempt_no}[]}`. The read model returns only route IDs, receiving product IDs, original listing title, original merchant display name and attempt number. It does not return emails, phone numbers, addresses, buyer identity, order IDs, commission, financial ledger or private route notes.

The query joins the legacy route row to the normalized chain/hop/legacy-link, validates contiguous parent sequence (1–3), chain root identity, verified canonical identity, original/receiving listing ownership and matching identity, active receiving listing and positive receiver stock. It includes only `restock_notified` or `listing_hidden` route states and limits to 300.

**Security boundary:** a public route option is discovery data, not an authorization token. `placeOrder` calls `findValidStockoutRouteIntent` again and validates the submitted route against the authoritative route chain and receiving product/merchant. Public IDs therefore do not replace server-side ownership, stock or identity validation.

## 4. AI read projections are a separate allow-list

`src/lib/ai/commerce-read-projections.ts` defines explicit projections for public catalog, public merchant, public stats, merchant order, merchant inventory, customer order and customer timeline reads. In particular:
- AI catalog projection maps only the public catalog fields and renames stock to `availableStock`.
- AI merchant directory projection maps display name and active product count, not account IDs or contacts.
- AI public stats projection preserves aggregate-only counters.
- AI merchant order projection excludes customer identity/contact/delivery fields.
- AI customer order projection returns only customer-owned order facts and selected merchant display name.
- AI timeline projection emits only customer-visible lifecycle event type/time, not internal notes.

These projection functions do not make the underlying GET endpoints private; each caller still requires its own authorization and resource-ownership proof. The four public GET handlers intentionally remain public.

## 5. Architecture recommendations and decisions still open

1. Keep Inventory as the logical owner of stock and restock epochs, while allowing Order Management to coordinate atomic reservation and cancellation compensation. Do not split those writes into independent network calls.
2. Preserve merchant restock as an append-only event with trigger-applied stock update. Cancellation restores stock without creating a restock epoch.
3. Keep public query modules read-only and DTO-allow-listed. Never return raw `users`, `orders` or `products` rows from public handlers.
4. Decide explicitly whether exact stock, full merchant name and all-time registration/order totals are intended public data. These are product/privacy policy decisions, not inferred implementation defects.
5. Keep public stockout discovery separate from order authorization; always revalidate route ID at order placement.
6. Complete a global writer/trigger search across all source files and migrations before claiming exhaustive stock ownership. Reconcile clean migration application and trigger behavior in SQLite/D1 tests before any Inventory extraction.
7. Keep `getPublicStats` as a possible first transport extraction candidate only after complete caller/re-export closure, DTO contract tests and exact TanStack Start build/transport proof. Public/read-only does not by itself prove safe extraction.

## 6. Status and non-authorization

Static source inspection only. No tests or build were run. No production D1 state was inspected. No runtime code, schema, migration, stock policy, public-data policy, ledger, deployment, merge or public release was changed or authorized.

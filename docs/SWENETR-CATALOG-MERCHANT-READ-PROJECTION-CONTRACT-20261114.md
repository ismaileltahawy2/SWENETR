# Public Catalog and Merchant Dashboard Projection Contract

Date: 2026-11-14
Classification: static read-model audit; documentation only.

## Public projections

### Catalog
`listPublicCatalogOffers` returns at most 60 active, non-deleted product offers. Its DTO is limited to product display/commerce fields: product ID, title, description, category, price in minor units, currency/precision, stock, status and creation time. It does not return owner account IDs, customer records, order rows, referral identifiers or financial ledger records. It is read-only and cannot reserve inventory or place orders.

### Merchant directory
`listPublicMerchantSummaries` returns only merchant display name and count of active, non-deleted listings, bounded to 100 merchants. It does not expose account identifiers or contact details.

### Public platform counters
`getPublicPlatformStats` returns four aggregate counters: registrations, active products, all orders and fulfilled orders. The registrations SQL counts all rows in `users`, whose schema includes customer, merchant and supplier roles. Therefore the field means total registered accounts, not customer registrations. UI copy should not relabel it as customer count.

## Merchant projections

### Inventory
`listMerchantInventory` is an explicit minimal DTO, scoped in SQL to the supplied merchant ID and bounded to 50 products. It omits orders, customer data, verification internals and dashboard aggregates.

### Dashboard
`getMerchantDashboardReadModel` scopes every query by merchant ID. Product rows are bounded to 50; order rows are bounded to 50; order timeline is bounded to 20 and allowlists created/accepted/fulfilled/cancelled events without notes. Dashboard orders currently use `SELECT orders.*` plus product title. The returned operational DTO includes customer name, phone and delivery address, which are needed for merchant fulfillment, but the wildcard also couples the response to every present/future orders column. The type's index signature accepts additional fields. This is a data-minimization and schema-evolution concern, not evidence that another user's order is returned: the SQL is merchant-scoped and joins the merchant's own product.

Recommended architecture hardening: replace wildcard selection with an explicit, reviewed merchant operational DTO. Include only fields needed to fulfill and reconcile the merchant's own orders; keep idempotency keys, internal attribution and unrelated financial metadata out unless a named screen/use case requires them. Preserve the merchant ownership predicate and avoid weakening first-primary authentication at the API boundary.

### Currency grouping
Merchant dashboard sales aggregation groups by currency code and minor digits. It does not include immutable currency-definition release ID. If multiple releases with the same code/precision are introduced, aggregation could combine them. This is the same lineage gap recorded in the financial read-model and currency-definition audits; no current collision is asserted.

## Boundary rules

- Public catalog/directory/counters are display-only projections, never authority for order placement or stock mutation.
- Merchant inventory/dashboard are account-scoped; customer operational contact details are visible only within the owning merchant's order context.
- Customer and merchant timelines expose a narrow lifecycle event allowlist, not internal guard/commission/referral notes.
- Keep all financial aggregates grouped by complete immutable currency context when release identity becomes persistently available.
- Prefer explicit DTO field allowlists over `SELECT *` at server-to-client boundaries.

## Verification boundary

Inspected `catalog-queries.ts`, `merchant-inventory-queries.ts`, `merchant-dashboard-queries.ts`, `public-merchant-queries.ts`, `public-stats-queries.ts`, migrations 0002, 0070 and 0184, and the merchant dashboard API authentication boundary.
Static inspection only. No tests run; no runtime/schema/migration/ledger changes; production D1 applied state unknown.

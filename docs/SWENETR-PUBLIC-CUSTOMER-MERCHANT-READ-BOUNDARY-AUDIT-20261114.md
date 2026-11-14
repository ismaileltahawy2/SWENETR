# Core Public, Customer and Merchant Read-Path Boundary Audit

Date: 2026-11-14
Classification: static source audit; no operational changes.

## 1. Public projections

### Platform counters
`getPublicStats` and the AI read adapter's `platform.public.stats.read` both call `getPublicPlatformStats`. The query returns only four aggregate counters: registrations, active/nondeleted products, all orders and fulfilled orders. The AI projection is an explicit four-field allow-list. No order/customer/product rows or money totals are exposed.

Boundary note: registrations counts all rows in `users`, not only customer accounts. This is a platform population counter, not a financial metric.

### Merchant directory
`listPublicMerchants` returns only public merchant summaries. SQL groups by merchant identity internally but returns full name and count of active, nondeleted listings; it does not select IDs or contact data. The AI adapter projects only display name and active product count.

## 2. Customer-owned reads

- `getMyCustomerOrders` uses first-primary session, resolves current actor and requires role `customer`; otherwise returns an empty order list.
- `listCustomerOrders` repeats ownership in SQL via `orders.customer_user_id = ?`, and returns at most 100 rows.
- `getMyCustomerOrderTimeline` repeats authentication/role checks; timeline SQL joins order ownership and filters events to created/accepted/fulfilled/cancelled only. Internal guard/commission/referral event types and free-text notes are excluded.
- AI read adapter separately requires customer role and resource scope; it returns explicit allow-list projections.

The customer order DTO contains unit/total minor amounts, currency and nullable minor digits, but no currency-definition release ID. Therefore historical display may be formatted with an incomplete currency context unless the caller treats missing provenance as unknown; do not infer the release from the current currency registry.

## 3. Merchant-owned reads

- `getMerchantDashboard` uses first-primary session and requires role `merchant`; it returns merchant-scoped dashboard data.
- Dashboard product/order/stats queries bind the authenticated merchant ID. The order dashboard includes customer name, phone and delivery address; this is intentionally merchant-private operational data, not a public or AI-read projection.
- `listMerchantOrders` returns a narrower order DTO and enforces merchant ownership in SQL. It omits customer contact/delivery fields.
- Merchant timeline query repeats merchant ownership and exposes only created/accepted/fulfilled/cancelled lifecycle facts.
- AI read adapter checks merchant role and resource type, then projects an allow-list excluding customer contact, delivery data and internal ownership metadata.

### Currency grouping defect boundary
Merchant dashboard `salesByCurrency` groups fulfilled totals by `(currency, currency_minor_digits)`. It does not include a currency-definition release ID. This repeats the known financial read-model lineage gap: distinct immutable releases sharing the same code and exponent could be merged. No evidence of an actual persisted collision was established.

Customer and merchant order DTOs also carry only currency code + minor digits, not the release ID. This is a read/display provenance gap, distinct from authorization: the current owner-scoped SQL predicates do not solve currency-context identity.

## 4. AI adapter boundary

The AI commerce bridge is read-only and dispatches through registered read capabilities. It checks authenticated actor, resource scope and role before calling existing query functions. Query functions independently enforce owner predicates for customer/merchant collections. Public projections are separately allow-listed. No write/dispatch path is exposed by this adapter.

This is an authorization/projection boundary only. It does not grant AI an independent ledger read capability, nor does it establish financial settlement authority.

## 5. Core architectural implications

1. Keep public platform counters aggregate-only and merchant directory limited to public display fields.
2. Keep customer and merchant ownership enforced both at server-function boundary and SQL query boundary.
3. Keep customer contact/delivery fields out of AI-facing order projections.
4. Treat missing currency release identity as explicit unknown; do not group or format as though current release were proven.
5. Extend read DTOs, dashboard group keys, exports and AI projections together when release lineage is introduced; avoid one-off UI-only fixes.
6. Any new financial report must declare actor scope, source-of-truth tables, grouping tuple, precision/release provenance, and whether values are display-only or actionable.

## 6. Verification boundary

Inspected `commerce.functions.ts`, `public-stats-queries.ts`, `public-merchant-queries.ts`, `customer-order-queries.ts`, `merchant-order-queries.ts`, `merchant-dashboard-queries.ts`, and `commerce-read-projections.ts`.
Static inspection only. No tests run; no runtime/schema/migration changes; production D1 applied state unknown.

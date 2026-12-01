# SWENETR — Core Architecture Source Reconciliation (Initial Pass)

**Artifact:** CORE-10  
**Date:** 2026-11-13  
**Status:** PARTIAL SOURCE RECONCILIATION — static source inspection only  
**Scope:** Current branch `docs/parallel-development-engine-20261110`; files inspected directly through GitHub at the time of this review.

## 1. Purpose and evidence rules

This report tests the first CORE-01–CORE-09 target architecture pass against actual repository files. It separates:
- **SOURCE-CONFIRMED:** directly visible in a checked source file.
- **PLAN-RECORDED:** stated in the living master plan but not independently re-proven here.
- **TARGET-ONLY:** intended architecture not shown as implemented by inspected source.
- **PARTIAL / UNVERIFIED:** evidence exists for only part of the behavior or required runtime guarantees.

This is not a full repository tree audit, runtime test, production database inspection or security acceptance. Search-index excerpts were used only to locate files; key files were then fetched from the working branch and inspected.

## 2. Direct source evidence

### 2.1 Application and persistence

| Area | Evidence | Classification |
|---|---|---|
| Routing | `src/routes/README.md` specifies TanStack Start file-based routing; route tree is generated | SOURCE-CONFIRMED |
| Public storefront | `src/routes/index.tsx` calls `listProducts`, public stats/merchant queries and `placeOrder` | SOURCE-CONFIRMED |
| Authentication UI | `src/routes/login.tsx` calls `getAccount`, `loginAccount`, `registerAccount`; role options are customer/merchant/supplier | SOURCE-CONFIRMED |
| Merchant UI | `src/routes/dashboard.tsx` calls merchant dashboard, product, order and stockout-route functions | SOURCE-CONFIRMED |
| Server data access | `src/lib/bindings.server.ts` declares optional Cloudflare D1, R2, KV and Durable Object bindings; owner/admin IDs are server environment values | SOURCE-CONFIRMED |
| Initial commerce schema | `migrations/0002_commerce_core.sql` creates users, sessions, products, orders and order_events; user role CHECK allows customer/merchant/supplier; order status CHECK allows pending/accepted/fulfilled/cancelled | SOURCE-CONFIRMED for this migration only |
| Broader schema | Current commerce functions reference many later tables and columns; complete migration chain was not inventoried in this pass | PARTIAL / UNVERIFIED |

### 2.2 Identity and authorization

- `currentUser` resolves the session cookie by joining sessions to users and checking expiry.
- The current source role union is exactly `customer | merchant | supplier`.
- `getMerchantDashboard` and `updateOrderStatus` require an authenticated merchant.
- Owner Budget Surplus read access uses a server-side `SWENETR_OWNER_USER_ID` binding and fails closed when absent or mismatched.
- The code therefore confirms basic server-side role gates and a separate owner-only read gate for this protected view.

**Not established:** multi-business memberships, delegated staff capabilities, supplier/business verification lifecycle, scoped capability registry, service principals, AI principals, global policy engine or a complete permission matrix. CORE-03 remains target architecture beyond the current basic role/session implementation.

### 2.3 Order placement

In `src/lib/api/commerce.functions.ts`, the current `placeOrder` function:
- requires a UUID idempotency key;
- checks for a prior order by that key before rate limiting or inventory mutation;
- compares a replay against request attributes and customer identity;
- returns the prior result only when order, created-event and route-snapshot evidence is complete;
- rejects key reuse with different request data;
- reads current offer owner, status, deletion, stock, canonical identity, currency precision and price;
- validates stock and exact numeric bounds;
- conditionally decrements stock and inserts order, created event and route snapshot data in one D1 batch;
- uses guard inserts to force rollback when required order/event/route evidence is incomplete;
- returns an error rather than claiming success when the authoritative order cannot be confirmed.

**Classification:** SOURCE-CONFIRMED for the inspected code path. This is stronger than a generic order form; it is not proof of all concurrent interleavings or production failure behavior. The current handler and schema need tests against the exact deployed migration chain.

### 2.4 Cancellation and fulfillment

In `updateOrderStatus`:
- the authenticated merchant is resolved on a `first-primary` D1 session;
- cancellation checks for a prior cancellation and its exact actor-owned audit event;
- order cancellation, stock restoration and cancellation event are batched together;
- ambiguous batch acknowledgement is reconciled by a primary readback;
- the handler does not restore stock again when a completed cancellation replay is confirmed;
- fulfillment checks the current order state and reconciles an already-fulfilled replay against commission and route evidence.

**Classification:** SOURCE-CONFIRMED for inspected handler sections. Full fulfillment transition, all side effects, settlement writer invariants and every terminal-state edge remain subject to full function/test review.

### 2.5 Route and inventory evidence

- The merchant dashboard reads stockout route history and candidate data.
- `createStockoutReferral` requires a merchant and UUID idempotency key, uses a primary-backed session, and reads back an existing route before proceeding.
- `placeOrder` validates a supplied route against receiving product/merchant, canonical identity and verified identity status.
- Route snapshot and hop records are persisted alongside the order batch.
- The dashboard UI contains route-history and attempt-chain presentation logic.

**Classification:** SOURCE-CONFIRMED for the inspected sections. The full eligibility thresholds, entitlement restoration after restock, maximum reroute enforcement, notification guarantees and all route-chain invariants were not exhaustively reviewed in this pass.

### 2.6 Events and messaging

- The initial migration creates `order_events` with event type, note, actor user and timestamp.
- The inspected order placement and cancellation paths write order events as part of their D1 batches.
- The code contains readback helpers and exact created/cancelled-event checks.

**Not established:** a general domain-event catalog, transactional outbox dispatcher, event broker, consumer inbox/deduplication system, schema registry, replay tooling or exactly-once delivery. The existing `order_events` table is an order audit/history table in the inspected paths; do not call it a complete platform event bus.

### 2.7 UI and journeys

| Journey | Directly inspected surface | Current assessment |
|---|---|---|
| Public discovery | `src/routes/index.tsx` | SOURCE-CONFIRMED for public product list and related public queries |
| Registration/login | `src/routes/login.tsx` | SOURCE-CONFIRMED for customer/merchant/supplier registration and login |
| Merchant operations | `src/routes/dashboard.tsx` | SOURCE-CONFIRMED for merchant dashboard, product/order and stockout route operations |
| Customer order history/detail | Not inspected in this pass | UNVERIFIED |
| Supplier workspace | Not inspected in this pass | UNVERIFIED |
| Delegated staff workspace | Not found in inspected surfaces | TARGET-ONLY / UNVERIFIED |
| Support case workspace | Not inspected | UNVERIFIED |
| Finance/audit workspace | Owner Budget Surplus reader exists in server functions; complete protected route and permission map not reviewed | PARTIAL |
| Owner governance | Server-side owner read guard exists; complete owner UI and approval chain not reviewed | PARTIAL |
| AI task/agent workspace | No production AI operating runtime asserted by inspected source | TARGET-ONLY |

The current UI evidence is a partial journey slice, not full CORE-09 acceptance.

## 3. Architecture reconciliation findings

1. **Modular monolith remains the correct near-term target.** Current server functions centralize significant commerce behavior in `commerce.functions.ts`; avoid introducing microservices or a message broker before boundaries are extracted and tested.
2. **The command boundary is implicit, not yet formalized.** TanStack server functions already act as request handlers, but their inputs/results are not yet shown to be a versioned shared command contract package.
3. **Order placement has meaningful idempotency and readback protections.** Do not redesign or replace these mechanisms casually; document their exact invariants and extend coverage only after tests/source review.
4. **Order events are not a platform event bus.** Preserve the distinction between audit history and durable cross-module event delivery.
5. **Identity remains role-enum-centric in the inspected account model.** Multi-business membership and delegated capabilities remain a substantial future architecture gap.
6. **Inventory, route and order are coupled in the current server-function layer.** Extract ownership boundaries incrementally, keeping transactional guards and source-of-truth behavior intact.
7. **Financial behavior is partly integrated into commerce fulfillment.** Commission and reserve logic require a dedicated read-only ownership/side-effect map before any refactor. Never split financial writes merely to match a diagram.
8. **UI journey coverage is incomplete.** Public/customer purchase and merchant operation surfaces have direct evidence; supplier, support, staff and comprehensive owner/finance journeys require route-level inventory.

## 4. Highest-priority gaps

| Priority | Gap | Why it matters | Next evidence/action |
|---|---|---|---|
| P0 | Complete migration chain and D1 schema reconciliation | Current handlers reference later schema not represented in migration 0002 alone | Inventory all migrations and map tables/constraints to owning aggregate |
| P0 | Order placement/cancellation/fulfillment invariants | Protect inventory, terminal states, duplicate orders and commission side effects | Map each batch statement, guard, readback and corresponding test |
| P0 | Financial side-effect ownership map | Prevent accidental commission/reserve/ledger regressions | Trace fulfillment into allocation, reserve, ledger and settlement writers |
| P1 | Full route inventory | Establish implemented versus absent journeys | Enumerate `src/routes`, loaders, server functions and auth gates |
| P1 | Business membership/delegated authorization | Current role enum is insufficient for target business model | Design against existing identity schema before adding any role/runtime |
| P1 | Event semantics and delivery | Avoid treating order audit history as durable event infrastructure | Identify event writers/readers and prove atomicity/replay guarantees |
| P2 | Typed internal contract package | Reduce implicit coupling after source ownership is mapped | Prototype one non-financial command/query vertical slice |
| P2 | AI runtime and integration registry | Both are target architectures, not assumed live capabilities | Inventory actual SDKs, queues, secrets, adapters and worker entrypoints |

## 5. What must not be changed during reconciliation

- Do not replace the current order idempotency/readback behavior with a simpler insert.
- Do not weaken conditional stock decrement, order-event guards or cancellation stock-restoration guards.
- Do not treat a timed-out or ambiguous batch as failed without readback/reconciliation.
- Do not reopen fulfilled/cancelled orders to model returns or refunds.
- Do not rewrite historical order price/currency/policy snapshots after product edits.
- Do not merge commission, reserve, ledger, Association, TAHAWY and Budget Surplus ownership.
- Do not enable AI writes, payment rails, settlement or external integrations.
- Do not add a broker or microservice layer before proving a concrete need.

## 6. Next execution slice

The next work item is a **read-only source inventory and traceability matrix**, not another architecture engine:
1. enumerate all route files and their server-function dependencies;
2. enumerate all migrations and map each table to its read/write functions;
3. trace every financial write from order fulfillment to allocation/reserve/ledger/settlement;
4. map each consequential UI action to an existing server function and authorization gate;
5. attach relevant tests and record whether they are present, executed in CI, or still unverified;
6. select the smallest non-financial slice for a typed command/query contract and synchronized UI improvement.

No implementation should proceed until the affected invariants and rollback path are explicit.

## 7. Non-authorization statement

This report authorizes no runtime refactor, database migration, financial write, payout, external side effect, deployment, publication or paid dependency.


## 2.8 Repository inventory expansion — directory enumeration

A direct GitHub Contents API enumeration of the current branch returned:
- **189 migration files** under `migrations/`, with numbered filenames spanning `0001` through `0184`.
- **13 route files** under `src/routes/` (including the route README and generated/public utility routes).
- **101 test-directory entries** under `tests/`, including fixtures and domain/SQLite test files.

The migration filenames include repeated numeric prefixes in several groups (for example 0116, 0117, 0118, 0119, 0122, 0123 and 0180) and gaps in the numeric sequence. This is not itself proof of a defect; it means the exact migration ordering and runner behavior must be verified, not inferred from the prefix alone.

The route inventory includes `index.tsx`, `login.tsx`, `dashboard.tsx`, `developer.tsx`, `app.tsx`, `about.tsx`, `contact.tsx`, `policies.tsx`, `suggestions.tsx`, root layout, README, robots and sitemap routes. The detailed route-to-server-function/auth mapping remains unfinished.

Test filenames include dedicated coverage for order placement idempotency, order stock concurrency, fulfillment idempotency, D1 batch readback, fulfillment batch recovery, canonical product identity, financial ledgers, referral settlement, Association and stockout routing. Presence of tests is not evidence they passed in the latest CI run; execution status must be checked against exact HEAD and relevant workflow output.

## 2.9 Selected migration/test evidence

- `migrations/0060_order_request_idempotency.sql` adds a nullable order idempotency key with a unique partial index.
- `migrations/0108_stockout_referral_routes.sql` creates durable stockout route records with unique idempotency, attempt range 1–3, and database guards for active matching products, zero origin stock and receiver stock.
- `migrations/0146_stockout_route_chains_and_order_snapshots.sql` establishes append-only route chains and order-specific route snapshots.
- `migrations/0151_commission_rate_250bp_versioned.sql` introduces versioned 250 basis-point commission alongside the historical 100 basis-point version, with immutable rate snapshot and fee-consistency guards.
- `migrations/0164_financial_ledgers_no_replace.sql` prevents replacement of financial source records through INSERT OR REPLACE in addition to update/delete immutability controls.
- `migrations/0184_product_order_currency_precision_snapshot.sql` adds currency precision snapshots to product/order and constrains current product creation to reviewed EGP precision behavior.
- `tests/order-placement-idempotency.test.ts`, `tests/order-stock-concurrency.test.ts`, `tests/order-fulfillment-idempotency.test.ts`, `tests/d1-batch-readback.test.ts` and `tests/fulfillment-batch-recovery.test.ts` contain targeted test cases for replay identity, stock claims, fulfillment retries, ambiguous D1 acknowledgement and recovery.

These are source-presence findings only. The test suite was not executed in this review.


## 2.10 Route-by-route surface inventory

All 13 entries in `src/routes/` were enumerated; the application-facing routes were directly inspected:

| Route | Source file | Observed responsibility | Journey status |
|---|---|---|---|
| `/` | `index.tsx` | Public storefront, product discovery and order submission | SOURCE-CONFIRMED / partial |
| `/login` | `login.tsx` | Customer/merchant/supplier registration and login | SOURCE-CONFIRMED / partial |
| `/dashboard` | `dashboard.tsx` | Merchant products, orders, notifications and stockout route operations | SOURCE-CONFIRMED / partial |
| `/developer` | `developer.tsx` | Protected Budget Surplus view and owner module placeholders | PARTIAL; not a complete owner control plane |
| `/app` | `app.tsx` | Redirects to `/dashboard`; explicitly says the old generic preview is not the commerce OS | NOT A DEDICATED APP WORKSPACE |
| `/about` | `about.tsx` | Shared public information page wrapper | SOURCE-CONFIRMED route wrapper |
| `/contact` | `contact.tsx` | Shared public information page wrapper | SOURCE-CONFIRMED route wrapper |
| `/policies` | `policies.tsx` | Shared public information page wrapper | SOURCE-CONFIRMED route wrapper |
| `/suggestions` | `suggestions.tsx` | Shared public information page wrapper | SOURCE-CONFIRMED route wrapper |
| root layout | `__root.tsx` | Shared document/root shell and providers | SOURCE-CONFIRMED |
| `/robots.txt` | `robots[.]txt.ts` | Robots response with sitemap URL | SOURCE-CONFIRMED |
| `/sitemap.xml` | `sitemap[.]xml.ts` | Static one-entry sitemap for home page | SOURCE-CONFIRMED |
| route README | `README.md` | File-based route conventions | SOURCE-CONFIRMED |

**Important product gap:** the `/app` route is not a unified workspace; it redirects to the merchant dashboard. Supplier workspace, customer order history, delegated staff workspace, support case workspace and a complete owner governance surface are not represented by dedicated routes in this 13-entry route directory. The developer page itself describes several owner modules as awaiting data wiring. Do not count placeholder labels as implemented product functionality.

The four public information routes share `PublicInfoPage`; their detailed data/content and access behavior were not audited in this pass. The route list does not establish public HTTP availability or deployment readiness.


## 2.11 Customer order-history vertical slice and supplier-role gap

The current branch now contains a bounded customer order-history slice:
- `src/lib/commerce/customer-order-queries.ts` reads only rows whose `orders.customer_user_id` equals the authenticated customer ID.
- `getMyCustomerOrders` authenticates from a primary-backed session and rejects non-customer roles by returning no order rows.
- `src/routes/orders.tsx` provides the customer order-history workspace.
- Customer login/session redirects now lead to `/orders`; the storefront exposes a session-aware **My orders** link for customer accounts.
- The read projection omits phone and delivery address. It is read-only; no cancellation/refund/payment/status mutation is exposed.

A test file covers owner binding, projection minimization and empty identity rejection. Exact-HEAD CircleCI `verify` is reported successful for commit `4d7f0240bb420fb8feef0fda1790bf98cd444b79`; this establishes workflow success for that commit, not production deployment or live-data verification.

**Supplier gap confirmed by source search:** `supplier` appears in the account-role enum and registration validation, but the inspected commerce API contains no supplier-specific operations and the route directory has no supplier workspace. This is an account type without an evidenced supplier domain workflow in the inspected branch. Do not create supplier catalog, procurement, stock-feed, purchase-order or fulfillment semantics by assumption. The supplier bounded context needs a separate domain contract and business-rule decision before implementation.


### Customer order activity timeline — source reconciliation addendum

The customer order-history slice has been extended with a detail timeline:
- `GET getMyCustomerOrderTimeline(orderId)` authenticates against the primary-backed session and requires the `customer` role.
- `listCustomerOrderTimeline` filters by both `orders.customer_user_id = authenticated user ID` and exact order ID.
- The projection allowlists only `created`, `accepted`, `fulfilled`, and `cancelled`; it excludes internal guard, commission, referral and operational event types, and excludes free-text `order_events.note`.
- The timeline is rendered at `/orders/$orderId`, linked from `/orders`.
- The checked-in `src/routeTree.gen.ts` includes both routes; the build script also regenerates TanStack routes before TypeScript compilation.
- Tests cover owner/order binding, allowlisted lifecycle event types, note exclusion and blank-scope rejection.

The timeline is a read-only projection of existing order events, not a new event contract. It does not add customer cancellation, refund, payment, dispute, or any order-state mutation capability.


### Supplier account entry slice — 2026-11-13

A guarded `/supplier` workspace entry now exists. Supplier registration and existing supplier sessions route to it. The page authenticates with the existing `getAccount` server function, redirects unauthenticated users to supplier login, and redirects customer/merchant sessions away from the supplier workspace.

The page explicitly communicates that supplier offers, capacity management and supplier-specific orders are not yet enabled. It does not reuse merchant product creation or inventory operations. No supplier-specific write API, verification workflow, database table or capability grant was introduced. This is a safe account landing surface, not completion of the supplier business journey.


### Account workspace routing consolidation — 2026-11-13

Added `src/lib/auth/workspace-routing.ts` as the single role-to-workspace mapping:
- merchant → `/dashboard`
- customer → `/orders`
- supplier → `/supplier`

Registration, existing-session login redirects, supplier route guards, and merchant-dashboard role guards now use this shared mapping. This also corrects the previous merchant-dashboard behavior that sent authenticated supplier accounts to the public home instead of their supplier workspace.

Added `tests/account-workspace-routing.test.ts` for all three role mappings and explicit non-aliasing of supplier/customer to the merchant dashboard. The test is committed but runtime execution is pending CI.


Supplier bounded-context review is captured in `docs/SWENETR-SUPPLIER-BOUNDED-CONTEXT-DECISION-BRIEF-20261113.md`. It records the merchant-only stockout recipient database trigger and distinguishes supply offers, assigned fulfillment, and direct supplier selling. No supplier write path or schema migration is authorized until the initial operating model and sale/fulfillment responsibilities are decided.


## 7. Currency-precision read-model correction — 2026-11-13

Merchant stockout-candidate, customer order-history, and public storefront price displays now carry `currency_minor_digits` from the server query into the UI and format integer minor-unit amounts using that recorded precision. The shared helper rejects unknown/invalid precision rather than silently assuming two decimal places; the candidate UI labels such legacy values as precision-unknown instead of displaying a potentially incorrect amount.

Files:
- `src/lib/commerce/format-minor-currency.ts`
- `src/lib/api/commerce.functions.ts` — candidate projection includes `currency_minor_digits`
- `src/routes/dashboard.tsx` — candidate offer display uses the precision-aware formatter
- `src/routes/orders.tsx` — customer order history uses the same helper and does not default unknown historical precision to two digits; non-customer sessions use the shared role-to-workspace router
- `src/lib/commerce/catalog-queries.ts` and `src/routes/index.tsx` — public catalog cards and selected-product detail use the same precision-aware formatter
- `tests/format-minor-currency.test.ts` and updated `tests/catalog-queries.test.ts` fixture

**Classification:** SOURCE-CHANGED; test source added. Test execution is pending exact-head CI. No local Bun execution is claimed.

**Scope limitation:** The merchant dashboard's completed-sales KPI is now grouped by currency and precision, preventing arithmetic addition across unlike currencies. The broader checkout and financial source-of-truth currency-definition release remains unresolved and is not changed by this display/read-model slice. No financial writer, order snapshot, schema migration, ledger, commission, or payout behavior changed.


A follow-up source correction also replaced the customer order page's local role redirect with `workspacePathForRole`, so supplier sessions no longer fall through to the public home page when they open `/orders`. The existing shared routing test covers the three supported account roles; this page-level integration remains subject to exact-head CI.


## 8. Merchant sales KPI currency isolation — 2026-11-13

The merchant dashboard no longer emits one `salesMinor` total across every fulfilled order. Its read model now returns `salesByCurrency`, grouped by the immutable order currency code and `currency_minor_digits`. The dashboard renders each bucket independently through `formatMinorCurrency`; an unknown precision is explicitly marked rather than guessed. Product and order rows in the merchant read model also expose their recorded precision, and inventory/order amounts use the same formatter.

Changed:
- `src/lib/commerce/merchant-dashboard-queries.ts` — scoped grouped sales query and precision fields
- `src/routes/dashboard.tsx` — per-currency sales KPI plus precision-aware inventory and order displays
- `tests/merchant-dashboard-queries.test.ts` — multi-currency grouping and merchant-scope assertions

No currency conversion is performed. No FX rates, commission reports, order snapshots, financial writers, schema migrations, or ledger behavior are changed. Exact-head CI is required for test execution evidence.


## 9. Customer order timeline navigation-state correction — 2026-11-13

The customer order-detail route now resets its loading, error, and event state whenever the requested order ID changes. It clears the previous order's events before starting the next read and renders timeline entries only after the current request resolves successfully. This prevents stale order activity from remaining visible during route transitions or after a failed request. Non-customer sessions now use the shared role-to-workspace mapping, including supplier → `/supplier`, rather than redirecting suppliers to the public home page.

Changed: `src/routes/orders.$orderId.tsx`. This is a client-side navigation/state correctness fix; the server query remains read-only and ownership-scoped. No order mutation, financial behavior, schema, or migration changed. Exact-head CI is required before classifying this as verified.


## 10. Owner Budget Surplus currency-precision lineage — 2026-11-13

A source audit found that the owner Budget Surplus page inferred minor-unit precision from the currency's current Intl/ISO formatting defaults. That is not valid evidence of the precision captured when a historical order was created. The read model now joins each immutable surplus entry through its commission allocation to the originating order and projects `orders.currency_minor_digits`. Detailed rows use that source precision; totals are grouped by currency, bucket, and source precision. The owner page now uses the shared strict minor-unit formatter and explicitly marks unknown historical precision unavailable.

Changed: `src/lib/api/commerce.functions.ts`, `src/routes/developer.tsx`. This is a read-only projection/display correction. No ledger row, writer, historical record, migration, payout, or financial policy changed. Currency-definition release identity remains a separate unresolved lineage requirement; grouping by currency and precision does not claim release-level provenance. Exact-head CI is required before verification status changes.


The owner summary table now displays the recorded minor-unit precision and includes it in each React row key, so two buckets sharing a currency and component but carrying distinct source precision remain distinguishable in both rendering and reconciliation.


## 11. Stockout eligibility sales-count parity — 2026-11-13

The merchant dashboard's product projection counted fulfilled sales by exact `product_id`, while the authoritative stockout candidate API evaluates the three-sale eligibility threshold by the merchant + canonical product identity. This could hide a valid origin product when the merchant had completed the required sales through another listing of the same canonical product. The dashboard projection now uses the same merchant-scoped canonical identity count and returns zero when the product has no canonical identity. The existing read-model test now asserts this SQL contract.

Changed: `src/lib/commerce/merchant-dashboard-queries.ts`, `tests/merchant-dashboard-queries.test.ts`. No eligibility policy changed; this aligns the dashboard display with the existing server-side rule. No financial writer, order mutation, or migration changed. Exact-head CI pending.


## 12. Stockout receiver prior-sales enforcement — 2026-11-13

A policy-to-source audit found that the three-confirmed-sales threshold was enforced for the origin merchant but not for the receiving merchant. The candidate read API now excludes receiver listings whose merchant has fewer than three fulfilled orders for the same canonical product identity. The write handler independently re-reads the receiver's merchant-scoped canonical-product sales count and rejects the route unless it is at least three. This keeps browser filtering advisory and makes the mutation boundary authoritative. A source-contract test covers both candidate projection and write-path guard.

Changed: `src/lib/api/commerce.functions.ts`, `tests/stockout-route-storefront-contract.test.ts`. This enforces the already-approved eligibility rule; it does not change the threshold or referral cap. No migration, financial writer, commission allocation, or ledger behavior changed. Exact-head CI pending.


## 13. Public stockout route identity revalidation — 2026-11-13

A read-path audit found that the public stockout route options joined the receiving listing by product ID, owner, availability and status, but did not re-check that the listing still carried the canonical product identity captured by the route. The origin listing join also did not re-check its owner and canonical identity. Order placement already rejects a route whose receiver product or canonical identity differs, so this was a stale/invalid option exposure at the storefront read boundary rather than a demonstrated order-placement bypass.

The public options query now requires both origin and receiver listings to retain the exact route canonical identity, and the origin owner to match the immutable route owner. A source-contract regression test asserts these predicates. This is read-only fail-closed filtering; no route history, inventory, order, entitlement, financial writer, schema or migration changed. Exact-head CI is required before runtime verification is claimed.


## 14. Storefront route contract test isolation — 2026-11-13

The public stockout route-options regression test previously searched for required SQL fragments across the entire commerce API source file. Such assertions could pass because an unrelated handler contained the same fragment. The test now extracts only the listPublicStockoutRouteOptions source region and checks the verified-identity, live-stock, canonical-identity and immutable-origin-owner predicates inside that exact read operation. This strengthens regression precision without changing runtime behavior. Exact-head CI is pending.


## 15. Public route options require exact chain-hop evidence — 2026-11-13

A further read-path audit found that the public route-options query could project a legacy route row without proving its required compatibility link to a sequential chain hop. The order-placement handler requires that link and hop before it can create the immutable order route snapshot, so such a choice could be shown in the storefront and then rejected at submission. The public query now joins the legacy link, exact hop and chain, matching source/receiver product and merchant IDs, canonical identity and manufacturing year. Historical or malformed route rows without this evidence fail closed and are not presented as order choices. A source-contract test asserts these joins and identity predicates. Read-only projection change; no backfill, route rewrite, migration or financial mutation. Exact-head CI pending.


## 16. Public stockout route prefix completeness — 2026-11-13

The public route-options projection now verifies not only the selected legacy route-to-hop link, but also the complete chain prefix ending at that hop. The selected sequence must be within the supported 1–3 hop range; every sequence position from 1 through the selected hop must exist; the first hop must have no parent; and each subsequent hop must reference the immediately preceding hop in the same chain. This prevents malformed or discontinuous chain data from appearing as a selectable storefront route when the order-placement snapshot validator would reject it. Added source-contract assertions. Read-only filtering; no chain repair, migration, order mutation or financial writer change. Exact-head CI pending.


## 17. Architecture baseline restart and source-inventory refresh — 2026-11-13

This addendum supersedes stale inventory statements in the initial static pass without changing its evidence boundary.

- Repository inventory at the reviewed branch tree: **189 SQL migration files**, numeric span 0001–0184, **15 route modules**, and **106 test files** (including the new architecture-contract suite). Duplicate migration prefixes include 0116, 0117, 0118, 0119, 0122, 0123 and 0180. CI's local-D1 migration smoke test exercises the checked-in migration chain; this does not prove which migrations are applied to any production database.
- Customer workspace: /orders is a customer-owned, read-only order-history projection. /orders/$orderId is a read-only activity timeline scoped to the authenticated customer and allowlists created/accepted/fulfilled/cancelled events. It excludes contact/address fields, free-text notes and commission/referral internals. Customer cancellation, returns and disputes are not implemented.
- Supplier workspace: /supplier is an authenticated role-isolated landing route. Supplier offer, capacity, order, verification and fulfillment operations remain disabled; no merchant inventory writer is reused for suppliers.
- Workspace routing is consolidated for customer → /orders, merchant → /dashboard, supplier → /supplier. This is route selection, not delegated business membership authorization.
- The storefront stockout route projection now checks the selected hop and every preceding hop for a complete 1–3 sequence prefix, null parent on hop one and exact previous-hop parent links. It remains a read-only projection; order placement independently validates and snapshots route evidence.
- The architecture JSON models now have a dedicated contract test covering seven planes, fifteen contexts, twenty-nine aggregates, role/journey references, authority-disabled flags and source evidence references. The test is a structural guard, not proof that every target context is implemented.

**Financial policy reconciliation:** The owner-approved 2.5% gross-sale commission applies retroactively to eligible historical transactions. The historical source rows remain immutable; the existing historical analyzer is read-only and does not perform the required append-only adjustments. The execution order and entitlement policy now state this explicitly. Funding/liability, historical payer responsibility, source-time currency precision and source-family eligibility remain gates before any adjustment writer or money movement.

**Validation boundary:** The complete CircleCI verify job on commit 0e852d9c5441b5632f6c31b0d06ed9ac09cc30b1 reported success, including frozen-lockfile install, UI/adaptation checks, lint, typecheck, full Bun tests, local-D1 migration smoke test, Worker build/security test and production build. A new architecture-contract test was added after that commit; its exact-head CI result must be green before it is classified as tested. No production database, live payout, public deployment or legal acceptance was performed.


## 18. First bounded route-query implementation slice — 2026-11-13

The public stockout route-options SQL was extracted from the central commerce server-function module into src/lib/commerce/stockout-route-queries.ts. The module owns a read-only projection and explicitly does not create routes, reserve inventory, place orders or mutate financial state. The authenticated/public server-function adapter now delegates to that query module. The existing storefront contract test was moved to inspect the owning query module, and a focused test covers the returned projection and empty-result behavior. This is the first incremental modular-monolith extraction in the route/fulfillment context; it preserves the existing SQL and server-function boundary rather than rewriting the wider API module. Exact-head CI remains the acceptance gate.


## 19. Branch and pull-request integration baseline — 2026-11-13

A live GitHub inventory found 74 repository branches and 54 open pull requests; all 54 open PRs are drafts. The selected work branch is docs/parallel-development-engine-20261110, with PR #74 stacked on #72 → #70 → #69 → #68 → #66 → #65 → #64 → #60. PR #67 is a sibling branch based on the #66 base, not an ancestor of #68. This means a green check on one draft branch is not equivalent to an integrated mainline result. No branch was merged, closed or rebased as part of this architecture pass. The selected branch remains the working integration surface until an explicit consolidation strategy is approved.

The immediate architecture priority is the commerce product itself: bounded-context ownership, identity and authorization, order/inventory/route lifecycle, financial source-of-truth, typed internal contracts, and role journeys. PDSE remains a supporting CI/tooling layer only and is not expanded as a product workstream.


## 20. Exact-head verification of the architecture implementation batch — 2026-11-13

CircleCI verify reported success on exact commit 87814d76e1ca6d1752c16551c662a832eaa6962d. The configured job ran frozen-lockfile dependency installation; UI and adaptation checks; ESLint; TypeScript typecheck; the CI smarter-test command; the complete Bun test suite; local-only D1 migration smoke test; read-only PDSE source/plan/synchronization validation; Cloudflare Worker build; server-function transport verification; HTTP/RPC security fault test; and production bundle build. The full test suite includes the architecture contract tests and SQLite route-prefix fixtures committed before this checkpoint.

This verifies the selected branch source and test suite at that exact commit. It does not establish production database migration state, production concurrency, external provider permissions, legal/accounting approval, payout readiness or deployment authorization. PR #74 remains open/draft/unmerged; no merge or release action was performed.


### Stockout chain identity hardening — 2026-11-13

A follow-up review of the extracted public route read model found two gaps beyond sequence continuity: the chain's stored root snapshot was not compared with the first hop's source product/merchant, and each child hop's source product/merchant was not compared with its immediate parent's receiving product/merchant. The read model now rejects both mismatches. SQLite fixtures cover root-product mismatch and broken product/merchant handoffs in addition to the valid two-hop prefix, missing parent and missing first hop. These are read-only projection guards; no route/order/financial writer or migration changed. The new exact-head CI result is required before this follow-up is marked tested.


### Customer order read-model execution coverage — 2026-11-13

The customer order-history and timeline query tests previously relied primarily on a mocked D1 adapter and SQL-string assertions. Added SQLite-backed execution fixtures with two customers, one merchant, a shared product, private contact/address fields, customer-visible lifecycle events and an internal commission event. The tests now execute the actual query functions and assert customer ownership isolation, currency precision projection, exclusion of contact/address fields, exclusion of internal event types and notes, and cross-customer timeline isolation. This increases query-level behavioral evidence without changing runtime behavior or financial/order writers. Exact-head CI remains the acceptance gate.


### Order-placement route revalidation — 2026-11-13

A source-to-writer audit found that public route options were checked for full chain/root/handoff integrity, but the order-placement handler independently queried only the legacy route-to-hop link and chain ID. A caller submitting a route ID directly could therefore bypass the stricter public read-model checks. Added findValidStockoutRouteIntent to the stockout route query module and changed placeOrder to call it on the existing first-primary D1 session before any stock claim. The shared intent query revalidates route-to-hop identity, sequence bounds, contiguous prefix, parent product/merchant handoffs, chain root snapshot, canonical identity verification, receiver listing/stock, and route eligibility. SQLite tests cover a valid route intent and rejection of a broken chain; source-contract tests ensure the order handler delegates to the read-model query instead of duplicating a weaker SQL join. No financial writer or migration changed. Exact-head CI remains required before this change is marked tested.


### Merchant dashboard read-model execution coverage — 2026-11-13

Added a SQLite-backed integration fixture for the actual merchant dashboard query module. It executes the product, order, aggregate KPI and per-currency sales queries against two merchants and verifies that the requested merchant receives only owned products/orders, fulfilled-sale eligibility is counted by canonical product, verified identity/year projections are returned, pending counts are correct, and unlike currencies remain separate. This replaces reliance on SQL substring checks alone for the merchant read projection. No runtime behavior, order writer or financial ledger was changed. Exact-head CI is the acceptance gate.


### Merchant product write authorization consistency — 2026-11-13

The product creation and soft-delete handlers authenticated through the default database binding and then performed writes through a separately resolved binding. This could authorize against a stale session replica and did not provide the same primary-read consistency already used by order and restock writers. Both handlers now resolve one first-primary D1 session, authenticate the current merchant on that session, and perform all associated product/identity writes through the same session. Added source-contract tests to prevent regression. The product deletion remains a merchant-owned soft delete; no historical product/order facts are rewritten. Exact-head CI remains the acceptance gate.


### Account/session consistency hardening — 2026-11-13

Extended the primary-session rule from merchant product mutations to account lifecycle writes. Registration now performs duplicate-email/referral-code reads, rate-limit writes, account/session creation and referral-edge batch through one first-primary session. Login now reads credentials, updates rate limits and creates the authenticated session on first-primary. Logout revokes the session on first-primary. This closes stale-replica windows between account/session state and authorization decisions. Source-contract tests cover registration, login, logout and merchant product create/delete session selection. No credential format or account policy changed.


### Owner policy atomicity and privileged-session consistency — 2026-11-13

Extended first-primary session consistency to authenticated account reads, merchant dashboard reads, canonical identity review, owner Budget Surplus/policy operations, stockout candidate/referral reads, and notification reads/updates. Found and fixed a separate owner-policy atomicity gap: the policy batch inserted its append-only audit row before a conditional settings UPDATE, but had no sentinel if that UPDATE silently affected zero rows. The new final batch statement requires the exact settings version, actor, timestamp, and matching audit event; otherwise it deliberately violates the audit row's NOT NULL reason constraint, rolling back the whole batch. Added a SQLite transaction test that suppresses the settings UPDATE and proves both state and audit row roll back, plus an endpoint source-contract test. No commission policy, money movement, or project-share setting was changed.


### Primary-session regression coverage — 2026-11-13

Added source-contract regression tests covering owner Budget Surplus access, owner policy changes, canonical identity review, account self-read, merchant dashboard, stockout candidate/referral reads, and notification list/read mutations. These tests assert authorization and protected data access use the same first-primary session. Added a transactional SQLite regression proving a silently suppressed owner-policy UPDATE cannot leave an orphan append-only audit event: the sentinel aborts and rolls back both writes. This closes a concrete state/audit divergence path without changing the policy's meaning or enabling any financial action.


### Fulfillment audit cardinality — 2026-11-13

Tightened fulfillment success evidence: the completed-order replay and ambiguous-batch recovery now require exactly one `commission_allocated` event attributed to the authenticated merchant, rather than merely finding at least one matching event. The atomic fulfillment guard applies the same cardinality before commit. This rejects ambiguous or duplicated audit histories instead of treating them as a valid completed sale. Added source-contract regression coverage for all three boundaries. No allocation, payout, or commission calculation behavior changed.


### Order transition audit cardinality — 2026-11-13

Hardened acceptance and cancellation batch sentinels to require exactly one matching lifecycle event, owned by the acting merchant, before the state transition can commit. This closes a corruption/replay edge where a matching event ID could exist alongside duplicate lifecycle events and the transition guard would still pass. Added SQLite transactional coverage proving duplicate cancellation evidence aborts and rolls back both order state and stock restoration, plus source-contract tests for the acceptance and cancellation guards. Existing fulfillment success/recovery now also requires exactly one merchant-owned commission-allocation event. These changes do not alter commission amounts, settlement destinations, or business policy.


### Exact fulfillment event identity — 2026-11-13

Tightened the fulfillment batch sentinel once more: it now requires both the generated commission-allocation event ID and the acting merchant ID on the same event row, in addition to exactly one commission-allocation event by that merchant. This prevents a mismatched event ID plus a separate actor-owned event from satisfying the guard. Added a regression assertion for this exact join condition. No financial amounts or settlement rules changed.


The SQLite lifecycle regression fixtures were aligned with the production sentinels: acceptance, cancellation, and fulfillment failure cases now verify the exact event actor and cardinality, not merely the presence of an event ID. This keeps the transaction tests representative of the production commit gate.


### Order terminal-event cardinality — 2026-11-13

Hardened cancellation batch readback and its in-batch rollback sentinel: a cancellation is accepted only when the order is terminal `cancelled` and exactly one cancellation event exists for that order, owned by the acting merchant. Duplicate or foreign cancellation events now fail closed; the sentinel aborts the batch so a stock restoration cannot commit alongside ambiguous audit evidence. Acceptance and fulfillment use equivalent exact-event cardinality/actor checks. Added regression coverage for duplicate cancellation evidence and endpoint source contracts; cancellation readback helper tests cover missing, duplicate, foreign-actor, and non-terminal evidence. No stock, commission, or settlement policy was changed.


### Stockout candidate selection race guard — 2026-11-13

The merchant dashboard now versions each stockout-candidate lookup. When the origin product changes, a newer lookup supersedes any older in-flight request; stale responses are ignored, the receiver selector remains disabled while the current lookup is pending, and unmount invalidates outstanding responses. Blocked/ambiguous route-chain paths also clear the loading state. Added a source-contract regression test for request versioning, stale-response rejection, pending-state gating, and unmount invalidation. This is a UI consistency fix only; the server remains authoritative for candidate eligibility and route creation.


### Stockout route retry idempotency — 2026-11-13

The merchant stockout-referral form now retains one idempotency key per origin/receiver intent until the server confirms success. Transport errors and incomplete/negative outcomes no longer cause the next click to mint a new key for the same intended referral. The key remains stable if route history refresh changes the derived chain ID; after confirmed success it is cleared so a later legitimate attempt can receive a fresh key. Origin/receiver controls are disabled while the write is pending. Added source-contract regression coverage. This reduces duplicate route creation after ambiguous client/network outcomes without changing server-side route eligibility or reroute limits.


### Merchant inventory replenishment UI — 2026-11-13

Connected the existing durable replenishment command to the merchant inventory workspace. Each product now exposes a bounded integer quantity input and an explicit add-stock action. The UI calls the existing first-primary, append-only `product_inventory_restock_events` writer; it does not directly mutate product stock. It retains the same idempotency key for the same product/quantity after an ambiguous response and clears it only after confirmed success, allowing safe retries without duplicate stock additions. Successful responses distinguish a newly started restock epoch from an ordinary positive-stock addition. Added a source-contract test tying the UI to the authoritative endpoint and its durable event writer. The endpoint and migration's SQLite tests remain the source of inventory mutation guarantees.


The replenishment controls are disabled for paused listings as an additional UI guard; the database trigger and server endpoint remain authoritative and reject non-active products independently.

### Public storefront currency-precision contract — 2026-11-13

A source-to-UI review found that the public catalog query correctly selected the recorded `currency_minor_digits` value and the storefront price renderer consumed it, but the homepage's local `Product` type omitted the field. The product model now explicitly carries nullable/optional precision so legacy-unknown rows remain representable without inventing a default. Added a regression contract test tying the catalog projection, storefront type, formatter call and unknown-precision behavior together. This is a type/UI contract correction only; no pricing, order snapshot, conversion, or financial writer behavior changed. Exact-head CI is required before marking the change tested.


### Public merchant directory — first read-model extraction

The public merchant directory query has been extracted from `src/lib/api/commerce.functions.ts` into `src/lib/commerce/public-merchant-queries.ts`. The server function now delegates to that domain-owned read model.

The query contract is deliberately narrow: merchant display name and count of active, non-deleted listings; it excludes merchants with no qualifying listings and does not project account IDs, email addresses, or other contact data. The extracted module is read-only and does not create or mutate commerce records.

Added `tests/public-merchant-queries.test.ts` with SQLite-backed coverage for active versus paused/deleted listings, non-merchant exclusion, and empty results. This is a bounded modular-monolith extraction with no schema, route, authorization, order, inventory, financial, AI-execution, or external-provider behavior change.

**Evidence status:** source files and server-function delegation are committed. Test execution is pending CircleCI on the exact current PR head; no local Bun execution is claimed.


### Public platform statistics — second read-model extraction

The `getPublicStats` server handler now delegates to `src/lib/commerce/public-stats-queries.ts`. The module returns only four aggregate counters: registrations, active non-deleted products, all orders, and fulfilled orders. It does not return row-level data or add a new public field.

Added `tests/public-stats-queries.test.ts` with SQLite-backed coverage for active/deleted product filtering, fulfilled-order counting, and null-row defaults. The existing aggregate definitions and public server-function signature are preserved.

**Evidence status:** source and tests are committed. Execution is pending CI on the exact PR head; no local test run is claimed.


### Migration inventory — first database-lineage pass

A branch-specific inventory of `migrations/` found 206 SQL files with numeric prefixes spanning 0001–0201. Prefixes 0054, 0133 and 0142 are absent; prefixes 0116, 0117, 0118, 0119, 0122, 0123 and 0180 are duplicated. The full filename/blob catalog is recorded in `docs/SWENETR-MIGRATION-FILENAME-CATALOG-20261113.md`.

The duplicate-prefix review found an exact duplicate trigger name in the two 0118 stockout-notification migrations. The later 0119 migration explicitly drops and recreates the stockout notification identity and delete guards with a scoped policy. Existing migration tests assert that notification identity/content cannot be rewritten, `read_at` remains mutable, and stockout audit records cannot be deleted. This indicates the intermediate 0118 collision is repaired by the later migration sequence; no corrective migration was added.

The local D1 harness is configured to use Wrangler with `--local`, a test-only database name and placeholder ID; it applies migrations twice and compares the migration ledger against every checked-in filename. This review inspected that source but did not execute the harness. No deployed D1 migration ledger or production schema was inspected.

**Classification:** migration filenames and runner intent are SOURCE-CONFIRMED; 0118→0119 repair is SOURCE-/TEST-CONFIRMED by inspection; actual local execution and deployed migration state remain UNVERIFIED. The full SQL semantic map and table/constraint ownership map remain P0 work.


### Stockout route eligibility — application/database enforcement comparison

A focused source comparison covered `createStockoutReferral`, the route-chain/hop migrations, the public route read model, and horizontal-entitlement evidence:

- **Application enforcement is present:** `createStockoutReferral` reads the source merchant's fulfilled-order count for the exact canonical product and rejects fewer than three. It independently reads the receiving merchant's fulfilled-order count for that same canonical product and rejects fewer than three. Both counts are computed from persisted `orders` rows with `status='fulfilled'`; the caller does not supply either count.
- **Legacy database enforcement is present for the origin route:** migration `0123_stockout_route_requires_real_sales.sql` replaces the legacy route insert guard and checks at least three fulfilled orders for the original merchant and canonical product.
- **Modern hop database enforcement is incomplete relative to the application rule:** migration `0146_stockout_route_chains_and_order_snapshots.sql` validates each hop's source/receiver ownership, roles, stock state, canonical identity, year, parent continuity and sequence. Its `trg_stockout_route_hop_verified_insert` does not independently count three prior fulfilled orders for the hop's source merchant. Migration `0174_stockout_horizontal_entitlement_epoch_cap.sql` checks a legacy route snapshot's `confirmed_fulfilled_sales>=3` when recording an entitlement, but that is later reward evidence, not a substitute for a database guard on hop creation.
- **Operational interpretation:** the inspected server command currently enforces the three-sale rule for both sides before inserting a hop. The database therefore protects many hop invariants but does not independently enforce this particular eligibility invariant if a write bypasses the server command. This is a persistence-boundary gap, not evidence that the ordinary authenticated API currently accepts an ineligible receiver.

**Classification:** SOURCE-CONFIRMED application guard; SOURCE-CONFIRMED legacy origin database guard; SOURCE-CONFIRMED absence of a three-sale count in the inspected modern hop-insert trigger; no runtime bypass or production exploit demonstrated.

**Corrective change added on the active branch:** migration `0202_stockout_route_hop_requires_three_fulfilled_sales.sql` adds a separate `BEFORE INSERT` guard on `stockout_route_hops`. It counts persisted `orders` for both `NEW.source_merchant_id` and `NEW.receiving_merchant_id`, using the exact `NEW.canonical_product_id` and `status='fulfilled'`, rejecting the insert if either merchant has fewer than three qualifying sales. This now matches both sides of the server command's eligibility check across each merchant's listings. The trigger is additive; it does not replace the 0146 identity/continuity guard or change legacy route compatibility, reward amounts, entitlement caps, or restock epochs.

The regression in `tests/stockout-referral-routes-migration.test.ts` now exercises both persistence boundaries: it first reduces the source merchant to two fulfilled sales and asserts rejection, then restores the source and gives the receiver two fulfilled sales and asserts rejection, and finally restores the receiver's third fulfilled sale and asserts insertion succeeds. The test also verifies no hop row survives either rejected insert. `scripts/test-d1-local.sh` smoke-checks the trigger name. These are committed source changes only; local Bun/D1 tests have not been executed in this environment, and hosted CI must be checked against the final branch SHA before claiming validation.

### AI task principal identity boundary — 2026-11-13

A review of the AI task preflight found that `authorizeAiTask` accepted both `human` and `agent` principal kinds when the principal ID matched the authenticated session actor ID. No separate agent identity or verified delegation context is currently supplied to this authorization function. That allowed an agent-labelled envelope to reuse a human session identity, even though the current server task factory always emits human principals.

The preflight now accepts only `principal.kind='human'` and requires its ID to equal the authenticated actor. Agent principals fail closed with `identity_mismatch` until an independently verifiable agent identity/delegation path is implemented. A focused regression test covers the rejected agent-labelled envelope. This does not enable execution or expand any capability; the registry remains read/prepare-only and dispatch remains disabled.

**Evidence status:** implementation and regression are committed. CircleCI passed on the exact branch head `acb14bcd66ee356e76b53a3bebfc0b7bf530f6a4`. No agent delegation or execution path was introduced.


### Legacy AI approval-preflight principal consistency — 2026-11-13

A second approval preflight, `src/lib/ai/task-approval-authorization.ts`, already required execute mode and a single resource but did not independently reject `principal.kind='agent'`. The newer task-bound approval path did reject non-human requesters, and the main session authorization now requires a human principal until verified agent delegation exists. The legacy preflight is now aligned: it returns `non_human_requester` for agent principals because it has no independently verified delegation context. A regression was added to `tests/ai-task-approval-authorization.test.ts`.

This is a fail-closed consistency correction only. It does not create an agent delegation mechanism, grant execution capability, consume approval, or dispatch a command. The helper's runtime call-site status was not established by this focused change. The updated test has not been run locally; exact-head CircleCI is pending.


### AI action-manifest canonicalization boundary — 2026-11-13

A source review found that the exported payload canonicalizer enumerated object keys and then read properties directly. Accessor-backed fields could therefore execute caller code during digest preparation, and the validator invoked Zod before converting task/manifest inputs into inert data. The canonicalizer now accepts only finite JSON primitives, ordinary arrays with dense enumerable data indices, and plain/null-prototype objects with enumerable own data properties. It rejects symbols, accessors, inherited/custom-prototype objects, sparse or extended arrays, non-finite numbers, and unsupported values. Task and manifest inputs are first copied into this inert canonical representation before schema parsing.

Regression coverage verifies that accessor getters are not invoked and that symbol/inherited object data is rejected.
The digest helper itself now snapshots the complete manifest before reading any top-level fields, closing the same accessor issue for direct digest-helper callers. A separate regression asserts that a top-level getter is rejected without execution.
 This protects proposal validation and digest construction; it does not grant dispatch permission or change the intentionally empty command allow-list. Tests have not been run locally. Exact-head CI must be checked separately.

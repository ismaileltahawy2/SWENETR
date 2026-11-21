# SWENETR — Core Architecture Boundary and Source Map

**Document ID:** SWN-ARCH-CORE-012  
**Version:** 0.1.0  
**Date:** 2026-11-14  
**Status:** Source-backed architecture reconciliation; no runtime contract frozen  
**Baseline branch:** `docs/parallel-development-engine-20261110`  
**Baseline commit inspected:** `a2d6d21fb47e77c2b69f2cb691b139d57bcd5b6c`  
**Parent:** `SWENETR-CORE-ARCHITECTURE-BASELINE-20261113.md`

## 1. Purpose and evidence boundary

This artifact moves the product's core architecture forward by reconciling the logical bounded contexts with the current route and server-function surface. It is deliberately about SWENETR's commerce and operating core, not about the Parallel Development Synchronization Engine (PDSE) or the specialist-agent architecture.

Evidence was read from the exact baseline commit above using the repository's current route files, `src/lib/api/commerce.functions.ts`, selected domain helpers, and test sources. This is static source inspection. It is not a runtime test, full migration-semantic audit, hosted D1 inspection, security acceptance, or production-readiness claim.

Classifications used:
- **SOURCE-CONFIRMED:** directly visible in the inspected source.
- **PARTIAL:** some implementation exists, but the target aggregate or lifecycle is not complete.
- **TARGET-ONLY:** proposed architecture not evidenced as implemented.
- **UNVERIFIED:** requires broader source, test, or runtime inspection.

## 2. Current application surface

The baseline contains 20 entries under `src/routes/` including route documentation and AI-specific routes. The product-facing route responsibilities relevant to the core are:

| Route | Current responsibility | Core classification |
|---|---|---|
| `/` | Public product discovery, public network summaries, stockout-route options, order submission | SOURCE-CONFIRMED; composite storefront |
| `/login` | Registration, authentication, current-account lookup | SOURCE-CONFIRMED; account/session entry |
| `/dashboard` | Merchant products, inventory replenishment, orders, stockout routes, notifications | SOURCE-CONFIRMED; composite merchant workspace |
| `/orders` | Customer's own order history | SOURCE-CONFIRMED; scoped read-only workspace |
| `/orders/$orderId` | Customer's own order lifecycle timeline | SOURCE-CONFIRMED; scoped read-only detail |
| `/supplier` | Authenticated supplier landing and capability notice | PARTIAL; no supplier commercial workflow |
| `/developer` | Protected owner Budget Surplus view and owner project-share policy setting | PARTIAL; not a complete owner governance console |
| `/app` | Redirects to the merchant dashboard | NOT a separate unified app workspace |
| `/about`, `/contact`, `/policies`, `/suggestions` | Shared public information-page wrapper | SOURCE-CONFIRMED route wrappers; detailed content/form consumer mapping remains open |
| `/__root` | Shared application shell | SOURCE-CONFIRMED |

AI task/approval routes are supporting tooling and are excluded from the product-core journey count. Their presence does not establish a supplier, merchant, customer, or owner business capability.

### 2.1 Journey gaps confirmed by the current route surface

- Customer order history and order timeline exist as read-only journeys.
- Merchant operations exist, but the dashboard combines several contexts.
- Supplier login and landing exist; supplier offers, procurement, supply contracts, assigned fulfillment, and supplier-owned sales are not implemented as evidenced workflows.
- The developer route exposes selected owner financial views/settings, not a complete governance, policy-version, audit, or reconciliation workspace.
- There is no dedicated business-entity membership/staff workspace, support/dispute workspace, or general integration-management workspace in this route set.
- The `/app` route is a redirect, not proof of a unified multi-role operating workspace.

## 3. Server entrypoint inventory

The inspected `commerce.functions.ts` contains **38 exported server functions**:
- **29 commerce/account/platform functions** listed below.
- **9 AI-support functions**: `readAiCommerceResource`, `prepareAiSupplierWorkspace`, `approveAiTask`, `listMyAiTaskRuns`, `listMyAiTaskStateEvents`, `getMyAiTaskResult`, `listPendingAiTaskApprovals`, `getAiTaskAudit`, and `listRecentAiTasks`.

The 29 core functions are grouped by current responsibility. These are source-level groupings, not yet frozen ownership contracts.

| Current responsibility | Server functions | Observed boundary |
|---|---|---|
| Account & session | `registerAccount`, `loginAccount`, `logoutAccount`, `getAccount` | Session/account operations; roles remain customer, merchant, supplier |
| Public catalog & merchant directory | `listProducts`, `listPublicMerchants`, `getPublicStats`, `listPublicStockoutRouteOptions` | Public read projections |
| Product listing & identity | `createProduct`, `deleteMerchantProduct`, `reviewCanonicalProductIdentity` | Merchant-owned listing write; separate reviewer-only canonical identity status |
| Inventory | `replenishMerchantProductStock` | Merchant-scoped replenishment with durable restock evidence |
| Customer demand & orders | `placeOrder`, `getMyCustomerOrders`, `getMyCustomerOrderTimeline` | Order placement plus customer-owned read projections |
| Merchant order operations | `getMerchantDashboard`, `updateOrderStatus` | Composite merchant read model; acceptance/cancellation/fulfillment command |
| Route & fulfillment | `createStockoutReferral`, `listStockoutReferralCandidates`, `listMyStockoutReferrals` | Merchant-only stockout routing and route-history reads |
| Notifications | `listMyNotifications`, `markMyNotificationRead` | Actor-scoped notification projection/update |
| Financial reporting and policy | `createOrderReportingConversion`, `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException`, `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, `settleMyFulfilledReferralReserve` | Separate reporting, owner policy, TAHAWY claim-choice and held-reserve operations |
| Public contact | `submitPublicMessage` | Rate-limited public message intake; exact shared-page consumer mapping remains open |

### 3.1 Route-to-server-function map

| Route | Server functions used directly |
|---|---|
| `/` | `getAccount`, `listProducts`, `getPublicStats`, `listPublicMerchants`, `listPublicStockoutRouteOptions`, `placeOrder` |
| `/login` | `getAccount`, `loginAccount`, `registerAccount` |
| `/dashboard` | `getMerchantDashboard`, `createProduct`, `replenishMerchantProductStock`, `deleteMerchantProduct`, `updateOrderStatus`, `listStockoutReferralCandidates`, `createStockoutReferral`, `listMyStockoutReferrals`, `listMyNotifications`, `markMyNotificationRead`, `logoutAccount` |
| `/orders` | `getMyCustomerOrders`, `logoutAccount` |
| `/orders/$orderId` | `getMyCustomerOrderTimeline`, `logoutAccount` |
| `/supplier` | `getAccount`, `prepareAiSupplierWorkspace`, `logoutAccount` |
| `/developer` | `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException` |
| `/admin/approvals` | AI approval functions only; excluded from core commerce |

The route map is direct-import evidence, not a complete browser interaction map. Shared components, form submission consumers, and indirect calls require a separate component-level pass.

## 4. Current authorization and data ownership evidence

| Area | Source-confirmed enforcement | Architectural limitation |
|---|---|---|
| Account/session | Session cookie resolves through sessions/users on a primary-backed D1 session for protected entrypoints; registration/login are rate-limited | No multi-business membership, staff delegation, active-workspace grant, or business verification model is evidenced |
| Merchant product write | `createProduct` requires authenticated merchant role; listing owner is derived from the session | Business entity and staff membership are not represented |
| Merchant product pause | `deleteMerchantProduct` scopes the update by product ID and authenticated `owner_id` | No delegated location/team permission |
| Order placement | Primary-backed session; request idempotency; server-derived listing owner, price/currency/precision and stock; conditional stock decrement and order/event/route snapshots in a D1 batch; exact readback before success | One handler coordinates order, inventory and route facts; this atomicity must be preserved during any extraction |
| Customer order reads | Customer role plus `customer_user_id = authenticated user ID` in query path | Read-only; return, dispute, payment and cancellation journeys are not exposed here |
| Merchant order transition | Merchant role plus `orders.merchant_id = authenticated user ID`; guarded acceptance/cancellation/fulfillment and readback paths | Fulfillment currently coordinates financial allocation and downstream evidence inside the same large server-function module |
| Stockout route | Merchant role, ownership and exact product/chain evidence are checked in candidate/create paths; migration guards add database enforcement | Route ownership is split across helper, server-function and migration layers; full transition matrix still needs a single source-backed map |
| Owner financial view | Server-side `SWENETR_OWNER_USER_ID` binding; unset/mismatched binding fails closed | Owner control surface and independent approval/audit workflow remain partial |
| Canonical identity review | Server-side configured admin identity; unset binding fails closed | Reviewer identity is a configured single principal, not a generalized assurance/membership model |

## 5. Cross-context transaction seams

These are the most important architectural constraints to preserve when extracting modules.

### 5.1 Order placement is an intentional multi-context atomic boundary

The current `placeOrder` path conditionally decrements product stock, inserts the order, inserts its creation event, and, when applicable, persists route intent and immutable route snapshots in one D1 batch. It then verifies the exact order/event/route evidence before returning success.

**Architecture consequence:** Order Management, Inventory & Availability, and Route & Fulfillment have distinct logical ownership, but order placement is a coordinated transaction boundary. Do not split this into independent network calls or sequential non-atomic writes merely to make folders look cleaner. A modular-monolith application service or a proven reservation protocol must preserve the existing all-or-reconciled outcome.

### 5.2 Fulfillment currently crosses into financial integrity

The merchant `updateOrderStatus` command accepts, cancels, or fulfills orders. The inspected fulfillment path calculates the current commission, prepares component allocations and TAHAWY projections, writes commission/allocation and evidence records, handles route fulfillment evidence, and reconciles held referral reserve outcomes. Cancellation also restores stock and records an actor-owned cancellation event.

**Architecture consequence:** Order Management must own the order lifecycle, Inventory must own stock disposition, Attribution & Commission must own eligibility/allocation facts, and Financial Ledger must own posting/reserve facts. The existing command is a coordination boundary, not evidence that these facts belong to one aggregate. Before extraction, create a statement-level write map and preserve transaction order, idempotency, exact readback, rollback, and compensation semantics.

### 5.3 Product identity and listing are related but not identical

`createProduct` creates/reuses a canonical product identity when sufficient specification fields are supplied, then creates a merchant-owned listing. The listing stores price, currency precision, stock, and seller ownership; canonical identity is a separate record.

**Architecture consequence:** canonical product facts, seller listing terms, and inventory quantity must remain distinct. The current physical schema still places stock on the product/listing row, so the logical Inventory Position aggregate is not yet a separate persisted model. Do not migrate it until all stock writers, readers, route guards, restock epochs, and order reservation semantics are inventoried.

### 5.4 Events are not yet a general platform event bus

The order event table records order lifecycle and operational evidence. The inspected source does not establish a general transactional outbox, consumer inbox/deduplication, schema registry, or cross-context event replay service.

**Architecture consequence:** retain order history as its own fact store. Introduce an outbox only when a concrete cross-context delivery requirement and atomicity/retry contract are specified; do not rename the existing table into a platform event bus.

## 6. Core architecture gaps ranked by dependency

| Priority | Gap | Why it blocks the next layer | Required evidence/deliverable |
|---|---|---|---|
| P0-CORE-1 | Statement-level ownership map for all order/fulfillment/stock/financial writes | These writes cross the most sensitive boundaries; extraction without a complete map can break conservation or replay behavior | SQL statement → owning aggregate → trigger/constraint → readback → test matrix |
| P0-CORE-2 | Complete table-to-context map across all migrations | Current logical ownership is not yet reconciled with every persisted table and trigger | Full migration semantic inventory; not filename count alone |
| P0-CORE-3 | One canonical lifecycle and command contract for order, inventory reservation, route, fulfillment and cancellation | Current handlers combine multiple transitions and the target state machine is broader than current schema | Source-backed transition matrix; current vs proposed states clearly separated |
| P0-CORE-4 | Identity principal and business-membership boundary | Role enum cannot express multi-business users or delegated staff safely | Owner-reviewed principal/membership/scope contract; no schema change until approved |
| P1-CORE-1 | Domain-owned query modules and read models | Composite dashboard and central server-function file create coupling | Extract a non-financial public-read vertical slice with behavior-equivalence tests |
| P1-CORE-2 | Supplier operating model | Supplier account role exists without a defined supply/sale/fulfillment contract | Owner selection of supplier operating model before supplier write APIs |
| P1-CORE-3 | Durable notification/event delivery semantics | Existing notifications and order events do not establish a generic outbox contract | Event producer/consumer, deduplication, retry and retention inventory |
| P2-CORE-1 | Business/staff, support, integration and owner journeys | Current route set is partial and role-specific | Contract-backed journey maps and authorization tests |

## 7. Safe extraction sequence for the modular monolith

1. **Do not rewrite `commerce.functions.ts` wholesale.** Keep it as the compatibility boundary while source ownership is mapped.
2. Extract one pure/public read endpoint at a time into a domain-owned server module; preserve the existing request/response shape and route behavior.
3. Add contract tests proving the route imports the intended domain endpoint, the endpoint calls the existing query helper, and no write method is introduced.
4. Only after the read boundary is stable, extract merchant/customer reads with their existing primary-backed session and row-owner filters intact.
5. Extract writes only after the statement-level transaction map and rollback/readback contract are complete.
6. Treat `placeOrder` and `updateOrderStatus` as coordinated application services until a separately tested transaction protocol proves safe ownership separation.
7. Keep financial writers, schema, migrations, pricing, commission, TAHAWY, Association, reserve, and settlement behavior unchanged during the first non-financial extraction.

**Candidate first slice:** move the four public read server functions (`listProducts`, `listPublicStockoutRouteOptions`, `listPublicMerchants`, `getPublicStats`) into a dedicated public-catalog/read API module while reusing the existing query helpers. This is a proposed low-risk extraction only; it must preserve endpoint behavior and the storefront's current loader fallback semantics. No such extraction is claimed as completed in this document.

## 8. Explicitly unresolved owner decisions

The following remain open and must not be guessed:
- Whether a merchant workspace can initially be personal or must always belong to a verified business entity.
- Whether one order can contain multiple products or sellers; the conservative initial design remains one seller/one active route per order until approved otherwise.
- Whether route and fulfillment are separate aggregates or one aggregate with immutable attempts.
- Supplier model: supply offer to merchant, assigned fulfillment partner, or supplier as direct seller.
- Membership role model: fixed roles or scoped permission bundles.
- Return, refund, dispute, warranty and legal-hold responsibilities by jurisdiction.
- Retention, deletion and anonymization periods for identity, order, financial and audit evidence.

## 9. Non-authorization and next checkpoint

This map authorizes no schema migration, business-rule change, role expansion, financial writer refactor, ledger mutation, payout, supplier write path, integration activation, deployment, merge, or public publication.

**Next core task:** complete P0-CORE-1 with a statement-level write ownership matrix for `placeOrder`, `updateOrderStatus`, `createProduct`, `replenishMerchantProductStock`, and `createStockoutReferral`, including migration triggers and the exact tests that cover each statement. Only after that matrix is complete should the first public-read extraction be implemented.


## 10. Command-level write ownership follow-through — 2026-11-14

The five priority commands have a first statement-level trace in [SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md](./SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md). It distinguishes each SQL write target from its logical aggregate owner and records the inspected migration guards, readback behavior, and relevant test sources.

Confirmed architecture constraints:
- `placeOrder` is a coordinated Order + Inventory + optional Route transaction and must remain atomic/reconciled.
- `updateOrderStatus` is the current cross-context coordinator for order state, stock restoration, route evidence and financial allocation/reserve facts; it is not one aggregate.
- `replenishMerchantProductStock` is an Inventory-owned event insert whose database trigger applies the stock increment.
- `createStockoutReferral` coordinates normalized route chain/hop facts, legacy route compatibility evidence, notifications and trigger-driven listing hide.
- `createProduct` creates/reuses canonical identity and then inserts the merchant listing in separate statements; the intended lifecycle of an unreferenced canonical identity remains unresolved, not classified as a defect.

The matrix is still partial: delegated financial writer SQL, all repository stock writers, and canonical identity table lifecycle must be completed before runtime extraction.
\n\n## 11. Fulfillment and held-reserve sub-transaction trace — 2026-11-14\n\nThe command matrix now includes a deeper source trace of the accepted-to-fulfilled allocation batch and the delegated `settleHeldReferralReserve` writer. It distinguishes order completion, commission allocation, component accrual, held referral reserve reclassification, held reward destinations, trigger-generated horizontal entitlements, and the separate no-payout boundary. The exact write phases and migration/test references are in [SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md](./SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md) §7.\n\nThis remains static source inspection; it does not prove that every source-family reversal/compensation path or test-to-statement edge has been fully audited.\n

## 12. Repository source inventory refresh — 2026-11-14

Updated `schemas/swenetr-core-source-reconciliation-v1.json` against the same baseline branch. The current checked-in inventory is 213 migration files (numeric span 0001–0206), 20 entries under `src/routes/`, and 145 entries under `tests/`. The duplicate numeric migration prefixes are 0116, 0117, 0118, 0119, 0122, 0123, 0180, 0201 and 0202. The route inventory now explicitly separates the four AI-support routes from the product-core journeys. These counts are repository snapshots, not proof of migration application order or hosted database state.


## 2026-11-21 — createProduct identity/listing transaction clarification

The earlier note that canonical identity creation and listing insertion are separate statements is retained, but the current command places both statements in one first-primary D1 batch. The batch is the atomic boundary: a failed listing insert must not leave an identity created by that same command without its listing. The current product-creation idempotency receipt is also immutable and replayed by merchant + original payload fingerprint + canonical identity binding, not by mutable listing/stock state. See the superseding source/test detail in `SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md` and PR #77.

This closes the failed-create orphan concern for the current createProduct batch path only. It does not prove that no unreferenced canonical identities can arise from other privileged/import/review paths, and it does not close the canonical identity lifecycle or G-04 source inventory. Exact code/test head `6d2a2966edf0988ed8e90acfc35335889286d046` passed CircleCI verify; hosted D1 and browser acceptance remain separate. No migration to split Product and Inventory aggregates or other schema extraction is authorized.

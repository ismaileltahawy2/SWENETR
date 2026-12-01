# SWENETR — Server Function Direct-Caller Inventory (Branch Snapshot)

**Snapshot commit:** `294d3a388fd63f07b8b7181beba9a326968c5bf8`  
**Date:** 2026-11-14  
**Status:** Partial static inventory; not a closed call graph.

## 1. Scope and method

The branch's recursive Git tree was resolved at the snapshot commit. It contains 388 TypeScript/TSX source and test files under `src/` and `tests/`. The server-function module `src/lib/api/commerce.functions.ts` contains 38 `createServerFn` exports.

Direct symbol references were inspected in 14 route/server entry files and 15 selected route/security/domain test files, plus `src/components/public-page.tsx`. The inspected route files were: index, login, dashboard, orders, order detail, supplier, AI, admin approvals, admin AI-task index/detail, developer, contact, and root. The selected tests cover commerce security, order fulfillment idempotency, AI task result API, core architecture contracts, public stats/catalog/merchant queries, merchant dashboard/inventory, customer orders, stockout route queries, Budget Surplus access, AI authorization and AI task read lifecycle.

This is a reproducible, bounded direct-reference scan. It is not a proof of complete caller closure: the selected-file scan does not establish every import in all 388 files, dynamic references, generated references, re-exports, indirect wrappers, or runtime transport callers. GitHub code-search results were not used as branch-head evidence because the search index returned an older commit for some hits.

## 2. Direct route/component caller matrix

| Server export | Direct route/component reference observed |
|---|---|
| `registerAccount` | `src/routes/login.tsx` |
| `loginAccount` | `src/routes/login.tsx` |
| `logoutAccount` | `src/routes/dashboard.tsx`, `orders.tsx`, `orders.$orderId.tsx`, `supplier.tsx` |
| `getAccount` | `index.tsx`, `login.tsx`, `supplier.tsx`, `ai.tsx` |
| `listProducts` | `index.tsx` |
| `listPublicStockoutRouteOptions` | `index.tsx` |
| `createProduct` | `dashboard.tsx` |
| `replenishMerchantProductStock` | `dashboard.tsx` |
| `deleteMerchantProduct` | `dashboard.tsx` |
| `listPublicMerchants` | `index.tsx` |
| `placeOrder` | `index.tsx` |
| `getMyCustomerOrders` | `orders.tsx` |
| `getMyCustomerOrderTimeline` | `orders.$orderId.tsx` |
| `readAiCommerceResource` | `ai.tsx` |
| `prepareAiSupplierWorkspace` | `supplier.tsx`, `ai.tsx` |
| `getMerchantDashboard` | `dashboard.tsx` |
| `updateOrderStatus` | `dashboard.tsx` |
| `createOrderReportingConversion` | No direct reference found in the inspected route set |
| `reviewCanonicalProductIdentity` | No direct reference found in the inspected route set |
| `submitPublicMessage` | `src/components/public-page.tsx` |
| `getPublicStats` | `index.tsx` |
| `getOwnerBudgetSurplusLedger` | `developer.tsx` |
| `updateOwnerProjectShareException` | `developer.tsx` |
| `getMyTahawyAggregationLedgerStatus` | No direct reference found in the inspected route set |
| `recordMyTahawyAggregationChoice` | No direct reference found in the inspected route set |
| `createStockoutReferral` | `dashboard.tsx` |
| `listStockoutReferralCandidates` | `dashboard.tsx` |
| `listMyStockoutReferrals` | `dashboard.tsx` |
| `listMyNotifications` | `dashboard.tsx` |
| `markMyNotificationRead` | `dashboard.tsx` |
| `settleMyFulfilledReferralReserve` | No direct reference found in the inspected route set |
| `approveAiTask` | `admin.approvals.tsx` |
| `listMyAiTaskRuns` | `ai.tsx` |
| `listMyAiTaskStateEvents` | `ai.tsx` |
| `getMyAiTaskResult` | `ai.tsx` |
| `listPendingAiTaskApprovals` | `admin.approvals.tsx` |
| `getAiTaskAudit` | `admin.ai-tasks.$taskId.tsx` |
| `listRecentAiTasks` | `admin.ai-tasks.index.tsx` |

## 3. Direct test references observed

- `tests/commerce-security.test.ts` directly references registration/login/logout, merchant product creation/deletion, order placement/status, reporting conversion, canonical identity review, public message submission, owner Budget Surplus access/project-share exception, TAHAWY aggregation status/choice, stockout referral creation/candidate listing and fulfilled-referral reserve settlement.
- `tests/order-fulfillment-idempotency.test.ts` directly references `placeOrder` and `updateOrderStatus`.
- `tests/ai-task-result-api.test.ts` directly references `readAiCommerceResource`, `prepareAiSupplierWorkspace`, `listMyAiTaskStateEvents` and `getMyAiTaskResult`.
- `tests/merchant-dashboard-queries.test.ts` directly references `getMerchantDashboard`.
- `tests/stockout-route-queries.test.ts` directly references `listPublicStockoutRouteOptions`.

The focused query tests for catalog, public merchant, public stats, merchant inventory, customer order, owner access and AI task authorization exercise underlying domain/query policies; they are not automatically evidence that the corresponding server-function wrapper is imported by those tests.

## 4. Architectural classification for sequencing

### Public/read-oriented candidate family
- `listProducts`, `listPublicMerchants`, `listPublicStockoutRouteOptions`, `getPublicStats`.
- Public/read does not imply extraction-safe. Confirm DTO privacy, tenant aggregation boundaries, cache behavior, query binding and exact route callers first.
- `getPublicStats` remains the narrowest plausible first transport slice because it is an aggregate read, but the caller/transport/build gates remain open.

### Authenticated customer and merchant workflows
- Account/session: `registerAccount`, `loginAccount`, `logoutAccount`, `getAccount`.
- Customer orders: `placeOrder`, `getMyCustomerOrders`, `getMyCustomerOrderTimeline`.
- Merchant catalog/inventory/dashboard: `createProduct`, `replenishMerchantProductStock`, `deleteMerchantProduct`, `getMerchantDashboard`, `updateOrderStatus`.
- These are not a single extraction unit: separate their read/write boundaries, D1 session requirements, idempotency, stock/commission side effects and response contracts.

### Stockout route and notification workflows
- `createStockoutReferral`, `listStockoutReferralCandidates`, `listMyStockoutReferrals`, `listMyNotifications`, `markMyNotificationRead`, `listPublicStockoutRouteOptions`, `settleMyFulfilledReferralReserve`.
- Treat as a cohesive journey for dependency mapping, but keep route discovery, merchant authorization, notification state, reserve settlement and financial side effects as distinct contracts.

### Financial/owner-sensitive workflows
- `createOrderReportingConversion`, `reviewCanonicalProductIdentity`, `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException`, `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, `settleMyFulfilledReferralReserve`.
- Do not group these into a generic financial adapter. Each needs explicit actor/owner checks, ledger ownership, write idempotency, audit/reversal semantics and protected D1 behavior.

### AI task workflows
- `readAiCommerceResource`, `prepareAiSupplierWorkspace`, `approveAiTask`, `listMyAiTaskRuns`, `listMyAiTaskStateEvents`, `getMyAiTaskResult`, `listPendingAiTaskApprovals`, `getAiTaskAudit`, `listRecentAiTasks`.
- Preserve the distinction between user-scoped task reads, tenant/resource authorization, admin review, audit inspection and approval/transition writes. Existing AI capability preflight does not authorize execution.

### Public communication
- `submitPublicMessage` is consumed by `public-page.tsx` and covered in commerce security tests. It is a public write with trusted-IP/rate-limit and persistence concerns; it is not a read-only first extraction candidate.

## 5. Open closure work

1. Scan every remaining `src/` and `tests/` file at the same immutable tree snapshot for all 38 symbol references and imports from `commerce.functions`.
2. Parse import declarations rather than relying only on symbol substring matches; record aliases, namespace imports, re-exports and wrapper references.
3. Inspect generated `routeTree.gen.ts`, router/server entry points, build configuration and any framework-generated server-function manifests.
4. For each export, capture exact declaration line, method, validator, handler return shape, auth/session path, D1 handle mode, writes/transactions and test references.
5. Only then mark caller closure complete or select a first extraction candidate.

**Non-claims:** This inventory does not claim all callers have been found, does not establish runtime transport behavior, and does not authorize code movement. No runtime source, schema, financial policy or production configuration was changed. No tests/build/deploy were run.

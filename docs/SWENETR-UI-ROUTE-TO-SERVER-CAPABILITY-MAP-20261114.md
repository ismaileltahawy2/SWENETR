# SWENETR UI Route to Server Capability Map — 2026-11-14

## Scope and evidence

This map traces direct imports and calls from the inspected TanStack file routes and shared public-page component to exports in `src/lib/api/commerce.functions.ts`. It complements, and does not replace, the 29-core/9-AI server-function inventory.

Inspected route/component files:
- `src/routes/index.tsx`, `login.tsx`, `dashboard.tsx`, `orders.tsx`, `orders.$orderId.tsx`, `supplier.tsx`, `ai.tsx`, `developer.tsx`
- `src/routes/admin.approvals.tsx`, `admin.ai-tasks.index.tsx`, `admin.ai-tasks.$taskId.tsx`
- `src/components/public-page.tsx`, used by public contact/suggestion route surfaces.

This is a bounded direct-import/call-site review. It does not prove absence of indirect use elsewhere in the repository, automated route reachability, production deployment exposure, or runtime behavior.

## Route and component mapping

| UI surface | Server capabilities directly called | User journey / architectural role |
|---|---|---|
| `/` public storefront | `listProducts`, `getPublicStats`, `listPublicMerchants`, `listPublicStockoutRouteOptions`, `getAccount`, `placeOrder` | Public discovery and checkout/order placement. Stockout options are discovery data; order placement revalidates route and stock server-side. |
| `/login` | `getAccount`, `registerAccount`, `loginAccount` | Registration/login and role-based workspace redirect. |
| `/dashboard` | `getMerchantDashboard`, `listMyNotifications`, `listMyStockoutReferrals`, `listStockoutReferralCandidates`, `createProduct`, `replenishMerchantProductStock`, `deleteMerchantProduct`, `updateOrderStatus`, `createStockoutReferral`, `markMyNotificationRead`, `logoutAccount` | Merchant listing/inventory, own orders, horizontal route actions, notifications, and session exit. |
| `/orders` | `getMyCustomerOrders`, `logoutAccount` | Customer-owned order list and session exit. |
| `/orders/$orderId` | `getMyCustomerOrderTimeline`, `logoutAccount` | Customer-owned lifecycle timeline and session exit. |
| `/supplier` | `getAccount`, `prepareAiSupplierWorkspace`, `logoutAccount` | Supplier role gate and AI task preparation only. It does not provide a supplier offer, inventory, purchase-order, or fulfillment capability. |
| `/ai` | `getAccount`, `readAiCommerceResource`, `prepareAiSupplierWorkspace`, `listMyAiTaskRuns`, `listMyAiTaskStateEvents`, `getMyAiTaskResult` | User-facing AI workspace; reads go through capability IDs and task lifecycle/result retrieval. |
| `/developer` | `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException` | Owner-bound financial read and project-share exception policy metadata. Does not expose a general owner commerce console or money-transfer command. |
| `/admin/approvals` | `listPendingAiTaskApprovals`, `approveAiTask` | Privileged AI approval queue and explicit approval evidence. |
| `/admin/ai-tasks` | `listRecentAiTasks` | Privileged recent AI task operations list. |
| `/admin/ai-tasks/$taskId` | `getAiTaskAudit` | Privileged AI task audit detail. |
| Shared `PublicPage` component | `submitPublicMessage` | Public contact/suggestion message submission; route pages delegate to shared component rather than importing the server function directly. |

## Core exports not found as direct calls in the inspected route/component set

The following core exports were not found as direct calls in the inspected UI route/component set above:
- `createOrderReportingConversion`
- `reviewCanonicalProductIdentity`
- `getMyTahawyAggregationLedgerStatus`
- `recordMyTahawyAggregationChoice`
- `settleMyFulfilledReferralReserve`

Interpretation:
- These are not thereby unused or orphaned. They may be invoked by other components, non-route workflows, tests, internal orchestration, or deliberately reserved operational surfaces.
- They represent server capabilities whose UI exposure was not established by this bounded route review.
- Their privileged/financial boundaries must remain server-enforced; do not expose them by adding buttons or generic admin access without a separate product, authorization, approval, and recovery contract.
- In particular, held referral reserve reclassification is not payout; TAHAWY aggregation choice is not issuance; FX reporting is not settlement; identity review is a privileged reviewer workflow.

## Architectural gaps and non-gaps

### Confirmed boundary gaps
1. **Supplier commercial lifecycle is not implemented by the supplier workspace.** The current route prepares an AI task under `supplier.workspace.prepare`; it does not establish supplier verification, product offers, inventory ownership, procurement orders, or fulfillment. Treat these as future bounded-context design work, not existing capabilities.
2. **Owner route is narrower than its labels.** The inspected developer surface reads Budget Surplus and updates project-share exception policy. Other owner modules displayed as future or pending data integration are not backed by these two endpoints.
3. **Several sensitive server capabilities have no direct UI call in the inspected route set.** They require explicit product-surface and authorization design before exposure; absence of a button does not authorize moving the operation into another route.

### Not a defect by itself
- Public contact/suggestion pages use a shared component, so direct route-file import searches alone would miss `submitPublicMessage`.
- Customer and merchant route guards improve navigation and user feedback but do not replace server-side authorization.
- AI task history and approval pages are separate operational surfaces; they do not transfer domain ownership to the AI subsystem.

## Required rules for future UI expansion

1. UI visibility is never an authorization boundary. Every server handler must independently resolve actor, role, ownership, and privileged binding.
2. Do not add customer cancellation, refund, return, dispute, payment, payout, supplier fulfillment, or merchant role-change controls until a complete command/state/ledger/recovery contract exists.
3. Any UI for a financial capability must show the exact operation class: read, claim/evidence, held reclassification, payout, issuance, or transfer. Do not use ambiguous labels such as “settle” where no release occurs.
4. AI workspace buttons may request registered capabilities; they may not bypass commerce handlers or call database writes directly.
5. A missing direct route call is a verification item, not evidence of unused code. Perform repository-wide caller and test search before deprecation or removal.

## Verification status

- Direct imports and call sites were inspected in the listed route/component files.
- No repository-wide exhaustive call-site search is claimed.
- No local Bun tests were run. No runtime, schema, migration, or ledger changes were made. Production D1 applied migration state remains unknown.

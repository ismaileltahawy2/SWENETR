# SWENETR — Commerce Server-Function Contract Inventory (Pass 1)

**Date:** 2026-11-14  
**Source:** `src/lib/api/commerce.functions.ts` at branch snapshot `docs/core-architecture-boundary-map-20261114` (source SHA `fc7a8a732323d9f671675d9fe46a7a33a6377661`).  
**Status:** Static source inventory only. No handler moved; no tests/build executed.

## 1. Contract inventory

All 38 exports were enumerated from their `createServerFn` declarations. `Validator` reports whether a `.validator(...)` chain is present, not the full Zod schema semantics. `DB` means the handler references `requireDb()`. `Session` means it explicitly calls `.withSession("first-primary")`. Authorization notes are source-level guard classifications and do not replace a full line-by-line proof of every branch.

| Server function | HTTP | Validator | DB | Session | Source-level access boundary |
|---|---:|:---:|:---:|:---:|---|
| `registerAccount` | POST | Yes | Yes | Yes | Public registration; requires trusted client IP + rate limit |
| `loginAccount` | POST | Yes | Yes | Yes | Public login; requires trusted client IP + rate limit |
| `logoutAccount` | POST | No | Yes | Yes | Session/cookie mutation; explicit currentUser() call not detected |
| `getAccount` | GET | No | Yes | Yes | Session authentication |
| `listProducts` | GET | No | Yes | No | Public catalog read; projection helper |
| `listPublicStockoutRouteOptions` | GET | No | Yes | No | Public route-options read; query helper |
| `createProduct` | POST | Yes | Yes | Yes | Authenticated merchant flow; inspect role/ownership checks |
| `replenishMerchantProductStock` | POST | Yes | Yes | Yes | Authenticated merchant flow; product ownership + idempotency |
| `deleteMerchantProduct` | POST | Yes | Yes | Yes | Authenticated flow; product ownership/role guard |
| `listPublicMerchants` | GET | No | Yes | No | Public merchant-summary read; projection helper |
| `placeOrder` | POST | Yes | Yes | Yes | Authenticated customer flow; IP/rate limit + idempotent order transaction |
| `getMyCustomerOrders` | GET | No | Yes | Yes | Authenticated customer-scoped read |
| `getMyCustomerOrderTimeline` | GET | Yes | Yes | Yes | Authenticated customer-scoped read; orderId validated |
| `readAiCommerceResource` | POST | Yes | Yes | Yes | Authenticated session + AI capability/resource-scope authorization |
| `prepareAiSupplierWorkspace` | POST | Yes | Yes | Yes | Authenticated supplier session + AI capability authorization |
| `getMerchantDashboard` | GET | No | Yes | Yes | Authenticated merchant-scoped read |
| `updateOrderStatus` | POST | Yes | Yes | Yes | Authenticated merchant/order-state guard; fulfillment/cancellation transaction |
| `createOrderReportingConversion` | POST | Yes | Yes | Yes | Authenticated merchant + owned fulfilled order; reporting-only FX conversion |
| `reviewCanonicalProductIdentity` | POST | Yes | Yes | Yes | Authenticated + configured admin identity guard |
| `submitPublicMessage` | POST | Yes | Yes | No | Public POST; trusted-IP/rate-limit controls + DB write |
| `getPublicStats` | GET | No | Yes | No | Public aggregate read; query helper |
| `getOwnerBudgetSurplusLedger` | GET | No | Yes | Yes | Authenticated + dedicated owner/Budget Surplus authorization |
| `updateOwnerProjectShareException` | POST | Yes | Yes | Yes | Authenticated + owner authorization + idempotency/audit |
| `getMyTahawyAggregationLedgerStatus` | GET | No | Yes | Yes | Authenticated account-scoped read |
| `recordMyTahawyAggregationChoice` | POST | Yes | Yes | Yes | Authenticated account-scoped claim choice; validated entitlement |
| `createStockoutReferral` | POST | Yes | Yes | Yes | Authenticated merchant + route/product eligibility and transaction guards |
| `listStockoutReferralCandidates` | POST | Yes | Yes | Yes | Authenticated merchant-scoped candidate read |
| `listMyStockoutReferrals` | GET | No | Yes | Yes | Authenticated merchant-scoped read |
| `listMyNotifications` | GET | No | Yes | Yes | Authenticated account-scoped read |
| `markMyNotificationRead` | POST | Yes | Yes | Yes | Authenticated account-scoped notification mutation |
| `settleMyFulfilledReferralReserve` | POST | Yes | Yes | Yes | Authenticated merchant role; delegates to reserve settlement writer |
| `approveAiTask` | POST | Yes | Yes | Yes | Authenticated + configured admin identity; approval evidence only |
| `listMyAiTaskRuns` | GET | No | Yes | Yes | Authenticated principal/tenant-scoped AI history |
| `listMyAiTaskStateEvents` | GET | Yes | Yes | Yes | Authenticated task-owner-scoped AI events |
| `getMyAiTaskResult` | GET | Yes | Yes | Yes | Authenticated task-owner-scoped AI result |
| `listPendingAiTaskApprovals` | GET | No | Yes | Yes | Authenticated + configured admin identity |
| `getAiTaskAudit` | GET | Yes | Yes | Yes | Authenticated + configured admin identity |
| `listRecentAiTasks` | GET | No | Yes | Yes | Authenticated + configured admin identity |

## 2. Important distinctions

- A missing `.validator(...)` does not imply that the function accepts caller-controlled data; these functions have no explicit input object in their current server-function declaration. Any transport change must still preserve GET/POST semantics and response/error behavior.
- `requireDb()` returns the configured D1 binding; it does not itself establish a session. Explicit `withSession("first-primary")` use is recorded per function rather than assumed globally.
- `currentUser()` proves a session identity projection, not merchant ownership, administrator status, owner status, or AI capability. Those are separate checks and must remain explicit.
- The four admin AI endpoints `approveAiTask`, `listPendingAiTaskApprovals`, `getAiTaskAudit`, and `listRecentAiTasks` compare the authenticated actor to the protected `SWENETR_ADMIN_USER_ID` binding and fail closed when it is unset.
- `getOwnerBudgetSurplusLedger` and `updateOwnerProjectShareException` use the separate Budget Surplus owner authorization helper; do not merge this with generic admin authentication.
- `readAiCommerceResource` and `prepareAiSupplierWorkspace` have an additional AI capability/task authorization boundary. They are not ordinary CRUD endpoints.
- `settleMyFulfilledReferralReserve` delegates to `settleHeldReferralReserve`; `createOrderReportingConversion` delegates persistence to `persistCurrencyConversion`. A shallow scan for inline `.run()`/`.batch()` calls would miss those write effects.
- `getPublicStats`, `listProducts`, `listPublicMerchants`, and `listPublicStockoutRouteOptions` are thin public reads delegating to query/projection modules. Their DTO privacy and query semantics must be verified in those modules before extraction.

## 3. Extraction implications

1. Keep `commerce.functions.ts` as the composition/transport boundary until each function has a complete contract: input schema, output DTO, authorization, D1/session mode, side effects, idempotency/recovery, and test ownership.
2. Do not move authorization into a generic adapter wrapper unless the wrapper preserves each endpoint's distinct identity, role, ownership, owner/admin, and AI-capability checks.
3. Public GET functions are not automatically safe extraction candidates. The delegated query modules and their DTO projections must be reviewed for personal, merchant-private, and financial fields.
4. A function with no inline D1 mutation may still invoke a writer or ledger helper; trace imported helper calls before classifying it read-only.
5. The transport verifier currently covers six function IDs only. The route/transport audit remains the gate for exact-build client/server parity and generated route membership.

## 4. Remaining work (not yet proven)

- Extract full Zod validator definitions and input type contracts for all validated functions.
- Capture exact response discriminants/DTO fields and error behavior for all 38 exports.
- Trace imported write/read helpers to SQL tables, transaction boundaries, idempotency keys, and recovery/readback contracts.
- Verify ownership/role/admin/owner/AI checks branch-by-branch and map each check to security regression tests.
- Resolve the four route modules absent from the checked-in generated route tree by running canonical route generation/build.
- Expand exact-build transport-ID verification to all exports and run `bun run check:server-transport`.

**Non-claims:** This is not a complete call-graph closure, not a complete DTO inventory, and not proof of runtime reachability. No source/runtime behavior, financial policy, database schema, or tests were changed.


## 5. Top-level validated input fields (source-derived)

The following field names are the top-level keys of each explicit Zod object validator. This is not a substitute for the actual schema: bounds, defaults, optionality, enums, refinements, strictness, and cross-field rules remain in the source and must be preserved verbatim during any transport move.

| Function | Validated top-level fields |
|---|---|
| `registerAccount` | `fullName`, `email`, `password`, `role`, `referralCode` (shared `authInput` schema) |
| `loginAccount` | `email`, `password` |
| `createProduct` | `title`, `description`, `category`, `price`, `stock`, `brand`, `model`, `manufacturingYear`, `variant`, `capacitySpec`, `memorySpec`, `color`, `condition`, `regionVersion`, `barcode` |
| `replenishMerchantProductStock` | `productId`, `quantity`, `idempotencyKey` |
| `deleteMerchantProduct` | `productId` |
| `placeOrder` | `productId`, `stockoutRouteId`, `customerName`, `phone`, `address`, `quantity`, `referralCode`, `idempotencyKey` |
| `getMyCustomerOrderTimeline` | `orderId` |
| `readAiCommerceResource` | `capabilityId`, `requestId`, `orderId` |
| `prepareAiSupplierWorkspace` | `capabilityId`, `requestId` |
| `updateOrderStatus` | `orderId`, `status` |
| `createOrderReportingConversion` | `orderId`, `rateSnapshotId` |
| `reviewCanonicalProductIdentity` | `identityId`, `status`, `note` |
| `submitPublicMessage` | `kind`, `name`, `email`, `subject`, `message` |
| `updateOwnerProjectShareException` | `enabled`, `idempotencyKey`, `reason`, `confirmationPhrase` |
| `recordMyTahawyAggregationChoice` | `sourceEntitlementType`, `sourceEntitlementId`, `routeChoice`, `idempotencyKey` |
| `createStockoutReferral` | `originalProductId`, `receivingProductId`, `routeChainId`, `idempotencyKey` |
| `listStockoutReferralCandidates` | `originalProductId`, `routeChainId` |
| `markMyNotificationRead` | `notificationId` |
| `settleMyFulfilledReferralReserve` | `allocationId` |
| `approveAiTask` | `taskId`, `approvalId`, `resourceType`, `resourceId`, `policyVersion`, `expiresAt` |
| `listMyAiTaskStateEvents` | `taskId` |
| `getMyAiTaskResult` | `taskId` |
| `getAiTaskAudit` | `taskId` |

Functions omitted from this table have no explicit `.validator(...)` in their current server-function declaration. `registerAccount` references the shared `authInput` schema declared above the export; it is not an inline `z.object` at the call site. The input list was derived from the shared schema and validator declarations in the same source file.

## 6. Next contract pass

The next pass must preserve exact field types and schema constraints, then add response DTO shapes and error discriminants. The top-level field list alone is insufficient to authorize adapter extraction.

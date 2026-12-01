# SWENETR Core Adapter Extraction Readiness Matrix — 2026-11-14

**Document ID:** SWN-ARCH-CORE-014  
**Version:** 0.1.0  
**Status:** Architecture target and readiness gate; no runtime extraction authorized  
**Parent artifacts:**
- `docs/SWENETR-SERVER-FUNCTION-BOUNDARY-INVENTORY-20261114.md`
- `docs/SWENETR-UI-ROUTE-TO-SERVER-CAPABILITY-MAP-20261114.md`
- `docs/SWENETR-CORE-MODULE-DEPENDENCY-AND-SERVER-COMPOSITION-BOUNDARY-20261114.md`
- `docs/SWENETR-SOURCE-CODE-CONTRACT-DEPENDENCY-MAP-20261114.md`

## 1. Purpose

Convert the existing 29-core/9-AI server-function inventory into a controlled adapter-boundary plan. This matrix identifies the proposed outer API adapter families, the domain ownership that must remain behind them, and the evidence gates that must be satisfied before any handler moves.

This is a modular-monolith plan. It does not propose microservices, new databases, a generic event bus, a runtime agent execution layer, or a change to existing financial behavior.

## 2. Target composition

The existing `src/lib/api/commerce.functions.ts` remains the public server-function composition root until a family is extracted and the TanStack Start transport/build contract is proven. Proposed destination files are adapter families, not new bounded contexts:

| Proposed adapter | Server exports | Current route evidence | Extraction risk |
|---|---|---|---|
| `api/account.functions.ts` | `registerAccount`, `loginAccount`, `logoutAccount`, `getAccount` | `/login`, `/dashboard`, `/orders`, `/orders/$orderId`, `/supplier`, `/ai` | High: session creation, cookie semantics, rate limits, role resolution and first-primary consistency |
| `api/catalog-inventory.functions.ts` | `listProducts`, `listPublicMerchants`, `createProduct`, `replenishMerchantProductStock`, `deleteMerchantProduct` | `/`, `/dashboard` | Medium-high: canonical identity/listing split and trigger-owned inventory writes |
| `api/orders.functions.ts` | `placeOrder`, `getMyCustomerOrders`, `getMyCustomerOrderTimeline`, `getMerchantDashboard`, `updateOrderStatus` | `/`, `/orders`, `/orders/$orderId`, `/dashboard` | Critical: cross-owner atomic batches, terminal states, idempotency, exact readback and financial allocation |
| `api/stockout-routing.functions.ts` | `listPublicStockoutRouteOptions`, `createStockoutReferral`, `listStockoutReferralCandidates`, `listMyStockoutReferrals` | `/`, `/dashboard` | High: route-chain continuity, stock epochs, entitlement caps, notifications and order snapshots |
| `api/financial.functions.ts` | `createOrderReportingConversion`, `getOwnerBudgetSurplusLedger`, `updateOwnerProjectShareException`, `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, `settleMyFulfilledReferralReserve` | `/developer`; other five exports were not direct calls in the inspected route set | Critical: owner/reviewer separation, held-only reserve reclassification, TAHAWY non-cash claims, currency provenance and readback |
| `api/public-communication.functions.ts` | `submitPublicMessage`, `getPublicStats` | Shared `PublicPage` component and `/` | Low-medium: public D1 access and request-IP/rate-limit behavior must remain distinct |
| `api/ai-task.functions.ts` | `readAiCommerceResource`, `prepareAiSupplierWorkspace`, `approveAiTask`, `listMyAiTaskRuns`, `listMyAiTaskStateEvents`, `getMyAiTaskResult`, `listPendingAiTaskApprovals`, `getAiTaskAudit`, `listRecentAiTasks` | `/supplier`, `/ai`, `/admin/approvals`, `/admin/ai-tasks`, `/admin/ai-tasks/$taskId` | High: actor/resource scope, privileged approval/audit, source-coupled tests and prohibition on direct commerce writes |

The inventory above accounts for all 38 exports in the current composition file: 29 core plus nine AI-support exports. The separate `example.functions.ts::getGreeting` is excluded from the product adapter plan.

## 3. Cross-cutting server-only foundation

The proposed adapter families must depend on one narrow server-only request context, but the context must not become a catch-all security module. Its responsibilities remain explicit and separately testable:

1. Binding resolution: ordinary D1 and explicit first-primary D1 acquisition remain distinct.
2. Session actor resolution: the caller supplies the exact D1 handle; actor lookup must not silently reacquire another handle.
3. Role/ownership authorization: authenticated identity is not sufficient; merchant/customer ownership and privileged owner/reviewer gates remain separate.
4. Session transport: cookie name, HttpOnly/Secure/SameSite/Path/Max-Age and login/logout semantics remain unchanged.
5. Request metadata: trusted Cloudflare `cf-connecting-ip` handling remains fail-closed where currently required.
6. Rate-limit persistence: D1 keys, hashing, windows, thresholds and stale-counter retention remain unchanged.
7. Credential cryptography: PBKDF2-SHA256 parameters and dummy derivation for unknown accounts remain unchanged.

Do not move these responsibilities into client-importable code or pure domain modules. Do not combine owner and identity-reviewer authority.

## 4. Domain ownership remains below the adapters

An adapter may validate transport input, resolve the actor and coordinate a use case. It does not acquire ownership of the domain's persisted facts:

- Product & Catalog owns canonical identity and merchant listing facts.
- Inventory & Availability owns stock quantity and restock-epoch facts, including trigger-applied stock changes.
- Order Management owns the order snapshot and lifecycle.
- Route & Fulfillment owns route chain/hop and fulfillment evidence.
- Attribution & Commission owns attribution eligibility and allocation facts.
- Financial Ledger owns held reserve and ledger postings; current reserve reclassification is not payout.
- TAHAWY & Association owns non-cash claim/Association evidence; neither is a live-currency settlement path.
- AI task modules own task, result and human-approval evidence only. They do not own commerce writes.

A D1 batch may coordinate several owners. It does not transfer their ownership to the adapter or to the order aggregate.

## 5. Mandatory extraction gates

No family may be moved until all applicable gates are evidenced on the exact candidate head:

| Gate | Required evidence | Current status |
|---|---|---|
| Caller closure | Repository-wide search of imports, direct calls, shared components, dynamic references, tests and generated references for every export being moved | Open; inspected route map is bounded |
| Transport compatibility | TanStack Start server-function serialization, validation, client/server import and re-export behavior demonstrated by production build | Open |
| Session equivalence | Each handler's exact D1 mode, actor lookup handle, cookie/header behavior and authorization order captured and preserved | Partially documented; not implementation-tested |
| Test migration | Source-coupled tests moved/refactored in the same change; behavior tests cover authorization, transaction order, idempotency, readback and failure recovery | Open |
| Domain write ownership | SQL targets, trigger side effects and statement builders mapped to authoritative owners; no unapproved foreign-table writer | Partial; detailed command matrix covers five priority commands |
| Transaction/recovery equivalence | Existing D1 batch boundaries, sentinel rollback, idempotency key, exact primary readback and ambiguous-ack recovery preserved | Partial; command-specific dossiers exist |
| Security equivalence | Owner/reviewer separation, merchant/customer scope, rate-limit and credential semantics covered by focused tests | Open for extraction |
| Exact-head validation | Typecheck, lint, focused security/SQLite tests, full test suite and production build pass on the exact commit | Not run for this proposed matrix |
| Production compatibility | Production D1 migration state and binding availability independently verified before any deployment decision | Unknown; deployment remains blocked |

A missing route call is not proof that an export is unused. In particular, the five sensitive exports listed under Financial have no direct call in the inspected route set; they remain live server exports until exhaustive caller and test evidence supports a separate decision.

## 6. Sequencing decision

The proposed sequence is risk-based, not a commitment to immediately refactor:

1. Complete the repository-wide caller/test/import inventory for all 38 exports and resolve indirect references.
2. Define and behavior-test the server-only request-context contract without changing its semantics.
3. Prove the TanStack server-function adapter/re-export behavior with a minimal, non-financial read-only vertical slice.
4. Extract public read-only adapter functions first, only after caller closure and exact-head build evidence.
5. Extract catalog/inventory and account adapters with their focused tests and existing domain writers unchanged.
6. Extract order and stockout adapters only after their cross-owner transaction/readback contracts are represented by behavioral tests.
7. Extract financial adapters only after per-export privileged authorization, source lineage, transaction and readback crosswalks are complete.
8. Extract AI task adapters last; retain disabled execution and ensure approval evidence never becomes a direct domain command.

Do not split the 2,957-line composition file by line count. Do not extract the order fulfillment coordinator into separate network calls. Do not move financial statements into adapters. Do not introduce an AI execution path as part of this work.

## 7. Test-coupling constraint

The following tests currently inspect `commerce.functions.ts` and locate handler bodies by literal source markers:

- `tests/commerce-security.test.ts`
- `tests/order-fulfillment-idempotency.test.ts`
- `tests/ai-task-result-api.test.ts`

A compatibility re-export does not preserve source-slicing assertions. Each extraction must migrate affected assertions in the same change, preferably replacing positional source slicing with module-scoped or behavioral tests. The repository's 226 test/spec-file count is an inventory observation, not proof of execution or coverage.

## 8. Explicit non-claims

This matrix does not claim:
- repository-wide caller closure or a complete import DAG;
- that proposed adapter files already exist;
- that any module extraction has been implemented;
- that tests were run or passed;
- that production D1 migrations/bindings were verified;
- that AI execution, supplier commercial operations, payout, refund or live-currency settlement are available;
- that the repository is deployable or authorized for public release.

No runtime code, schema, migration, financial policy, ledger, production data or deployment configuration was changed in producing this architecture artifact.

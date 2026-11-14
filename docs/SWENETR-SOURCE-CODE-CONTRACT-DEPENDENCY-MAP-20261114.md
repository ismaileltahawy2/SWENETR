# SWENETR Source-Code Contract Dependency Map — 2026-11-14

## 1. Purpose and graph rules

This artifact is separate from the provisional bounded-context graph. It records only source-code relationships that were directly inspected on branch `docs/core-architecture-boundary-map-20261114`. Edge direction is **consumer → provider/owner contract**. A source import proves module dependency; a call site proves invocation; a SQL statement or migration proves a persisted-data interaction. These evidence classes are not interchangeable.

This is a bounded, source-backed subgraph, not a repository-wide import DAG, complete SQL writer inventory, runtime deployment map, or authorization matrix. No SCC or topological ordering is asserted from this partial graph.

## 2. Confirmed module-composition edges

| Consumer | Provider | Relationship | Evidence | Confidence |
|---|---|---|---|---|
| `src/lib/api/commerce.functions.ts` | `src/lib/bindings.server.ts` | Static import; API handlers resolve Cloudflare bindings through the server-only accessor | Import at line 4; accessor imports `env` from `cloudflare:workers` and exposes optional D1 `DB` | source_confirmed |
| `src/lib/api/commerce.functions.ts` | `src/lib/commerce/*` | Static imports of commerce policies, arithmetic, query, writer, recovery and readback modules | 26 import declarations in the inspected file | source_confirmed |
| `src/lib/api/commerce.functions.ts` | `src/lib/ai/*` | Static imports of AI capability, task, authorization, projection and evidence modules | 17 import declarations in the inspected file | source_confirmed |
| Commerce query modules reviewed | D1 database handle | Dependency injection through function arguments; modules import D1 type rather than API composition root | `catalog-queries.ts`, `merchant-dashboard-queries.ts`, `customer-order-queries.ts`, `stockout-route-queries.ts` | source_confirmed |
| `referral-settlement-writer.ts` | D1 + explicit helper modules | Dependency-injected writer; no import back into API composition root in reviewed source | writer and its SQL/atomic-batch/recovery collaborators | source_confirmed |
| Reviewed AI task/policy modules | Commerce API root and commerce write modules | No reverse import found in the reviewed modules; AI read projections use type-only commerce read-model references | Focused module inspection only | source_confirmed_with_scope_limit |

The API file contains 47 static import declarations: 26 commerce, 17 AI, three framework/validation imports and one server binding import. The AI capability registry appears in two separate import declarations. This is a source hygiene observation, not evidence of a runtime defect.

## 3. Confirmed server-function-to-query contracts

| Server capability | Provider contract | Evidence |
|---|---|---|
| `listProducts` | `listPublicCatalogOffers` | API handler calls catalog query |
| `listPublicMerchants` | `listPublicMerchantSummaries` | API handler calls public merchant query |
| `getPublicStats` | `getPublicPlatformStats` | API handler calls public stats query |
| `listPublicStockoutRouteOptions` | `listPublicStockoutRouteOptions` from stockout query module | API handler delegates read projection |
| `getMerchantDashboard` | `getMerchantDashboardReadModel` and `listMerchantOrderTimeline` | Merchant API handler delegates actor-scoped read models |
| `getMyCustomerOrders` / `getMyCustomerOrderTimeline` | `listCustomerOrders` / `listCustomerOrderTimeline` | Customer API handlers delegate account-scoped read models |
| Merchant inventory and order reads | `listMerchantInventory` / `listMerchantOrders` | API imports the dedicated query functions |

These edges establish delegation, not that a query module is an independent service or owns every underlying table it reads.

## 4. Confirmed orchestration and transaction seams

### Order placement

The API command coordinates conditional inventory decrement, order creation, the created lifecycle event, and optional stockout route intent/snapshot evidence in a single D1 batch. It then performs exact primary readback and idempotent replay reconciliation. The order owns its immutable commercial/lifecycle snapshot; inventory quantity and route facts remain separately governed. The batch is a cross-owner application coordination seam, not proof that Orders owns Inventory or Route data.

Evidence already traced in:
- `docs/SWENETR-ORDER-PLACEMENT-ATOMICITY-IDEMPOTENCY-CONTRACT-20261114.md`
- `docs/SWENETR-INVENTORY-QUANTITY-WRITE-OWNERSHIP-20261114.md`
- `docs/SWENETR-STOCKOUT-RESTOCK-EPOCH-AND-ENTITLEMENT-CONTRACT-20261114.md`

### Fulfillment and commission

The fulfillment handler coordinates order state, commission allocation, four component accruals, referral reserve, Association rewards/reserves/surplus, TAHAWY accrual evidence and route fulfillment evidence in one guarded D1 batch with readback and conservation checks. Referral reserve settlement is deliberately a later transaction delegated to `settleHeldReferralReserve`; it writes held destinations and audit/route evidence, not payout or release.

Evidence already traced in:
- `docs/SWENETR-CORE-COMMAND-WRITE-OWNERSHIP-MATRIX-20261114.md`
- `docs/SWENETR-FINANCIAL-ENTITLEMENT-RESERVE-GUARD-MATRIX-20261114.md`
- `docs/SWENETR-FINANCIAL-REVERSAL-COMPENSATION-TRACE-20261114.md`

### AI boundary

AI adapters use commerce read queries and explicit allowlisted projections; task state, result and human-approval evidence are persisted through AI-owned workflow modules. Current capability execution remains disabled and the action-command registry is empty. Human approval evidence does not grant authority to invoke a commerce writer.

Evidence: `docs/SWENETR-AI-ADAPTER-AND-COMMERCE-OWNERSHIP-BOUNDARY-20261114.md`.

## 5. Request/session infrastructure constraints

The API composition file owns request transport and several cross-cutting helpers today. The inspected source has 38 server-function registrations, 41 `requireDb()` references, 31 `currentUser()` references and eight direct `bindings()` references. All 31 current-user calls pass an explicit DB handle; 33 call sites explicitly request `withSession("first-primary")`. Public/read paths also use ordinary D1 access.

The server-only binding accessor imports Cloudflare Worker `env` and exposes optional `DB`, `STORAGE`, `KV`, container and protected owner/reviewer bindings. The extraction boundary must preserve:
- exact caller-supplied D1 handle for actor/session resolution;
- distinction between ordinary D1 and first-primary sessions;
- cookie name, HttpOnly/Secure/SameSite/Path/Max-Age behavior and login/logout response semantics;
- trusted Cloudflare request-IP handling and existing rate-limit persistence/window/retention;
- credential derivation parameters and dummy derivation behavior;
- separate merchant/customer role gates and owner/reviewer secret gates.

Do not extract these helpers into client-importable or pure-domain modules. Do not reacquire a different D1 handle inside actor resolution.

## 6. Test coupling and extraction gate

Three tests are source-coupled to `commerce.functions.ts` and locate handler bodies by literal export markers:
- `tests/commerce-security.test.ts`
- `tests/order-fulfillment-idempotency.test.ts`
- `tests/ai-task-result-api.test.ts`

A compatibility re-export alone does not preserve tests that slice the original handler source. Any handler extraction must migrate these tests in the same change and add/retain behavioral tests for transport, authorization, transaction ordering, idempotency, readback and failure recovery.

Before runtime extraction, require:
1. all route, shared-component, test and repository call sites mapped;
2. TanStack Start server-function serialization/client-server import behavior proven by build;
3. request/session and first-primary semantics preserved;
4. every affected source-coupled test migrated;
5. exact-head build, typecheck, security tests and relevant D1 integration tests passing;
6. no foreign-table write or unapproved import cycle introduced.

## 7. Explicit unresolved work

- This graph is not exhaustive across all source files or transitive imports.
- It does not classify all 50 conceptual bounded-context declarations.
- It does not prove all SQL readers/writers or all migration-trigger side effects.
- It does not establish production D1 applied migration state.
- It does not establish all UI callers for five sensitive exports that were absent from the previously inspected route set.
- It does not authorize adapter extraction or any runtime/schema/financial change.

No runtime code, schema, migration, financial policy, ledger or production data was changed for this artifact. Tests were not run as part of this documentation update.

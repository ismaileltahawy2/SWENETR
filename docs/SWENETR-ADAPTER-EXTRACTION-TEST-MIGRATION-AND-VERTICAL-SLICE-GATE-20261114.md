# SWENETR Server Adapter Extraction — Test Migration and Vertical-Slice Gate
**Date:** 2026-11-14  
**Document ID:** SWN-ARCH-CORE-015  
**Version:** 0.1.0  
**Status:** Architecture execution specification; implementation remains blocked by transport proof  
**Parent:** `docs/SWENETR-CORE-ADAPTER-EXTRACTION-READINESS-MATRIX-20261114.md`

## 1. Decision

Do not move any production handler yet. The next safe engineering increment is a transport-contract proof and test-boundary redesign, not a bulk split of `commerce.functions.ts`.

The first candidate for a later vertical slice is the public aggregate read `getPublicStats`, because its handler delegates to `getPublicPlatformStats(requireDb())` and does not itself resolve an authenticated actor or mutate commerce state. This is a candidate only, not an approved extraction: its route/component callers, TanStack Start server-function export semantics, client bundle boundary, build output and test references still require exact-head proof.

Do not use `submitPublicMessage` as the first slice. It is a public POST with trusted request-IP handling, persistent rate limiting and a database write. Do not use `listProducts` or `listPublicMerchants` as the first slice until public projection privacy and route call closure are tested with the adapter boundary.

## 2. Exact source-coupled test inventory

The following checked-in tests read or slice `src/lib/api/commerce.functions.ts` directly. A compatibility re-export alone will not preserve their assertions.

### 2.1 `tests/commerce-security.test.ts` — 778 lines

The test loads the whole API source into `api` and uses literal source markers and handler slicing. Its coverage clusters are:

| Cluster | Source coupling | Required migration |
|---|---|---|
| Order lifecycle | Whole-file SQL string assertions; slices `placeOrder` and `updateOrderStatus` | Replace source-position assertions with behavioral tests against exported use-case/SQL contracts; keep D1 integration assertions for conditional transitions, stock restore and audit event atomicity |
| Session consistency | Slices `placeOrder`; asserts `requireDb().withSession("first-primary")` precedes `currentUser(db)` and product read | Test request-context/session factory with an injected DB identity; prove actor resolution uses the exact supplied handle |
| Price and order snapshot | Slices `placeOrder`; asserts helper use, safe integer checks and snapshot columns | Unit-test pricing helper and integration-test persisted order snapshot, overflow rejection and replay |
| Login rate limiting | Whole-file SQL/constants and `loginAccount` slice | Test rate-limit key derivation, threshold/window and account-only reset through isolated auth service plus D1 behavior |
| Order creation sentinel | Slices `placeOrder`; checks event, sentinel and route evidence SQL | D1 integration test: failure after stock decrement/order insert rolls back all writes; exact primary readback required |
| Cancellation | Slices `updateOrderStatus`; checks conditional status, stock restore, event and guard SQL | D1 integration test: exactly-once restore, concurrent terminal transition and rollback on sentinel/stock overflow |
| Product creation | Slices `createProduct`; checks minor-unit conversion | Unit-test decimal conversion and integration-test persisted value |
| Fulfillment/commission | Slices a large `updateOrderStatus` region up to `submitPublicMessage`; checks 250bp policy, 50/20/20/10 split, reserves, TAHAWY component accruals and guard SQL | Keep financial policy helpers independently tested; add D1 transaction/readback tests for exact conservation and no duplicate allocation |
| Canonical identity review | Slices `reviewCanonicalProductIdentity`; checks configured reviewer, compare-and-set and audit event | Test reviewer authorization and atomic identity status + append-only event in D1; owner authority must remain separate |
| TAHAWY status | Slices `getMyTahawyAggregationLedgerStatus`; checks GET, owner scope, projection exclusions and disabled capabilities | Test read-only SQL behavior, actor scope, exact DTO allowlist and explicit disabled flags |
| Fulfillment response | Slices fulfillment handler; asserts ordered batch result checks and no allocation deletion | D1 integration test for ambiguous/zero-row outcomes, rollback/readback and held-only semantics |

The current test's source-position strategy is brittle by design: moving a handler changes the source region even if runtime behavior remains correct. Preserve the behavioral guarantees, not the old string offsets.

### 2.2 `tests/order-fulfillment-idempotency.test.ts` — 557 lines

This file contains migration-backed SQLite behavior tests and three source-coupled assertions near the end:

- Reads `commerce.functions.ts` to assert exact fulfillment event/readback query composition.
- Slices `updateOrderStatus` through `placeOrder` and checks exact cancellation audit cardinality and actor linkage.
- Slices the same handler region to check exact accepted-event actor linkage.

Migration-backed database tests should remain behavioral and should not be moved into an API adapter test. Replace only the source-string assertions with explicit query-contract exports or a testable statement-builder boundary, then assert actual rows and failure behavior against SQLite. Do not duplicate SQL in tests as a supposed production contract.

### 2.3 `tests/ai-task-result-api.test.ts`

This file reads `commerce.functions.ts` and slices:
- `getMyAiTaskResult` through the admin queue comment;
- `listMyAiTaskStateEvents` through the result-retrieval comment;
- `readAiCommerceResource` through `prepareAiSupplierWorkspace`.

It also checks AI route wiring, event-query tenant/principal scope and omission of actor identifiers. When AI handlers move, migrate these assertions to AI API module contracts and behavioral tests. Keep AI task ownership and human approval evidence separate from commerce write authority.

## 3. Required test architecture before extraction

Create test seams in this order, without changing runtime behavior:

1. **Pure domain tests:** arithmetic, canonicalization, validators, capability registry and deterministic policy decisions remain in their owning domain modules.
2. **Query/writer integration tests:** D1 statements and batches are exercised against SQLite/migration fixtures; assert persisted rows, uniqueness, triggers, terminal-state guards and rollback.
3. **Request-context tests:** inject a DB handle and assert the same handle is used for session actor resolution; separately test ordinary and first-primary binding acquisition.
4. **Server-function transport tests:** prove TanStack Start registration, validator serialization, client imports, server-only dependencies and re-export behavior using the actual production build.
5. **Route contract tests:** assert UI call paths and role-aware UX without treating route visibility as authorization.
6. **Security regression suite:** retain adversarial tests for ownership, reviewer/owner separation, rate limits, credential derivation, trusted IP failure and private DTO minimization.

Do not replace integration tests with source grep. Do not claim coverage because a test file exists.

## 4. Candidate vertical-slice contract: public aggregate stats

Before moving `getPublicStats`, prove all of the following on the exact candidate head:

- The route/component call sites are exhaustively found, including indirect imports and shared components.
- The query remains public aggregate-only and does not return user-, merchant-private-, order- or ledger-level facts.
- The exact D1 binding mode is preserved; do not silently switch ordinary D1 to first-primary or vice versa.
- The server-function validator/method/return serialization is unchanged.
- The new module is server-only and cannot be pulled into a client bundle.
- The original export remains available through the supported import path, if compatibility requires it; production build proves that re-export.
- All test imports and mocks resolve to the new module and no stale source-slicing assertion remains.
- Typecheck, lint, focused tests, full tests and production build pass on the exact commit.
- No schema, migration, financial policy, session, role or deployment change is included.

If any item is not proven, retain the current handler in `commerce.functions.ts`.

## 5. Prohibited shortcuts

- No line-count-driven split of the 2,957-line composition root.
- No bulk extraction of all 38 exports.
- No extraction of `placeOrder`, `updateOrderStatus`, fulfillment, reserve settlement, TAHAWY or identity review as the first slice.
- No compatibility re-export assumption without TanStack production-build evidence.
- No replacement of same-handle session resolution with a helper that reacquires bindings.
- No movement of SQL/ledger ownership into adapters.
- No changes to the 2.5% commission, 50/20/20/10 distribution, referral rules, held-reserve semantics or TAHAWY disabled capabilities.
- No AI command execution or supplier commercial write path.
- No merge, deploy or public release as part of this architecture work.

## 6. Evidence status

| Evidence | Status |
|---|---|
| Three source-coupled test files identified | Confirmed by direct source inspection |
| Exact test regions/assertion families mapped | Confirmed for inspected ranges |
| Repository-wide test/import/caller closure | Open |
| Request-context behavioral contract implemented | Not started |
| TanStack re-export/client-server transport proof | Open |
| Candidate public stats extraction | Not implemented |
| Tests run on this artifact's head | No |
| Production build on this artifact's head | No |
| Production D1 state | Unknown |

This document is an execution specification only. It changes no runtime source, schema, migration, ledger, policy or deployment configuration.

# SWENETR Core Module Dependency and Server Composition Boundary — 2026-11-14

## Purpose and evidence scope

This document records a source-backed module-boundary review of the current branch. It is an architecture reconciliation, not an authorization to refactor runtime code. The review inspected the import graph and source structure of `src/lib/api/commerce.functions.ts`, `src/lib/bindings.server.ts`, the AI capability/authorization/projection modules, selected commerce query modules, and the referral settlement writer.

The inspected branch HEAD at review start was `e6ddad6c61e6098a75e214d698abb7d1787bad24`. The server-function source contained 2,957 lines. No runtime, schema, migration, ledger, UI, or deployment changes are made by this document.

## Verified current structure

### 1. Server composition root is oversized

`src/lib/api/commerce.functions.ts` currently contains:
- 29 core account, catalog, inventory, order, route, financial, messaging and notification server-function exports;
- 9 AI task/read/approval server-function exports;
- request/session primitives and account helpers near the top of the same file, including IP/rate-limit helpers, password hashing, cookie parsing/writing, database binding access and current-user lookup;
- direct orchestration of domain calculations, D1 queries/batches, readback and recovery.

The file imports commerce modules and AI modules directly. This makes the API module a composition root for multiple bounded contexts and also a home for infrastructure/session concerns. The problem evidenced here is concentration and mixed responsibility, not a proven runtime defect.

### 2. Commerce domain modules already provide useful seams

The inspected commerce query modules (`catalog-queries.ts`, `customer-order-queries.ts`, `merchant-dashboard-queries.ts`, `stockout-route-queries.ts`) depend on the D1 type and expose query behavior without importing the API module or server bindings. The referral settlement writer depends on the D1 type and explicit settlement collaborators such as D1 batch readback, attribution, snapshot, plan, SQL and route-path contribution modules. It does not import the API module or the Worker binding accessor.

This is a useful one-way dependency direction: API orchestration calls domain/query/writer modules; the reviewed domain modules do not call back into the API composition root.

### 3. AI capability policy is separated from commerce ownership

The capability registry defines read/prepare capabilities with `executionEnabled: false`, role/resource/scope constraints and explicit critical-capability denials. AI task authorization depends on the capability registry, task contract and plain-data snapshot helper. The AI commerce projection module uses type-only imports from commerce read-model modules and maps those types to AI-safe projections.

The inspected direction is therefore:
- API server-function orchestration → AI adapter/policy modules;
- AI projection module → commerce read-model types;
- AI policy/task modules do not import the commerce API composition root or domain writer modules.

This is an architectural boundary worth preserving. AI preparation and read adapters must not become alternate commerce writers.

### 4. Server bindings are a distinct infrastructure adapter

`src/lib/bindings.server.ts` is a server-only adapter around Cloudflare Worker bindings and protected environment variables. The reviewed API module imports it. The reviewed commerce query and settlement writer modules accept database dependencies rather than importing this binding adapter. Preserve dependency injection at the domain boundary.

## Boundary map

| Layer | Current responsibility | Allowed dependency direction |
|---|---|---|
| UI routes/components | Navigation, forms, display and invocation of server capabilities | Server-function exports only |
| Server-function adapters | Input validation, actor/session resolution, authorization, orchestration, response shaping | Auth/infrastructure + domain commands/queries + AI adapters |
| Auth/session infrastructure | Cookie/session, current actor, protected owner/reviewer binding resolution | Infrastructure primitives; no commerce policy ownership |
| Commerce bounded contexts | Catalog, identity, inventory, orders, routes, commissions, referral, Association, TAHAWY, FX and surplus rules | Explicit database interfaces + pure/domain collaborators |
| Commerce read models | Scoped SQL reads and DTO construction | Database interfaces; no UI or AI orchestration imports |
| AI capability/task subsystem | Capability policy, task lifecycle, approvals, audit and safe projections | Pure contracts + read-model types; no direct commerce writes |
| Persistence adapter | D1 bindings, transaction/batch and primary-readback mechanics | Injected into adapters/writers; not imported by pure calculations |

## Refactor seams — proposed, not yet implemented

The safest next architecture step is to split the server-function composition file by capability family while keeping each public server-function export stable for its current consumers. Candidate adapter modules:

1. `api/account.functions.ts`: registration, login, logout, account lookup and shared authenticated-actor resolution.
2. `api/catalog-inventory.functions.ts`: public catalog, merchant listing, product creation/deletion, inventory replenishment.
3. `api/orders.functions.ts`: placement, customer order reads, merchant dashboard/order status and order timelines.
4. `api/stockout-routing.functions.ts`: route discovery, merchant route creation, candidate/history reads and notifications tied to route operations.
5. `api/financial.functions.ts`: reporting FX, owner surplus/policy metadata, TAHAWY claim/read and held referral reserve reclassification.
6. `api/public-communication.functions.ts`: public messages and aggregate public stats.
7. `api/ai-task.functions.ts`: AI read/prepare adapters, task lifecycle, approval, task history/result/audit endpoints.

These are adapter files, not new bounded contexts and not instructions to create separate services. Existing domain writers and query modules remain the owners of their current rules. Keep the existing import path as a compatibility facade only if TanStack Start server-function serialization/build behavior is verified to support the chosen re-export pattern; otherwise migrate all route imports atomically with the split.

## Mandatory invariants for any future split

- Preserve each server-function method, validator, return shape and route import contract unless a separately reviewed API change is approved.
- Resolve authenticated actor and role on the server; UI route guards never grant authority.
- Preserve first-primary session selection where currently required.
- Preserve each existing D1 batch boundary, sentinel rollback, idempotency identity, immutable snapshot and exact primary readback.
- Keep fulfillment and held referral reserve reclassification as distinct operations; do not imply that reclassification pays or releases funds.
- Keep financial writers, read projections and pure arithmetic separate.
- Keep AI capability execution disabled unless an explicit capability and domain-owner authorization process changes it; no AI adapter may write commerce ledgers directly.
- Keep owner and identity-reviewer environment bindings distinct.
- Do not infer unused functions from missing direct route calls. Search all repository callers, tests, dynamic imports and generated references before moving/deprecating an export.
- Do not split by line count alone. Split around capability ownership and dependency direction.

## Recommended implementation order

1. Build an exhaustive server-function caller/test/import inventory for all 38 exports, including indirect/shared-component and test references.
2. Extract shared session/actor resolution only after confirming every call site's database/session requirements; preserve current semantics.
3. Split the lowest-coupling read-only/public adapter family first and verify TanStack server-function build/runtime behavior.
4. Split account/catalog/order/route adapters in small coherent batches, retaining domain writers unchanged.
5. Split financial adapters only after a function-by-function transaction/readback and authorization crosswalk is complete.
6. Split AI task adapters last, with proof that no domain write ownership crossed the boundary.
7. Run typecheck, lint, focused tests, full tests and production-build checks; record exact outcomes. No test result is implied by this plan.

## Open verification items

- Repository-wide references/tests for all 38 server-function exports remain unverified. The five sensitive exports absent from the inspected UI route set are not declared dead.
- The current file's 2,957-line count is a source observation, not a performance or security finding.
- No full static import-cycle tool run is claimed; the reviewed files show a clean one-way direction but this is not an exhaustive repository graph proof.
- No local Bun tests were run in this review.
- CI status must be checked against the resulting commit; prior pending status is not a pass.
- Production D1 applied migration state remains unknown.

## Decision

Adopt the dependency rules and staged adapter split as the target architecture direction. Do not perform the runtime split in this documentation-only pass. The immediate next task is exhaustive call-site/test mapping, followed by the lowest-risk read-only adapter extraction under explicit build/test evidence.


## Test-coupling finding discovered during refactor-readiness review

The test suite contains source-location coupling to `src/lib/api/commerce.functions.ts`, not only behavior-level imports:
- `tests/commerce-security.test.ts` reads the API source and locates handler bodies by literal export markers, including canonical identity review, TAHAWY aggregation read/claim, reporting FX conversion and held referral reserve reclassification.
- `tests/order-fulfillment-idempotency.test.ts` reads the API source directly for placement/fulfillment/cancellation invariants.
- `tests/ai-task-result-api.test.ts` reads the API source and slices the AI read adapter between literal export markers.
- In contrast, writer-focused tests such as `referral-settlement-writer-sqlite.test.ts` import the domain writer directly, and query tests import query modules directly.

This creates a concrete migration constraint: moving handler bodies into new adapter files will break source-inspection tests even if the public export names remain available through re-exports. A split must update each affected source-inspection test in the same change. Prefer replacing fragile positional source slicing with focused module-level tests and/or behavioral server-function integration tests where the runtime harness permits; retain static source assertions only for invariants that cannot be exercised behaviorally, and bind them to the new canonical source file explicitly.

The current test architecture is mixed: domain arithmetic/query/writer tests exercise modules directly, while selected server-boundary tests inspect source text. Do not describe the current suite as full server-function behavioral coverage. The repository tree contains 226 test/spec files, but that count alone does not prove all tests pass or provide complete handler coverage. This was a static inventory; no tests were executed.


## Shared session and binding dependency concentration

A line-level scan of the 2,957-line API module found:
- 38 `createServerFn` registrations (29 core and 9 AI);
- 41 `requireDb()` references;
- 31 `currentUser()` references;
- 8 direct `bindings()` references;
- request-cookie/header access concentrated in the module's shared helpers (`getRequestHeader` and `setResponseHeader`).

The module therefore mixes domain-family orchestration with cross-cutting request infrastructure. This is a stronger reason not to mechanically split handlers by line ranges: each new adapter will need a consistent, server-only database/session dependency contract.

### Safe extraction boundary

The first shared extraction candidate is a server-only request context module that owns:
- database binding resolution and explicit missing-binding failure;
- current session-cookie parsing and current-user lookup;
- response cookie writing for login/logout;
- request-scoped IP extraction only where rate limiting requires it.

Do not blindly export the current `requireDb`/ `currentUser` helpers as generic utilities. Define a narrow contract that distinguishes:
1. an unauthenticated optional actor lookup;
2. an authenticated actor requirement;
3. role-constrained actor requirements;
4. owner/reviewer privileged-binding checks;
5. first-primary D1 session acquisition where the existing handler explicitly uses it.

Preserve cookie attributes, expiry handling, session lookup semantics, rate-limit key construction and failure behavior. The context module must remain server-only and must not be imported by client components or pure commerce/AI domain modules.

### Extraction order adjustment

Before splitting capability-family server adapters, extract and test the request/session context behind a small, stable server-only interface. Then migrate one low-risk read-only adapter family. Keep owner, reviewer and financial handlers on the original path until the context interface has dedicated security tests. This reduces the risk of accidentally changing authentication semantics across 31 current-user call sites.


## Session-context call-site semantics — line-level refinement

A focused scan of every call site refines the earlier counts:
- All 31 `currentUser` call sites pass an explicit database/session object; there are no zero-argument `currentUser()` invocations in the current API module.
- 33 call sites explicitly acquire `requireDb().withSession("first-primary")`.
- Other `requireDb()` uses intentionally do not request a first-primary session, including public catalog/merchant/stats reads and public-message persistence/rate limiting.
- Registration and login both use first-primary for rate-limit/account/session operations; logout uses first-primary for deletion of the current session.
- The current `currentUser(db = requireDb())` default parameter is therefore not exercised by the inspected 31 call sites. Removing or changing it may still affect future callers, so treat that as an implementation decision, not a cleanup assumption.

### Required request-context API shape

Do not create a single helper that silently forces first-primary on every database access. The extraction must preserve an explicit choice between:
- `getDatabase()`: ordinary binding-backed D1 access for existing public/read paths that do not currently request first-primary;
- `getPrimaryDatabase()`: explicit `withSession("first-primary")` access for actor/session-sensitive and mutation paths;
- `getSessionActor(db)`: cookie lookup against the exact database handle supplied by the caller, never an internally reacquired handle;
- `setSessionCookie(...)`: unchanged response header attributes and max-age semantics;
- narrowly scoped request metadata/rate-limit primitives.

The exact names are illustrative; the semantic distinction is mandatory. Avoid hiding session consistency inside actor lookup. The caller must continue to acquire the database handle first and pass that same handle into actor resolution and subsequent protected reads/writes.


## Security primitives that must not be bundled indiscriminately

The same API prelude also owns several security mechanisms that are adjacent to, but not identical with, session resolution:
- `requestIp()` reads Cloudflare's `cf-connecting-ip` header and returns null when absent/blank; registration/login/public-message flows fail closed or stop when an IP cannot be established.
- `incrementRateLimit()` persists counters in D1, removes counters older than two days, and resets a key after a 15-minute window. Registration, login, order placement, public messages and owner policy updates use distinct key construction and thresholds.
- Registration/login hash rate-limit identifiers with SHA-256 before persistence; login also combines IP-wide and IP/account keys.
- Password derivation uses PBKDF2, SHA-256, 100,000 iterations and a 256-bit derived key. Login performs derivation against a dummy salt when the account lookup does not yield a usable credential row, reducing account-enumeration timing differences.

These mechanisms should be separated by responsibility in any future implementation:
1. request metadata adapter (trusted edge header policy);
2. rate-limit persistence service (D1 counter semantics, retention, windows and caller-specific key policy);
3. credential cryptography module (PBKDF2 parameters and dummy-work behavior);
4. session/cookie module (token lookup, expiry and response cookie).

Do not put all four behind a generic `auth.ts` without preserving the distinct contracts. A refactor must retain the exact rate-limit key scopes and thresholds and must not change the trusted-IP policy or credential derivation parameters incidentally. The current pass records these contracts; it does not change them.

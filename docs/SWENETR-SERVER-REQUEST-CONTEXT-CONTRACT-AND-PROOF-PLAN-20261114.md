# SWENETR — Server Request Context Contract and Proof Plan

**Date:** 2026-11-14  
**Status:** Architecture evidence / implementation gate only  
**Scope:** Existing Cloudflare Worker + TanStack Start server-function request context. This document records observed source behavior; it does not authorize extraction, runtime refactoring, schema changes, deployment, or production writes.

## 1. Verified source boundary

### 1.1 Worker bindings

- `src/lib/bindings.server.ts` imports `env` from `cloudflare:workers` and exposes it through `bindings(): AppEnv`.
- `AppEnv.DB` is optional. The file comments state that bindings are present only when opted into through `app.manifest.json`.
- The environment type also declares optional `SWENETR_ADMIN_USER_ID` and `SWENETR_OWNER_USER_ID`; the comments say these identities must be configured as protected Worker variables/secrets and must not come from client input.
- The accessor itself does not validate a request, create a database session, or establish an actor identity.

### 1.2 Database acquisition

- `requireDb()` in `src/lib/api/commerce.functions.ts` reads `bindings().DB` and throws when it is absent.
- `requireDb()` returns the raw D1 binding. It does not itself call `withSession`.
- Several authentication/mutation paths explicitly call `requireDb().withSession("first-primary")`. Examples observed in the source include registration, login, logout and `getAccount`.
- Other call paths use `requireDb()` directly. Therefore, a universal first-primary session guarantee must not be inferred from the helper name or from selected call sites.
- Any operation that must keep authentication reads and subsequent writes on the same D1 session must receive and reuse the exact session-bound handle. Reacquiring a raw DB or independently calling `withSession` is not equivalent proof.

### 1.3 Session identity

- Session cookie name: `swenetr_session`.
- `cookieValue()` reads the request's `cookie` header, locates that cookie, URL-decodes its value, and returns null if absent or malformed.
- `currentUser(db?)` accepts an optional database handle. If omitted, its default parameter invokes `requireDb()` (raw binding, not automatically first-primary).
- The lookup joins `sessions` to `users`, requires `sessions.expires_at > datetime('now')`, and projects only user id, full name, email and role.
- The helper returns null when there is no usable cookie or no matching unexpired session. It does not, by itself, prove tenant membership, resource ownership, administrator status, owner status, or delegated-agent identity.
- The session cookie writer sets `Path=/; HttpOnly; Secure; SameSite=Lax` and a caller-supplied Max-Age. The observed registration/login calls use 30 days. Cookie issuance, rotation, revocation and expiry behavior need dedicated request-level tests before moving the helpers.

### 1.4 Edge request metadata and rate limiting

- `requestIp()` reads `cf-connecting-ip` through TanStack Start's `getRequestHeader`. It returns null for an absent/blank value.
- Registration and login reject the request when this value is unavailable. Do not silently substitute `x-forwarded-for`, an arbitrary client field, or a shared fallback bucket.
- `incrementRateLimit(db, key)` mutates the `rate_limits` table: it prunes rows older than two days, increments or resets a 15-minute window, then reads the count.
- Registration and login explicitly use a `first-primary` session-bound D1 handle before rate-limit work. Their rate-limit key construction and thresholds are endpoint-specific and must remain endpoint behavior, not be hidden in a generic context factory without parity evidence.
- The code hashes rate-limit keys using SHA-256. Raw IP/email values should not be persisted as rate keys.

### 1.5 Separate authorization layers

- The AI task authorization helper is a pure preflight policy: it requires an authenticated human principal matching the actor, a matching tenant, valid time bounds, permitted capability/mode, and resolved resource ownership where applicable. It explicitly denies execute mode.
- `canReadBudgetSurplus` is a separate fail-closed owner-id comparison. Missing/blank actor or configured owner identity denies access.
- These helpers are not interchangeable with `currentUser`. Authentication establishes a session-backed user; domain authorization must still establish role, tenant, ownership, capability and owner-only policy as required by the operation.

## 2. Contract that an extracted server adapter must preserve

1. Execute only in the server runtime; no Worker binding, request header, cookie, D1 handle, session token or secret may leak into client bundles or serialized return values.
2. Resolve Worker bindings from the active request/runtime environment; do not cache request-specific identity or headers globally.
3. Fail closed when D1 is absent.
4. Make the database handle explicit at each operation boundary. If the operation requires `first-primary`, obtain that session once and pass the same handle through authentication, authorization reads and dependent writes.
5. Resolve the session from the request cookie using the existing cookie name/encoding/expiry semantics until a separately approved migration changes them.
6. Treat the authenticated user as a minimal identity projection, not proof of resource access.
7. Keep edge-IP requirements and per-endpoint rate-limit policies explicit; missing trusted metadata must not collapse unrelated visitors into one bucket.
8. Keep owner, administrator, tenant, resource-owner and AI-delegation checks as distinct authorization decisions.
9. Preserve response DTO privacy and TanStack Start transport semantics for GET/POST server functions.
10. Preserve transaction/batch boundaries, idempotency, recovery/readback, audit events and error behavior exactly when a handler is moved.

## 3. Known gaps / not yet proven

- Complete repository-wide caller closure for all server-function exports has not been established. Search results and isolated file inspection are not a proof of a closed import/call graph.
- The current `currentUser(db?)` default can use the raw D1 binding. Each caller must be classified; do not assume every authenticated path uses `first-primary`.
- No single typed request-context object currently appears in the inspected source. This document does not propose silently adding one before all call sites and lifecycle semantics are mapped.
- Worker request metadata authenticity depends on the deployment edge/runtime configuration; source inspection alone does not prove that the header cannot be spoofed in every preview or alternate hosting topology.
- TanStack Start's generated server-function transport, serialization, server/client split and re-export behavior have not been validated by a successful exact-head build in this work slice.
- No request-context equivalence tests, adapter extraction tests, or production D1 tests were run for this document.
- The GitHub code-search index surfaced at least one older commit revision for some search results; search output must be treated as discovery hints, not branch-head evidence. Branch-pinned file reads are the evidence source for the statements above.

## 4. Required proof matrix before any extraction

| Proof ID | Boundary | Required test/evidence | Pass condition |
|---|---|---|---|
| SRC-01 | Runtime isolation | Build/client-bundle inspection | No Worker env, D1, cookie/header helpers or secrets enter client output |
| SRC-02 | Binding resolution | Worker request-context test | Correct request-scoped `env`; missing DB fails closed |
| SRC-03 | D1 session identity | Instrumented D1 handle test | Same `first-primary` handle reaches every required read/write |
| SRC-04 | Cookie parsing | Unit + request tests | Missing, malformed, encoded, duplicate and valid cookie cases match current contract |
| SRC-05 | Session validity | D1 integration tests | Expired/revoked/unknown sessions deny; valid session returns minimal identity |
| SRC-06 | Identity/authorization separation | Domain policy tests | Authenticated user alone never bypasses tenant/owner/resource checks |
| SRC-07 | Trusted edge IP | Worker integration tests | Missing/blank header denies protected rate-limited paths; no untrusted fallback |
| SRC-08 | Rate-limit parity | D1 integration tests | Window reset, threshold, pruning and concurrent attempts preserve endpoint behavior |
| SRC-09 | Transport parity | TanStack Start integration/build test | Method, validator, request context, response and error semantics remain equivalent |
| SRC-10 | Write/recovery parity | Existing commerce regression suites | Batch atomicity, idempotency, exact readback and event conservation remain intact |
| SRC-11 | Security regression | Auth/AI/owner access suites | No cross-user, cross-tenant, role or owner access regression |
| SRC-12 | Exact-head evidence | CI status + build/test logs | All required checks pass on the exact candidate commit; hosted D1 separately evidenced |

## 5. Ordered next work

1. Produce a branch-head caller inventory for each server export, including imports, route/component consumers, tests, and dynamic/indirect references; label incomplete closure explicitly.
2. Classify every `currentUser` call by supplied handle, session mode, authorization follow-up and transaction boundary.
3. Trace every `requireDb` call that participates in multi-step writes or read-modify-write workflows and document exact handle continuity.
4. Map each public server function's HTTP method, validator, return DTO, error behavior and client/server import boundary.
5. Build the request-context proof tests against existing behavior before proposing a shared context abstraction.
6. Reassess the first vertical slice only after caller closure, transport behavior and exact-head build evidence exist.

**Non-claims:** No handler was extracted. No runtime code, schema, financial rule, user journey or production configuration was changed. No tests/build/deployment/merge were performed or claimed by this document.

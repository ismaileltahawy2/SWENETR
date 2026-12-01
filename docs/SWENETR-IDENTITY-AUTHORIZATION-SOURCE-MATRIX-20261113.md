# SWENETR — Identity and Authorization Source Matrix

**Document ID:** SWN-ARCH-CORE-011  
**Version:** 0.1.0  
**Date:** 2026-11-13  
**Status:** Partial source-backed matrix; not a security acceptance or implementation authorization  
**Depends on:** SWN-ARCH-CORE-004 and CORE-10 source reconciliation

## 1. Purpose and evidence boundary

This matrix connects selected current server entrypoints to their observed identity source, authorization predicate, resource boundary, and evidence gap. It is intentionally limited to directly inspected source in the active branch. A listed test file means test source exists; it does not mean that test ran or passed on the current head.

The current system is a role/session baseline, not the proposed multi-business membership and capability model. No new role, membership, verification, service-principal, or agent-principal behavior is implied here.

## 2. Source-backed entrypoint matrix

| Surface / operation | Server entrypoint or source | Identity / authorization evidence | Resource boundary observed | Classification / remaining gap |
|---|---|---|---|---|
| Register | `registerAccount` in `src/lib/api/commerce.functions.ts` | Validated role is limited to customer/merchant/supplier; account and session writes use one `first-primary` D1 session | Creates a new account; no existing business membership is resolved | SOURCE-CONFIRMED for inspected handler; identity proofing and business verification are absent |
| Login | `loginAccount` in `src/lib/api/commerce.functions.ts` | Credential read, rate-limit updates and session creation use one `first-primary` D1 session | Establishes a person session; role is read from current user row | SOURCE-CONFIRMED; MFA, step-up and multi-membership selection are not established |
| Logout | `logoutAccount` in `src/lib/api/commerce.functions.ts` | Session revocation uses `first-primary` | Revokes the current cookie token | SOURCE-CONFIRMED; global session/device revocation policy remains unverified |
| Account self-read | `getAccount` and `currentUser` | Cookie token joins sessions to users and checks expiry; read uses `first-primary` | Returns the authenticated account and current role | SOURCE-CONFIRMED; no business membership or capability projection |
| Public catalog | `listProducts` → `listPublicCatalogOffers` | No authenticated principal required by the public read adapter | Public catalog projection only | SOURCE-CONFIRMED as public read; field-level privacy acceptance remains query-specific |
| Create merchant product | `createProduct` | Authenticates current user on the same `first-primary` session used for writes; requires role merchant | Product/identity writes are scoped to authenticated user | SOURCE-CONFIRMED for inspected path; no business-entity or delegated-staff scope |
| Soft-delete merchant product | `deleteMerchantProduct` | Authenticates merchant on same `first-primary` session; update includes `owner_id = user.id` | Only the authenticated merchant's active product can be paused | SOURCE-CONFIRMED for inspected path; no membership delegation |
| Merchant workspace routing | `workspacePathForRole` in `src/lib/auth/workspace-routing.ts` | Maps the account role to a route only | merchant → dashboard; customer → orders; supplier → supplier | UI navigation only; not an authorization decision |
| AI task preflight | `authorizeAiTask` in `src/lib/ai/task-authorization.ts` | Validates task envelope, authenticated actor identity, tenant, expiry, capability and resource owner | Resource scope is checked against supplied trusted owner map | SOURCE-CONFIRMED pure preflight; it does not dispatch or mutate. Execution remains disabled |
| AI capability registry | `src/lib/ai/capability-registry.ts` | Static allow-list of read/prepare capabilities and role/resource restrictions; critical capabilities are denied | Same-tenant ownership checks for registered resource types | SOURCE-CONFIRMED registry behavior; not a general application authorization engine |

## 3. Current authorization shape

The inspected commerce entrypoints rely primarily on:
1. a session cookie resolved against the `sessions` and `users` records;
2. a coarse account role (`customer | merchant | supplier`);
3. resource ownership predicates in individual handlers/queries (for example, `owner_id = authenticated user ID`);
4. dedicated server-side owner identity checks for protected owner operations; and
5. separate, pure AI capability preflight for the limited AI task surface.

This is a collection of endpoint-level guards. It is not evidence of one universal policy decision point, business membership graph, delegated capability evaluator, legal verification service, or consistent audit-purpose model.

## 4. Test evidence inventory

Relevant checked-in test sources include:
- `tests/account-workspace-routing.test.ts` — role-to-workspace mapping; not an authorization test.
- `tests/ai-task-authorization.test.ts` and `tests/ai-capability-registry.test.ts` — AI preflight and capability constraints.
- `tests/commerce-security.test.ts` — selected commerce security contracts.
- `tests/core-architecture-contracts.test.ts` — structural architecture invariants and non-authorization flags.
- `tests/merchant-product-primary-write.test.ts` — merchant product write session consistency.
- `tests/owner-policy-settings.test.ts` — selected owner policy transaction/audit behavior.

The test names and source presence do not establish complete cross-merchant, cross-business, cross-location, cross-customer, stale-membership, revocation, or role-escalation security acceptance. Exact-head CI must be checked for execution status.

## 5. Confirmed gaps and next bounded work

### P0 — Finish evidence before designing a universal evaluator
- Enumerate every exported server function in `commerce.functions.ts` and classify it as public read, private read, operational write, trust-sensitive, financial-sensitive, or platform-sensitive.
- For each private read/write, record the exact session source, role predicate, tenant/resource ownership predicate, primary/replica consistency, idempotency/precondition, audit evidence and tests.
- Trace owner-only operations separately; do not collapse owner authority into the merchant/customer role enum.
- Identify handlers where authorization is present but the target business membership model cannot yet be represented.

### P1 — Freeze authorization contracts
- Decide whether business memberships can be multiple per person and how active workspace selection is bound server-side.
- Define location/resource grants, staff delegation, expiry/revocation, session invalidation and verification levels.
- Define the policy decision input as principal + action + resource + scope + context + policy + evidence.
- Require deny-by-default and prove cross-tenant/cross-business/cross-customer isolation before migrating any handler.
- Keep AI delegation derived from the authenticated principal; no self-grant or self-approval.

### P2 — Bounded implementation candidate
After the endpoint inventory and owner review, choose one low-risk, non-financial operation whose existing ownership rule is already explicit. Extract its authorization context without changing the current role enum or database schema, preserve the same primary-backed session and SQL ownership predicate, and add behavioral cross-owner denial tests. Do not start with order fulfillment, route rerouting, financial operations, owner policy changes, or supplier commercial writes.

## 6. Explicit non-authorization

This matrix authorizes no schema change, role expansion, membership grant, verification workflow, runtime permission refactor, financial action, migration, deployment, public publication, or AI execution. It records source evidence and the next review sequence only.

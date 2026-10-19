# SWENETR P0 Security and Commerce Remediation Plan

**Prepared:** 2026-10-19  
**Working branch:** `fix/p0-security-and-commerce`  
**Base:** `main`  
**Safety rule:** no direct changes to `main`; no production deployment, production D1 migration, secret changes, or real financial actions during remediation.

## Objectives
1. Protect account/session boundaries and merchant/customer data.
2. Make order creation, inventory changes, cancellation, and status transitions correct under failure and concurrency.
3. Establish a verified, additive database schema path without risking preview/production data.
4. Make automated checks run on pull requests and treat missing CI evidence as unverified, never as success.
5. Preserve existing UI and routes unless a tested fix requires a change.

## Priority order and acceptance criteria

### P0-A — Baseline and branch safety
- Capture the exact base commit and review open draft PRs and current workflow configuration.
- Keep all remediation commits on this branch; use a draft PR for review.
- Acceptance: no changes to `main`, no deployment, and each change has a reproducible verification record.

### P0-B — Database schema and migration safety
- Compare every SQL query in `src/lib/api/commerce.functions.ts` with schema definitions and constraints.
- Review the additive schema proposed in draft PR #7, including foreign keys, role values, money units, order states, indexes, and migration ordering.
- Confirm the platform's actual D1 migration behavior and whether preview and production share a database before any migration is applied.
- Acceptance: clean in-memory SQLite schema tests pass; migration is additive and repeatable; production schema state is verified separately before any deployment decision.

### P0-C — Order/inventory integrity
- Test insufficient stock, simultaneous orders for the last units, failed order insertion, and exact one-time stock restoration.
- Test allowed order transitions only: pending -> accepted -> fulfilled, and pending/accepted -> cancelled; reject repeated or invalid transitions.
- Confirm stock decrement and order/event creation are atomic for the actual D1 runtime.
- Acceptance: no overselling, no stock restoration more than once, no orphaned order events, and tests cover failure paths.

### P0-D — Authorization and session security
- Verify every merchant-only function checks the authenticated server-side role and scopes reads/writes to the authenticated merchant.
- Test cross-merchant product deletion/order mutation, customer/supplier attempts to use merchant endpoints, invalid/expired sessions, logout invalidation, and login throttling.
- Review session token generation/cookie attributes and rate-limit key behavior without exposing secrets or personal data.
- Acceptance: negative authorization tests fail closed; no account can access another merchant's records.

### P0-E — CI and source-level verification
- Ensure pull requests targeting `main` run the verification workflow.
- Run `bun run check:ui`, `bun run check:adapted`, `bun run typecheck`, `bun run test`, and `bun run build` in CI.
- Acceptance: all checks pass on the exact remediation head commit. No test is reported as passed unless a run result is available.

### P1 — Login and production access
- Retest customer, supplier, and merchant login/session redirects and dashboard authorization.
- Investigate the reported Higgsfield passkey/login loop separately from source-level routing; do not call it fixed without a real production browser test.
- Acceptance: documented production smoke test for home, login, account creation, merchant dashboard, and logout when authorized access is available.

### P1 — Product and public-form behavior
- Verify product create/list/search/delete ownership and public contact/suggestion rate limiting.
- Test boundary values and the observed validation error (including the reported “value must be <=” case) against the exact failing request and schema.
- Acceptance: valid flows succeed, invalid inputs return understandable errors, and deleted products are not publicly listed.

### P2 — Product readiness and UX
- Correctly scope language support to languages actually translated; add localization coverage before claiming full multilingual support.
- Label synthesized welcome tones as a prototype or replace them with approved original audio; respect browser autoplay restrictions.
- Retest mobile/desktop parity, counters, search, merchant-only controls, and cinematic black/gold presentation after functional changes.

## Known evidence at plan creation
- Draft PR #7 (`fix/auth-role-redirect-2026-10-19`) is open, unmerged, and not deployed. It proposes role-aware login redirects, an additive commerce schema, schema tests, and a pull-request workflow trigger.
- `migrations/0001_init.sql` on `main` is currently comments/example only; a fresh database may lack tables required by server functions. Actual deployed D1 state has not been inspected.
- The existing source contains rate limiting, role checks, merchant-scoped product deletion, conditional stock decrement, and guarded order status transitions, but these controls require runtime tests, including concurrency and failure-path tests.
- The repository readiness audit reports an earlier adaptation-contract CI failure on `hosting/cloudflare-staging-prep`; it is not proof of the current `main` head's status.
- A previous static/in-memory smoke check described in PR #7 is not equivalent to running the committed Bun tests, a full build/typecheck, D1 migration, or production smoke tests.

## Change log
- 2026-10-19: Created this remediation plan on `fix/p0-security-and-commerce`. No production resources were changed.

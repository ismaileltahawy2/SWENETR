# Commerce Security Test Coverage Audit

Branch reviewed: `fix/termux-verification-defects-20261122`
Review date: 2026-11-23
Scope: the five verification areas requested for the current Termux stabilization work.

## Evidence categories

- **Runtime/SQLite behavior**: a test executes a pure production helper or SQL against SQLite and asserts the resulting state.
- **Mirrored SQL**: a test executes a test-side SQL model of the production batch. This is useful for invariants and races, but is not proof that the production handler invokes the same statements.
- **Source contract**: a test reads source text and checks for required guards/order/SQL fragments. It protects implementation shape but does not execute the server handler.
- **Not yet verified**: no test in the reviewed set establishes the behavior end-to-end.

Do not remove a source-contract test merely because a related SQLite test exists. The two can protect different layers.

## 1. Order placement, stock, cancellation, and idempotency

Relevant tests:
- `tests/order-placement-stock-claim.test.ts` — 12 tests. Covers stock claim, rollback, inactive/deleted product, final-unit concurrency, idempotent retry, uniqueness failure, stale price/owner/currency/canonical identity. Its helper explicitly mirrors the server's atomic batch; classify as **mirrored SQL**, not production-handler execution.
- `tests/order-placement-idempotency.test.ts` — 3 tests against the production identity matcher; covers exact replay identity, changed request fields, and empty referral normalization.
- `tests/commerce-ledger-sqlite.test.ts` — SQLite migration/trigger behavior for order lifecycle, immutable snapshots, ownership, cancellation, stock restoration, and fulfillment preconditions.
- `tests/order-fulfillment-idempotency.test.ts` — SQLite migration behavior for duplicate fulfillment, mutual exclusion, injected rollback, stale snapshots, and required audit events.
- `tests/commerce-security.test.ts` — source-contract checks for unsafe price arithmetic, stock reservation, idempotency binding, soft-delete rejection, merchant ownership, atomic order/session creation, and storefront key rotation.

Decision: retain source-contract checks that assert the production handler's security boundary. Treat the SQLite and mirrored-SQL tests as complementary, not automatic replacements. No production change justified by this review.

## 2. Commission allocation, reserves, and terminal states

Relevant tests:
- `tests/commerce-ledger-sqlite.test.ts` — SQLite migration guards for allocation-before-fulfillment, exact gross/currency matching, commission split, order snapshot immutability, reserve caps, and blocked payout/release.
- `tests/commission-reserve-terminal-states.test.ts` — SQLite tests for immutable allocation/reserve facts, terminal-state enforcement, bucket conservation, 50/20/20/10 split, no double consumption, and payout kill switches.
- `tests/order-fulfillment-idempotency.test.ts` — atomic fulfillment/allocation rollback and audit-event invariants.
- `tests/commerce-security.test.ts` — source-contract checks for the production fulfillment writer, immutable buyer-paid snapshot, reconciliation guard, replay verification, and success only after allocation plus order transition.

Decision: retain the database invariant tests and the production-writer source checks. The database tests validate persisted constraints; the source checks validate that the API reaches those constraints with the required batch ordering and fail-closed handling. No commission policy, rate, pool, reserve, or payout behavior was changed.

## 3. Referral attribution and stockout routing

Relevant tests:
- `tests/verified-referral-attribution-plan.test.ts` — 13 pure planner tests for independent channels, unverified/malformed/cyclic ancestry, executor exclusion, route eligibility, and held pools.
- `tests/stockout-route-referral-attribution.test.ts` — 4 pure tests for prior-merchant inclusion, executor exclusion, continuity, canonical/year consistency, duplicates, cycles, and route length.
- `tests/registration-referral-command.test.ts` — 4 tests for registration referral writes, invalid codes, verified ancestry, atomic rollback guard, and self-referral.
- `tests/referral-v3-fulfillment-settlement-sqlite.integration.test.ts` — 7 SQLite end-to-end settlement tests, including held unverified pools, verified vertical attribution, horizontal stockout beneficiaries, and equal split among prior merchants.
- `tests/commerce-ledger-sqlite.test.ts` and `tests/commission-reserve-terminal-states.test.ts` — persisted attribution immutability and reward/reserve conservation.
- `tests/commerce-security.test.ts` — source-contract checks for supplied referral strings, no unverified individual entitlements, stockout notifications, route-intent binding, three-sale eligibility, three-attempt ceiling, V2 ancestry snapshots, and replay behavior.

Decision: keep the pure planner tests, SQLite settlement tests, and route/API source checks. They validate different layers. In particular, a supplied referral code remains pending until verified attribution evidence exists; no customer horizontal referral path is introduced.

## 4. Authentication, sessions, ownership, and request security

Relevant tests:
- `tests/budget-surplus-access.test.ts` — 3 runtime tests for exact owner identity and fail-closed missing/empty identities.
- `tests/registration-referral-command.test.ts` — 4 tests for registration referral preparation and rollback guards; it does not exercise the complete login/session HTTP flow.
- `tests/commerce-security.test.ts` — source-contract checks for bounded login/registration attempt windows, account-vs-IP limiter clearing, trusted edge IP requirement, HttpOnly/Secure/SameSite cookie flags and bounded lifetime, merchant-scoped reads, merchant ownership on state changes, and atomic account/session persistence before cookie issuance.
- `tests/agent-capability-authorization-runtime.test.ts` covers agent capability authorization, not ordinary user login/session behavior.
- `scripts/test-http-rpc-security.mjs` builds and starts the actual local Cloudflare Worker against disposable local D1, then sends real `/_serverFn/` HTTP requests. Its exercised scenarios verify downstream authenticated RPC behavior with seeded session cookies, CSRF/origin handling, role and merchant ownership, and persisted state after allowed/denied operations. This is **Worker HTTP/RPC integration evidence**, not merely a source-text contract.

Gap: the reviewed set does not yet execute the complete **account authentication lifecycle** through the actual `registerAccount` and `loginAccount` handlers. In particular, it does not establish at runtime that trusted edge-IP extraction, IP/account rate-limit persistence and reset, password verification for known/unknown accounts, atomic user+session+referral creation, successful login session creation, cookie issuance, and logout revocation work together over HTTP. The existing Worker RPC integration test covers requests that already carry seeded sessions; it must not be described as proof of login or registration.

Decision: retain all current authentication source-contract checks and the existing Worker HTTP/RPC integration coverage. Do not weaken edge-IP requirements, cookie attributes, rate limits, CSRF checks, or ownership checks. The next focused improvement is a disposable-D1 HTTP integration case for the real registration/login/logout handlers, including failure-path assertions and cookie attributes. This audit does not claim that lifecycle test has been implemented or passed.

## 5. Owner previews, historical restatement, and Budget Surplus corrections

Relevant tests:
- `tests/commission-rate-restatement-preview.test.ts` — 8 tests including the historical 2.5% preview, immutable preview rows, precision provenance, rounding boundaries, and rollback/retry.
- `tests/budget-surplus-linked-corrections.test.ts` — 21 SQLite tests for independent approval, exact source linkage, partial reversal caps, arbitrary-precision TAHAWY, append-only evidence, and fail-closed terminal events.
- `tests/budget-surplus-access.test.ts` — runtime owner-only access policy.
- `tests/commerce-security.test.ts` — source-contract checks for owner-only/read-only/paginated legacy gap previews, historical restatement preview endpoints, held referral settlement replay/read-back, owner settlement audit, and independent correction approval.

Decision: preserve endpoint source checks as a separate layer from pure calculators and SQLite correction lifecycle tests. No historical order, allocation, reserve, Budget Surplus, or TAHAWY ledger was rewritten.

## Consolidated disposition

1. No reviewed source-contract test was deleted or weakened.
2. No production code or financial policy was changed.
3. Existing behavior tests were mapped to their actual evidence category; mirrored SQL is not described as production-handler execution.
4. Authentication/session end-to-end execution remains the clearest coverage gap.
5. The earlier isolated referral-string assertion was not reproduced as a production defect: the checked source sets a supplied code to `pending`, and the existing verified-attribution planner has dedicated fail-closed tests. Do not alter that policy to silence a transient assertion failure.

## Verification status

This is a repository-source audit only. No Bun/Termux test execution is claimed. Run the targeted tests on the user's Termux checkout after this documentation commit; record actual pass/fail output separately from this audit.

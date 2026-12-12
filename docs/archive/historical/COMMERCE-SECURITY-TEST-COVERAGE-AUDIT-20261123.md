> **ARCHIVED — 2026-12-07.** Historical security coverage snapshot; it does not prove current security acceptance.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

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

The current Worker HTTP/RPC integration script already exercises substantial parts of the actual account lifecycle over disposable local D1:
- registration failure caused by a forced session INSERT error, with proof that the account/session transaction leaves no partial user;
- successful registration, matching persisted session token, and Secure/HttpOnly/SameSite cookie attributes and 30-day Max-Age;
- successful login with the registered password, persisted session, and matching secure cookie;
- incorrect-password rejection without creating a session;
- per-account rate limiting, including blocking a correct password after the threshold;
- IP-wide limiting across distinct account identifiers, remaining active after a successful login;
- fail-closed login when the trusted `cf-connecting-ip` header is empty.

The Worker script now also covers:
- unknown-email login returning the same generic credential denial without creating an account or changing the total session count;
- registration with an unknown referral code being rejected before any account or ancestry row is created;
- registration with a real active referral code (submitted with different letter case) creating the account, initial session, and verified referral ancestry in the same registration flow, with the exact referrer, session provenance, code snapshot, and parent/child role snapshots checked;
- logout returning a cleared secure cookie with `Max-Age=0`, deleting the exact D1 session, and making a subsequent `getAccount` request with the old token unauthenticated.

**Execution evidence:** CircleCI `ci/circleci: verify` succeeded on commit `d82a2b0b83eb1c9bd4f7de3045cc97203d173a11`. The branch's CircleCI diagnostic step explicitly runs `bun run build:cloudflare`, `bun run check:server-transport`, `bun run test:currency-precision-runtime`, and `bun run test:http-rpc-security`; therefore the disposable-D1 Worker integration script, including the new account lifecycle cases, ran in CI on that commit. This is CI evidence, not a claim that the user's Termux checkout ran the test.

Remaining authentication-specific gap: the integration test observes the unknown-email generic denial and unchanged session state, but does not instrument the internal password-derivation call to prove the dummy-hash branch executed. The production handler currently selects the dummy salt for an unknown email and computes the candidate hash before returning the generic denial; source-contract coverage remains relevant for that implementation detail.

Decision: retain all current authentication source-contract checks and Worker HTTP/RPC integration coverage. Do not weaken edge-IP requirements, cookie attributes, rate limits, CSRF checks, or ownership checks.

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
4. Authentication/session end-to-end behavior is now exercised by the disposable-D1 Worker integration script in CI; the dummy-hash execution detail remains a source-level rather than instrumented runtime assertion.
5. The earlier isolated referral-string assertion was not reproduced as a production defect: the checked source sets a supplied code to `pending`, and the existing verified-attribution planner has dedicated fail-closed tests. Do not alter that policy to silence a transient assertion failure.

## Verification status

Repository source was reviewed and the Worker HTTP/RPC integration command passed in CircleCI on commit `d82a2b0b83eb1c9bd4f7de3045cc97203d173a11`. No Bun/Termux test execution by the user is claimed. The subsequent audit-document-only commit does not change the tested script.

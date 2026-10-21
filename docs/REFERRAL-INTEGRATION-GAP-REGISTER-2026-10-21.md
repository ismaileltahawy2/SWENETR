# Referral integration gap register — 2026-10-21

## Verified branch baseline

GitHub Actions run [39527441954 (run 737)](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39527441954) completed successfully on commit `db267b901d39457c409aac05eaa612317c1ef2ae`. All workflow steps passed, including typecheck, automated tests, isolated D1 migrations, Cloudflare Worker build, generated server-function transport inspection, Worker HTTP smoke test against disposable D1, real-HTTP server-function mutation tests, and production bundle build. This run includes the duplicate-fulfillment retry and cancellation-after-fulfillment checks added to the test script. It verifies the tested branch snapshot and disposable local D1; it does not prove the live Higgsfield deployment is fixed or that generation-tree/merchant-reroute commission entitlements are fully integrated.

Earlier runs remain useful for their own checked-out snapshots: [run 729](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39526841164) covered the forced order-insert failure rollback scenario, and [run 732](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39527215460) covered the exhaustive dual-attribution arithmetic tests. Do not imply a run covers commits newer than its checked-out SHA.

## Approved business rules to preserve

- Account signup attribution is independent of the selected account role. Current roles are customer, merchant, and supplier; company/business role is deferred.
- Signup attribution alone never creates an earning or payout.
- Platform commission remains 1% of eligible gross sale value, allocated 50% project / 40% referral mechanisms / 10% merchant association pool.
- When both generation-tree and merchant-reroute mechanisms qualify for the same completed eligible deal, split the existing 40% referral bucket evenly between them. Never charge the platform commission twice.
- If only one referral mechanism qualifies and the other is conclusively ineligible, the qualifying mechanism receives the entire existing 40% referral bucket. If both qualify, split that bucket evenly; if both are conclusively ineligible, send it to budget surplus once. If either decision is unresolved or lacks independent evidence, hold the bucket for review.
- A cancelled order creates no commission allocation, reserve, or surplus entry. Proven unearned amounts go directly to budget surplus; unresolved eligibility remains held for review.
- No payouts, production migration/deployment, or merge without explicit authorization.

## Integration gaps requiring implementation and tests

1. **Role matrix and self-referral policy:** Test referral owners with customer, merchant, and supplier roles without rewriting the buyer's role. Decide and explicitly encode the self-referral rule before enabling rewards; do not infer it.
2. **Signup-to-sale relationship:** Keep signup introduction records distinct from per-deal attribution. Define and test the approved evidence needed before a signup referrer can qualify for a specific completed sale; do not infer entitlement from signup alone.
3. **Generation-tree and merchant-reroute evidence:** Persist separate, immutable per-order attribution facts with rule version and qualification decision. Test each mechanism alone, both together, neither, cancellation, and reversal. The arithmetic helper alone is not integration.
4. **Ledger conservation and idempotency:** For each eligible fulfilled order, prove allocations equal the 1% commission exactly, the 50/40/10 buckets conserve every minor unit, and retries do not create duplicate allocations/reserves/rewards.
5. **Reversal and reconciliation:** Define how a refunded, returned, disputed, or otherwise reversed completed sale reverses or adjusts each commission/reward/reserve/surplus ledger entry without duplicate effects.
6. **Review and surplus boundaries:** Keep uncertain claims held. Transfer to budget surplus only when the amount is confirmed unearned by every party under the approved rules.
7. **Production separation:** Test deployment/login-loop separately; a successful build is not a live-site smoke test.

## Acceptance checklist

- [x] Actual checkout handler test with valid, invalid, and absent referral codes over built Worker HTTP transport and disposable D1.
- [x] Database-resolved owner ID and canonical code persisted for valid referral; invalid code leaves stock/order/event/attribution unchanged; absent code creates no attribution.
- [x] Forced order-insert failure rollback scenario passed in run 729.
- [x] Cancellation/fulfillment terminal-race and stock restoration checks passed in the earlier disposable-D1 HTTP test run.
- [x] Dual-attribution arithmetic helper tests exhaustively verify conservation and odd-unit remainder; covered by successful CI run 732.
- [x] Duplicate fulfillment retry and cancellation-after-fulfillment HTTP checks passed in run 737 on commit `db267b901d39457c409aac05eaa612317c1ef2ae`.
- [x] Full CI workflow passed on exact head `0f8bb4599b6c9e3a23486ef95c2cabe0196d9ba5` in run `39535615733`, including typecheck, automated tests, isolated D1 migration smoke test, Worker build/HTTP smoke test, mutation tests, concurrent checkout stock reservation, and production bundle build.
- [ ] Independent immutable evidence for each qualifying referral mechanism.
- [ ] Explicit self-referral policy (business rule not yet decided; do not infer).
- [x] Schema and isolated-D1 HTTP tests verify customer, merchant, and supplier referral owners can introduce accounts without changing the referred account role, and signup attribution alone creates no commission allocation/earning; covered by CI run `39535615733`.
- [ ] Persisted commission ledger conservation and full reconciliation workflow tests.
- [x] Migration 0013 rejects ledger `adjustment` entries until authorization, linkage, and cumulative-limit rules are implemented; schema and isolated-D1 guard assertions passed CI run `39535615733`.
- [x] Database guards and isolated-D1 tests require a full earning reversal to match the original amount and reject a second reversal, cross-allocation reversal, cross-mechanism reversal, and partial reversal; covered by CI run `39535615733`.
- [ ] Live deployment/login-loop verified separately; no production deploy was performed.
- [ ] No merge or payout performed without explicit authorization.

## Current status

- **CI / terminal-state safety:** run 737 passed on commit `db267b901d39457c409aac05eaa612317c1ef2ae`: https://github.com/ismaileltahawy2/SWENETR/actions/runs/39527441954. This includes duplicate fulfillment retry and cancellation after fulfillment checks.
- **Checkout referral end-to-end:** valid, invalid, and absent code cases pass through the actual built `placeOrder` HTTP transport against disposable local D1, with persisted-state assertions.
- **Atomicity and concurrency evidence:** disposable-D1 tests cover forced order-insert rollback, terminal-state races, duplicate fulfillment, cancellation after fulfillment, and two concurrent real-HTTP checkout requests competing for limited stock. In the concurrent test, exactly one request succeeds and persisted stock/order/event counts are asserted. These are test-environment results, not proof of production deployment behavior.
- **Commission arithmetic:** exact integer allocation and dual-attribution split conservation have tests; the split helper does not establish who qualifies.
- **Ledger reversal guard:** migrations 0012 and 0018 enforce full-amount, once-only reversals tied to the same beneficiary, currency scale, allocation, and mechanism. Isolated-D1 tests reject partial, duplicate, cross-allocation, and cross-mechanism reversals. CI run `39535615733` passed these migration and regression gates on exact head `0f8bb4599b6c9e3a23486ef95c2cabe0196d9ba5`.
- **Commission mechanism integration:** still open. The approved single-mechanism/full-bucket rule is documented and covered by pure arithmetic tests, but fulfillment still supplies `unresolved` for both mechanisms until independent evidence is persisted and connected to beneficiary-ledger entries. No claim is made that final entitlement decisions, complete ledger conservation, reconciliation, or payouts are complete.
- **Safety boundary:** uncertain referral claims remain held for review; only confirmed unearned amounts go to budget surplus. No production deployment, merge, or payout was performed.

This document records implementation and verification based on code review and the exact CI results above. Passing CI does not by itself establish that every unchecked business-rule or financial-ledger requirement is complete.


## Exact-head verification checkpoint — 2026-10-21 02:58 UTC

CI run `39535615733` completed with conclusion `success` on exact code head `0f8bb4599b6c9e3a23486ef95c2cabe0196d9ba5`. All 14 workflow verification steps passed, including UI/adaptation contracts, TypeScript, automated tests, isolated local D1 migrations, Cloudflare Worker bundle build, generated server-function transport inspection, built Worker HTTP smoke test against disposable local D1, unauthenticated server-function mutation over real HTTP, and production bundle build.

This checkpoint supersedes any earlier “CI pending” wording above for this exact head only. It verifies CI and an isolated disposable database, not live deployment, production D1, or business entitlement readiness.

The referral integration remains blocked on trusted, server-derived and persisted evidence for generation-tree and merchant-reroute sale eligibility; explicit self-referral policy; atomic evidence-backed decision-to-beneficiary-ledger writes; complete conservation/idempotency/reversal/reconciliation tests; and separate live login/deployment verification. Fulfillment continues to create audit-only unresolved decision rows and hold the entire referral share. No merge, production deployment/migration, reserve release, or payout is authorized.


## Concurrent checkout verification correction

The direct built-Worker HTTP concurrency test is present in `scripts/test-http-session-security.mjs` as `HTTP-CHECKOUT-08`. It sends two simultaneous checkout requests for quantity 4 against stock 5, then asserts exactly one successful request, stock 1, one order, total ordered quantity 4, and one order event. This check passed in CI run `39535615733` on exact head `0f8bb4599b6c9e3a23486ef95c2cabe0196d9ba5`. The separate trusted referral-entitlement and beneficiary-ledger integration gaps remain open.


## Implementation contract for trusted referral evidence — 2026-10-21

This is an engineering acceptance contract, not a new commission policy. It intentionally does not decide who qualifies, how many generations count, or what constitutes a successful alternative route; those business rules must be explicitly approved before implementation can auto-settle funds.

### Evidence must be created by the system, not supplied as a claim

For each mechanism, the future evidence adapter must return a persisted, immutable, server-generated evidence record with:
- a unique evidence ID and stable idempotency key;
- the exact order and commission-allocation IDs;
- the mechanism name (`generation_tree` or `merchant_reroute`);
- the relevant actor/beneficiary IDs and the relationship or route-event IDs that the system actually observed;
- an explicit event type and authoritative event timestamp;
- the source subsystem and schema/rule version;
- a verifiable link to the underlying event record, plus a recorded decision reason.

A user-entered referral code, signup attribution row, client-side flag, or free-form evidence string alone is not trusted proof. A missing event, conflicting event, unverifiable reference, or incomplete order binding must yield `unresolved`, not `does_not_qualify`.

### Required transaction boundary

The future settlement operation must, atomically and idempotently:
1. load the completed eligible sale and its immutable allocation;
2. load and validate persisted evidence for both mechanisms, including order/allocation binding and any approved self-referral restriction;
3. append immutable decision revisions with evidence references and rule version;
4. apply the already-approved 40% referral-bucket matrix and conserve every minor unit;
5. create beneficiary earnings only for evidence-backed `qualifies` decisions, with unique idempotency keys and matching mechanism/beneficiary/allocation/currency;
6. preserve held funds for any unresolved/conflicting mechanism and record surplus only when the approved matrix conclusively permits it;
7. verify ledger/reserve/surplus conservation and leave all prior immutable records intact.

If any step fails, the operation must roll back as a unit; a retry must not duplicate decisions, earnings, reserves, or surplus. Corrections append revisions and use explicit reversal/reconciliation records rather than editing history.

### Acceptance tests required before any financial release

- Forged/client-supplied evidence and signup-only attribution cannot create qualifying decisions or earnings.
- Evidence for another order, allocation, beneficiary, or mechanism is rejected.
- Missing, conflicting, stale, or unverifiable evidence keeps the entire referral bucket held.
- Each approved decision matrix case conserves the bucket exactly, including odd minor units.
- Replayed/concurrent settlement creates one final decision set and one ledger effect.
- A ledger-write failure rolls back decision/settlement writes and preserves the held amount.
- Revisions are sequential, immutable, audited, and cannot make cumulative qualifying amounts exceed the referral bucket.
- Full reconciliation verifies allocation = qualifying earnings + held reserve + approved surplus for the referral bucket, with currency scale handled exactly.
- No payout route can consume held funds; self-referral remains blocked from auto-settlement until its policy is explicitly approved.

Current state: these requirements define the implementation gate; they do not claim the evidence adapters or atomic settlement workflow already exist. Keep production payouts disabled until code, isolated-D1 tests, review, and separate deployment authorization are complete.

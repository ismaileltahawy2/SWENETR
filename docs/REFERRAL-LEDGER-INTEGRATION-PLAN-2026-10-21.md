# Referral decision → beneficiary ledger integration plan — 2026-10-21

Status: implementation gate; not a payout authorization.

## Current verified baseline

- CI run [39532166302](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39532166302) passed all 14 verification steps on `01a685158ecf19619072a169600c9088c166539b`, including the real-HTTP session/security suite and production bundle build.
- Referral decision matrix is implemented as pure arithmetic and covered by unit tests.
- Migrations 0014–0016 provide append-only decision records, evidence constraints, per-mechanism sequential revisions, and nonblank audit metadata.
- Current fulfillment records two audit-only `unresolved` decision rows (one per mechanism) in the same D1 batch as allocation and order fulfillment, then holds the entire referral share. These rows have zero amount, no beneficiary, no source evidence, and explicitly state that the trusted evidence adapter is not implemented. They do not create beneficiary-ledger earnings or authorize payouts.
- Isolated-D1 coverage now asserts the two unresolved rows and their metadata, batch rollback on stale Association eligibility, no beneficiary-ledger earnings for unresolved referrals, and no duplicate allocation/decisions/reserve on a repeated fulfillment attempt. The newest assertions must pass CI on the exact current head before they count as verified.
- This plan does not mark the financial lifecycle complete and does not authorize settlement or payout.

## Blocker that must not be guessed

The repository currently does not establish a trusted, persisted source of evidence for both:
1. generation-tree sale entitlement; and
2. merchant-reroute / alternative-route sale entitlement.

A signup referral code is not sale-level proof. Missing attribution is not proof of ineligibility. The implementation must identify the authoritative order/reroute event and beneficiary for each mechanism before it can write a qualifying decision. If either source is missing, stale, contradictory, or not independently verifiable, keep the existing referral bucket held.

## Required implementation sequence

Within the same atomic D1 batch as the allocation and fulfillment transition:

1. Derive a versioned decision for each mechanism from authoritative persisted order/reroute evidence. Do not accept client-submitted beneficiary IDs or decision values.
2. Replace the current audit-only unresolved placeholder rows with evidence-backed decision writes: append revision 1 (or the next sequential revision for an explicit reviewed correction) to `referral_entitlement_decisions`, with a nonempty source evidence reference, reason code, rule version, currency, and unique idempotency key. Never convert a placeholder to a qualifying decision by updating it; the table is append-only, so any reviewed outcome must be a new sequential revision.
3. Apply the approved decision matrix to the single existing `referral_share_minor` bucket. When either mechanism remains unresolved, write one referral reserve for the whole bucket and no earning entries.
4. When one or both mechanisms qualify and the other is conclusively ineligible, create only the entitled earning entries. When both qualify, split the one bucket equally; give an indivisible minor unit to generation-tree. When both are conclusively ineligible, record one surplus entry. Never create a second commission bucket.
5. Convert minor units to ledger internal units exactly using integer/BigInt arithmetic and the schema's fixed `100000000` units-per-minor-unit rule. Never use floating-point currency arithmetic.
6. Use deterministic idempotency keys tied to allocation + mechanism + decision revision/ledger fact. Duplicate requests must not duplicate decisions, ledger earnings, reserves, surplus entries, or order events.
7. Keep ledger rows immutable. Refund/return/dispute handling must use separately governed compensating reversals linked to the original earning and must prevent repeated or cross-beneficiary reversals.

## Required isolated-D1 acceptance tests

- Valid evidence for both mechanisms: exactly one commission allocation; the two earnings sum to the existing referral bucket; platform shares still sum to the single 1% commission.
- Only generation-tree qualifies and merchant reroute is conclusively ineligible: generation-tree receives the entire existing referral bucket.
- Only merchant reroute qualifies and generation-tree is conclusively ineligible: merchant reroute receives the entire existing referral bucket.
- Either mechanism unresolved: whole referral bucket held; no referral earning or surplus entry.
- Both mechanisms conclusively ineligible: one surplus entry for the full bucket, no beneficiary earning.
- Missing/contradictory evidence: held, never inferred ineligible.
- Replayed fulfillment and concurrent fulfillment: one allocation and one set of decision/ledger facts.
- A failed later statement rolls back earlier decisions, ledger rows, reserve/surplus rows, and the order transition.
- Sequential reviewed revision preserves prior evidence and cannot cause cumulative latest entitlements to exceed the bucket.
- Multiple partial reversals may reference one original earning, but their cumulative amount must never exceed that earning. Each reversal is a separate append-only, idempotent entry and must match the original beneficiary, currency scale, allocation, and mechanism. A full reversal is valid only when the cumulative reversed amount equals the original earning.
- Self-referral remains blocked from automatic settlement until the project owner approves an explicit policy.

## Release gate

Do not remove the fail-closed hold in `src/lib/commerce/fulfillment.ts` until trusted evidence adapters, atomic evidence-backed decision + ledger writes, and the isolated-D1 tests above are implemented and pass CI on the exact head. The current unresolved placeholder records are audit evidence of the hold, not proof of entitlement. Do not merge PR #15, deploy production migrations, release reserves, or pay beneficiaries as a side effect of this plan.

## Reversal policy consistency hardening — awaiting CI

- **Historical note — superseded by the owner-approved policy below:** this earlier implementation required one full reversal and rejected partial amounts. Do not treat that rule as current policy.
- The current pure ledger-slice validator permits multiple partial reversals and uses exact `BigInt` arithmetic to reject a cumulative total above the original earning. This validator is not a transaction or concurrency guard; callers must load the complete slice and make validation plus insertion atomic.
- The current migration `0017_partial_beneficiary_reversals.sql` replaces the full-only trigger with a single-reversal upper-bound and identity/scale guard. Migration `0018_reversal_allocation_mechanism_match.sql` also requires matching allocation and mechanism. Neither trigger alone enforces the cumulative cap across prior reversals.
- The earlier tests rejecting partial and second reversals are historical and must be replaced by cases covering valid partial reversals, exact-total reversal, over-cumulative rejection, idempotency, and concurrent attempts. Do not claim those new writer-level cases pass until implemented and run on the exact branch head.

- Follow-up hardening also makes the pure validator reject blank entry/beneficiary IDs, blank idempotency keys or scale versions, malformed currency/exponent values, noncanonical units-per-minor-unit, and unknown runtime entry kinds. This mirrors key database constraints before reconciliation; exact-head CI remains pending.


- Currency validation now requires exactly three uppercase ASCII letters (for example, `EGP`) rather than any three characters. Regression cases reject lowercase codes and whitespace-padded values. This prevents malformed currency labels from entering the reconciliation helper; exact-head CI is still required.

- Added migration `0017_canonical_ledger_currency.sql`: D1 now rejects new beneficiary-ledger rows whose currency is not exactly three uppercase ASCII letters, matching the pure validator. Existing immutable rows are not rewritten. The migration and recent validator changes still require exact-head CI and migration-suite verification before merge/deploy.

- Added migration `0018_reversal_allocation_mechanism_match.sql`: a new reversal must match the original earning's exact allocation and mechanism, in addition to existing beneficiary, currency-scale, full-amount, and once-only checks. This closes a cross-allocation/mechanism mismatch at the database boundary. Exact-head migration/CI verification remains required; no release is authorized.

## Added database-level reversal mismatch regression gate

Before migration `0018_reversal_allocation_mechanism_match.sql` can be accepted, isolated-D1 migration tests must prove:

- a full reversal matching the original earning's beneficiary, currency scale, allocation, and mechanism is accepted once;
- a reversal referencing an earning from a different allocation is rejected;
- a reversal using a different mechanism from its original earning is rejected;
- mismatched beneficiary/currency, a single reversal larger than the original, mismatched allocation/mechanism, and duplicate idempotency keys are rejected; partial amounts are allowed;
- a rejected reversal leaves the original earning and all other ledger rows unchanged.

The migration has been authored but these exact migration-level cases have not yet been executed against the current branch head. Treat the control as implemented in source, not verified in runtime, until the migration suite and CI pass.

### Local-D1 regression harness added (execution pending)

`scripts/test-http-session-security.mjs` now includes a migration-backed local-D1 regression section. It seeds isolated ledger fixtures, requires a valid full matching reversal to succeed, requires cross-allocation and cross-mechanism reversals to fail, and checks the rejected attempts leave the fixture row count unchanged. The test code is committed; it has **not yet been executed** against the current branch head, so it is not a passing test result.

### Regression fixture correction and expanded cases

The local-D1 fixture now explicitly links the accepted reversal to its original earning via `reverses_entry_id`. Additional negative cases require rejection of over-original amounts and allocation/mechanism mismatches; partial amounts are allowed, and duplicate reversal attempts must be governed by idempotency keys and the cumulative cap. The harness still needs exact-head execution before any passing status can be claimed.


## Exact-head verification update — 2026-10-21 02:59 UTC

CI run `39535615733` passed all 14 workflow verification steps on code head `0f8bb4599b6c9e3a23486ef95c2cabe0196d9ba5`. This includes the isolated D1 migration suite, built Worker HTTP entry, actual server-function transport, unauthenticated mutation/session tests, reversal constraints, and production bundle build.

The concurrent checkout gate is already implemented as `HTTP-CHECKOUT-08` in `scripts/test-http-session-security.mjs`: two concurrent real HTTP checkout requests each request quantity 4 against stock 5; the test requires exactly one success and persisted state of stock 1, one order, total ordered quantity 4, and one order event. It passed on that exact CI head. This closes the test-coverage gap for this particular scenario, but does not establish live production behavior.

The remaining financial release blockers are unchanged: trusted persisted sale-level evidence for both mechanisms; an owner-approved self-referral policy; atomic evidence-backed entitlement decisions and beneficiary-ledger earnings; complete conservation, idempotency, reversal and reconciliation coverage; and separate live deployment/login verification. Keep uncertain referral funds held. No merge, deployment, reserve release, or payout is authorized by this verification.


## Owner-approved partial-reversal policy and implementation gap — 2026-10-21 04:04 UTC

The project owner explicitly approved multiple partial reversals. For each original earning, the sum of all reversal entries must be no greater than the original amount. Each reversal is a separate append-only record with its own idempotency key and must match the original beneficiary, currency scale, allocation, and mechanism. This policy supersedes earlier statements in this document that required full-only reversals.

Verified source facts on branch `fix/fulfillment-allocation-atomicity`:
- `validateBeneficiaryLedgerReversals` checks cumulative amounts with `BigInt` for the complete supplied slice.
- Migrations `0017_partial_beneficiary_reversals.sql` and `0018_reversal_allocation_mechanism_match.sql` guard single-reversal amount/identity/scale and allocation/mechanism matching.
- `fulfillAcceptedOrder` currently creates commission allocations and unresolved referral decisions/reserves; it does not write beneficiary-ledger earnings or reversals.
- The pure validator and the two database triggers do **not** establish a concurrency-safe cumulative cap. No completed transactional beneficiary-ledger reversal writer has been identified in the reviewed fulfillment path.

Latest checked CI run `39541419649` completed successfully with all 14 verification steps. This verifies the checked build/test suite at that run's head, not the missing cumulative-cap writer or its concurrent execution behavior.

Next implementation gate: identify the authoritative original-earning write path and D1 transaction boundary; implement idempotent append-only reversal insertion with a concurrency-safe cumulative cap using exact integer arithmetic (never SQLite `SUM/CAST` on arbitrary-precision `amount_units` text); add tests for partials, exact-total, over-cumulative, duplicate retries, concurrent reversals, and rollback; then rerun CI on the exact resulting head. No merge, deployment, reserve release, or payout is authorized.


## Follow-up verification and D1 batch guard requirement — 2026-10-21

- Exact tested commit `823cfc39094d4353ec7588f3d8b642938e3274e8` passed CI run `39543303267`, including the unauthenticated server-function mutation over real HTTP and the existing production bundle build. This is isolated automated evidence, not production verification.
- A later documentation-only commit `19d5c65df66361b68a45e6690040e76c36ca1faf` clarified the D1 batch edge case: a conditional statement that affects zero rows does not itself throw an SQL error and therefore does not guarantee later statements are skipped.
- The future reversal writer must make the reversal INSERT itself conditional on a database-enforced active operation token tied to the exact original earning and expected guard version. A stale/absent/consumed token must cause the INSERT to fail and roll back the entire batch. The writer must inspect each statement's metadata and fail closed on unexpected change counts.
- The newer clarification is documentation-only and has not received its own CI run. The exact-head CI result above refers to the earlier tested commit, not the later docs commit.
- Required before implementation approval: an isolated Worker/D1 concurrency test proving competing partial reversals cannot exceed the original earning, same-key retries are deterministic, mismatched payloads conflict, direct insert bypasses fail, and failed batches leave guard and ledger unchanged.

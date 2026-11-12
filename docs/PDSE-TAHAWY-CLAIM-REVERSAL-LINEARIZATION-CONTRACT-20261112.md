# PDSE TAHAWY Claim/Compensation Linearization Contract — 2026-11-12

## Status

**Design-only concurrency contract.** This document does not authorize a compensation writer, source-state transition, payout, conversion, production mutation, or migration deployment. The existing API and migration guards remain unchanged.

## Scope and current implementation

The scope is the TAHAWY aggregation-choice book in migration `0072`, its source eligibility guards (`0077`, `0117`, `0152`), source compensation prerequisite (`0079`), Association paired-projection barrier (`0157`), and Referral Tree terminal-state barrier (`0160`).

The current endpoint `recordMyTahawyAggregationChoice`:
- uses a `first-primary` session;
- rejects the direct-live-currency route;
- reads and validates source beneficiary, held state, fulfilled order, amount, currency, precision, and paired Association state;
- inserts one immutable claim row;
- reads back the exact claim and checks that no compensating reversal exists;
- repeats source and claim checks for normal idempotent replay and ambiguous-insert retry.

The aggregation book has one claim per source and at most one exact compensating reversal per claim. The reversal row does not delete or rewrite the historical claim. Association source reversal remains blocked by the paired-projection guard. Referral Tree terminal transitions remain blocked by the reviewed-controls guard.

## Required event-order semantics

The contract distinguishes **historical claim acceptance** from **current active entitlement**.

1. A claim is accepted only at a successful primary readback that proves the exact immutable claim row exists, the source is still eligible, the order is fulfilled, the Association paired row (when applicable) is held, and no compensating reversal references the claim.
2. That successful readback is the claim operation's linearization point. It proves the claim was valid at that point in the observed primary history; it does not promise the source can never be compensated later.
3. A later exact compensation is a subsequent immutable event. It retires the claim for current-active purposes but does not invalidate or erase the historical fact that the claim was accepted earlier.
4. If compensation is already visible before the claim's acceptance readback, the API must fail closed and must not acknowledge the claim as active.
5. Every current-state read model must derive active claim state from both the original claim and the absence of its compensating reversal, plus current source-family eligibility. It must never infer current active status from the existence of the original claim alone.
6. A caller retrying an old idempotency key after compensation receives a non-success response for active replay. Historical audit/read models may still display the original claim and its reversal as paired facts.
7. No endpoint may use a stale pre-insert source snapshot to acknowledge an ambiguous write. The retry must re-read the source and all paired evidence from the primary session.

## Atomicity and transaction boundary required before a compensation writer

A future source-family compensation writer must be a separate, reviewed implementation. Its database write unit must atomically bind:
- authenticated actor and approved authorization evidence;
- the exact original claim and source entitlement identity;
- the exact compensation amount and original currency/precision provenance;
- the unique compensation idempotency identity;
- any paired Association minor-unit and TAHAWY legs;
- the source-family transition, only where the family-specific policy permits it;
- immutable audit evidence and the required conservation checks.

The writer must use a single database atomic write unit for all related mutations. A partial success across the TAHAWY and Association minor-unit projections is forbidden. Before any source transition, database guards must verify the exact required compensating facts. After commit or ambiguous acknowledgement, a first-primary readback must prove the complete event set and exact conservation before success is returned.

A readback that observes a later compensation after an earlier accepted claim is not a rollback of the claim. It is evidence that the claim is now retired. The API response and read models must preserve that temporal distinction.

## Required race and recovery test matrix

| Schedule | Required result |
|---|---|
| Claim write, exact readback, then compensation write | Claim operation may return accepted; subsequent current-state read reports retired |
| Compensation write, then claim readback | Claim acknowledgement fails closed |
| Claim batch commits but acknowledgement is lost; retry reads exact claim with no reversal and active source | Exact idempotent replay only |
| Claim batch commits; compensation commits before retry readback | Retry does not return active success |
| Association compensation has only one projection | Transaction rejected; both projections remain unchanged |
| Duplicate compensation key and exact payload | One immutable compensation; exact replay only |
| Same key with changed claim, amount, actor, or provenance | Conflict; no additional financial fact |
| Competing compensation requests exceed original amount cumulatively | At most one valid bounded outcome; no over-compensation |
| Readback unavailable or incomplete after ambiguous commit | Unverified/fail-closed; no success inferred |
| Historical read after compensation | Both immutable facts remain visible and linked; claim is not shown as currently active |

Tests must cover deterministic event ordering and failure injection. SQLite tests are useful for schema constraints and transaction rollback, but they do not prove hosted D1 concurrency behavior. A hosted D1 test is required before claiming the production concurrency contract is verified.

## Explicit non-goals and blockers

- This contract does not create a partial/full compensation policy or decide refund/chargeback allocation.
- It does not establish a payout ledger, external provider evidence, or paid/unpaid beneficiary state.
- It does not authorize any live-currency settlement, SWENETR issuance, or wallet transfer.
- It does not permit weakening migrations `0157` or `0160`.
- Source-time currency-definition provenance and the source-family authorization matrix must be established before a production compensation writer is considered.
- No production D1 transaction/race test has been demonstrated by this contract.

## Acceptance gate

Implementation remains blocked until the owner-approved accounting and authorization decisions exist, the atomic write/readback design is reviewed against the actual Cloudflare D1 execution model, the full race matrix is covered, and hosted D1 evidence demonstrates the required ordering and lost-ack behavior.

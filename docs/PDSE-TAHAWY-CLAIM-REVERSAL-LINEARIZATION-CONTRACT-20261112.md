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


## Cloudflare D1 execution semantics cross-check — 2026-11-12

The current Cloudflare Workers D1 documentation clarifies the execution model relevant to this contract:

- Each individual D1 database is single-threaded and processes queries one at a time (Cloudflare D1 FAQ: https://developers.cloudflare.com/d1/reference/faq/).
- The Workers Binding API documents that `D1Database.batch()` executes its statements sequentially and non-concurrently as one SQL transaction; a statement failure aborts/rolls back the batch (https://developers.cloudflare.com/d1/worker-api/d1-database/#batch).
- `withSession("first-primary")` directs the first session query to the primary instance; subsequent queries in that session are sequentially consistent, but this is not a transaction spanning the whole session (same D1 Database API page, `withSession()` section).
- The claim endpoint currently inserts the claim in one SQL statement. The BEFORE INSERT guards in 0117, 0152, 0181, and 0182 evaluate source/order/paired-projection eligibility in that same statement. The API's earlier reads are not relied upon as the final concurrency guard.
- The claim insert and final readback are separate operations. Their event order is therefore interpreted as follows: if a reversal is committed before the final readback, the readback must not acknowledge an active claim; if it is committed after the readback, the claim was accepted first and is subsequently retired. This preserves temporal truth without requiring the claim and its future reversal to be one transaction.
- Source and paired-projection state transitions are constrained by the source-family guards; the Association minor-unit projection remains locked even after a TAHAWY-only reversal because that reversal is not the missing paired compensation workflow.

This official execution model supports the intended ordering argument for D1's single database. It does **not** constitute a hosted production-D1 concurrency test, prove that an unreviewed future writer is correct, or authorize financial changes. Any future multi-row/multi-ledger compensation writer must use one D1 `batch()` with all dependent writes and guards in the same atomic batch, then perform exact first-primary/session-consistent readback. The hosted integration test remains a required release gate for that future writer.


### Additional database invariants supporting the event order

- Migration `0010_order_state_machine.sql` makes `fulfilled` terminal. Migration `0012_allocated_order_cannot_be_cancelled.sql` independently blocks cancellation after a commission allocation exists. A TAHAWY claim requires a fulfilled order and the source order already has its allocation, so the order cannot subsequently be cancelled through the database state machine.
- Referral Tree and Association TAHAWY source facts are immutable; their source status transitions are separately guarded. Migration 0181 also prevents the paired Association minor-unit row from leaving `held` after any TAHAWY claim, including after a TAHAWY-book reversal, until a reviewed paired workflow exists.
- Migration 0182 binds Referral Tree claims to the exact held source amount, minor-unit amount, currency, and beneficiary. Migration 0181 binds Association claims to the exact held TAHAWY source and paired minor-unit amount/currency/allocation/order/merchant context.
- Therefore the initial API source reads are advisory/authorization context; the insert-time triggers enforce the mutable eligibility predicates at the database statement boundary. The post-insert first-primary/session-consistent readback resolves whether a compensating book event was ordered before or after claim acknowledgement.


## Source-time currency precision snapshot — 2026-11-12

Migration `0183_tahawy_source_currency_precision_snapshot.sql` adds nullable `source_minor_digits` to both `association_reward_tahawy` and `referral_tree_rewards`. The Association fulfillment writer persists the same resolved exponent on both the minor-unit and TAHAWY reward projections; the Referral Tree settlement writer persists it on each tree reward. The field is immutable after insertion.

Claim creation, idempotent replay, ambiguous-write retry, and exact primary readback now use the stored source exponent. They do not recompute precision from the current runtime registry. Migration 0181 requires the claim exponent to match both Association projections; migration 0182 requires it to match the Referral Tree source entitlement.

Existing source rows retain NULL because their creation-time exponent was never persisted. They are intentionally ineligible for a new TAHAWY aggregation claim until a reviewed historical evidence bridge can establish the original precision; no backfill guesses from current Intl data.

This closes the mutable-runtime precision gap for new source entitlements. It does not yet bind the stored integer exponent to a versioned ISO currency metadata release or record the ICU/Intl data version that resolved it. That provenance remains a release gate for any future financial compensation or conversion workflow.


The Association claim read path also verifies that the minor-unit projection's stored exponent equals the TAHAWY source exponent during initial validation, idempotent replay, and ambiguous-write retry. A missing or divergent precision snapshot fails closed; neither projection may silently borrow the current runtime's currency precision.

## D1 runtime test-harness inventory — 2026-11-12

A source review of `scripts/test-http-rpc-security.mjs`, `scripts/test-d1-local.sh`, and `.circleci/config.yml` establishes the current test boundary:

- `test:d1:local` applies every migration twice to Wrangler's local-only D1 emulator, verifies the migration ledger, and smoke-checks selected tables/columns/triggers. It does not exercise claim/reversal event ordering.
- `test:http-rpc-security` builds and starts the Cloudflare Worker against a disposable local D1 store, invokes the TAHAWY claim RPC, and checks authentication, beneficiary ownership, idempotent replay, duplicate-source rejection, conflicting idempotency payload, source amount readback, immutable claim history, and premature cash-route denial.
- The Worker fault-injection path currently targets D1 batch acknowledgement loss and referral settlement/fulfillment batches. The TAHAWY claim insert is a single prepared statement, so the existing batch fault hook does not simulate a lost acknowledgement for that statement.
- The HTTP/RPC Worker test is conditionally run only for the explicit Cloudflare/ledger branch allowlist in `.circleci/config.yml`; the current documentation branch is not in that list. Thus its presence in the repository is not evidence that this branch's latest commits executed it.
- No current test deterministically races a TAHAWY claim's final primary readback against a separately committed compensating reversal. No production-hosted D1 concurrency test has been demonstrated.

A safe next test implementation must use a disposable local Worker/D1 harness and deterministic test-only scheduling/fault controls around the single claim statement and final readback. It must prove both serial orders: claim readback before reversal (accepted then retired) and reversal visible before claim readback (no active success). Do not add production endpoints or a compensation writer merely to make the test possible. The harness must not point at remote/preview/production D1.

### Single-statement D1 claim acknowledgement-loss test added — 2026-11-12

The test-only Worker binding adapter now recognizes only the TAHAWY claim INSERT prepared statement. When the local-only fault flag and explicit test header are both present, it executes the real D1 statement first, then throws once to simulate loss of that statement's acknowledgement. The HTTP/RPC test sends the claim through this path and requires the endpoint's catch/retry flow to read the exact persisted claim and return the idempotent success response. It also requires the one-shot fault marker in the Worker logs, so a normal un-faulted success cannot satisfy the test.

The current PDSE branch was added to the CircleCI allowlist for the Cloudflare fault-test build and HTTP/RPC suite. CircleCI verify passed on commit `15ba6af82feba048a0c4d90278b36dc986f6e91c`; that branch run therefore exercised the local Worker/D1 statement-acknowledgement-loss scenario. The test configuration uses the disposable local D1 database ID placeholder and Wrangler `--local`; it does not contact remote, preview, or production D1.

This closes the **single claim-statement lost-ack retry** test case in the local Worker/D1 environment. It does not yet deterministically schedule a compensating reversal between claim insertion and final readback, and it is not a production-hosted D1 concurrency test.

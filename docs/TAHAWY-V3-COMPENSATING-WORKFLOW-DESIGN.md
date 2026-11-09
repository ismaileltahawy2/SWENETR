# TAHAWY V3 Compensating Workflow — Architecture Design Gate

**Date:** 2026-11-09  
**Status:** DESIGN / OPEN OWNER DECISION — NOT IMPLEMENTED  
**Scope:** Reversal of a TAHAWY aggregation claim whose source is a cash-backed or cashless V3 referral settlement line.

## 1. Current verified behavior

- A claim is an immutable route-choice record; it is not a payout, conversion, or settlement.
- A reversal is a separate immutable entry that must exactly compensate its original claim, including the original choice-confirmation timestamp and source facts.
- The source-level unique claim index remains occupied after reversal. A second claim, including one with a new idempotency key, is rejected.
- For cash-backed V3 sources, the linked referral cash reserve remains `reserved`; the independent TAHAWY hold remains `held`.
- For cashless V3 sources, the independent TAHAWY hold remains `held`; no cash reserve exists or may be fabricated.
- Existing triggers prevent ordinary source release/reclassification and reserve deletion while the V3 claim exists. Current migrations do not implement the referenced reviewed compensating workflow.

These are deliberate fail-closed controls. Reversal alone must not be interpreted as authorization to release a backing reserve, change a hold, reopen a source, or pay a beneficiary.

## 2. Required invariants

1. **No implicit reopening:** a compensating reversal never makes the original source claimable again.
2. **No double entitlement:** at most one claim may ever reference a given immutable source line unless a separately approved future contract explicitly defines a new source identity.
3. **Exact backing:** cash-backed claims remain linked to the exact original reserve; cashless claims remain linked to the exact independent TAHAWY hold and must never create a cash reserve.
4. **Append-only evidence:** claim, reversal, reserve disposition, hold disposition, approvals, and audit evidence are append-only; corrections use new linked records.
5. **Conservation:** any future release/reclassification must reconcile the full original source amount, currency/precision, source-pool mechanism, and any already-consumed or transferred amounts. No floating-point arithmetic.
6. **Authorization separation:** the requester, approver, and executing accounting process must not collapse into one unaudited action. Privileged owner/admin approval is required by a separately specified policy.
7. **Idempotency and concurrency:** every command has a deterministic idempotency contract; competing keys and concurrent requests cannot duplicate a disposition.
8. **No payout implication:** releasing/reclassifying a reserve or hold is not a payout, wallet credit, TAHAWY issuance, FX conversion, or live-currency settlement.
9. **Production isolation:** no production operation is authorized by this design note.

## 3. Candidate workflow stages (proposal only)

A future reviewed workflow may use the following stages, with exact state names and transition authority to be decided before implementation:

1. **Case opened:** reference the original claim, exact reversal, source line, settlement, order, reserve (if cash-backed), and TAHAWY hold. Capture a reason code and evidence references.
2. **Eligibility review:** verify original claim and exact compensating reversal; source/order terminal state; no duplicate disposition; reserve/hold identity and amount; all pool transfers and settlement lines; and whether any portion has already been consumed or moved.
3. **Independent approval:** an authorized approver approves a specific proposed disposition and exact amount. Approval is bound to a canonical snapshot/hash; changing any fact invalidates it.
4. **Disposition execution:** append a dedicated reserve/hold disposition record, then apply only the approved terminal transition in one database transaction (or a recoverable, idempotent outbox protocol if cross-system execution is unavoidable).
5. **Reconciliation:** verify before/after totals, source-to-reserve/hold linkage, no duplicate claim, no wallet/payout side effect, and balanced accounting entries.
6. **Closure:** record executor, approver, timestamps, reason, evidence, result, and immutable audit correlation IDs. Failed or interrupted attempts remain visible and retry safely.

## 4. Owner decision — B approved (2026-11-09)

**Decision:** release the backing to its original entitlement destination after a verified compensating reversal, without reopening the original source for another TAHAWY aggregation claim.

This decision supersedes the three-way undecided outcome in the initial draft. It authorizes design and test preparation only. It does not authorize a live balance movement, payout, wallet credit, TAHAWY issuance, or production operation.

### 4.1 Destination contract

- A cash-backed V3 source must return only the exact reversed reward line's cash amount to the beneficiary's original cash-entitlement ledger, linked to the original reserve and settlement. It must not release the whole aggregate reserve for one line, and must not send the amount to a live-currency wallet, project share, merchant payable, or Budget Surplus.
- The reversed reward line's exact TAHAWY amount must be returned only to its original vertical or horizontal TAHAWY source pool. Do not release the entire allocation-level hold for one line. This is not a TAHAWY issuance, conversion, or wallet credit.
- A cashless V3 source has no cash reserve. Its disposition returns only the reversed line's exact TAHAWY amount to its originating mechanism pool; the workflow must never create or mutate a cash reserve for it.
- The original claim and source-line identity remain permanently consumed for aggregation-claim uniqueness. The released backing is not automatically claimable again. Any future entitlement requires a separately approved new source identity and contract; this B decision does not create one.
- Both destinations are source-specific, non-spendable accounting destinations. If the system cannot prove the exact original destination and reconcile the full amount, the case remains blocked. No fallback destination is inferred.

### 4.2 Required case and authorization model

1. Open a compensation case linked to the original claim, exact reversal, source line, order/settlement, reserve when cash-backed, and independent TAHAWY hold.
2. Build a canonical immutable evidence snapshot containing source IDs, beneficiary, integer amount, currency/precision, reserve/hold IDs and states, original destination ledger/pool IDs, claim/reversal IDs and timestamps, and all transfer/consumption totals.
3. Require a requester distinct from the approver. Approval must be performed by an authorized owner/admin role under a separately enforced permission; the executor must be a controlled accounting service, not a client-supplied identity or amount.
4. Bind approval to the canonical snapshot hash, exact disposition type, exact destination IDs, and exact integer amounts. Any change invalidates the approval and requires a new review.
5. Execute the reserve and hold disposition atomically in one D1 transaction where they share the same database. If a future cross-system boundary is unavoidable, use an idempotent outbox/reconciliation protocol; never report completion before both legs are confirmed.
6. Append immutable disposition and audit evidence. Preserve the original claim, reversal, reserve, hold, and source records; do not delete, recycle, or rewrite them.
7. Reconcile source, reserve, hold, and destination totals before closing the case. Failed or interrupted cases remain visible and retry under the same idempotency contract.

### 4.3 State and ledger constraints

Exact state names are a schema-design task, but the workflow must distinguish at least: opened, review_pending, approved, executing, completed, rejected, and execution_failed/reconciliation_required. State transitions must be guarded server-side and append-only evidence must record every attempt.

A disposition record must identify the source mechanism (cash-backed V3 or cashless V3), original claim and reversal, source line, reserve ID when present, hold ID, source destination ledger/pool IDs, exact amount/currency/precision, approval snapshot/hash, requester, approver, executor, idempotency key, and reconciliation result.

The cash reserve and TAHAWY hold are separate instruments and must never be netted, cross-converted, or substituted for one another. For cash-backed lines, both original backing legs must reconcile independently. For cashless lines, only the TAHAWY leg exists.

### 4.4 Critical granularity constraint from the existing schema

The inspected V3 schema changes the meaning of “release backing” from a whole-reserve operation to a **source-line-level return**:

- A cash-backed V3 settlement has one cash reserve for the combined vertical + horizontal source-pool amount. Its settlement lines are beneficiary-specific and each line carries its own amount_minor and amount_tahawy. One reversed claim must never release the entire settlement reserve.
- The independent TAHAWY hold is allocation-level; its hold lines represent the full vertical or horizontal source pool. A claim/reversal refers to one beneficiary settlement line, not the entire hold line. One reversed claim must never release the entire mechanism pool.
- Therefore B must create exact, partial return entries for the reversed source line only: the cash leg, when present, uses that line's amount_minor and original currency/precision; the TAHAWY leg uses that line's amount_tahawy and exact source mechanism. Cashless lines have no cash leg and must return no cash amount.
- Other beneficiaries' active claims and unclaimed settlement lines remain backed. The reserve and hold remain historical evidence of the original aggregate reservation; their source facts must not be rewritten or deleted. The accounting projection must separately show returned, still-claimed, and still-unallocated amounts.
- The existing reserve lock trigger is intentionally claim-existence-based, and the hold ledger has no released status. Do not weaken the trigger or mutate the immutable hold merely to make a return possible.

**Required ledger design:** add a dedicated append-only V3 compensation case/return journal (or a formally equivalent extension after a full schema review). It must link each return leg to the exact claim, reversal, beneficiary reward line, settlement, reserve when present, hold/hold-line, and original destination. The cash return destination is the beneficiary's original cash-entitlement ledger, not a wallet. The TAHAWY return destination is the exact original vertical or horizontal source pool. This is a new auditable return posting, not a rewrite of the original claim, reserve, hold, or settlement line.

The new journal must not be conflated with the existing aggregation claim/reversal book or generic commission reserve reclassification table. Before implementation, verify how the existing reserve-balance projection accounts for V3 settlement lines and define how each partial return reduces the remaining reserved amount without making any unrelated line spendable. If no compatible original cash-entitlement or TAHAWY source-pool ledger exists, create the destination ledger explicitly; do not pretend the enrollment/hold snapshot fields are mutable balances.


### 4.5 Line-level restoration is mandatory

A V3 cash reserve is aggregate across the vertical and horizontal source pools, and a TAHAWY hold is allocation-level. Aggregation claims are tied to individual beneficiary reward lines. Accordingly, the approved B outcome applies to the exact reversed line only: its own cash amount_minor to the beneficiary cash-entitlement ledger (cash-backed only), and its own amount_tahawy to the original mechanism pool. It never releases an entire reserve or hold because one line was reversed.

The original reserve and hold remain immutable historical evidence. A dedicated append-only return journal and V3-specific net-balance projection must record partial returns while preserving backing for every other active or unclaimed line. Existing generic reserve reclassification has not been proven compatible with V3 settlement identifiers/destinations and must not be reused by assumption. See [TAHAWY-V3-COMPENSATION-RETURN-LEDGER-SPEC.md](./TAHAWY-V3-COMPENSATION-RETURN-LEDGER-SPEC.md).


### 4.6 Preserve each instrument's original mechanism

The V3 source-aware line contract records distinct original mechanisms for minor-unit cash and TAHAWY, plus an effective mechanism after any approved sole-available-path transfer. The return journal must preserve both origins independently:
- cash entitlement returns to source_mechanism_minor;
- TAHAWY returns to source_mechanism_tahawy;
- effective_mechanism is not a return destination.

A cross-mechanism transfer does not rewrite the origin of either instrument. Acceptance tests must include a transferred line where the cash and/or TAHAWY effective mechanism differs from its original mechanism and prove that each return reaches the original mechanism pool.


### 4.7 Persisted source-aware line identity

The source-attribution helper independently projects the cash and TAHAWY origin segments, pairs those segments, and can persist multiple rows for one semantic beneficiary/subpath when their original source origins differ. Each persisted row has its own deterministic identity and idempotency key. Compensation is therefore keyed to the exact persisted settlement-line ID, not a beneficiary/subpath aggregate. Return each instrument using the source origin stored on that exact row; do not recombine sibling rows or derive origin from the effective mechanism.


### 4.8 Destination and case-history contract

The inspected V3 path has no separate beneficiary cash-entitlement ledger or mutable TAHAWY pool account. The approved destination must therefore be represented by a new V3 append-only entitlement-return journal: cash is keyed to the exact beneficiary/source-line pair (with source_mechanism_minor provenance), and TAHAWY is keyed to the exact enrollment/allocation plus source_mechanism_tahawy. This is not a wallet or a mutable pool balance. Derive balances from the append-only journal; do not rewrite source, reserve, hold, enrollment, or settlement rows. Case state must also be append-only events. Use the existing configured owner check for approval; requester and approver must differ.


### 4.9 Zero-valued instrument legs are omitted

The source-aware materializer can persist a line segment with a positive cash amount and zero TAHAWY, or zero cash and positive TAHAWY, because the two instruments' origin projections are independent. A compensation case returns only positive instrument amounts; it must not insert zero-value legs. For cashless V3, cash amount is always zero and only the TAHAWY leg is permitted. The cashless TAHAWY source mechanism is the line's source_mechanism field; the cash-backed TAHAWY source mechanism is source_mechanism_tahawy.


### 4.10 Reversal creation must be part of the approved atomic workflow

The audited commerce API exposes the beneficiary claim writer but no production reversal writer. The current reversal evidence is covered by SQL/test fixtures, not a user-facing compensation workflow. Therefore do not design a case that waits indefinitely for a reversal that the application cannot create.

The approved workflow must be: beneficiary requests compensation for an active claim; the configured owner approves the exact evidence snapshot; one server-side D1 transaction writes the exact compensating reversal copied from the persisted claim and all positive line-level return legs. If any write fails, the entire operation rolls back. An already-reversed claim is not processed again; it is sent to audit/reconciliation. The client supplies no financial facts or reversal timestamp.

## 5. Acceptance tests required before implementation

- Cash-backed and cashless cases separately, with exact source-specific destination identity.
- Only the original entitlement ledger/source pool can receive the corresponding backing; wallet, project share, merchant payable, Budget Surplus, and unrelated pools remain unchanged.
- Cashless disposition never creates, updates, or deletes a row in commission_reserves.
- Original source-claim uniqueness remains occupied after disposition; same-key and competing-key retries cannot create another claim.
- Missing, mismatched, duplicate, revoked, or stale approval; requester/approver identity collision; unauthorized executor.
- Approval snapshot/hash invalidation after any source, amount, destination, reserve, hold, or evidence change.
- Reversal absent, wrong timestamp, wrong source, wrong amount, duplicate reversal, or reversal already consumed by another case.
- Source/reserve/hold already transferred, partially consumed, cancelled, terminal, or inconsistent.
- Concurrent case creation and competing disposition idempotency keys.
- Crash/failure between each reserve/hold leg, ledger append, and terminal transition; atomic rollback or recoverable outbox behavior.
- Replay after success and retry after partial failure without duplicate release.
- Exact conservation using integer minor units and explicit currency precision; no floating-point arithmetic or silent rounding.
- Explicit proof that no payout, wallet credit, TAHAWY issuance, FX event, or Budget Surplus posting occurs.
- Populated local D1 fixtures, migration application, rollback/forward-repair rehearsal, and authenticated Worker/RPC tests on disposable data.

## 6. Execution boundary

The owner has approved the B destination policy for design. The next authorized work is detailed schema/API design, authority/permission mapping, and acceptance-test construction. Existing triggers and unique indexes remain unchanged until that design is reviewed and the test plan is ready.

No migration, endpoint, UI, reserve release, hold release, reclassification, payout, issuance, production D1 mutation, merge, or deployment is authorized by this decision. Implementation remains a later gate; production financial movement requires separate explicit authorization.

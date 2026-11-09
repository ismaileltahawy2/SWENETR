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

## 4. Required design decision before schema or code

The owner must decide the business outcome after a claim is reversed. Candidate outcomes are not interchangeable:

- **A. Keep the source permanently consumed/locked:** safest default; reversal corrects the route-choice book only. No reserve/hold release and no second claim.
- **B. Release backing without reopening the source:** requires a clearly defined destination ledger/account for the released cash reserve and TAHAWY hold, with conservation and beneficiary rules. This must not be silently sent to Budget Surplus or a live wallet.
- **C. Create a new successor entitlement:** only if the business policy permits a new claim after a fully reviewed disposition. It must have a new immutable source identity and explicit lineage to the old source; never delete or recycle the old claim/source identity.

No option is selected by this document. Do not implement one by inference.

## 5. Acceptance tests required before implementation

- Cash-backed and cashless cases separately.
- Missing, mismatched, duplicate, revoked, or stale approval.
- Reversal absent, wrong timestamp, wrong source, wrong amount, or duplicate reversal.
- Source line already transferred, partially consumed, cancelled, or terminal.
- Concurrent case creation and competing idempotency keys.
- Crash/failure between approval, ledger append, and terminal transition.
- Replay after success and retry after partial failure.
- Exact conservation for large integer amounts and currency precision.
- Explicit proof that cashless disposition never creates or changes `commission_reserves`.
- Explicit proof that no payout, wallet credit, TAHAWY issuance, FX event, or Budget Surplus posting occurs unless separately authorized by an independent contract.
- Populated migration fixtures and rollback/forward-repair rehearsal on disposable local D1.

## 6. Execution boundary

Until the owner selects an outcome and approves the authority model, keep current triggers and unique indexes unchanged. Continue read-only audit and regression testing only. No schema migration, endpoint, UI, reserve release, hold release, reclassification, payout, issuance, or production mutation is authorized by this document.

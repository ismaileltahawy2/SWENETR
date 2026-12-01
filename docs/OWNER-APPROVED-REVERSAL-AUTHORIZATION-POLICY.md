# SWENETR — Owner-Approved Reversal and Compensation Authorization Policy

**Approval date:** 2026-11-09  
**Approval source:** Explicit owner approval in ChatGPT conversation on 2026-11-09.  
**Status:** APPROVED POLICY / DESIGN CONTRACT; NOT IMPLEMENTED  
**Applies to:** Commission, referral reward, Association reward, reserve, TAHAWY-linked entitlement, and other financial compensation/reversal workflows. Source-family-specific technical gates remain in force.

## 1. Purpose and terminology

A reversal is a new, auditable compensating financial event that reduces or offsets an entitlement or previously recorded financial effect because the underlying transaction or eligibility was invalidated, corrected, refunded, or partially refunded. A reversal never deletes or rewrites the original financial fact.

A request to reverse is not itself an approved reversal and must not change a balance, reserve, reward status, payout, or source row.

## 2. Role separation

| Role | Permitted responsibility | Explicitly prohibited |
|---|---|---|
| Merchant / transaction participant | Submit a reversal or correction request for a transaction they are legitimately associated with; provide reason and supporting evidence; inspect the request outcome subject to access policy | Approve or execute their own request; directly debit another beneficiary; edit ledger facts |
| Project owner or explicitly delegated financial approver | Review evidence and approve or reject the request; record the decision and reason; delegate only through a separately versioned owner-controlled policy | Silently rewrite or delete original ledger facts; approve without source and amount reconciliation |
| Accounting agent | Execute only an approved, validated compensation instruction through the authorized writer; record exact source, destination, amount, denomination and readback | Self-approve; infer missing authority; issue an unapproved payout/debit; use client-supplied financial facts as trusted inputs |
| Independent audit agent | Independently review authorization evidence, source lineage, arithmetic, idempotency, conservation, and resulting readback; raise exceptions | Modify the source, approve its own audit exception, or erase/alter audit evidence |

The same principal must not perform incompatible request, approval, execution, and independent-audit duties for one reversal. The project owner remains the final financial authority unless an explicit, versioned delegation is recorded.

## 3. Mandatory controls

1. Preserve the original transaction, allocation, reserve, reward, and ledger facts. Record compensation as append-only linked evidence.
2. Every request must identify the exact source family and source identity, transaction/order/allocation lineage, requested amount, denomination, reason code, narrative, evidence references, requester, and correlation/idempotency key.
3. A partial reversal may not exceed the verified remaining reversible amount after all committed and pending consumption/reclassification. Source-family accounting rules govern the calculation; do not generalize referral-reserve arithmetic to Association or rounding buckets.
4. A request cannot be executed until an authorized approver records an explicit approve decision against the exact canonical payload. Rejection must be recorded and must not mutate financial state.
5. The accounting writer must derive the actor from an authenticated server-side session or trusted service identity; never trust client-supplied actor, role, beneficiary, source amount, capability, or source ownership.
6. Resolve the source and its complete parent/child lineage on the same first-primary database session used for the atomic write and readback.
7. Exact-key replay returns the original persisted outcome only if actor, action, source family, source identity, denomination, and the complete canonical payload match. A changed payload or actor must fail without mutation.
8. Enforce append-only and authorization rules below the API boundary, including protection against direct SQL bypass and INSERT OR REPLACE collision paths.
9. Use integer minor units and verified source-time currency precision/definition provenance. Unknown or mismatched provenance fails closed for precision-dependent operations.
10. An already-paid amount cannot be silently clawed back or represented as a negative wallet balance. Any recovery must use a separately approved, legally reviewed receivable/debt or settlement process, with explicit beneficiary notice and a traceable accounting entry. Until that process exists, keep the unrecovered amount visible as an exception and do not fabricate a successful recovery.
11. Material/high-risk cases may require a second independent approval only after an owner-controlled threshold and policy version are defined. No numeric threshold is implied by this document.
12. Audit evidence must include request, decision, execution, and independent review timestamps; actor/service identity; effective role and capability/policy version; reason; source and destination identities; amounts/denomination; idempotency/correlation identity; and exact before/after readback.

## 4. Scope-specific restrictions

This policy establishes who may request, approve, execute, and audit. It does not make any source family technically reversible or override existing database guards.

- Referral reserve remains blocked as a production reversal source until source-time currency precision provenance, net-consumption semantics, source ownership, exact replay, and atomic readback are implemented and proven.
- Referral Tree remains separately gated by its aggregate plus path-contribution children, settlement ancestry, reserve reclassification, and full-schema terminal-transition protections.
- Transaction Referral remains excluded until a multi-row route-role/beneficiary/reserve compensation protocol is designed and proven.
- Association TAHAWY remains excluded until paired minor-unit and TAHAWY projections can be compensated atomically with exact-product eligibility evidence.
- Commission component accruals are dependent projections and cannot be reversed as standalone monetary sources.
- Existing migration guards, including claim-scoped full-reversal requirements and terminal immutability, must not be weakened or bypassed.

## 5. Required implementation and acceptance sequence

1. Keep the policy and role/action matrix versioned and immutable once used by a request.
2. Define source-family reason codes and evidence requirements without allowing a generic source-agnostic writer.
3. Add request/decision evidence and server-side authorization tests before enabling execution.
4. Add source-specific append-only compensation persistence only after its source-family accounting contract is accepted.
5. Prove exact-key replay, changed-payload conflict, post-commit acknowledgement-loss recovery, rollback, direct-SQL protection, and atomic source/destination readback.
6. Prove the complete ordered migration chain and enumerate effective triggers in a fully migrated SQLite schema.
7. Obtain exact-head CI success and independent review; separately obtain hosted Worker/D1 concurrency and authorization evidence.
8. Keep payout, reserve release, live money movement, production activation, merge, and deployment disabled until their independent gates and explicit approvals are satisfied.

## 6. Current disposition

**Policy decision gate: CLOSED by owner approval on 2026-11-09.**  
**Technical implementation gate: OPEN.**  
**Production reversal / payout / money movement: NOT AUTHORIZED.**

This policy supersedes the earlier statement that reversal initiator and approver roles were wholly undecided. It does not supersede unresolved source-family accounting contracts, precision provenance, database enforcement, or release gates.


## 2026-11-09 owner-approved referral reserve exception destination

For an approved reduction of a held referral reserve, the financial destination is a separate, segregated, owner-controlled referral settlement/exception liability ledger. The balance is not project revenue/profit, Budget Surplus, a referral reward, or an available/spendable balance. No payout, reallocation, netting, or use is permitted until a distinct disposition is separately authorized and independently audited.

A buyer commission refund is a separate remedy only where transaction evidence and the applicable commission policy establish that the buyer is owed the refund. It is not the default destination of every reduced referral entitlement.

This owner decision closes the destination-choice question only. It does not authorize production persistence/writers, reserve terminal-state transitions, refund or payout execution, or money movement. The exact source reserve/allocation/order, denomination and source-time currency release, reason/evidence, requester, approver, executor, independent auditor, policy version, timestamps and later disposition must be immutably linked. Preserve source-family gates and all existing database guards.

# SWENETR — Budget Surplus Linked Correction Ledger

**Decision:** Owner-approved on 2026-11-19  
**Implementation checkpoint:** 2026-11-20  
**Status:** Schema, database guards, merchant request and owner decision server workflows, owner read-model integration, merchant request UI and owner decision UI authored; accounting execution and independent audit server workflows remain unimplemented or unverified  
**Branch:** `feat/budget-surplus-linked-corrections-20261120`

## 1. Approved policy

A Budget Surplus entry is never edited or deleted. A correction is a new, linked reversing entry for the **exact full amount** of the original entry, in the same currency, allocation and bucket. The original record remains intact.

The approval must be independent and performed by the configured project owner. The requester, approver, executor and independent auditor must be distinct principals. The accounting executor cannot approve the request or audit its own execution. The correction changes the effective balance only after an independent audit records `verified`; an `exception` does not offset the original.

This protocol does not authorize payout, reserve release, transfer, netting against another source family, or any live money movement.

## 2. Implemented schema slice

Migration `0209_budget_surplus_linked_correction_ledger.sql` adds four append-only evidence tables:

| Table | Purpose |
|---|---|
| `budget_surplus_correction_requests` | Requester, exact original entry, full amount/currency, reason, evidence references, idempotency and pending/approved/rejected state |
| `budget_surplus_correction_approvals` | One immutable owner decision per request, with approver identity, decision reason and idempotency |
| `budget_surplus_correction_entries` | One immutable full-amount reversal per original entry, linked to request and approval, with a distinct executor |
| `budget_surplus_correction_audits` | Append-only independent audit/re-audit sequence per correction; the latest decision is authoritative (verified or exception) |

Database guards enforce that the requester is the merchant who owns the fulfilled source order, exact original amount/currency/allocation matching, a pending request before approval, requester/approver separation, approval before execution, exact original bucket/amount/currency matching, distinct executor, distinct auditor, unique source correction, sequential append-only audit/re-audit records, immutable records, and no deletion. Only the latest audit decision controls whether the reversal offsets the effective balance. The request may transition only from pending to an approval-backed approved/rejected terminal state.

The view `budget_surplus_effective_entries` exposes original entries as positive amounts and verified correction entries as negative amounts. Corrections with no audit or an audit decision of `exception` do not affect the effective balance.

## 3. Server workflow implemented so far

The first-primary server workflow now supports:
- Merchant request creation only for the merchant who owns the fulfilled source order.
- Source amount and currency derived from the original immutable Budget Surplus entry.
- Exact idempotency replay and changed-payload conflict for requests.
- Approval/rejection only by the configured owner identity through `SWENETR_OWNER_USER_ID` and `canReadBudgetSurplus`.
- Atomic approval evidence plus request-state transition, with exact readback after a potentially lost D1 acknowledgement.

The merchant workspace now lists eligible source entries and submits evidence-backed requests without accepting client-supplied amounts. The private owner control center displays request/approval/execution/audit lineage, presents gross/reversal/net totals separately, and allows the owner to approve or reject pending requests. These operations create a request and record a decision only. They do not create a reversing entry or change the balance.

## 4. Controls that remain application responsibilities

The repository's current AI authorization preflight explicitly rejects `mode="execute"` with `execution_disabled`, and agent principals are rejected until an independent delegation identity is verified. The current `users` table is a human-account model; the new correction schema's executor/auditor foreign keys therefore do not yet establish trusted AI service identities. Do not enable execution or audit endpoints by treating an ordinary merchant/admin account as an accounting or audit agent. A dedicated, owner-controlled service-principal identity and delegation model must be established first.

The database cannot resolve deployment bindings. Before any approval endpoint is enabled, the server must:
- Resolve the actor from the first-primary authenticated session.
- Verify the approver against `SWENETR_OWNER_USER_ID` using the existing fail-closed `canReadBudgetSurplus` policy.
- Configure `SWENETR_BUDGET_SURPLUS_EXECUTOR_USER_ID` and `SWENETR_BUDGET_SURPLUS_AUDITOR_USER_ID` as distinct, dedicated authenticated principals; neither may equal the requester or owner approver, and the auditor must also differ from the executor.
- Reject self-approval and any requester/approver/executor/auditor identity collision before persistence.
- Derive original amount, allocation, currency, bucket and source identity from the database; never trust client-supplied financial values.
- Use exact idempotency replay with full payload equality and first-primary readback.
- Keep execution and independent audit as separate authorized operations.

## 5. Read-model integration

The `getOwnerBudgetSurplusLedger` server read exposes correction links and the request/approval/execution/latest-audit chain. Its totals query reads `budget_surplus_effective_entries` and returns net, gross and verified-reversal amounts separately. The merchant dashboard includes the source-entry correction request form, and the developer ledger includes owner approve/reject controls and latest audit state. The restricted `/correction-operations` route provides separate executor and auditor worklists/actions, including exception-to-verified re-audit. All mutating endpoints fail closed unless owner, executor and auditor IDs are configured and pairwise distinct. TAHAWY Budget Surplus remains a separate ledger and is not mixed into this fiat correction view.

## 6. Acceptance matrix

1. Exact full-amount correction; same allocation, currency and bucket.
2. Wrong amount, currency, allocation or original entry rejected.
3. Self-approval rejected; non-owner approver rejected by server authorization.
4. Rejected or pending request cannot create a correction.
5. Execution before approval rejected.
6. Requester, approver, executor and auditor must be pairwise distinct.
7. Duplicate source correction, request, approval, audit or idempotency identity rejected, including replacement attempts.
8. Original and correction facts cannot be updated or deleted.
9. Only a verified independent audit changes the effective balance; exception and unaudited correction remain visible but do not offset it.
10. Exact retry returns the same persisted outcome; changed-payload retry conflicts.
11. Post-commit acknowledgement-loss recovery verifies the exact request, approval, correction and audit chain.
12. Fresh SQLite migration replay, Bun tests, typecheck, build, exact-head CI and hosted Worker/D1 concurrency evidence are required before any release claim.

## 7. Explicit non-authorization

This branch adds schema, tests, merchant request and owner decision endpoints, and owner read-model exposure. It does not add accounting execution or independent audit endpoints or controls, and it does not enable correction execution, payout, reserve release, transfer, deployment, merge or production activation. Migration and tests have not been executed in this authoring environment; CI evidence is pending until the PR runs.

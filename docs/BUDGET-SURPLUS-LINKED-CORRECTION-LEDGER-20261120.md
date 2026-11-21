# SWENETR — Budget Surplus Linked Correction Ledger

**Decision:** Owner-approved on 2026-11-19  
**Implementation checkpoint:** 2026-11-20  
**Status:** Schema, database guards, merchant request and owner decision workflows authored; owner read-model and merchant/owner UI authored; accounting execution and independent audit RPCs deliberately fail closed pending a verifiable service-principal/delegation model; tests are authored but not executed  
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

## 4. Identity boundary and deliberate fail-closed state

The repository's current AI authorization preflight explicitly rejects `mode="execute"` with `execution_disabled`, and agent principals are rejected until an independent delegation identity is verified. The current `users` table and session resolver represent human accounts; environment variables containing user IDs do not prove a trusted accounting service principal, authenticated agent identity, or revocable delegation grant. The executor/auditor workflow functions are implemented as isolated ledger operations and have source-level tests, but their public server RPCs and worklist deliberately return `execution_disabled`. Do not enable them by assigning ordinary merchant/admin accounts. A dedicated, owner-controlled service-principal identity, persisted delegation/grant lifecycle, revocation check and audit authority must be implemented and tested first.

The owner approval endpoint remains separate and is bound only to `SWENETR_OWNER_USER_ID` via the existing fail-closed `canReadBudgetSurplus` policy. Before execution/audit can be enabled, the architecture must:
- Resolve the principal from a verifiable authenticated service identity, not a caller-supplied or environment-only user ID.
- Persist owner-issued delegation grants with exact capability/resource scope, expiry, nonce uniqueness and revocation state.
- Prove executor and auditor are distinct from requester/approver and from each other at the database boundary.
- Derive original amount, allocation, currency, bucket and source identity from the database; never trust client-supplied financial values.
- Use exact idempotency replay with full payload equality and first-primary readback.
- Keep execution and independent audit as separate authorized operations.

## 5. Read-model integration

The `getOwnerBudgetSurplusLedger` server read exposes correction links and the request/approval/execution/latest-audit chain. Its totals query reads `budget_surplus_effective_entries` and returns net, gross and verified-reversal amounts separately. The merchant dashboard includes the source-entry correction request form, and the developer ledger includes owner approve/reject controls and latest audit state. The `/correction-operations` route is a UI shell only; its worklist and mutation RPCs deliberately fail closed until the service-principal/delegation boundary is implemented. It must not be presented as an operational accounting console. TAHAWY Budget Surplus remains a separate ledger and is not mixed into this fiat correction view.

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
13. Service-principal authentication, owner-issued persisted delegation, expiry/revocation, and separate executor/auditor proof must pass before the execution/audit RPCs can be enabled.

## 7. Explicit non-authorization

This branch adds schema, internal correction execution/audit ledger functions, merchant request and owner decision endpoints, and owner read-model exposure. The public execution/audit RPCs and worklist remain deliberately disabled; no correction can be executed through the UI. It does not enable payout, reserve release, transfer, deployment, merge or production activation. Migration and tests have not been executed in this authoring environment; CI evidence is pending until the PR runs.

## 8. Verification harness hardening — 2026-11-20

A source inspection found that the focused Bun test fixture used an over-escaped migration filename regular expression. It therefore would not have discovered the checked-in SQL migrations when constructing its in-memory database. The expression was corrected to match numbered SQL migration filenames. The focused suite currently contains 13 tests; they remain authored, not executed, until exact-head CI completes.

The local-only D1 migration harness now additionally checks that all four correction tables, all 13 correction immutability/eligibility triggers, and the budget_surplus_effective_entries view exist after a clean migration replay. It also checks that the balance view filters on the latest audit sequence and only includes a verified reversal. These checks are authored but have not been run locally in this environment.

## Retry receipt ordering correction — 2026-11-21

A review found that the merchant request workflow checked the source order's current `fulfilled` state before looking up an already-persisted idempotency receipt. If the original request had committed but its acknowledgement was lost, and the order later transitioned to another valid lifecycle state, an exact retry could be rejected even though the immutable request already existed.

The workflow now validates the caller and payload, resolves an exact existing idempotency-key receipt first, and only checks current source eligibility when creating a new request. Conflicting key reuse still fails closed. Approval idempotency keys are also checked globally before a new decision is attempted, so reusing a previously committed key for a different correction request is reported as an explicit idempotency conflict rather than an ambiguous database failure. A regression test changes the fixture order from `fulfilled` to `accepted` after the first persisted request and confirms that the exact retry returns the original request ID and amount without inserting a second request.

The code and regression test are committed in `e7c43da5151fda58d6f707681c4369203a2dbedc` and `5263ca6c4df25bbff1656fff9039bea36145e8ca`. CircleCI `ci/circleci: verify` passed for the exact test HEAD `5263ca6c4df25bbff1656fff9039bea36145e8ca`. This is repository CI evidence only; it is not D1 production acceptance or a financial execution authorization.


## Approval idempotency-key scope — 2026-11-21

A review identified that a globally unique approval key reused against a different correction request would fail at the database constraint, but the workflow classified the resulting empty request-specific readback as `unverified`. The owner decision workflow now resolves an existing approval by key before attempting a new write and returns `idempotency_conflict` when the saved receipt belongs to another request or differs in actor/decision/reason. A regression test creates two eligible source entries, commits an approval for the first, then proves the same key cannot approve the second and leaves the second request pending. Test is authored; exact-head CI is the next verification gate.

## Credential revocation chronology guard — 2026-11-21

The service-principal review found that credential revocation rows were append-only and unique per credential, but their timestamp was not bound to the credential's persisted creation time. A backdated revocation could therefore be accepted as audit evidence even though it predates issuance. Migration 0210 now rejects a revocation whose `revoked_at` precedes the referenced credential's `created_at`. A regression test verifies rejection and confirms no revocation row is persisted, using a timestamp strictly earlier than the credential creation time. CircleCI `ci/circleci: verify` passed for PR #78 HEAD `09b3a6d8bcdc0dc81525c9112522fe9714149188`. The change is fail-closed and does not activate credential issuance, rotation, or financial execution.

## Service-principal status-event chronology guard — 2026-11-21

The status-event sequence was contiguous, but the database did not require `occurred_at` to be nondecreasing across a principal's sequence. Migration 0210 now rejects a status event whose timestamp predates the latest persisted event for that principal. A regression test attempts to append a suspended event one second before the existing active event and verifies the insert is rejected without adding an event. This preserves append-only status history and prevents backdated status evidence; it does not change the ability to suspend/reactivate an identity or make revocation terminal.

## Strict timestamp validity for workload identity and delegation — 2026-11-21

A further review found that SQLite's `julianday()` returns NULL for malformed timestamp strings. Comparisons such as `julianday(new_time) < julianday(previous_time)` then evaluate to NULL rather than true, so the monotonic chronology trigger alone did not reject malformed values. Migration 0210 now adds explicit `julianday(column) IS NOT NULL` checks to service-principal status event times, credential validity/creation times, credential revocation times, delegation issue/expiry times, and delegation revocation times. A regression test attempts malformed status, credential, and grant timestamps and verifies that none of those rows persist. Exact-head CI verification is pending.

## Delegation scope JSON shape validation — 2026-11-21

The V2 grant insert guard now rejects malformed scope members even when the enclosing JSON arrays are syntactically valid. Every capability identifier must be a non-empty text value. Every resource member must be an object with non-empty text `type`, `id`, and `tenantId` fields; the tenant must still match the grant tenant, and duplicate resource identities remain rejected. Explicit `IS NOT` checks ensure missing JSON properties (which produce SQL NULL) fail closed rather than bypassing a `<>` comparison. Regression tests cover a missing tenant field, a scalar resource member, and an empty capability identifier. Exact-head CI verification is pending.

# SWENETR AI Approval RPC Identity Input Hardening — Pass 28 (2026-11-15)

## Scope
Harden the authenticated approval endpoint's request boundary without enabling domain-command execution.

## Changes
- Changed the `approveAiTask` validator to a strict Zod object. Unknown caller fields are rejected rather than silently stripped.
- Added a disposable local Worker HTTP/RPC case using the configured AI-admin session while attempting to submit caller-controlled `approverId`, `requesterId` and `approvedAt`.
- The test requires a client-error response identifying the rejected `approverId` field. Existing authorization checks continue to derive the actor from `currentUser()` on the first-primary session.
- Existing non-admin and financial-owner separation checks remain in place.

## Security boundary
The endpoint derives approver identity and approval time server-side. The strict request schema now explicitly rejects attempts to supply those values from browser/AI request data. The immutable approval recorder separately checks that `approval.approverId` equals the authenticated approver ID before persistence.

## Limits / not yet proven
- No positive application-level approval record is created: the current AI action-command registry has no registered executable domain command, so approval preflight remains fail-closed.
- The RPC test exercises rejection of forged identity fields, not an external identity provider or successful end-to-end human approval.
- No business command dispatch, production role/binding change, schema/migration, ledger movement, payout, deployment or publication is included.

## Verification
- Worker/RPC integration test added; exact-head CI is pending.
- Do not mark this pass verified until CI succeeds on the final branch HEAD.

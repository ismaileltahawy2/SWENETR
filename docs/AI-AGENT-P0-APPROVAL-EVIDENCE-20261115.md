# AI Agent Platform — Payload-Bound Approval Evidence

**Date:** 2026-11-15  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Pure approval-evidence validator and regression tests added; exact-head CI pending.

## Implemented

Added `src/lib/agents/approval-evidence.ts` with `evaluateApprovalEvidence`, a deterministic check of a persisted approval against the exact requested effect.

It requires:
- A distinct requester and approver.
- A human user approver (agents and services cannot approve).
- Authority class at least as strong as the requested class (`human < owner`).
- Exact effect hash and policy-version equality.
- An approved decision within its validity window and not revoked.
- Well-formed, safe-integer timestamps and non-empty identifiers.

Added `tests/agent-approval-evidence.test.ts` covering missing/malformed evidence, self-approval, non-human approvers, insufficient authority, payload/policy mismatch, revocation, future/expired approval and rejected decisions.

## Trust boundary

The approval record must be loaded from a trusted server-side registry. The `owner` authority class must only be persisted after a server-side comparison against the configured owner identity. This helper does not authenticate an approver, create an approval, sign a payload, store evidence, or execute an effect. It is not a substitute for re-checking approver authority and effect state immediately before execution.

No commerce or financial function is called. No database migration, production write, queue, secret, access policy, deployment or public release was added.

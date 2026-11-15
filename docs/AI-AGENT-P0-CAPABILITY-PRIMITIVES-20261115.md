# AI Agent Platform — P0 Capability Policy Primitives

**Date:** 2026-11-15  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Source implementation added; exact-head CI pending. This is a foundational pure-policy slice, not a complete identity registry or approval engine.

## Implemented

Added `src/lib/agents/capability-policy.ts` with two deterministic, side-effect-free primitives:

1. `evaluateCapabilityGrant(principal, grant, request)`
   - Fails closed for missing/malformed context.
   - Requires an authenticated, active principal and exact principal/grant match.
   - Enforces exact tenant, capability, resource type, resource ID, operation and policy-version equality.
   - Enforces not-before, expiry and revocation boundaries.
   - Returns `needs_approval` for human- or owner-class grants instead of treating a grant as sufficient approval.
   - Does not support wildcard resources, implicit role inheritance, or client-selected authority.

2. `isCapabilityGrantSubset(child, parent)`
   - Allows only exact capability/resource/operation/tenant/policy scope.
   - Constrains the child's validity window to the parent window.
   - Rejects revoked grants and malformed windows.
   - Prevents a child grant from lowering the parent's approval class (`none < human < owner`).

Added `tests/agent-capability-policy.test.ts` for allow/deny, malformed context, inactive/unauthenticated principal, principal mismatch, cross-tenant access, capability/resource/operation mismatch, policy drift, not-before, expiry, revocation, approval-required, delegated scope narrowing and approval downgrade rejection.

## Security boundary

- The caller must derive `PrincipalContext` from authenticated server-side workload identity. This helper does not authenticate credentials or establish identity.
- The caller must load `CapabilityGrant` from a trusted server-side registry. This helper does not persist grants or decisions.
- An `allow` result is only a capability preflight. It is not an approval, transaction, permission to bypass domain authorization, or authorization to perform a side effect.
- Owner approval remains unresolved by this primitive. An `owner` approval class always returns `needs_approval`; a later approval engine must verify the approver against the configured owner authority at execution time.
- No browser-facing commerce server function, raw SQL writer, ledger, wallet, payout, TAHAWY, production D1, or deployment path is exposed by this change.

## Verification

- Added implementation and tests to the working branch.
- Exact-head CircleCI status must be checked after the final commit.
- Local Bun tests/typecheck were not run in this workflow.
- No production database, secrets, access configuration, deployment, or public release changed.

## Remaining work

- Implement authenticated workload identity verification and revocation.
- Persist the canonical agent/capability registry with append-only policy-change audit.
- Add central policy decision persistence and a distinct human/owner approval workflow.
- Prove transaction-time reauthorization and grant-revocation propagation before introducing dispatch or effect execution.

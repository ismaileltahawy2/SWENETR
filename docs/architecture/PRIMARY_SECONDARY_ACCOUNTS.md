# SWENETR Primary and Secondary Accounts — Proposed Architecture

**Status:** Proposed implementation specification, pending code review and acceptance tests  
**Recorded:** 2026-10-19  
**Scope:** Account registration, account relationships, authorization, login-abuse protection  
**Safety boundary:** This document does not authorize production deployment, database migration, or disabling authentication protections.

## 1. Product requirement

During registration, ask the new account owner whether they want to enable secondary accounts. If yes, ask how many they need, validate the requested number against a server-configured maximum, and allow the owner to invite and approve those people. If no, create a normal standalone account. The maximum must be a product/configuration decision and must be enforced server-side, not trusted from the browser.

This feature is an account-management option; it must not make the owner account less secure or bypass sign-in verification.

## 2. Account relationship model

- A primary account owns an organization/workspace and controls invitations, membership, roles, and revocation.
- Each secondary user has their own unique login identity, password/session, account identifier, and audit trail. Never share the primary account's password or session.
- A secondary account must accept an invitation and be approved by the primary owner before receiving access.
- Store an explicit relationship between workspace/primary owner and secondary user; do not infer ownership from email similarity or a client-supplied role.
- Enforce workspace/tenant scope on every server-side read and write. Hiding a button in the UI is not authorization.
- The primary owner can revoke a secondary account immediately. Revocation must invalidate or block its active sessions and future requests.
- Use least-privilege roles and permissions. Suggested initial roles: viewer, catalog manager, order operator, and workspace administrator. Financial/refund, payout, ownership transfer, security settings, and member administration should require explicit high-privilege permissions and audit logging.
- Prevent a secondary account from approving its own invitation, elevating its own permissions, changing the primary owner, or accessing another workspace.
- Record invitation creation, acceptance, approval, role changes, revocation, and sensitive actions in an audit log without recording passwords, session tokens, or secrets.

## 3. Registration and invitation flow

1. User completes normal registration and verifies the login identity according to the current supported authentication flow.
2. Ask: “Would you like to add secondary accounts to this workspace?”
3. If no, finish normal registration.
4. If yes, ask for the requested number; validate integer bounds and current plan/configuration on the server.
5. Create the primary account first. Create invitations—not fully privileged members—for the requested secondary users.
6. Send each invitation through a verified channel, with an unguessable, single-use, expiring token stored only as a secure hash.
7. Require the invitee to authenticate, accept, and obtain primary-owner approval before membership becomes active.
8. Show pending/active/revoked members and their permissions in the primary dashboard.
9. Enforce capacity and authorization atomically on the server to prevent parallel invitations from exceeding the limit.

## 4. Login protection decision

Do **not** remove login-abuse protection entirely or skip a security test just to get a green result. Correct the current rate-limit behavior instead:

- Successful authentication must not count as a failed-password attempt.
- Keep bounded protection against repeated failures, including an IP-level signal and an account/key-level signal, with safe behavior for shared networks.
- Return generic authentication errors that do not reveal whether an email exists.
- Add progressive delay or other risk-aware friction where appropriate; avoid permanent lockouts that let an attacker deny service to a victim.
- Keep rate-limit storage and cleanup bounded, and avoid logging credentials or raw secrets.
- Test thresholds and expiry using a controllable clock or isolated database; do not weaken production thresholds merely to satisfy tests.

The current source has an IP-wide counter incremented before credential verification and a per-IP/email counter that is cleared on success. This may count successful logins against the IP-wide threshold. Fixing this requires an approved code change and targeted tests; this specification alone does not change that code.

## 5. Data model considerations

Design and review a migration before implementation. Candidate concepts (names are illustrative, not a committed schema):
- workspace/organization with primary owner;
- membership linking a user to a workspace with a role and status;
- invitations with token hash, expiry, inviter, intended recipient, and state;
- audit events for membership and security actions.

Use foreign keys, uniqueness constraints, explicit allowed states, and indexes. Reconcile the proposed migration with the actual production schema and migration history before any production application. Do not apply a migration to production as part of this proposal.

## 6. Required acceptance tests

1. Registration with secondary accounts disabled creates a normal standalone workspace/account.
2. Registration with secondary accounts enabled validates count: reject zero/negative, non-integer, and values above the configured maximum.
3. Browser-supplied count/role changes cannot bypass server-side limits.
4. Invitation tokens are single-use, expire, and cannot be guessed from sequential identifiers.
5. An invitee cannot access the workspace before acceptance and primary approval.
6. A secondary account cannot approve itself, elevate permissions, alter the primary owner, or access a different workspace.
7. Revocation blocks subsequent requests and invalidates or denies existing sessions.
8. Parallel invitations cannot exceed the configured membership limit.
9. All sensitive membership changes produce scoped audit events without secrets.
10. A successful login does not increment failed-login counters.
11. Repeated failed logins are bounded; window expiry resets the relevant counter.
12. Users behind a shared IP can sign in successfully without successful attempts consuming the failure threshold.
13. Unknown-email and wrong-password responses remain indistinguishable.
14. Run existing UI contract, adaptation contract, typecheck, full tests, and production build.
15. Add integration tests against the actual server functions and a D1-compatible test environment for authentication, authorization, and concurrent membership/order operations.

## 7. Rollout and safety gates

- Implement on a feature branch and submit a draft pull request for review.
- No direct writes to main.
- No merge, production deployment, production database migration/write, or secret changes without separate explicit authorization and a tested recovery plan.
- A passing unit/SQL test suite is not proof of production readiness; document what was and was not exercised.
- Keep the existing authentication system functional for accounts that do not enable secondary accounts.

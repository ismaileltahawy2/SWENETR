# SWENETR AI Approval Expired-Session Denial — Pass 29 (2026-11-15)

## Scope
Verify the approval endpoint's authenticated session boundary rejects an expired session even when its user ID matches the configured AI administrator.

## Changes
- Added an expired disposable session for the configured AI-admin test user to the local Worker/D1 fixture.
- Added a real Worker/RPC approval request using that expired session cookie.
- The test requires `not_authorized`; server errors do not count as a pass.

## Evidence boundary
This verifies expiry enforcement at the application session boundary for the approval endpoint. Combined with Pass 28, the RPC harness now checks both caller-identity field spoofing rejection and expired-admin-session denial. Existing non-admin and financial-owner separation checks remain.

## Limits
- A successful application-level approval record remains unavailable because no executable domain command is registered; preflight remains fail-closed.
- This does not establish an external identity provider, multi-factor approval, revocation propagation beyond the checked session expiry, or business execution.
- No production role/binding, schema/migration, ledger, financial policy, payout, deployment or publication changed.

## Verification
- Local Worker/RPC test added; exact-head CI pending.

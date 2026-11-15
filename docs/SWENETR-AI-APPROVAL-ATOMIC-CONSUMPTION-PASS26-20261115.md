# SWENETR AI Approval Atomic Consumption — Pass 26

Date: 2026-11-15

## Change

Added a database-level lifecycle test to `tests/ai-approval-task-transition.test.ts`.

The test starts from a persisted execute-mode task in `awaiting_approval` with its immutable action manifest. It then inserts a fully matching approval evidence row to model evidence already authenticated by the human-session boundary, and exercises the one-time consumption SQL contract.

Assertions:

1. The first matching consumption insert creates exactly one consumption row.
2. The database trigger advances the task from `awaiting_approval` to `executing` and increments its version exactly once.
3. The same statement appends exactly one human-attributed `human_approval_consumed` lifecycle event.
4. Replaying the same consumption insert is a no-op due to the unique approval key and `ON CONFLICT DO NOTHING`.
5. Replay does not advance the task again, add another event, or create another consumption row.

## Scope and safety

- This is a local SQLite test of the database transaction/trigger boundary.
- The test directly seeds a matching approval record only to isolate the database contract. It does not claim to test the authenticated human-session flow.
- Current application approval recording still fails closed because the AI action-command registry has no registered domain command.
- No business command dispatcher or execution path is enabled. The `executing` state remains a lifecycle authorization state only; no commerce action is dispatched.
- No production data, D1 binding, migration, runtime authorization, financial policy or deployment changed.

## Verification

Exact-head CI is required before this test is marked verified.


## Verification result

CircleCI `ci/circleci: verify` passed on exact commit `76d8b753592231f21245b845c3b401890494fb21`. The repository verification pipeline completed successfully with the new SQLite atomic-consumption and replay test included. This confirms the test suite and configured CI checks on that exact commit; it does not enable domain-command execution or validate an external identity provider.

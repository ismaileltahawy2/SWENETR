# SWENETR AI Admin Transport and Role Gates — Pass 24

Date: 2026-11-15

## Findings

The route inventory includes `listRecentAiTasks`, the admin-wide AI task index, but the generated server/client transport contract previously covered only eight AI functions and omitted this ninth AI export. The dedicated local Worker test config also set the owner identity but did not set `SWENETR_ADMIN_USER_ID`, so admin-only AI behavior could only be exercised as fail-closed denial.

## Changes

- Added `listRecentAiTasks` to the generated server-function transport-ID contract.
- Added a test-only `SWENETR_ADMIN_USER_ID=rpc-admin-ai` binding to `wrangler.http-rpc-test.jsonc`, backed by a distinct seeded admin fixture and session. The owner-policy fixture remains a separate identity. This does not change production configuration.
- Extended the Worker HTTP/RPC harness to verify:
  - non-admin merchant and financial owner are both denied the AI admin queue and admin-wide task index;
  - configured admin can read the admin-wide task index;
  - configured admin can read the pending-approval queue;
  - configured admin passes the approval authorization gate and reaches the missing-task lookup, without creating approval evidence;
  - the AI admin identity is denied access to the owner-only Budget Surplus ledger, proving that AI administration does not inherit financial-owner authority.
- Retained the non-admin approval-queue and approval-recording denial checks.

## Safety and limits

The test identity is local-only and reuses the disposable owner-policy fixture account. No production binding, user role, route authorization, business capability, financial policy, schema, ledger or deployment was changed. This does not test successful approval creation/consumption, task audit detail retrieval, or execution dispatch.

## Verification

The updated transport and Worker/RPC checks require exact-head CircleCI success before being marked verified.


## Inventory drift guard

Added `tests/ai-server-function-transport-inventory.test.ts`. The test derives AI-named server-function exports from the composition root and requires every one to appear in the generated transport verifier's target list. It currently expects nine AI server-function exports, so a future endpoint addition forces an explicit transport-contract review.

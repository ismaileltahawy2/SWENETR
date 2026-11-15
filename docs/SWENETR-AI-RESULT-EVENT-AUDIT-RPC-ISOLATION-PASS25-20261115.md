# SWENETR AI Result, Event and Audit RPC Isolation — Pass 25

Date: 2026-11-15

## Change

Extended the disposable local Cloudflare Worker HTTP/RPC security harness to exercise three data-bearing GET server functions using the same serialized `data` envelope used by the server-function transport:

- `listMyAiTaskStateEvents`
- `getMyAiTaskResult`
- `getAiTaskAudit`

The tests reuse the successfully created merchant-owned read task from the existing Worker fixture and verify:

1. The owning merchant receives the populated task state-event history.
2. A second merchant receives no events for that task.
3. The owning merchant receives the persisted task result.
4. A second merchant receives `task_not_found` rather than the result.
5. Ordinary merchant and financial-owner identities are denied full task audit.
6. The dedicated local AI admin can retrieve the task audit and its event history.
7. Even the configured AI admin cannot approve/promote the read-mode task into an executable task; the handler rejects the mismatched approval scope and all approval/consumption/manifest/plan ledgers remain empty.

## Transport contract

The Worker test helper now supports a serialized `payload` query parameter for GET server functions. Existing GET calls without data remain unchanged. The three functions are already present in the generated transport-ID target inventory.

## Safety and limits

- Requests run against the existing disposable local Worker and local D1 fixture only.
- No remote/preview/production D1, deployment or public service is used.
- No production handler, schema, migration, financial policy, owner/admin binding or execution permission changed.
- This validates readback authorization for one populated read-mode task. It does not prove approval creation/consumption, executable plan dispatch, or cross-tenant isolation for every possible task principal/state combination.

## Verification

The exact-head CircleCI result is required before these Worker/RPC assertions are marked verified.


## Verification result

CircleCI `ci/circleci: verify` passed on exact commit `c10dbacb79b896ea567c54d4b3e0bedb9e03294a`. The Worker build, generated transport verification and local HTTP/RPC security harness completed successfully with the GET `payload` query contract. This is verified for that exact commit only; any later commit requires its own CI result.

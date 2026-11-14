# SWENETR AI Server-Function Transport Registration Contract — Pass 21 (2026-11-14)

## Change

Expanded `scripts/verify-server-function-transport.mjs` to include eight AI server functions in its generated server/client ID correspondence check:
- `readAiCommerceResource`
- `prepareAiSupplierWorkspace`
- `approveAiTask`
- `listMyAiTaskRuns`
- `listMyAiTaskStateEvents`
- `getMyAiTaskResult`
- `listPendingAiTaskApprovals`
- `getAiTaskAudit`

CircleCI now runs `bun run check:server-transport` after the normal production build on this documentation branch, followed by the AI client/server bundle-isolation check.

## Proof boundary

A passing check proves the generated server bundle registers each listed function and the generated client bundle references the matching function ID from the same build. It does not send HTTP/RPC requests or prove cookies, sessions, authorization, input validation, response DTOs, errors, D1 semantics or mutation idempotency.

## Verification status

- Code/config changes committed; exact-head CI is pending.
- No tests or build were run locally in this pass.
- No runtime handler, schema, financial policy, capability or production data changed.
- No AI command execution or deployment enabled.

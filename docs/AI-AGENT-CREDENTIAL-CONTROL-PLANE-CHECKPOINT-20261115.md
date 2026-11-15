# Agent Credential Control Plane — execution checkpoint (2026-11-15)

## Completed in this checkpoint

- Added a bounded workload-identity query to the owner-authenticated overview.
- Added an owner-console table showing workload ID, agent label, credential version, lifecycle state, not-before, expiry, and revocation timestamps.
- Kept credential references, bearer tokens, and secret material out of the response and UI.
- Added API/UI contract assertions for the metadata-only boundary.

## Evidence and status

- Branch: `fix/commission-reserve-terminal-states`.
- Relevant source: `src/lib/api/agent-control-plane.functions.ts`, `src/routes/agents.tsx`.
- Relevant test: `tests/agent-control-plane-api-contract.test.ts`.
- Earlier exact-head CI pass: `39964415073fc2707f1ace804ccfb36251d9faca`, which included provisioning and revocation but predates this visibility change.
- Current visibility change: CI status must be checked on the new head; do not infer a pass from the earlier run.

## Remaining security gates

- Configure a supported platform secret store and bind its access server-side only.
- Implement owner-authenticated issuance/revocation routes with a one-time secure token delivery mechanism.
- Add concurrency-safe credential-version allocation and idempotency semantics.
- Verify the Worker/D1 runtime and exact-head CI.
- Keep mission dispatch and external effects disabled until these gates and the capability-grant lifecycle are proven.

No production migration, deployment, merge, or external/financial action was performed.

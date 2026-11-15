# Agent Capability Grant Lifecycle — verification checkpoint (2026-11-15)

## Implementation state

- Owner-authenticated grant issuance and revocation server functions are present in `src/lib/api/agent-control-plane.functions.ts`.
- Grant scope is explicit: workload, capability, tenant, resource type and ID, operation, policy version, validity interval, and optional parent grant.
- Migration 0185 database triggers remain authoritative for identity/capability state, risk ceiling, exact policy/resource/operation matching, workload validity containment, parent-grant non-escalation, and active exact-scope uniqueness.
- The owner console shows grant scope metadata and allows revoking active grants.
- Expired-at-issuance intervals are rejected.
- Contract tests cover owner-only API shape, grant lifecycle, UI revocation, and expiry guard.

## CI evidence

- Earlier full CircleCI run on `1f469b5b06a2f6c5dc94ca5526c73c35032f0701` reported failure: [CircleCI job](https://app.circleci.com/workflow/35cacc0e-cacc-45de-b15f-85dd15a422ba/job/02b1bdb3-32bd-412f-901a-1b09a8318176).
- The job detail page required authentication, so the failure cause could not be established from the available connector. No cause is guessed.
- Follow-up commit `8201d1b682778d867bc45fe22d4519c96b5660e4` includes the expired-grant guard and contract assertion. Its CircleCI `ci/circleci: verify` status is pending at this checkpoint: [CircleCI job](https://app.circleci.com/workflow/c264669e-dc13-494d-81af-0797e1001e37/job/05570244-ccc3-4a7b-abb9-2d91034fa39f).

## Not verified / not enabled

- No local Bun execution in this environment.
- No live D1 or Worker integration test.
- No production migration or deployment.
- No automatic grant assignment, mission dispatch, order/customer data access, wallet access, commission posting, or external effects.
- Owner server functions fail closed unless the protected owner binding and live owner session are configured.

Do not mark the capability grant lifecycle as CI-passing until the exact-head run succeeds.

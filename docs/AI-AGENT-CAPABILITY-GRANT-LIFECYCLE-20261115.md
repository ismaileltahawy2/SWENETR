# Owner Capability Grant Lifecycle — 2026-11-15

## Implemented

- `issueAgentCapabilityGrant` is a POST server function guarded by the existing owner-session and protected owner-binding check.
- Grant input is explicit and exact-scope: workload, capability, tenant, resource type and ID, operation, policy version, validity interval, optional parent grant, and idempotency key.
- SQL triggers in migration 0185 remain authoritative for active workload and agent, active capability, risk ceiling, policy/resource/operation equality, grant validity containment, parent scope non-escalation, and uniqueness of active exact-scope grants.
- `revokeAgentCapabilityGrant` revokes an active grant once and appends its audit event in the same D1 batch. Scope facts are retained.
- Owner overview and `/agents` render bounded grant metadata and allow revoking active grants. No secret references or bearer credentials are returned.

## Safety boundaries

- No automatic grants are created during agent activation or credential issuance.
- No task dispatch, external API action, order access, wallet operation, commission posting, or financial effect is connected to grant issuance.
- The owner endpoints fail closed unless the protected owner identity binding and valid session are configured.
- Production migration and live D1 behavior have not been exercised in this checkpoint.

## Verification

Contract tests assert the owner-only API surface and the UI review/revocation controls. The exact-head CircleCI result must be checked before marking this checkpoint tested.

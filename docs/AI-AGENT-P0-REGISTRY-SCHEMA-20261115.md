# AI Agent Platform — Control-Plane Registry Schema

**Date:** 2026-11-15  
**Branch:** `fix/commission-reserve-terminal-states`  
**Migration:** `0185_agent_control_plane_identity_and_policy.sql`  
**Status:** Additive schema, isolated migration tests, owner-gated draft registry APIs and a read-only owner console view added. CircleCI passed for the schema-only checkpoint `b7539ab`; the later API/UI commits require their own exact-head CI result. Not applied to any production database.

## Schema added

The migration creates eight D1 tables:

- `agent_registry`: versioned specialist definitions, risk ceiling and lifecycle.
- `agent_workload_identities`: workload identity metadata and credential references only; no secret material.
- `agent_capability_definitions`: versioned resource/operation policy with data classification, risk tier and approval class.
- `agent_capability_grants`: exact tenant/resource-scoped grants with bounded validity and optional parent delegation.
- `agent_policy_decisions`: append-only allow/deny/needs-approval decision evidence.
- `agent_approval_records`: immutable effect-hash/policy-version-bound approval evidence.
- `agent_approval_events`: append-only approval revocation events.
- `agent_audit_events`: append-only control-plane audit evidence.

## Database-enforced invariants

- A workload identity can only be issued to an active registered agent.
- A grant must match an active workload, active agent, active capability version, risk ceiling, exact resource type, operation, policy version and workload validity window.
- Child grants must narrow the exact parent tenant/capability/resource/operation/policy scope and time window; parent and child workloads must differ.
- Revoking a grant cascades to its descendant grants. Suspending/revoking a workload or suspending/retiring an agent revokes dependent grants. Deprecating a capability revokes its grants.
- Registry, capability and grant identity facts are immutable; lifecycle/revocation transitions are constrained.
- Policy decisions, approvals, approval events and audit events are append-only. Approval revocation is represented by a separate event.
- Owner-class approval requires an authority-evidence hash; the server must still verify that evidence against the configured owner identity before inserting the record.

## Tests and verification

- Added `tests/agent-control-plane-schema.test.ts` to exercise the migration in an isolated in-memory SQLite database with a synthetic users table.
- Extended `scripts/test-d1-local.sh` to assert all eight tables and key enforcement triggers in the local-only D1 migration harness.
- CircleCI `ci/circleci: verify` passed on exact schema-only checkpoint `b7539abfe90d11bac9b3f6eb45dd6e78a358fdf2`. API/UI changes were added afterward and remain pending exact-head verification. Local Bun/Wrangler commands were not run in this workflow.
- No production D1 migration, export, restore, data write, secret, access configuration, deployment or public release occurred.

## Not yet implemented

The owner-only API now derives owner identity from the live session plus protected `SWENETR_OWNER_USER_ID`; it can create inert draft agent/capability definitions and read a sanitized overview. Draft creation and append-only audit evidence are written in one D1 batch. The owner console has a read-only registry view. Activation, workload credential verification, workload issuance, capability grants/revocation, policy evaluation/decision persistence, approval creation/verification and runtime orchestration remain unimplemented. Mission/task persistence, dispatch records, execution leases and effect intents remain separate future phases.


## Owner-gated registry API slice (2026-11-15)

Added `src/lib/api/agent-control-plane.functions.ts` with a session-authenticated owner guard, protected owner-ID binding, sanitized overview, and two inert draft-creation operations. Each draft and its audit event are committed in the same D1 batch. Added `src/routes/agents.tsx` and linked it from the owner center. The view intentionally omits credential references and secret material. API/UI exact-head CI remains pending; no local command was run and no production DB or deployment was changed.


## Lifecycle controls and owner forms (2026-11-15)

The owner-only console now creates inert agent and capability drafts, activates/suspends/retires agent definitions, and activates/deprecates capability versions. Every lifecycle update is paired with append-only audit evidence in the same D1 batch and is conditional on a real one-row state transition. SQL revocation cascades disable dependent grants; retirement also revokes previously suspended workload identities. The UI does not issue credentials, grants or financial effects. Exact-head CI for this newest slice is pending.


## Capability authorization service (2026-11-15)

Added `src/lib/agents/authorize-capability.server.ts`. It revalidates workload identity, agent lifecycle, capability status, risk ceiling and exact tenant/resource/operation/policy grant; derives current time on the server; and atomically persists policy decision plus audit evidence. It returns `needs_approval` when required but does not itself approve or execute effects. Tests in `tests/agent-capability-authorization-runtime.test.ts` cover exact grant allow, missing grant, owner approval routing, suspended workload and unknown workload. **Security boundary:** the function accepts a `VerifiedAgentWorkload` contract from trusted server middleware. Workload credential verification has not been implemented; do not call it from browser code or derive that principal from client input. Exact-head CI pending.

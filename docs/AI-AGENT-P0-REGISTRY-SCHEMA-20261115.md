# AI Agent Platform — Control-Plane Registry Schema

**Date:** 2026-11-15  
**Branch:** `fix/commission-reserve-terminal-states`  
**Migration:** `0185_agent_control_plane_identity_and_policy.sql`  
**Status:** Additive schema and local-test coverage added; exact-head CI pending. Not applied to any production database.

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
- CircleCI exact-head status must be checked after the final commit. Local Bun/Wrangler commands were not run in this workflow.
- No production D1 migration, export, restore, data write, secret, access configuration, deployment or public release occurred.

## Not yet implemented

The schema is not a working registry API. Server-side services still need to authenticate workload credentials, derive principals, validate configured-owner authority, persist policy decisions and audit events transactionally, manage grant revocation, and expose no client-controlled authority fields. Mission/task persistence, dispatch records, execution leases and effect intents remain separate future phases.

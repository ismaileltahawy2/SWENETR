# AI Service-Principal and Delegation Persistence Foundation — 2026-11-20

**Status:** Persistence contract implemented in migration 0210; runtime authentication, grant issuance, task dispatch and execution remain disabled.

## Scope delivered

Migration `0210_ai_service_principal_delegation_foundation.sql` adds six durable records:

- `ai_service_principals`: tenant-bound workload identity, agent ID and immutable version.
- `ai_service_principal_status_events`: append-only status history with contiguous sequence and terminal revocation.
- `ai_service_principal_credentials`: credential digest and validity window only; raw credential material is never stored.
- `ai_service_credential_revocations`: append-only, one-time credential revocation.
- `ai_delegation_grants`: immutable parent/child task delegation with issuer and subject identity, tenant, capability IDs, exact resource scope, mode, risk tier, policy version, expiry, unique nonce and digest.
- `ai_delegation_grant_revocations`: append-only revocation facts.

The persisted grant projection follows the existing `AgentDelegationGrantV2` contract in `src/lib/ai/agent-delegation-contract-v2.ts`: schema version, mission, parent/child task IDs, delegator/delegate agent IDs, requester, tenant, resources, capabilities, read/prepare mode ceiling, low/material risk ceiling, policy version, exact parent task version, correlation ID, nonce, issue/expiry times, revocation reference and canonical grant digest. The database additionally binds both agent IDs to distinct tenant-scoped service-principal records. The existing V2 pure validator remains the canonical digest and capability-policy check; persistence does not replace it.

Three read views expose active principals, active credentials and active grants. The active grant view recursively checks the complete ancestor chain, so revoking or expiring a parent grant, or revoking any subject service principal in the chain, makes descendant grants inactive.

Database guards require a queued agent child task, exact parent-task linkage, matching tenant and service-principal identity, a currently active service principal, matching task mode/policy/capability/resource envelope, and active issuer/delegate workload principals matching the parent and child agent IDs. The grant requester is persisted; its match to the authenticated mission requester remains a trusted server-side validation, not a database assertion. Nested grants must be issued by the parent grant's subject and remain within its capabilities, exact resource scope, mode, risk ceiling and expiry. Grant, identity and revocation evidence cannot be updated or deleted.

## Deliberate limits

This is a persistence foundation, not an authentication or execution system.

- No service credential verifier or secure token-issuance endpoint exists yet.
- No server-derived service-principal context resolver exists yet.
- No owner-facing grant issuance/revocation RPC exists yet.
- No dispatcher, claim protocol, execution lease, effect adapter or executable capability was added.
- No budget-surplus correction executor/auditor RPC was enabled.
- SQL format checks do not cryptographically recompute `grant_digest` or authenticate the actor. Those checks belong in a future trusted server boundary; the database rows alone must never be treated as proof that a caller was authenticated.
- A future credential should be a high-entropy random token generated server-side, shown once, stored only as a cryptographic digest, time-bounded and revocable. Never use a human password or low-entropy secret as an agent credential.

The service-principal and grant tables are currently dormant. Do not create production principals, credentials or grants until authenticated issuance and independent owner controls are implemented and tested.

## Verification authored

- `tests/ai-service-principal-delegation-foundation.test.ts`: eleven SQLite tests cover identity immutability, digest-only credential storage, credential revocation, V2 mission/requester/agent/task binding, scope and mode escalation rejection, nested delegation, ancestor revocation propagation, terminal principal revocation, parent-version invalidation, cycle rejection and immutable grant evidence.
- `scripts/test-d1-local.sh`: local-only smoke checks for all six tables, three views and 19 database guards and V2 grant-column checks, plus revoked-grant filtering.
- These tests and the D1 replay have not yet been executed in this authoring environment. CircleCI exact-head status is the authoritative pending verification.

## Next gated work

1. Validate the migration and focused SQLite tests on the exact PR head.
2. Design a server-only workload credential verifier and principal resolver; prove credential rotation, expiry, revocation and replay resistance.
3. Add trusted parent-agent grant issuance and append-only revocation, bound to the authenticated mission requester, with canonical digest recomputation and exact readback; keep principal provisioning/revocation owner-controlled.
4. Add cancellation/expiry propagation and race tests across parent and child tasks.
5. Only after those controls pass, consider a narrowly scoped correction-executor identity. Executor and auditor must remain separate principals, and the current correction RPCs stay fail-closed until their complete independent authorization path is proven.

No production migration, deployment, merge, financial balance change or public activation is authorized by this document.

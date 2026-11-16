# HR3k — no-approval effect authorization contract

**Status:** Repository implementation and CI verification complete. Production D1 migration, API/UI route, provider adapter, and deployment remain excluded.

## 1. Verified runtime gap

`prepareAgentEffect` validates a live running task, exact dispatch/lease/workload/agent identity, capability grant and `allow` policy decision. It persists an effect with `approval_class='none'` as `status='prepared'` and returns `approvalRequired=false`.

The inspected execution path has no corresponding transition for that class:
- `readAuthorizedAgentEffect` accepts only `status='authorized'` and rejects `approval_class='none'`.
- `beginAgentEffectExecution` delegates to that read gate and can only transition an authorized effect to `executing`.
- The existing human/owner approval path is not an acceptable workaround for a capability explicitly classified as `none`.

Therefore a valid no-approval capability can be prepared but cannot proceed through the normal execution lifecycle. This is a backend reachability gap, not permission to bypass authorization.

## 2. Required security invariant

A no-approval effect may become executable only when all of the following are true at the authorization write boundary:
1. The caller is an authenticated server-verified workload principal; no identity, capability, grant, policy or approval class is trusted from request JSON.
2. The effect is exactly `prepared`, unexpired, and bound to the exact task, dispatch, lease, workload, agent and lease generation recorded at preparation.
3. The task remains `running`, the lease is current, unreleased and unexpired, the dispatch remains claimed and live, and the workload and agent remain active.
4. The capability definition and grant still match the effect's tenant, resource type/id, operation, policy version and `approval_class='none'` exactly.
5. The persisted policy decision remains `allow`, current and bound to that same authority tuple.
6. No owner/human approval record is attached or required; `approval_id` remains NULL.
7. The effect/payload digests and idempotency identity are unchanged.

Any mismatch fails closed. Expired or stale proposals are not silently re-authorized and require a fresh preparation under a new idempotency key after the task/lease lifecycle permits it.

## 3. Proposed service boundary

Add a server-only `authorizeNoApprovalAgentEffect` operation. It must:
- accept only a verified workload principal and the effect/lease identity plus idempotency key;
- read and revalidate the full authority tuple from persisted rows;
- reject every approval class other than `none`;
- atomically compare-and-set `prepared` to `authorized` only while the exact task, lease, dispatch, grant, capability and policy predicates still hold;
- require `approval_id IS NULL` and prove no approval record is associated with the effect;
- append one immutable `agent.effect.authorized_without_approval` event/audit record containing the effect and payload digests, authority identifiers, lease generation and timestamp;
- make same-key replay idempotent and reject conflicting key reuse;
- perform no provider call, adapter invocation, queue dispatch, external request, retry, wallet write, commission write, or financial settlement.

The CAS and audit record must be atomic. A failed audit insert must roll back the authorization transition.

## 4. Read and execution gate

Update the read gate contract to model all three explicit classes: `none`, `human`, and `owner`.

For `none`, the read gate may return the payload only if status is `authorized`, approval ID is NULL, no approval record exists, the capability definition still says `none`, and the complete live authority tuple remains valid. For `human` and `owner`, retain the existing approval-record, exact effect-hash, policy-version, reviewer-grant and expiry checks without weakening them.

`beginAgentEffectExecution` remains one-shot and unchanged in its execution semantics: it records an attempt and moves the effect to `executing`; it does not call a provider. Existing attempt idempotency and outcome-unknown rules remain in force.

## 5. Database guards

A new ordered migration should enforce:
- `approval_class='none'` can only transition from `prepared` to `authorized` through the designated authorization event/record contract;
- no approval record or non-NULL approval ID can be attached to a no-approval effect;
- human/owner effects cannot use the no-approval transition;
- effect identity, task/dispatch/lease/workload binding, approval class, payload digest and effect digest remain immutable;
- authorization and its immutable audit/event record are atomic and unique per effect;
- direct SQL cannot mark a no-approval effect authorized without the matching authorization record.

Do not rely on service-level checks alone. Preserve existing owner/human approval triggers and make the new guard additive.

## 6. Required regression tests

1. Exact valid no-approval capability transitions `prepared` to `authorized` without an approval row.
2. `readAuthorizedAgentEffect` accepts that authorized no-approval effect only for the exact live workload/lease.
3. `beginAgentEffectExecution` starts exactly one attempt and preserves idempotent replay.
4. Wrong tenant, workload, agent, task, dispatch, lease, generation, grant, resource, operation, policy version or digest is rejected.
5. Revoked/expired grant, changed policy, expired lease/dispatch/effect, inactive workload/agent, or non-running task is rejected.
6. Owner/human capability cannot use the no-approval transition and still requires its existing approval path.
7. Direct SQL cannot authorize a no-approval effect without the immutable authorization record; cannot attach approval metadata to it.
8. Concurrent authorization requests produce one authorization record and one authorized transition.
9. Failed audit/event insertion rolls back the state transition.
10. No provider, external side effect, retry, wallet, commission, Association or settlement action occurs.

Run targeted SQLite integration tests and exact-head CircleCI `verify`. Keep provider execution and real external integrations outside these tests unless separately authorized and safely sandboxed.

## 7. Rollout boundary

Implement repository code and tests first. Production D1 migration, API/UI exposure, provider adapter execution and deployment are separate gates and remain unauthorized. Do not expose an action that can move funds or perform commerce writes through this path until the independent provider/effect controls are separately reviewed.
## 8. Repository implementation — 2026-11-16

**Status:** Implemented in repository code and passing CircleCI `verify`; production rollout remains out of scope.

- Migration `0218_agent_effect_no_approval_authorization.sql` creates an immutable, one-per-effect authorization record, verifies the exact live task/dispatch/lease/workload/agent/grant/capability/policy tuple, permits only the prepared-to-authorized no-approval transition with matching evidence, and extends the attempt insert guard to accept either this evidence or the existing human/owner approval evidence.
- Migration `0219_agent_effect_no_approval_audit_atomicity.sql` requires a matching audit event before the state transition. Migration `0220_agent_effect_no_approval_authorization_shape_guard.sql` rejects empty authorization identifiers. Migration `0221_agent_effect_no_approval_authority_binding.sql` persists the exact capability grant and policy-decision IDs in the immutable authorization row, requires them to match the effect, audit event and execution attempt, and extends the read gate to verify both IDs. The audit event must bind the authorization ID, effect/payload digests, workload, agent, lease generation, and explicit `adapterInvoked=false` claim. The authorization, audit insert and effect transition execute in one D1 batch; failure rolls the batch back.
- Added `src/lib/agents/authorize-no-approval-agent-effect.server.ts`. It authenticates the server-verified workload principal, checks the lease token hash, revalidates the live authority tuple, verifies payload/effect digests, supports idempotent replay, and performs no external execution.
- Extended `read-authorized-agent-effect.server.ts` to return a no-approval payload only when the exact immutable authorization record exists and all live authority checks still pass. Human/owner approval checks remain separate and unchanged.
- Added regression coverage for direct SQL bypass rejection, authorization without approval metadata, immutable authorization evidence, matching audit atomicity, replay, wrong lease token, read-gate validation, one-shot execution attempt, and rejection of the no-approval path for a human-review effect.
- Exact-head CircleCI `ci/circleci: verify` passed for final regression commit `7ffbef33f39e73ff9f899f347a2d0530a140a47e`.

Remaining test expansion: isolated negative cases for each stale/revoked authority dimension beyond capability deprecation. Wrong workload, wrong lease token, deprecated capability, revoked grant, released lease, empty authorization identifier, forged audit actor, and a valid-but-mismatched grant/policy-decision pair are rejected. Exact grant/policy-decision binding is verified across authorization, read and execution. Concurrent same-key authorization and audit-insert failure rollback are also covered.

Production D1 migration, public API/UI exposure, provider adapter execution, commerce writes, wallet/commission settlement and deployment remain unperformed and unauthorized.

The concurrency test runs two same-key authorization calls together and requires one `authorized` plus one `already_authorized` result, with one immutable authorization row and one execution attempt. The rollback test preoccupies the derived audit idempotency key, forces the audit insert to fail, and verifies that the D1 transaction leaves the effect `prepared` with no authorization row.
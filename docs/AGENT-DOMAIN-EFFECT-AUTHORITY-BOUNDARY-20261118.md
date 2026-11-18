# SWENETR — Agent-to-Domain Effect Authority Boundary
**Date:** 2026-11-18  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Source-observed architecture review; no runtime test or external effect executed.

## 1. Purpose

Define the boundary between agent orchestration, capability authorization, human/owner approval, external effect execution, evidence verification and domain-owned business writes. An agent control-plane record is not a grant to mutate commerce or finance state. An approved effect proposal is not proof that an external operation ran. A verifier observation is not itself a domain settlement command.

## 2. Source files inspected

| File | Blob SHA | Directly observed responsibility |
|---|---|---|
| `src/lib/api/agent-control-plane.functions.ts` | `257ffc9868eb423ab159251e46211ae8638939a3` | Browser-facing owner/reviewer and agent-control-plane commands |
| `src/lib/agents/prepare-agent-effect.server.ts` | `d1ceb91f81800c1aed091f787a88e1c136214d89` | Persists bounded effect intent against live task/lease/authority; explicitly no adapter/provider/commerce/finance write |
| `src/lib/agents/authorize-capability.server.ts` | `3003f908424a4c4a4466b6e0753222037b142221` | Revalidates workload, capability, grant, tenant/resource/operation and persists policy decision/audit |
| `src/lib/agents/authorize-no-approval-agent-effect.server.ts` | `0a1be1c99fff61bf650e48cf56856b440e644dc5` | Records narrowly scoped no-approval authorization; explicitly does not invoke adapter, queue, provider, commerce writer or financial operation |
| `src/lib/agents/read-authorized-agent-effect.server.ts` | `bf72d50339397cdbe25e6d1a219129f621adf3e3` | Returns an approved immutable payload to the exact live workload/lease; no adapter call or external effect |
| `src/lib/agents/begin-agent-effect-execution.server.ts` | `69c5ecee7ed6664fd957fe877b11cc0034645af4` | One-shot, lease-fenced execution-attempt claim; explicitly does not invoke adapter, queue, browser, payment API or external system |
| `src/lib/agents/reconcile-agent-effect.server.ts` | `3ea60db9479cff82fc479cb9f903947dc4354047` | Injects a trusted read-only verifier adapter, re-authenticates verifier after observation, then commits verification evidence |
| `src/lib/agents/commit-verified-agent-effect.server.ts` | `c846c39bc167c7e003c2931210c7cae174b1dbc7` | Commits an already-observed outcome after verifier/grant/digest checks; does not call provider |
| `src/lib/agents/recover-agent-effect-execution.server.ts` | `815802e13db11fa72ce0fc0ae774c6189288dc28` | Marks abandoned execution as outcome-unknown; never retries or infers provider outcome |
| `src/lib/agents/dispatch-ready-mission-tasks.server.ts` | `60716e6a2672e4934435334f90ac69230e80ce79` | Dispatches dependency-ready tasks through policy-gated dispatcher; does not execute tasks |

## 3. Control-plane write-surface audit

The inspected `agent-control-plane.functions.ts` exports 27 server functions for agent lifecycle, capability/grant management, approvals, reviewer grants, notifications, health, inbox, credential custody and quarantine. A source-text audit of its SQL write targets found only:

- `agent_audit_events`
- `agent_registry`
- `agent_capability_definitions`
- `agent_capability_grants`
- `agent_approval_records`
- `agent_approval_events`
- `agent_reviewer_grants`
- `agent_reviewer_grant_events`
- `agent_review_notifications`

No direct INSERT/UPDATE/DELETE target for orders, products, inventory, referral edges, commission allocations, reserves, rewards, settlements, TAHAWY or Budget Surplus was found in this API file. This is a bounded source-file finding, not a claim that every file in the repository has been exhaustively searched.

## 4. Required authority chain

1. **Mission/task planning:** validated task inputs, tenant/resource/operation identity, dependency graph and bounded task policy.
2. **Workload authentication:** server-verified workload identity; no browser-supplied agent identity.
3. **Capability authorization:** exact capability, tenant, resource, operation, policy version, active grant, risk ceiling and expiry are revalidated.
4. **Effect preparation:** canonical bounded payload, payload/effect digest, live lease and idempotency key; preparation does not execute.
5. **Approval:** required human/owner decision is tied to exact effect digest, policy version, authority class, reviewer grant and expiry.
6. **Execution claim:** one-shot attempt bound to the current fenced lease. This state transition alone does not call an adapter.
7. **Provider operation:** if later implemented, it must be an explicit trusted server-side adapter with a narrowly defined effect contract, idempotency semantics, timeout/unknown-outcome policy and secret isolation. No generic browser or agent-controlled arbitrary URL execution.
8. **Independent verification:** trusted verifier reads the provider state; verifier identity, implementation digest, source system and independence domain are checked.
9. **Evidence commit:** persist immutable evidence and exact attempt outcome; do not retry a possibly applied operation automatically.
10. **Domain-owned commit:** a typed command in the owning domain validates the verified result and applies the business mutation in its own transaction boundary. Agent control-plane approval cannot substitute for this domain authorization.
11. **Reconciliation/audit:** read-only replay and append-only evidence; unknown outcomes remain unknown until independently resolved.

## 5. Current maturity and gaps

- The repository contains a substantial control plane for workload identity, capabilities, grants, approval, one-shot execution attempts, independent verification, credential custody and recovery.
- The inspected control-plane API writes agent-control tables only.
- The effect preparation and execution-claim services explicitly stop before provider invocation.
- The reconciliation path accepts an injected read-only verifier adapter; this is not a mutating provider adapter.
- No domain-specific commerce/finance adapter or explicit agent-to-domain command bridge was found in the inspected `src/lib/agents` path inventory. The search scope does not prove absence elsewhere in the repository.
- Consequently, the current architecture should be treated as **governed effect preparation and evidence infrastructure**, not as an autonomous commerce/finance execution system.
- Agent capabilities must remain disabled for any domain operation lacking a reviewed server-only command, a domain-specific authorization contract, an idempotent transaction boundary, independent evidence and recovery semantics.
- Scheduled mission recovery or secret-quarantine cleanup must not be described as proof of business-effect execution.

## 6. Domain adapter contract required before activation

Every future adapter must declare:

- Owning bounded context and exact command name.
- Allowed capability key, resource type, operation and policy version.
- Authenticated principal and tenant/resource scope.
- Input schema, canonicalization rules, size limits and payload digest.
- Approval class and reviewer/owner authority requirements.
- Provider idempotency key and duplicate-request behavior.
- Atomicity boundary and write-set owned by the domain command.
- Timeout, retry prohibition/allowlist, cancellation and outcome-unknown semantics.
- Read-only verifier identity, independent source system and evidence schema.
- Compensation/reversal command, if applicable; no direct ledger deletion or historical snapshot rewrite.
- Audit event, correlation ID, replay behavior and exact tests.

A generic adapter must not gain broad SQL access or direct write access to multiple bounded contexts.

## 7. Acceptance gates

Before enabling any agent-driven commerce or financial effect:

1. Inventory all effect types and map each to one owning domain command.
2. Prove no agent-facing input can select arbitrary table, SQL, URL, provider credential or command.
3. Test capability denial for wrong tenant, resource, operation, policy version, expired/revoked grant, suspended workload and stale lease.
4. Test approval binding against modified payload/effect digest and reviewer revocation.
5. Test one-shot execution and crash-after-claim as outcome-unknown without automatic retry.
6. Test verifier independence and re-authentication after provider readback.
7. Test domain command idempotency, atomicity, concurrency and compensation.
8. Test append-only evidence and exact replay without duplicate financial/order writes.
9. Keep financial adapters disabled until commission/referral policy conflicts are resolved and financial conservation tests pass.
10. Keep production/Trade activation separately gated by owner approval, legal/accounting review and exact deployment evidence.

## 8. Explicit non-claims

This review did not execute a worker, task, adapter, provider operation, browser automation, payment, order mutation, ledger write, migration, deployment or scheduled job. No Bun/Wrangler/D1 test or CI run was performed. No external adapter was enabled. The review is source-observed documentation only.


## 9. Task-delivery and worker-runtime gap — additional source trace

### Observed execution primitives

- `dispatchAgentTask` persists policy-checked/dispatched task state and a dispatch record; its module explicitly says it never executes work.
- `claimAgentTask` atomically claims a dispatch and issues a lease; its module explicitly says it never executes the task or performs external effects.
- `startAgentTask` persists the claimed → running boundary. It is a state transition, not a task interpreter.
- `completeAgentTask` validates and persists a caller-supplied task result; it does not execute effects or infer external outcome safety.
- `dispatchReadyMissionTasks` finds dependency-ready tasks and calls the policy-gated dispatcher. It persists dispatches and synchronizes mission aggregates; it is not a worker runtime.
- The inspected `src/server.ts` scheduled handler invokes only opt-in mission recovery and secret-quarantine cleanup. It does not invoke ready-task dispatch, claim, task execution or a provider adapter.
- The inspected `src/routes/` inventory contains owner/agent UI routes but no explicit workload task-poll/claim/heartbeat/complete transport route. This is a source-tree observation only; an independently deployed external worker or transport could exist outside this repository.

### Architecture consequence

The repository has durable task lifecycle and dispatch/lease primitives, but the inspected application entrypoint does not establish the complete operational path that delivers a dispatch to a running worker, authenticates that worker over a defined transport, executes a registered task handler, and returns a validated result. Do not label the agent platform autonomous or operationally executing tasks based on persisted dispatch/lease state alone.

### Required runtime contract before activation

1. Identify the actual worker deployment/runtime and its owner; if external, document its repository, version, identity, deployment boundary and operational owner.
2. Define the authenticated transport from dispatch record to workload (polling, queue, webhook or other explicit mechanism); no implicit assumption that D1 rows execute themselves.
3. Bind task type and schema version to a registered, reviewed handler. Reject unknown task types and untrusted handler selection.
4. Define heartbeat/lease renewal, cancellation/quiescence, deadline, crash recovery, backpressure and dead-letter behavior.
5. Ensure worker completion is accepted only from the exact workload, current lease generation/token, task/dispatch and registered output schema.
6. Keep task execution separate from external effects; effects still require the authority chain in Sections 4–8 and a domain-owned command.
7. Test dispatch delivery, duplicate delivery, lost claim response, expired lease, stale worker, cancellation race, worker crash, outcome-unknown and exact result replay.

**Status:** durable lifecycle/dispatch primitives are source-observed; end-to-end worker transport and task-handler runtime are NOT ESTABLISHED by the inspected repository entrypoint/routes. No external worker was contacted or tested.


## 10. Security-test coverage boundary — source-observed

The repository contains agent-focused unit/source-contract tests, including `agent-control-plane-api-contract.test.ts`, `agent-capability-authorization-runtime.test.ts`, workload/verifier credential tests, lease-fencing tests and effect/mission lifecycle tests. Their existence is not evidence that they have passed in this review.

The inspected `scripts/test-http-rpc-security.mjs` derives and exercises built server-function IDs for commerce, referral, TAHAWY and owner-finance functions. A source scan of its `findRpcId(...)` call sites found no agent control-plane functions such as `createAgentDraft`, `issueAgentCapabilityGrant`, `decideOwnerAgentEffectApproval`, `decideHumanAgentEffectApproval` or `revokeAgentWorkloadCredential`.

The inspected `scripts/verify-server-function-transport.mjs` target list likewise covers selected account/commerce/TAHAWY functions, not agent control-plane RPCs.

**Gap:** static source-contract coverage exists, but built Worker HTTP-RPC transport/security coverage for the agent control-plane functions was not found in these two inspected scripts. Add isolated local Worker/D1 tests for unauthenticated, non-owner, wrong reviewer grant, wrong tenant/resource/operation, expired/revoked grant, cross-origin sensitive mutation, cache-control on one-time secret delivery, and replay/concurrency boundaries before enabling operational agent workflows.

This is a test-coverage gap, not a demonstrated vulnerability. Framework-level protections or other tests may exist outside the inspected scripts. No test was executed as part of this source review.

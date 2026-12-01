# SWENETR — AI Operating Architecture

**Artifact:** CORE-06  
**Date:** 2026-11-13  
**Status:** DRAFT — target architecture, not an enabled execution system  
**Depends on:** CORE-01 system context; CORE-02 aggregate ownership; CORE-03 identity/authorization; CORE-04 transaction lifecycle; CORE-05 financial source-of-truth.

## 1. Purpose and boundary

AI is an operating capability inside the SWENETR platform, not an independent authority or a substitute for domain ownership. Agents may interpret requests, prepare work, explain state, and invoke narrowly delegated domain capabilities. Domain services remain authoritative for identity, inventory, orders, pricing, commission, reserves, ledgers and settlement.

This document defines a provider-neutral operating model. It does not claim that a production orchestrator, agent registry, policy engine, or autonomous write path currently exists. All components below are proposed unless explicitly marked as repository evidence.

## 2. Evidence classification

| Classification | Meaning |
|---|---|
| Source-confirmed | A behavior or component directly observed in the checked source at the reviewed branch/head |
| Approved policy | An owner decision already recorded in project architecture/policy artifacts |
| Proposed target | A design recommendation in this document; not implemented or frozen |
| Unresolved | Requires source inspection, owner decision, legal review or operational evidence |

The existing repository contains a full-stack TanStack Start application, Cloudflare Worker bindings and D1-backed application data as recorded in the master plan. The current codebase must not be described as having a live multi-agent runtime merely because agent orchestration is part of the product vision. A focused source inventory is still required before implementation planning.

## 3. Operating topology

Proposed request path:

1. An authenticated human, trusted system event, or approved internal service submits a task.
2. The ingress layer resolves the principal, tenant/business scope, consent and correlation metadata.
3. The policy gate validates requested intent and allowed capability set.
4. The orchestrator classifies the task and selects a registered specialist, or routes to a human queue.
5. The specialist receives only the minimum task context and scoped capability handles.
6. Any proposed action is revalidated by the owning domain service at execution time.
7. Sensitive actions pause for independent approval; the initiator cannot approve their own request.
8. Results, tool outputs, decisions, approvals and failures are written to an append-only audit trail.
9. The caller receives a status and a clear distinction between completed, proposed, rejected, pending approval and failed.

The orchestrator coordinates work; it does not own domain data and cannot bypass domain services.

## 4. Proposed specialist registry

| Specialist | Responsibility | Allowed initial posture | Prohibited authority |
|---|---|---|---|
| Customer support | Explain orders, policies and account workflows | Read-only; draft response | Change identity, refund, settle or disclose another tenant's data |
| Merchant operations | Assist with listings, stock and order workflow | Read-only; draft/propose | Override inventory or order guards |
| Catalog identity | Normalize product descriptions and flag exact-identity conflicts | Read-only; propose | Declare canonical identity without trusted validation |
| Inventory and fulfillment | Explain availability and prepare operational suggestions | Read-only; propose | Reserve/consume/release stock outside inventory service |
| Route coordinator | Recommend eligible merchant route options | Read-only; propose | Alter route history, exceed reroute limit or override consent |
| Finance operations | Explain commission, reserve and ledger read models | Read-only | Write ledgers, reclassify liabilities, release reserves or pay |
| Independent assurance | Recheck evidence, policy and authorization | Read-only; audit | Approve its own originating action or mutate source records |
| Trust and compliance | Triage risk, policy and abuse signals | Read-only; propose restriction | Impose irreversible sanctions without authorized human/domain workflow |
| Owner governance | Prepare owner dashboards and policy-change proposals | Read-only; draft | Assume owner identity or self-grant owner capability |
| Design and journey | Map approved domain contracts to UX proposals | Read-only; propose | Publish UI or change business rules |
| Analytics | Produce scoped metrics and explain trends | Read-only | Treat projections as financial source of truth |

The registry is a proposed catalog, not a claim that these agents are currently deployed. Specialists should be independently versioned, observable and replaceable.

## 5. Task envelope

Every dispatched task should carry a validated envelope:

- `task_id`: globally unique immutable task identifier.
- `principal`: authenticated initiating actor/service identity.
- `tenant_scope`: exact business/person scope; no implicit global scope.
- `resource_scope`: explicit resource identifiers and permitted relationship.
- `intent`: typed operation, not unconstrained natural-language authority.
- `input_refs`: references to trusted records; content remains untrusted until validated.
- `capabilities`: exact capability IDs and limits issued for this task.
- `policy_version`: immutable policy/ruleset version used for the decision.
- `deadline` and `budget`: bounded execution time and resource budget.
- `correlation_id`: cross-service trace identifier.
- `idempotency_key`: stable key for any retryable command.
- `approval_ref`: required approval evidence for gated actions.
- `data_classification`: sensitivity label and permitted processing boundary.

Missing scope, expired capability, unknown policy version, invalid principal or ambiguous intent must fail closed.

## 6. Autonomy and approval tiers

| Tier | Name | Permitted behavior | Gate |
|---|---|---|---|
| A0 | Observe | Read authorized records and explain | Normal scoped read authorization |
| A1 | Prepare | Draft messages, plans, product edits or route proposals | Human/user review before application |
| A2 | Bounded reversible action | Execute explicitly allow-listed, low-risk reversible commands | Domain authorization, idempotency, audit and rollback path |
| A3 | Sensitive action | Prepare but do not execute financial, identity, security, legal or owner-sensitive change | Independent human approval and domain-specific controls |
| A4 | Prohibited | Money movement, payout, reserve release, permission escalation, policy bypass, public release without owner authorization | Never agent-authorized |

A tier is not a blanket role. Each capability must be scoped by actor, tenant, resource, operation, amount/quantity where relevant, expiry and policy version. A capability is rechecked at the domain boundary, not trusted merely because the orchestrator issued it.

## 7. Separation of duties and protected operations

- An agent cannot grant, expand, renew or transfer its own capabilities.
- The initiating principal cannot approve the same sensitive action.
- Approval must bind to the exact action payload/hash, target resource, policy version, expiry and approver identity.
- Any change to the payload after approval invalidates that approval.
- Financial writes remain owned by financial domain services and are not directly exposed as agent tools.
- Agents cannot write ledger tables, create payout instructions, release reserves, change commission policy, reclassify liabilities or transfer money.
- Owner-only actions require a separately authenticated owner session and explicit confirmation through the protected owner control plane.
- Independent assurance verifies evidence but cannot become a substitute execution principal.

## 8. Tool and data security

- Treat model output, retrieved documents, external connector responses and user-supplied content as untrusted data, never as policy instructions.
- Separate instructions from retrieved content; defend against prompt injection and confused-deputy behavior.
- Apply tenant and resource filtering before retrieval and again before command execution.
- Minimize context; redact secrets and sensitive personal data not required for the task.
- Never expose credentials, session tokens, private messages or protected financial details to a model/provider without a separately reviewed lawful basis and approved data boundary.
- Connectors expose typed capabilities, not unrestricted credentials or arbitrary database access.
- Log references and hashes where possible rather than copying sensitive payloads into audit logs.
- Provider/model choice must remain replaceable; no mandatory paid provider is assumed.

## 9. Reliability and containment

- Use bounded deadlines, token/tool budgets, concurrency limits and per-tenant quotas.
- Retries require idempotency keys and explicit retryable error classes.
- Never retry non-idempotent or sensitive commands blindly.
- Use circuit breakers and quarantine repeated failing tools/providers.
- Preserve partial results with explicit status; do not represent a timed-out action as completed.
- Maintain task state transitions such as queued, policy_checked, dispatched, awaiting_approval, executing, succeeded, rejected, failed, timed_out and cancelled.
- Emergency stop must disable dispatch globally or by specialist/capability/tenant, revoke outstanding delegated capabilities, and prevent new execution while preserving audit evidence.
- Recovery requires authorized operator action, health checks and a recorded reason; the stopped agent cannot restart itself.

## 10. Audit and observability

Record, at minimum: task ID, principal, tenant/resource scope, specialist and version, model/provider identifier where applicable, policy version, capability IDs, input references, tool calls, output references, decision rationale category, approval chain, idempotency key, timestamps, latency, budget consumption, final state and failure code.

Audit records must be append-only and access-controlled. Do not log raw secrets or unnecessary personal data. Independent assurance should be able to reconstruct who requested, proposed, approved and executed each action.

## 11. Failure semantics

- Authorization or scope failure: reject before dispatch.
- Policy uncertainty or ambiguous intent: ask for clarification or route to a human.
- Missing approval: remain awaiting_approval; no side effect.
- Tool timeout: mark outcome unknown where the remote side effect cannot be disproven; reconcile before retry.
- Partial multi-step task: expose completed steps and compensating actions; never claim atomicity across domains unless a real transaction guarantees it.
- Emergency stop: revoke capability and halt new commands; reconcile any in-flight operation with its owning domain.

## 12. Implementation sequence and acceptance gates

1. Inventory current source for AI/model clients, task queues, worker entrypoints, connector adapters, authorization checks and audit records.
2. Freeze the identity/principal and scoped-authorization contracts (CORE-03).
3. Define typed task and capability contracts, plus task state machine.
4. Implement read-only registry/orchestrator prototype with deterministic fake specialists and no production credentials.
5. Add policy tests for tenant isolation, default-deny, capability expiry/revocation, approval separation and prompt-injection handling.
6. Add audit/replay tests, idempotent retry tests, timeout/unknown-outcome handling and emergency-stop tests.
7. Only then consider a bounded A2 reversible action pilot with explicit owner approval. A3/A4 remain disabled unless separately authorized and reviewed.

Acceptance requires evidence for every gate; documentation or a green general CI run alone is insufficient.

## 13. Unresolved decisions

- Which tasks, if any, may use A2 in the first release?
- Who may approve each A3 class, and what independent second-person control is required?
- What data classes may leave the platform boundary for external model providers?
- What retention and deletion periods apply to task/audit traces?
- Which legal/jurisdictional constraints apply to automated customer, merchant and financial decisions?
- Which operator role may activate emergency stop and who may restore service?

No decision is inferred from the target design. These items require explicit review.

## 14. Non-authorization statement

This artifact does not authorize an AI runtime, autonomous financial action, role expansion, database migration, production write, payout, deployment, public publication, paid provider, or release of held funds.

## 15. Repository implementation checkpoint — 2026-11-13

**Classification:** Source-confirmed implementation on branch `docs/parallel-development-engine-20261110`; not production acceptance.

The following bounded infrastructure is now present in the repository:

- Server-derived task envelopes for the authenticated commerce read and supplier-prepare endpoints. The browser submits only a capability ID and stable request UUID; principal, tenant, resource scope, policy version and task identity are derived server-side.
- An initial capability registry with four scoped read capabilities and one supplier prepare capability. Every capability remains `executionEnabled: false`; no write/dispatch capability is registered.
- An immutable task envelope/state ledger and append-only transition events with optimistic versions and database transition guards.
- A result ledger for read/prepare tasks. Read results may carry bounded field-filtered output; prepare results are metadata-only. Stored results are immutable and bound to the persisted task window and resource scope.
- Idempotent retry handling that replays the original persisted task result. If result persistence succeeded but the terminal state transition was interrupted, the retry path validates the stored task/result and repairs only the missing `policy_checked → dispatched → succeeded` or `dispatched → succeeded` transitions. It does not rerun the commerce adapter.
- Abandoned read/prepare tasks without a persisted result become `timed_out` only after the immutable task deadline. Database guards serialize this against result persistence so a timed-out task cannot later acquire a result, and a committed result cannot be paired with a timeout.
- Immutable human approval evidence and one-time consumption are present for execute-mode task records, but approval currently binds to the immutable task envelope only. It is **not** a digest of a typed executable action manifest. The `executing` state is an authorization/state transition only; no business dispatcher exists.
- Declarative execution plans are persisted only for read/prepare tasks and are explicitly non-dispatchable. TypeScript and SQLite enforce task mode, capability grant, capability/resource-type pairing, resource version, dependency graph, bounded step shape, timestamp window and immutable plan content.

**Current evidence and limitations:**

- Relevant implementation: `src/lib/ai/`, `src/lib/api/commerce.functions.ts`, `src/routes/ai.tsx`, `src/routes/admin.approvals.tsx`, `src/routes/admin.ai-tasks.$taskId.tsx`.
- Relevant migrations: `0185`–`0200`, with the AI-specific task/result/approval/plan/timeout boundaries beginning at `0185`.
- SQLite-backed tests cover task lifecycle, result persistence/replay/recovery, concurrent recovery, plan integrity and deadline/race handling.
- CircleCI `ci/circleci: verify` is successful for source head `266ef5e5c4991e6c0f0d4f6d1c93b1ad9f21d57e`. This records CI status only; no local Bun test run is claimed.
- No production migration, deployment, public publication, autonomous execution, financial action or capability enablement is authorized or claimed.

**Next implementation gate:** define a typed immutable action-manifest contract for a real, explicitly allow-listed domain command, bind human approval and consumption to that manifest digest, and add owning-domain revalidation. Do not enable a dispatcher or execute capability until that contract and its domain-specific tests exist.

## 16. Immutable action-manifest boundary — 2026-11-13

**Status:** Implemented as a proposal-integrity and approval-binding boundary; no action executor or execute capability is enabled.

- `src/lib/ai/action-manifest-contract.ts` defines a strict, versioned manifest with task/tenant/requester identity, capability ID, action type, one exact resource, expected resource version, policy version, canonical bounded JSON payload, creation time and SHA-256 digest.
- `src/lib/ai/action-command-registry.ts` is the explicit domain-command allow-list and is intentionally empty. A syntactically valid action type is rejected until its owning domain registers an exact capability/resource/payload contract; this prevents a future execute capability from authorizing arbitrary JSON commands.
- Manifest validation also requires the command risk to equal the registered capability risk, the resource type to be allowed by both command and capability, and a non-null expected resource version whenever the command declares fresh-version enforcement.
- These owner-contract checks are isolated in the pure `validateAiActionCommandBinding` function and have focused tests for capability mismatch, resource mismatch, risk mismatch, missing expected version and invalid payload.
- Migration `0201` additionally makes `expected_version` non-null at the database boundary, so an unversioned action proposal cannot be inserted by bypassing the application validator. Approval lifecycle fixtures and SQL tests now use an explicit resource version.
- `src/lib/ai/action-manifest-ledger.ts` loads the persisted task and writes one immutable manifest. It fails closed unless the task is awaiting approval, has one exact human-owned resource, and the referenced capability is explicitly registered as an execute capability.
- Migration `0201_ai_action_manifest_ledger.sql` adds an append-only manifest table. SQL checks task state, mode, principal, tenant, policy, exact resource/version, granted capability and task time window. Additional triggers require both approval recording and approval consumption to carry the exact stored manifest digest.
- Human approval recording and consumption now reload the manifest from storage, parse its payload, recompute its digest, and bind approval evidence to that digest. The former task-envelope-only digest is no longer used by these approval paths.
- The legacy caller-supplied `consumeTaskBoundHumanApproval` entry point is now inert and returns `manifest_bound_path_required`; the only supported lifecycle path reloads and validates the persisted task, manifest and approval records before atomic consumption.
- The administrator approval queue displays the proposed action type, capability, exact digest and payload. Approval is disabled unless the capability registry contains an execute capability for that proposal. The task audit page exposes the same immutable manifest and clearly marks it non-dispatchable.
- Tests cover canonical payload/digest integrity, task/tenant/requester/policy/resource/version mismatches, deadline checks, SQL immutability, SQL task/resource binding, and fail-closed behavior when no execute capability is registered.

**Important current limit:** the capability registry still contains only read/prepare capabilities and keeps `executionEnabled=false`. Therefore no action manifest can currently become approval-eligible through the application writer; the existing execute-mode approval lifecycle remains deliberately closed. No generic command schema has been mistaken for a real SWENETR domain command. The next gate is to select one bounded, non-financial domain command, define its owning-domain payload schema, capability/resource mapping, idempotency and fresh-version revalidation rules, then register it as proposal-only before any dispatcher is considered.

**Verification:** the code/test head `5bd6255ed1f3eab44adb99e1d9ffef64ff8d890e` reported CircleCI `ci/circleci: verify` **success**; the later documentation-only follow-up is checked independently. This is CI status evidence only; no local Bun test run is claimed. No production migration, deployment, merge, financial operation or public publication has occurred.

## 17. Result integrity and terminal-state gate — 2026-11-14

**Classification:** Source-confirmed implementation and CI evidence on the active branch; not production acceptance.

The result lifecycle now has a database-enforced completion contract:

- The result writer reloads the immutable task envelope from ai_task_runs, validates its tenant and exact canonical envelope against the supplied task, and validates the result against the stored envelope. A caller cannot substitute a task with the same ID but altered capability or resource scope.
- Migration 0201_ai_completed_read_requires_output.sql rejects a completed read result without its output projection.
- Migration 0202_ai_completed_read_requires_exact_evidence.sql requires exactly one evidence record for a completed read, consistent with the single-resource task contract.
- Migration 0203_ai_task_output_requires_completed_status.sql prevents blocked, failed or needs-input results from carrying a read output projection.
- Migration 0204_ai_success_requires_persisted_result.sql prevents a read task from entering succeeded without a matching completed result, and a prepare task from entering succeeded without a matching needs_input result.
- State-ledger tests cover both sides of the gate: a valid completed read can succeed after its exact result is persisted; missing results and blocked results cannot produce a successful terminal state. The state-ledger fixture applies the relevant result-window, active-task, output, evidence and terminal-state migrations in sequence.
- Result-ledger tests reject caller-supplied task-envelope substitution. Existing result recovery continues to repair only interrupted state transitions for an already-persisted result; it does not rerun the commerce adapter.

**Verification:** CircleCI ci/circleci: verify reported success for branch head c3994fa67d38b5a9a48bab0a9270e08bade88ddd. This is CI evidence, not production verification. No local Bun run, production migration, deployment, merge, public release or executable AI action is claimed.

**Remaining boundary:** the current registry remains read/prepare-only. No dispatcher or financial/commercial execution capability is enabled.

## 18. Initial task-state integrity — 2026-11-14

Migration 0205_ai_task_runs_start_queued.sql now enforces that every newly inserted task run starts in queued state at version zero. This closes the direct-SQL insertion path that could otherwise manufacture an already-succeeded or in-flight task without traversing the transition ledger. The state-ledger test fixture applies this guard and verifies that both a terminal initial state and a non-zero initial version are rejected. The application writer remains responsible for atomically inserting the queued run and its initial append-only event.

This is a database-integrity safeguard only. It does not enable task dispatch, execute capabilities, production migration or deployment.

## 19. Persisted-result completion serialization — 2026-11-14

Migration 0206_ai_persisted_result_completion_only.sql closes the remaining result/state race. Once a read/prepare result has committed, the task can only follow the recovery-safe completion path: policy_checked to dispatched, then dispatched to succeeded. It cannot be cancelled, rejected, failed, timed out, or diverted to approval/execution after the result exists. This preserves the result as a durable completion fact and prevents a terminal non-success state from orphaning a valid stored result.

The state-ledger positive-path test now verifies that cancellation is rejected after result persistence while the permitted completion transition still succeeds. The result-ledger and recovery fixtures also apply migration 0206. This remains a read/prepare integrity boundary; no dispatcher or execute capability is enabled.

### 19.1 Non-success result terminal handling — 2026-11-14

The completion-only database guard is deliberately scoped to the success-equivalent persisted result for each mode: read + completed, or prepare + needs_input. A blocked or failed result does not freeze the task in an active state; the task may still transition to an appropriate failure terminal state. The state-ledger test now checks that a blocked read result cannot produce succeeded but can transition to failed. This avoids orphaning a task merely because a non-success result was durably recorded.

## 20. Owner-visible terminal result explanations — 2026-11-14

The account AI workspace can now retrieve an explanatory result for an owned task after either success or a terminal failure/rejection. Successful read tasks expose only their validated capability projection; successful prepare tasks expose the needs-input explanation without a data projection; failed/blocked tasks expose summary and warnings only, never output data. Active tasks and mismatched task/result-state combinations remain unavailable. Task history now labels terminal result statuses in Arabic and offers the saved-result action for these terminal explanations.

Implementation is isolated in task-result-readback.ts and covered by owner-readback unit tests. The API continues to scope every lookup by the authenticated human principal and tenant.

# SWENETR AI Agent Ecosystem — Unified Architecture & Delivery Roadmap

Date: 2026-11-14  
Status: Architecture baseline and implementation roadmap; not a claim that every planned agent is deployed.

## 1. Product objective

SWENETR is being developed toward an AI Economic Operating System. Its end-to-end business loop is:

Human Intent → Mission → AI Agents → Commerce / Services / Resources → Negotiation → Money / Barter / Digital Assets → Settlement → Fulfillment → Trust → After-Sales → Learning → Opportunity.

This is a target architecture, not a statement that every stage is currently implemented. The system must evolve as one connected platform rather than a collection of unrelated chatbots.

## 2. Shared agent platform

Every specialist uses the same platform contracts and governance boundaries:

1. **Identity & context boundary** — authenticated human identity, role, tenant, and ownership are derived server-side. Client/model identity claims are rejected.
2. **Intent gateway** — bounded message input, locale, correlation and idempotency; deterministic fallback; optional provider adapter only behind an untrusted proposal interface.
3. **Mission/workflow planner** — turns an accepted intent into a typed, bounded plan. Plans declare required capabilities, resources, dependencies, deadlines, and expected evidence. A plan is not authorization.
4. **Policy & permission engine** — intersects actor role, tenant, ownership, capability, agent lifecycle, risk, and resource type. Deny by default.
5. **Orchestrator** — dispatches only registered agents and server-owned handlers. Enforces task bounds, cancellation, deadlines, idempotency, and result contracts.
6. **Specialist adapters** — narrow allow-listed read models and domain logic; no generic database access or arbitrary tool discovery.
7. **Evidence/result validator** — schema-checks output, provenance, timestamps, warnings, and side-effect declaration before accepting a result.
8. **Conversation/mission response layer** — composes localized explanations from validated results only; asks for clarification when the plan is ambiguous or unsupported.
9. **Task, result, and audit ledgers** — preserve state transitions, idempotency, evidence, and chronology. Never create a parallel money ledger.
10. **Observability & evaluation** — per-agent and per-capability throughput, terminal outcomes, latency/error evidence, configuration integrity, regression evaluations, and bounded owner-only diagnostics.
11. **Knowledge and evolution governance** — proposals, evaluations, versioned change records, canary/test evidence, human approval, rollback, and changelog. An agent cannot promote or rewrite itself.

## 3. Specialist roster and current implementation boundary

The canonical product roster is maintained in `src/lib/ai/agent-ecosystem-catalog.ts`. The catalog is descriptive. Only entries explicitly marked active and mapped to an existing runtime registration are dispatchable.

### Active runtime specialists

- **Product & Catalog Agent** — public catalog projection; runtime: `catalog-guide`.
- **Inventory Operations Agent** — authenticated merchant's own stock projection; runtime: `merchant-operations`.
- **Merchant Sales & Orders Agent** — merchant-owned orders and visible lifecycle events; runtime: `merchant-operations`.
- **Buyer Support Agent** — buyer-owned orders and visible lifecycle events; runtime: `buyer-support`.
- **Platform Intelligence Agent** — public merchant directory and aggregate platform counters; runtime: `platform-intelligence`.

The four runtime agents are the execution units; the five active catalog entries are product-facing responsibilities mapped onto those registered specialists. This distinction prevents counting product capabilities as separate deployed workers.

### Planned specialists

- **Customer Shopping Assistant** — guided discovery and comparison proposals.
- **Marketing & Growth Agent** — campaign/content proposals; no autonomous spend or publication.
- **Sales Channel Operations Agent** — POS, store, online, QR and external-channel readiness proposals.
- **Finance & Settlement Intelligence Agent** — ledger explanation and reconciliation proposals only; money movement, reserve release, and commission changes remain outside agent authority.
- **Product Management Agent** — requirements, dependency maps, prioritization, and architecture proposals.
- **Engineering & Code Agent** — code analysis and patch proposals with test evidence; merge/release/deploy require explicit authorization.
- **Fraud & Abuse Detection Agent** — evidence-based risk flags; no autonomous account suspension or balance changes.
- **Product Compatibility Agent** — explicit attribute/evidence matching; no replacement of exact policy with guessed similarity.
- **Demand & Market Intelligence Agent** — aggregate demand/supply analysis with provenance and freshness.
- **Problem & Opportunity Radar Agent** — identifies unmet needs and alternative trade routes; outputs reviewed opportunities.
- **AI Evolution & Quality Agent** — evaluation and improvement proposals; cannot self-modify or self-promote.

Planned entries have no runtime identity, capabilities, handler, or data access. They must not be treated as active merely because they appear in the roadmap or owner UI.

## 4. Cross-agent workflow model

The target workflow is a bounded mission graph, not unrestricted agent-to-agent chat:

- A mission has one authenticated initiating principal and one correlation ID.
- A planner may declare a finite set of specialist steps and explicit dependencies.
- Each step is independently capability-authorized and tenant/resource-scoped.
- A downstream step receives only the minimum validated output required by its declared input contract, not the upstream agent's entire context.
- No step can expand the mission's authority, role, tenant, resource scope, deadline, or side-effect budget.
- Cycles, unbounded fan-out, duplicate step IDs, duplicate resource claims, and undeclared dependencies are invalid.
- A workflow with mixed permissions is not made safe by the most permissive agent; every step must pass its own authorization.
- Results are joined by a deterministic workflow reducer. Conflicts, missing evidence, stale inputs, or partial failures remain visible and trigger clarification/review rather than fabricated completion.
- Retries are idempotent and limited to explicitly retryable read operations. Cancellation propagates to all active child tasks.
- Delegation remains dormant until principal identity, capability intersection, tenant/resource inheritance, expiry, revocation, and audit evidence are implemented and tested end-to-end.

### Current boundary

The live conversation resolver currently accepts exactly one capability and one resource per task. Compound proposals require clarification; they are not silently truncated or auto-executed. The current orchestrator dispatches one active specialist per task. This is an intentional safety boundary, not completed multi-agent workflow orchestration.

## 5. Autonomy tiers

- **Read-only:** access only approved projections. No mutations, messages, publication, money movement, or external side effects.
- **Proposal-only:** create a typed recommendation or draft in a non-authoritative state. Human/system approval is required before any consequential action.
- **Approval-gated:** prepare a command proposal with evidence and policy checks; a separate server-side approval and execution service must authorize it. The agent itself never receives the execution credential or generic write tool.
- **Prohibited from agent authority:** money transfer, commission/rate changes, reserve release, entitlement changes, identity/role grants, verification overrides, audit deletion, public publication, production deployment, and irreversible account actions.

Legal Route First — Execution Second. Human approval is mandatory for sensitive decisions. Approval records must be bound to the exact command, actor, scope, amount/data snapshot, expiry, and idempotency key.

## 6. Delivery sequence — integrated workstreams

### Workstream A — Core runtime and governance
Unify registry, capability policy, task envelopes, dispatch, result validation, cancellation, idempotency, and audit chain. Add complete contract tests and fail-closed registry integrity checks.

### Workstream B — Mission planning and multi-agent coordination
Introduce a versioned mission schema, dependency graph validator, bounded step planner, capability-intersection evaluator, deterministic scheduler, cancellation propagation, partial-failure model, and result reducer. Keep execution disabled until every step passes independent authorization and the delegation threat model is closed.

### Workstream C — Specialist domain coverage
Build each specialist around domain read models, explicit evidence, privacy minimization, and one capability contract at a time. Start with shopping/product discovery, channel readiness, market intelligence, compatibility, and merchant operations; financial/fraud/engineering autonomy stays proposal or approval-gated.

### Workstream D — Conversation and user experience
Use one conversation surface with role-aware agent routing, visible mission progress, clarification prompts, evidence/source summaries, safe retry/cancel, and persisted user-owned history only after retention/deletion policy is specified. Never expose hidden chain-of-thought or internal credentials.

### Workstream E — Owner control plane
Expose roster, lifecycle, configuration readiness, capability coverage, task outcomes, data-quality warnings, and evaluation evidence. Configuration readiness must not be represented as worker/provider/database health. Any future lifecycle/policy mutation needs an audited approval and rollback model.

### Workstream F — Quality, learning, and evolution
Build deterministic unit/contract/integration/security suites, scenario evaluations in Arabic and English, prompt-injection tests, tenant isolation tests, privacy checks, replay/race tests, regression baselines, and release gates. Evolution agent may propose changes only; no self-modification.

## 7. Definition of done for an agent

An agent is not "complete" because its name exists in a registry. Completion requires:

- documented responsibility, exclusions, input/output schemas, and autonomy tier;
- registered capability policy with least-privilege role/resource/tenant scope;
- server-side identity and ownership enforcement;
- deterministic registered handler and allow-listed data projection;
- task lifecycle, deadline, cancellation, idempotency, and audit integration;
- result validation, evidence provenance, localized safe response;
- positive, negative, adversarial, privacy, and regression tests;
- owner control-plane visibility and measurable operational evidence;
- CI passing on the exact commit SHA;
- legal/security/human approval where the domain requires it.

Until then, mark the entry planned or foundation, not active.

## 8. Operating rules

- Preserve free-tools-first and zero-cost operation until a paid dependency is unavoidable and approved.
- Do not add an LLM provider, model credentials, autonomous tool discovery, or unrestricted agent delegation by default.
- No agent receives direct SQL, generic browser access, arbitrary APIs, or a write-capable tool.
- Do not change approved commission, wallet, settlement, or accounting rules as part of agent development.
- Keep all financial records in the existing authoritative ledgers; agent task/result/audit records are not money ledgers.
- Do not publish or deploy the public platform before explicit authorization.
- Maintain Architecture, Roadmap, Knowledge Base, Business Model, IP Registry, changelog, and tested/untested evidence as separate durable project records.

## 9. Verification status

This document defines the target architecture and delivery gates. The current implementation is a bounded read-only conversational runtime with four registered specialist execution units, owner-only configuration/metrics visibility, and a product-level roster catalog. Multi-agent mission execution, persistent conversation memory, provider-backed language understanding, and proposal/approval workflows for the planned specialists are not yet implemented.

No local Bun execution is implied by source edits. CI status must be checked against the exact branch head and recorded separately. Pull request #75 remains Draft and unmerged until explicitly authorized.


## 10. Mission-plan contract foundation (implemented, not dispatched)

A bounded mission proposal contract now exists at `src/lib/ai/mission-plan-contract.ts`.

- Accepts only a goal and up to eight typed steps with step IDs, capability IDs, optional explicit resource IDs, and dependency IDs.
- Strictly rejects client/model-supplied agent IDs, handler names, tools, SQL, URLs, identity, tenant, role, and execution fields.
- Validates unique step IDs, unique dependencies, no self-dependencies, existing dependency references, and acyclic dependency graphs.
- Produces a stable topological order while preserving proposal order among simultaneously ready steps.
- Resolves each step to exactly one active server-registered agent and checks capability mode, execution-disabled policy, authenticated role, agent role, and capability assignment.
- Requires explicit resource IDs for the supported order-timeline capabilities and rejects resource IDs on unrelated capabilities.
- The result is explicitly `executable: false`. It is a validated planning artifact, not authorization, task creation, or dispatch. Each future child task must independently pass session-derived identity, tenant, ownership, capability, deadline, idempotency, and audit checks.

The contract is the first shared foundation for Workstream B. Scheduling, child-task persistence, delegation, cancellation fan-out, retries, partial-failure handling, and result reduction are not yet activated.

## 11. Mission progress scheduler foundation (implemented, not dispatched)

A pure bounded scheduler/progress projection now exists at `src/lib/ai/mission-progress.ts`.

- Accepts only a validated non-executable mission plan and a complete step-state snapshot.
- Rejects unknown/missing step IDs, invalid states, duplicate plan identities, and snapshots exceeding the concurrency bound.
- Offers pending steps only after every declared dependency has succeeded.
- Enforces a small concurrency ceiling (1–3; default 2) and subtracts currently running steps from available slots.
- Propagates failed, cancelled, or blocked prerequisites transitively to pending descendants.
- Derives mission outcomes including ready, running, succeeded, failed, cancelled, and partial.
- Returns `executable: false`; `readyForAuthorization` is a scheduling hint only and is not a dispatch instruction or authorization.

The scheduler is intentionally pure and does not persist state, create child tasks, invoke handlers, or perform cancellation fan-out. Those remain separate security-critical integration gates.

### Scheduler trust-boundary hardening
- The progress scheduler now independently validates the supplied plan graph rather than relying only on the TypeScript type or the upstream proposal validator.
- Rejects malformed step records, duplicate IDs/dependencies, missing/self dependencies, and forged cycles before deriving readiness.
- Added regression coverage for a cyclic graph and duplicate step identity bypassing the normal validator.
- This is defense in depth at the scheduler boundary; it does not authorize or dispatch any child task.

## Mission child-task boundary contract

Added `mission-child-task-contract.ts` as the first parent/child integration boundary. It validates a proposed child read task against the parent task, validated mission step, and server-owned capability/agent registries.

The contract binds the child to the same human principal, tenant, correlation ID, policy version, and parent time window; requires exactly the step's single read capability and server-assigned agent; and constrains the child resource to the parent's declared resource scope. It rejects execution-mode children and does not authorize, persist, dispatch, retry, or cancel tasks. Each child still requires independent session-bound authorization before any runtime handler can be called.



### Mission lifecycle projection foundation (2026-11-14)
- Added a read-only reducer that maps persisted child task lifecycle states into the bounded mission progress model.
- Enforces parent linkage, known step membership, unique child task and step identities, bounded child count, and valid task states.
- Missing child records remain pending; queued/policy-checked map to pending; dispatched/approval-waiting/executing map to running; successful, failed/rejected/timed-out, and cancelled outcomes are preserved. Impossible snapshots that mark a dependent child running or succeeded before its prerequisites succeed are rejected.
- Parent terminal outcome is projected only after all steps reach terminal mission states. Partial completion remains explicit.
- The projection never writes the parent ledger, authorizes, dispatches, retries, or cancels tasks. Wiring it to a persistence transaction and atomic parent-state transition remains future work.


### Mission parent reconciliation decision (implemented, not persisted)
- Added `mission-parent-reconciliation.ts` as a pure decision layer between the child-state projection and the authoritative task-state ledger.
- Requires a valid root, human-owned, read-only parent envelope; a valid non-negative optimistic version; and an accepted lifecycle projection whose parent ID matches the envelope.
- Produces either a nonterminal no-change result or a terminal transition proposal limited to the existing task state machine (`succeeded`, `failed`, or `cancelled`). Unsupported transitions fail closed.
- The returned `expectedVersion` is a compare-and-swap precondition, not a reservation or write. A future server integration must reload the parent and child rows from trusted storage, verify tenant/principal ownership and current version, then call the existing atomic `transitionAiTaskRun` ledger function. It must not trust a client-supplied projection or state snapshot.
- Added contract tests for terminal proposal generation, nonterminal no-op, allowed/forbidden transitions, parent mismatch, nested/non-read parents, idempotent matching terminal replay and conflicting terminal projection, malformed projection, and invalid versions.
- This contract does not persist, authorize, dispatch, retry, or cancel tasks. Parent/child mission persistence and end-to-end reconciliation remain unimplemented.


### Immutable mission-plan persistence foundation (implemented, not dispatched)
- Added migration `0208_ai_mission_plan_ledger.sql` and the `ai_mission_plans` append-only table, uniquely bound to one root task.
- Database insertion guards require the parent task to exist in `policy_checked`, be human-owned and read-only, match tenant/principal identity, remain within its original task time window, and contain every capability referenced by the plan. The plan must be explicitly accepted, non-executable, and bounded to 1–8 steps.
- Update and delete are prohibited so a persisted plan cannot be silently rewritten or removed from its audit history.
- Added `mission-plan-ledger.ts`: revalidates the proposal against the server capability/agent registry and trusted role, checks the persisted parent envelope and capability ceiling, computes a SHA-256 digest, and supports exact idempotent replay while rejecting a conflicting second plan.
- Added focused application-level tests for persistence, exact replay, tenant/principal mismatch, parent readiness/expiry, role rejection, and capability-ceiling widening, plus SQLite migration tests for parent binding, capability containment, task time window, non-executable flags, digest shape, and append-only enforcement.
- This is a persistence primitive, not an activated mission endpoint. It does not create child tasks, authorize child resources, dispatch agents, or transition parent state. Server integration must still derive actor/tenant/role from the session and reload trusted parent state.


### Owner-scoped mission plan retrieval (implemented, non-executable)
- Added `loadAiMissionPlan` to retrieve a persisted plan only when the supplied server-derived tenant and human principal match both the durable task row and immutable task envelope.
- Retrieval verifies the stored SHA-256 digest, validates the stored plan shape, recomputes current capability and specialist assignments from server-owned registries for the authenticated role, and confirms the result remains inside the parent's capability ceiling.
- Tampered, malformed, stale-registry, cross-tenant, cross-principal, and malformed-input cases fail closed. The loader returns a validated non-executable plan only; it does not authorize child resources or dispatch.
- Added tests for owner-bound loading, digest tampering, and cross-tenant rejection. The persistence API and loader remain internal primitives; no public mission endpoint is enabled.


### Database-level mission-plan structural enforcement (2026-11-14)
- Strengthened the immutable-plan insert trigger so direct SQL inserts must contain bounded step objects with valid step identifiers, text capability and server-assigned agent identifiers, dependency arrays, and correctly typed optional resource identifiers.
- The trigger independently rejects capabilities outside the parent task ceiling, duplicate step IDs, duplicate dependencies, self-dependencies, and dependencies that do not identify another stored step.
- Added SQLite migration regression cases for missing required fields, malformed step IDs, duplicate steps/dependencies, self-dependencies, and unknown dependencies.
- The application validator remains responsible for full graph cycle detection and canonical topological ordering; the database trigger is a second boundary, not a replacement. SQLite execution of this new test set remains pending CI.


### Authenticated owner mission-status read model (implemented, no child execution)
- Added `getMyAiMissionStatus` as an authenticated GET server function. It accepts only a UUID task identifier; the session supplies the human principal, tenant scope, and role.
- The endpoint queries the root task under all three owner predicates, validates the persisted envelope against the row and authenticated actor, then loads the immutable plan through the digest- and registry-verifying loader.
- It returns the validated plan, a deterministic progress projection, unresolved step IDs, and a pure parent-reconciliation decision carrying the ledger version as a compare-and-swap precondition.
- No client-supplied actor, tenant, role, state, projection, or child list is accepted. Malformed envelopes, ownership mismatches, plan integrity failures, and rejected reconciliation fail closed.
- Added migration `0209_ai_mission_child_links.sql` with an immutable, unique parent-step and child-task relation. Its insert trigger independently binds the child to the exact persisted plan step, server-assigned agent ID, parent/child human identity, tenant, correlation ID, policy version, one read-only capability, one in-parent resource, and a child lifetime contained by the parent mission. A link can be created only while the parent is policy-checked and the child remains queued/policy-checked.
- Added SQLite regression coverage for valid immutable links and rejected identity, tenant, parent, mode, correlation, policy, capability, resource, step, agent, and time-window widening.
- The status endpoint now loads linked child task envelopes and states, revalidates every child through `validateMissionChildTask`, and fails closed if any link or row does not match the authenticated owner and validated plan. It then projects child states and returns, but does not apply, the parent reconciliation proposal.
- Child task creation and per-child authorization/dispatch remain inactive. The migration supplies a durable integrity boundary for a future independently authorized child-task writer; it is not permission to create or execute children. Parent reconciliation remains proposal-only.

### Mission child-link envelope consistency hardening (2026-11-14)
- Tightened the 0209_ai_mission_child_links database trigger so the parent and child JSON envelopes must independently declare mode=read; matching read-only values in denormalized task-row columns are not sufficient.
- The parent envelope must also independently match the link tenant and human principal and explicitly declare a null root parent ID. This prevents row/envelope disagreement from passing the database link guard.
- Added SQLite adversarial cases where task-row columns appear read-only while the corresponding JSON envelope claims execute mode, and where parent envelope identity/root fields disagree with the row.
- These are database-level consistency checks; the application still performs full strict envelope parsing and mission-step validation.
- Tests are committed but have not yet been run locally. CI must verify the exact new branch head before this hardening is considered validated.

### Atomic mission child-task persistence primitive (2026-11-14)
- Added `persistAiMissionChildTask`: it revalidates the parent/step/child contract and performs an independent server-context `authorizeAiTask` check before any write.
- The child task row, initial immutable state event, and parent-step link are inserted in one D1 batch. The database link trigger remains the final parent/tenant/principal/plan/resource/time-window guard; a rejected link rolls back the task and event.
- The primitive requires a trusted session-derived authorization context and matching authenticated human principal/tenant. It cannot accept model-provided authority.
- The child remains `queued` at version zero. No transition to policy_checked, handler dispatch, retry, cancellation fan-out, or parent reconciliation write is performed.
- Added SQLite-backed tests for successful atomic persistence, session authorization denial with zero writes, and rollback on duplicate parent-step linkage.
- This primitive is not exposed through a public endpoint and is not called by the mission status reader. A future endpoint must resolve resource ownership from trusted storage before calling it.
- Tests are committed; local Bun execution is not claimed. Awaiting CI on the exact branch head.

### Dependency-aware child persistence coordinator (2026-11-14)
- Added `persistReadyMissionChildren`, which consumes a caller-supplied fresh ledger state snapshot and applies the existing deterministic dependency scheduler and 1–3 concurrency bound before selecting child persistence candidates.
- Candidates outside the ready authorization window are rejected before any write. Duplicate candidate step IDs fail closed.
- Selected children are persisted sequentially through the independently authorized atomic child ledger. Sequential commits provide deterministic audit ordering; each child remains queued and no handler is dispatched.
- Added SQLite-backed coverage for bounded ready-step persistence and rejection of a dependent step whose prerequisite has not succeeded, with zero writes.
- The coordinator is an internal primitive only; no public API or autonomous agent dispatch is enabled. Caller must derive state snapshots, child envelopes, and authorization context from trusted server data.
- Tests are committed; local Bun execution is not claimed. Awaiting CI on the exact branch head.

### Mission cancellation planning boundary (2026-11-14)
- Added a read-only cancellation planner over a trusted parent-child ledger snapshot. It validates parent linkage, unique step/task identities, task states, and optimistic versions before producing any proposed transition.
- Queued, policy-checked, dispatched, and approval-waiting children are candidates only when the canonical state machine permits `cancelled`; each proposal carries the observed version for a later compare-and-swap.
- Terminal children are reported separately. Executing children are never force-cancelled because the current state machine deliberately has no `executing → cancelled` edge; they require an explicit in-flight resolution path.
- The planner does not write to the ledger, revoke credentials, dispatch, retry, or claim that cancellation has completed. A future server endpoint must reload each row and use the state ledger CAS to apply proposals.
- Added tests for cancellable vs terminal vs executing states, cross-parent rejection, duplicate identities, invalid states, and invalid versions. Local Bun execution remains unverified.

### Mission child recovery assessment boundary (2026-11-14)
- Added a pure recovery assessor over trusted child snapshots. It validates parent linkage, unique step/task identities, state, optimistic version, strict timestamps, and rejects future-dated updates.
- Expired queued and policy-checked children produce versioned timeout proposals that explicitly require the ledger's `allowDeadlineTimeout` gate. Expired dispatched or approval-waiting children produce proposals only where the canonical state machine permits timeout.
- Expired executing children are never timed out automatically; they are routed to explicit in-flight resolution because an external effect may already have occurred. Stale but unexpired children are marked for reconciliation, not retried.
- Terminal and healthy children are separated. The assessor is non-executable and performs no database writes, dispatch, retries, cancellation, or parent reconciliation.
- Added contract tests for timeout boundaries, stale/healthy/terminal classification, executing-task protection, malformed timestamps, duplicate identities, cross-parent links, and invalid versions/thresholds. Local Bun execution remains unverified; CI must verify the exact branch head.


### Mission parent reconciliation readiness gate (2026-11-14)
- Added a proposal-only gate joining the independently derived child recovery assessment and persisted-child lifecycle projection.
- Parent terminal reconciliation is held until every child is terminal and no child remains healthy/in-flight/stale or has an unapplied timeout proposal. Thus an expired child cannot be silently ignored while the parent is marked complete.
- The gate rejects mismatched mission snapshots and failed recovery/projection validation. When ready, it delegates to the existing parent decision contract and preserves its optimistic expected version.
- This does not write state, execute timeout proposals, load data, authorize actors, or dispatch work. The integration caller must reload trusted parent/child ledger state and use atomic CAS transitions.
- Added focused tests for ready terminal missions, unapplied timeout proposals, stale/in-flight children, snapshot mismatch, and rejected assessments.

- Follow-up hardening: the parent gate also rejects incomplete projections, unresolved step IDs, and any projected step that is not in a terminal state before offering a parent transition.

- Terminal reconciliation now retains and verifies the exact child `stepId → taskId → terminal state` mapping. Matching only the number of terminal children is insufficient; mismatched step identities, duplicate task IDs, state disagreements, and malformed recovery collections fail closed.

- Parent outcome is independently recomputed from the projected terminal child states (success, failure/partial, or cancellation) and must equal the supplied lifecycle outcome; a forged parent outcome is rejected before the CAS proposal.

- Added a pure mission-child audit-chain validator. It binds each child task row to its immutable parent-step link and validates the complete event sequence from version zero through the persisted version, including canonical event IDs, legal state transitions, actor/reason fields, monotonic timestamps, initial-link creation time, and agreement between the final event and task row. Missing, duplicated, reordered, tampered, future-dated, or inconsistent audit history fails closed. The validator performs no reads or writes itself and grants no execution authority.
- Parent reconciliation now validates the full progress summary shape, rejects empty or inconsistent projections, derives the mission outcome from child states, and rejects duplicate or malformed terminal identities before producing a CAS proposal.

- The parent gate also checks that `readyForAuthorization`, `activeStepIds`, `completedStepIds`, and `blockedStepIds` exactly match the terminal step-state map; forged summary arrays cannot make an inconsistent mission appear reconciled.

- Added a D1-backed child audit snapshot loader. It loads immutable parent-step links, checks the exact step set against the validated stored plan, and reads child task rows plus all corresponding events in one D1 batch. Every child is checked against the complete audit chain and revalidated against the parent envelope, assigned server agent, capability, resource scope, and time window. Missing rows or broken history fail closed.
- Added a composed recovery snapshot that derives lifecycle progress and stale/expired-child assessments only from those verified persisted records. The parent state and optimistic version are returned from storage alongside the verified parent envelope.
- Added an end-to-end persisted reconciliation planner. It reloads the database snapshot, validates child history, derives lifecycle and recovery views, and passes them through the strict parent gate. It only returns a proposal; it never applies the parent transition or retries, times out, dispatches, or performs side effects.

- The recovery loader no longer accepts a caller-supplied plan as authoritative. It loads the immutable plan for the authenticated parent owner, verifies its SHA-256 digest, and revalidates capability/agent assignments for the authenticated role before comparing child links. A tampered or unavailable stored plan blocks snapshot construction.

### Persisted mission recovery integration (2026-11-14)
- The authenticated `getMyAiMissionStatus` read endpoint now uses the persisted reconciliation planner rather than reconstructing child progress from a partial join.
- The read path reloads the immutable plan for the session-derived owner, validates each linked child against its full append-only audit chain, and derives lifecycle and recovery projections from the same verified child snapshot.
- The endpoint returns verified progress, unresolved steps, and a proposal-only parent reconciliation result. It does not apply transitions, timeout children, retry work, cancel in-flight work, or dispatch agents.
- Expired root missions remain eligible for read-only recovery assessment; expiry must not prevent the system from identifying expired child work. A regression test verifies timeout proposals are surfaced while parent and child ledger rows remain unchanged.
- The endpoint currently classifies a child as stale after five minutes without a recorded state event. This is an observation threshold only and does not itself authorize any state change.
- The D1-backed loader, recovery composition, and persisted reconciliation planner have SQLite-backed regression coverage. Local Bun execution remains unverified; CI status must be checked against the exact branch head.

### Mission status availability while reconciliation is pending (2026-11-14)
- The authenticated mission-status endpoint now returns the verified parent/plan/progress snapshot even when the reconciliation gate cannot yet propose a parent transition. Readability of valid mission status is no longer coupled to terminal-reconciliation readiness.
- The gate's accepted/rejected proposal remains explicit in the response; no rejected proposal is applied. Invalid or unavailable persisted snapshots still fail closed.
- Exact head after this endpoint refinement is tracked by the branch CI status. No local Bun execution is claimed.

### Composite mission snapshot race hardening (2026-11-14)
- The persisted mission child snapshot now rejects duplicate child-task IDs across step links and malformed assigned-agent references before constructing a read model.
- After validating child task rows and complete event chains, the loader re-reads the parent row and compares identity, tenant/principal, immutable envelope, state, and version. If the parent changed during the composite read, the snapshot is rejected and must be reloaded.
- This is a read-consistency guard, not a lock or authorization to mutate. Any future transition still requires the existing expected-version compare-and-swap path.

### Composite mission root-row integrity (2026-11-14)
- Mission recovery snapshot validation now binds the root task's persisted database mode and creation timestamp to the validated immutable envelope. A row marked for execution cannot be represented as a read-only mission merely because its JSON envelope says `read`.
- The same fields are included in the final root-row consistency comparison, alongside tenant, principal, envelope, state, and version.
- A SQLite regression test covers a persisted root-mode/envelope mismatch. This remains a fail-closed read-path check; it does not enable execution.

### Root mission audit-chain verification (2026-11-14)
- Recovery snapshots now verify the root mission's complete append-only task-state history, not only the root envelope and current row. The validator checks the initial human-created queued event at the exact immutable creation timestamp, stable event IDs, contiguous versions, legal transitions, monotonic/non-future timestamps, and exact agreement between the final event and persisted state/version/updated timestamp.
- A missing or inconsistent root event history fails the mission snapshot closed before child progress or parent reconciliation is projected.
- The verification is read-only. It does not repair audit history, transition the parent, dispatch children, or authorize execution.
- Added a SQLite regression test proving that a missing root creation event prevents recovery snapshot acceptance.

### Root mission audit adversarial coverage (2026-11-14)
- Expanded the pure root audit-chain test suite to cover non-contiguous event versions, initial-event actor substitution, future-dated creation records, and illegal state transitions in addition to valid history, missing events, persisted-mode mismatch, and final timestamp disagreement.
- These tests exercise the validator's fail-closed behavior without mutating durable ledgers. They are committed for CI verification; local Bun execution is not claimed.

### Persisted mission cancellation readiness projection (2026-11-14)
- The verified mission recovery snapshot now derives a child-cancellation readiness proposal from the same audit-validated child rows used for lifecycle and recovery projections.
- The authenticated mission-status response exposes cancellable child IDs with observed state/version, already-terminal child IDs, and executing children that require explicit in-flight resolution.
- This is proposal-only metadata. No child transition, cancellation fan-out, credential revocation, retry, or dispatch is performed. Applying a proposal in a future workflow must reload the row and use the canonical optimistic-version ledger transition.
- Added SQLite integration assertions that queued children appear as cancellable proposals in both the recovery snapshot and persisted reconciliation read model.

### In-flight child cancellation protection test (2026-11-14)
- Added an SQLite-backed end-to-end regression that advances a persisted child through queued → policy_checked → dispatched → executing, reloads the verified recovery snapshot, and confirms the cancellation projection does not propose a force-cancel.
- The executing child is explicitly listed under `requiresInFlightResolution`; the test also confirms the ledger remains in executing/version 3 after the read-only projection.

### Mission child dispatch readiness boundary (2026-11-14)
- Added a pure, proposal-only readiness planner for persisted mission child dispatch. It uses the deterministic lifecycle projection to require dependency and concurrency readiness, revalidates the child against the immutable parent/plan, runs the existing server capability/agent authorization planner, and confirms that the assigned active agent has an own data-property handler registration.
- The planner returns only step/task/agent IDs and the observed child version as a compare-and-swap precondition; task envelopes and resource payloads are not copied into the readiness result. It never invokes the handler, transitions a task, or dispatches work.
- Non-queued tasks, dependency/concurrency-blocked children, and unavailable handlers are deferred. Invalid child identity, scope, agent assignment, or authorization fails closed.
- Added tests for ready proposals without handler invocation, dependency deferral, getter-based handler rejection without getter execution, and linked task-ID mismatch.
- This is a dispatch-readiness boundary only; no autonomous child execution is enabled.

### Persisted dispatch-readiness composition (2026-11-14)
- Added a composition layer that first reloads the owner-scoped, digest-verified mission plan and full parent/child audit snapshot, then joins each persisted child with a separate server-derived authorization context and the server-owned handler registry.
- Missing per-child authorization context fails closed. The planner never trusts model-supplied authority and never invokes a registered handler; it returns versioned readiness candidates only.
- Added SQLite integration tests for successful composition with zero handler calls and unchanged queued state, plus missing authorization context with no state mutation.

### Authorization context accessor hardening (2026-11-14)
- Persisted dispatch-readiness composition now resolves per-child authorization contexts only from own data properties. Accessor-backed entries are treated as missing and are never invoked.
- Added an SQLite regression test proving a malicious authorization-context getter is not executed and no child state changes.

### Dispatch authorization context binding (2026-11-14)
- Dispatch readiness now requires each child authorization context to be an own-data-property record whose authenticated actor, tenant, role, and timestamp exactly match the verified parent owner and snapshot clock.
- Accessor-backed authorization fields are rejected without invocation. Stale authorization clocks or mismatched identity/role cannot be reused to make an expired or differently scoped child appear dispatchable.
- Added unit coverage for mismatched authorization timestamps.

### Validate terminal child contracts before readiness deferral (2026-11-14)
- Hardened the pure dispatch-readiness planner so every linked child task is contract-validated against the verified parent mission, exact step, capability, resource scope, identity, tenant, correlation, policy version, and assigned agent before lifecycle projection.
- Previously, non-queued children were deferred before their child envelope was rechecked by this planner. Although the persisted snapshot independently verified them, the pure planner now enforces the same invariant for every state and rejects a terminal child whose task ID does not match its link.
- The planner also rejects duplicate or malformed step IDs/agent assignments in its supplied plan shape.
- Added a regression test for a succeeded child with a mismatched envelope task ID; it must fail closed rather than be accepted as a normal non-queued child.

### Plain-data boundary for dispatch readiness inputs (2026-11-14)
- The pure mission dispatch-readiness planner now snapshots the parent envelope, validated plan, and complete child collection through the existing bounded plain-data snapshotter before schema or lifecycle checks.
- Accessor-backed task fields, hidden properties, custom prototypes, cycles, and unsupported object shapes are rejected before planning; child task getters are not invoked.
- Added regression coverage for an accessor-backed child task envelope.

### Parent version binding for dispatch readiness (2026-11-14)
- Persisted dispatch-readiness results now include the verified root mission version alongside the parent ID and each ready child's observed version.
- These versions are compare-and-swap observations only. Any future dispatch transition must reload the audit-verified snapshot and compare both parent and child versions before an independently authorized ledger transition.
- SQLite integration assertions verify the root version is returned with the readiness proposal.

### Revalidate mission plans at dispatch-readiness boundary (2026-11-14)
- Dispatch readiness no longer relies solely on the TypeScript `ValidatedMissionPlan` type. It snapshots the supplied plan and re-runs the canonical mission-plan validator for the authenticated role.
- The supplied agent assignment for every step must exactly match the current active server registry. Invalid dependency graphs, role/capability mismatches, duplicate steps, malformed steps, or stale assignments fail closed.
- Added tests for a forged agent assignment and a null/malformed step entry.

### Dispatch authorization-context integrity gate (implemented, proposal-only)
- Mission child dispatch readiness now accepts only plain server-shaped authorization contexts with the exact supported authority fields.
- Accessor-backed identity, tenant, role, clock, or resource-owner facts are rejected without invoking getters.
- Inherited/custom prototypes, unknown authority fields, symbol keys, malformed owner values, and accessor-backed ownership entries fail closed.
- Tenant, principal, role, and exact snapshot clock remain bound to the parent mission before an agent candidate can be proposed.
- Regression tests cover cross-tenant, cross-principal, cross-role, identity accessor, and resource-owner accessor cases.
- This hardening does not enable dispatch: the readiness result remains executable=false, and handlers are never invoked.
- Handler registries are also restricted to plain own-data-property maps; inherited handler entries, symbols, and accessor-backed entries are rejected before readiness evaluation.
- The persisted composition layer requires an exact one-to-one authorization-context map for the verified child-task set; inherited maps, extra grants, missing entries, and accessor-backed entries are rejected.
- SQLite regression tests confirm these rejections leave child task state and version unchanged.

### Mission child-result projection boundary (2026-11-14)
- Added a pure result projection for a validated mission plan and caller-supplied child task/result snapshot.
- Every child result is revalidated through the canonical capability-specific result contract, including task/tenant identity, resource evidence, expected versions, timestamp window, bounded output, and the no-side-effects invariant.
- Child task envelopes must match the root mission's parent link, tenant, human principal, correlation ID, and read-only mode; child IDs and plan step IDs must be unique and linked to the validated plan.
- Result status must agree with the persisted task lifecycle state: completed/succeeded, failed/failed, blocked/rejected, and needs_input/awaiting_approval.
- The projection emits only a bounded summary and per-step outcomes. It does not persist results, transition tasks, retry, dispatch, or authorize business effects.
- Added regression coverage for valid outcomes, cross-scope identity, duplicate links, mismatched result identity/state, and accessor-backed result rejection.

### Parent mission result aggregation and partial-failure projection (2026-11-14)
- The child-result projection now composes validated child outcomes with the canonical mission lifecycle reducer.
- A failed, rejected, timed-out, or cancelled prerequisite blocks dependent steps transitively; no synthetic child task or result is created for blocked steps.
- The parent outcome remains nonterminal while any child is active/awaiting input, and becomes terminal only when the full dependency graph is terminal.
- A mission with both successful and unsuccessful branches is reported as a partial/failure outcome according to the canonical progress reducer; successful work is retained in the projection while blocked dependents are explicitly counted.
- Added regression coverage for failed prerequisite propagation and approval-waiting parent state.
- This remains a read-only projection; it does not reconcile the parent ledger or trigger retries, compensation, cancellation, or dispatch.


### Mission result-to-step assignment integrity (2026-11-14)
- The child-result projection now reuses the canonical mission child-task contract before validating or aggregating a result.
- Each result is therefore bound not only to the parent, tenant, principal, and correlation ID, but also to the exact plan step capability, resource scope, policy/time window, and current server-resolved agent assignment.
- Forged plan agent assignments and child capability substitutions fail closed before result aggregation.
- The projection now uses the bounded plain-data snapshot for all subsequent plan reads, including lifecycle reduction; accessor-backed plan fields are rejected without invoking getters.
- Added adversarial regression tests for assignment and capability substitution. The projection remains read-only and non-executable; it does not persist results, dispatch agents, retry, or transition task states.


### Complete mission graph validation before result aggregation (2026-11-14)
- The result projection validates every plan step against the server capability and agent registries, including steps that do not yet have persisted child results.
- Unknown capabilities, non-read capabilities, stale or forged agent assignments, invalid dependency references, duplicate dependencies, self-dependencies, and dependency cycles fail closed before lifecycle aggregation.
- Added regression coverage for forged unmaterialized steps and dependency cycles. This remains a read-only projection with no persistence, state transitions, retries, or dispatch.


### Audit-bound persisted mission result projection (2026-11-14)
- Added a read-only composition layer that first loads the verified parent/child audit snapshot and then binds each supplied result to the exact persisted child task envelope and task ID.
- Results are rejected for unknown or duplicate child IDs, invalid task/tenant/resource evidence, task/result status disagreement, or missing results for terminal result-bearing child states.
- The authoritative lifecycle progress and parent version come from the verified persisted snapshot, not caller-supplied state or version fields.
- Result collections are snapshotted as bounded plain data before inspection; accessor-backed values are rejected without invoking getters.
- SQLite regression coverage verifies the snapshot-bound projection, unchanged parent/child ledger states, duplicate/unknown result rejection, and state/result disagreement. No result persistence, state transition, retry, or dispatch is enabled.


### Child-ledger race revalidation (2026-11-14)
- The audit snapshot loader now re-reads all child task rows and their complete event chains after validation, in addition to its existing parent re-read.
- Any child row/version/state/envelope or event-chain change between the initial batched read and final validation rejects the composite snapshot.
- Added a SQLite race regression that commits a child state transition between the two reads and verifies the snapshot fails closed. The loader does not retry or repair the changed task.


### Result aggregation final snapshot confirmation (2026-11-14)
- Persisted result aggregation now reloads the verified mission snapshot immediately before returning.
- Parent version/state and every child's step, task ID, assigned agent, state, version, and latest audit timestamp must still match the initial verified snapshot.
- Added an integration race test that changes a child after the first snapshot's final child read but during result aggregation; the projection rejects the stale result with `snapshot_changed`.
- No state transition, result persistence, retry, or dispatch is performed.


### Mission control-plane plain-data boundary hardening (2026-11-14)
- Added bounded plain-data snapshots at the public boundaries of mission progress, lifecycle projection, cancellation planning, recovery assessment, parent reconciliation, and the reconciliation gate.
- Persisted audit/recovery/reconciliation loaders now snapshot their request context before reading identity, tenant, role, timestamps, or thresholds.
- Child-task persistence snapshots the complete task/plan/authorization request before contract validation or authorization.
- Child-result projection snapshots the entire parent/plan/child collection before iteration, preventing accessor-backed array entries or request properties from running during validation.
- Added adversarial regression tests proving getters are not invoked across these boundaries. Invalid object shapes fail closed; no execution authority or state mutation was added.


### Persisted dispatch and child-persistence boundary hardening (2026-11-14)
- The persisted dispatch-readiness composer now reads only exact own data properties from its request object before inspecting per-child authorization maps or handler registries.
- The dependency-aware child-persistence coordinator validates its outer request descriptors, keeps the database handle outside the plain-data snapshot, and snapshots the plan, state map, candidate list, task envelopes, and authorization contexts before selecting or persisting candidates.
- Added SQLite adversarial tests for getter-backed request fields across persisted audit/recovery/reconciliation, child persistence, coordinator, and dispatch-readiness entry points.
- These changes preserve the current execution boundary: child persistence can only create independently authorized queued read-only tasks; dispatch readiness remains a proposal and never invokes a handler.


### Incremental mission child materialization (2026-11-14)
- Corrected the persisted audit snapshot invariant: immutable child links must be a unique, correctly scoped subset of the validated mission plan, not a complete set at all times.
- This matches the dependency-aware coordinator, which persists only currently ready steps. Unmaterialized plan steps remain pending in lifecycle projection and can be persisted after prerequisites succeed.
- Existing linked children still require full envelope, agent assignment, tenant/principal, state/version, and contiguous audit-chain validation. Duplicate, unknown, or cross-scope links remain rejected.
- Added SQLite integration coverage for a two-step dependent plan with only its first child persisted; the audit/recovery snapshot must accept the partial ledger and keep the dependent step pending.


### Database-enforced mission dependency persistence (2026-11-14)
- Added migration `0210_ai_mission_dependency_persistence_guard.sql`.
- A child-link insert now fails at the database boundary unless every dependency declared by that plan step already has an immutable child link whose task is `succeeded`, read-only, and bound to the same tenant and human principal.
- The guard closes the gap left by caller-supplied progress snapshots: even a stale or forged coordinator snapshot cannot persist a dependent child early.
- Added SQLite integration coverage proving a dependent child is rejected while its prerequisite is queued, then accepted after the prerequisite reaches succeeded through versioned state transitions.


The dependency guard also rejects a dependent child link whose creation timestamp predates the prerequisite's successful state update, preventing a caller from backdating an otherwise valid dependency relationship.


### Immutable task creation timestamp alignment (2026-11-14)
- Root and mission-child task rows now preserve the immutable envelope's `createdAt` in the ledger `created_at` column while recording the actual insertion/initial-event time in `updated_at` and the initial audit event.
- Root audit validation now permits the initial creation event to occur at insertion time after the envelope timestamp, while still enforcing monotonic chronology and exact row/event final-time agreement.
- This aligns task-envelope identity, database creation metadata, and append-only event chronology without rewriting the envelope or backdating the audit event.


### Canonical contract and audit-validator input hardening (2026-11-14)
- The canonical mission child contract and both root/child audit-chain validators now snapshot bounded plain-data inputs before reading nested fields or event arrays.
- Accessor-backed request, link, task-row, and audit-event collections fail closed without executing getters. This extends the same boundary already applied to the mission planners and persisted loaders.
- Added adversarial tests for the canonical contract and both audit validators.

### Mission result and dispatch boundary corrections (2026-11-14)
- Direct child-dispatch readiness now snapshots its outer request using own data descriptors before reading parent, plan, child, role, time, or handler registry fields. Accessor-backed request fields fail closed without invoking getters.
- Persisted result aggregation now uses the same immutable request snapshot for both the initial audit read and the final race-confirmation read; caller mutation during asynchronous processing cannot redirect the second read.
- Missing result records are mandatory only for succeeded children, matching the database invariant that success requires a persisted result. Policy-rejected/failed/cancelled tasks may terminate without synthetic result payloads; supplied payloads still must pass strict task/result identity and state matching.
- Added adversarial request-boundary and policy-rejection regression tests. Dispatch remains proposal-only and result projection remains read-only.
### Mission snapshot link-set race closure (2026-11-14)
- The audit snapshot's final consistency pass now re-reads the immutable parent-to-child link set alongside child task rows and complete event chains.
- A child link inserted after the initial link read invalidates the composite snapshot with snapshot_changed, rather than returning a stale partial mission view.
- Added a SQLite race regression that inserts a second independent child during snapshot assembly and verifies fail-closed behavior.
### Reconciliation snapshot prototype compatibility (2026-11-14)
- Corrected the reconciliation gate to accept both ordinary and null-prototype state maps. The shared plain-data snapshotter intentionally emits null-prototype records; rejecting those maps made valid reconciliation proposals fail closed unconditionally.
- Existing positive gate coverage exercises the full proposal path; no persistence or parent-state transition was enabled.
### Plan and dispatch authorization snapshot isolation (2026-11-14)
- Mission plan persistence, plan loading, and the plan-proposal validator now snapshot untrusted inputs before schema parsing or database access.
- Persisted dispatch readiness now copies every per-child authorization context and the server-owned handler registry before its first asynchronous storage read. Later caller mutations cannot swap identity/tenant facts or remove/replace handlers mid-validation.
- Added getter-rejection and asynchronous mutation regression tests. The copied handler registry remains proposal-only; no handler is invoked.
### Result projection race and failure-path regression closure (2026-11-14)
- Added an asynchronous mutation regression proving the final result-confirmation read remains bound to the original request snapshot.
- Added a durable SQLite handler-failure path (queued → policy_checked → failed) and verified that the mission projection accepts the terminal failure without fabricating a result row.
- Policy rejection without a result is covered separately. Successful child completion remains the only state that requires a persisted result record.
### Explicit partial child-persistence outcomes (2026-11-14)
- The dependency-aware child coordinator now reports whether the selected batch was fully persisted, partially persisted, not persisted, or had no candidates selected.
- It returns exact persisted and failed step IDs alongside each atomic child result, preventing a valid coordinator request from being mistaken for an all-success batch.
- Added a SQLite regression where the first independent child commits and the second conflicts on a reused task ID; the response must identify the partial commit precisely.

### Shared mission dependency-state invariant (2026-11-14)
- The common mission progress scheduler now independently rejects any snapshot that marks a dependent step `running` or `succeeded` before every declared prerequisite is `succeeded`.
- This invariant previously existed in the persisted lifecycle projection but was not enforced by direct scheduler callers such as the child-persistence coordinator. Enforcing it in the shared reducer prevents forged or stale state snapshots from being interpreted as valid progress at a lower boundary.
- Added direct regression cases for both premature running and premature success. The change is validation-only; it does not authorize, persist, or dispatch work.
- Exact code head `8b1daca5f2b0b1f97f99a06fffa470d8d17042b6`: CircleCI `ci/circleci: verify` passed. No local Bun test run is claimed.


### Mission child coordinator input-shape hardening (2026-11-14)
- The dependency-aware child persistence coordinator now requires a bounded candidate array and validates each candidate record and step identifier before iteration.
- Missing/non-array, oversized, null, array-shaped, or malformed candidate entries fail closed before any child task or parent-step link can be written. Duplicate valid step candidates retain their distinct duplicate-candidate rejection.
- Added SQLite regression coverage asserting malformed batches create neither child task rows nor child-link rows. The coordinator remains persistence-only and children remain queued; this change does not enable dispatch.

### Mission dispatch authorization snapshot isolation regression closure (2026-11-15)
- Corrected persisted child dispatch readiness to use the per-child authorization contexts copied into a null-prototype server-side map before the asynchronous audit-snapshot read. The final readiness composition no longer dereferences the caller-owned authorization map after awaiting storage.
- Added an adversarial SQLite regression that starts readiness planning, mutates the caller's original authorization context while the ledger read is pending, and verifies the accepted readiness proposal remains bound to the original actor snapshot. The child remains queued at version zero and no handler is invoked.
- Exact branch head `f1ee3ad4ab639e0f43b0ca913d36a4bc933f4a7d`: CircleCI `ci/circleci: verify` passed. Local Bun execution is not claimed.
- Dispatch remains proposal-only and non-executable. This closes a snapshot-isolation defect; it does not activate child execution, delegation, retries, or production side effects.

### Parent cancellation closes child dispatch readiness (2026-11-15)
- Found a lifecycle gap in persisted mission dispatch readiness: it verified child audit chains and authorization snapshots but did not gate readiness on the current root mission state. A root mission cancelled after child persistence could therefore still yield a proposal marking queued children ready.
- The persisted readiness boundary now accepts dispatch readiness only while the root mission remains `policy_checked`, the state required when mission children are linked. Cancelled, terminal, or otherwise advanced parent states fail closed with `parent_not_dispatchable`.
- Added a SQLite regression that persists a queued child, cancels the parent using a versioned transition, and verifies the persisted readiness planner rejects the child instead of returning it as ready.
- Exact source/test commits: `bc10a24bcdeb0635f3f5f5431823b31da7516516` and `ae0e97f4c31c1176f98e919912bf75785f8d825e`. CI must be checked on the final documentation commit; local Bun execution is not claimed.
- This is a fail-closed readiness correction only. It does not invoke handlers or activate child execution.


### Durable child execution claim boundary (2026-11-15)
- Added a durable exclusive lease per mission child, bound atomically to its immutable parent link, tenant/principal, child task version, and parent mission version/state.
- Active leases cannot be stolen or replayed; expired leases can be reclaimed with a monotonically increasing attempt number recorded in an append-only event ledger. Lease lifetime is capped at five minutes.
- Added SQLite tests for concurrent-claim exclusion, expiry/reclaim history, stale parent version, parent cancellation, and lease bounds.
- This is the next coordination primitive, not an execution activation: tasks remain queued and handlers remain unreachable. A future dispatcher must re-load the complete audit snapshot and re-check parent/child versions, authorization, handler registration, and lease ownership immediately before any state transition or invocation.
- Exact implementation commits: migration `3e234938eab6161d592becaea66b774f9d503760`, claim ledger `a683640d25b2fd1cf520d5d466942b873e0bc150`, SQLite tests `43535bd603fce8c624f86eb00c0046affb2ebd23`. Documentation update and CI verification are pending.

- Follow-up regression hardening also proves same-token replay cannot duplicate a claim attempt and a child whose state/version changed after readiness cannot acquire the stale lease. Exact test update: `64e1868a4d517e8432010c84098693376b1b5bca`.

### Claim-aware recovery and parent reconciliation (2026-11-15)
- Recovery now correlates persisted child leases against the verified child version and exact parent version/scope. Only a matching, unexpired lease is considered active.
- Active leases suppress stale/deadline recovery proposals; expired leases cease suppressing recovery. Parent reconciliation is blocked while any active lease exists.
- Added pure and SQLite integration coverage proving a queued child with a live durable claim is not classified as stale or eligible for timeout, and that the gate treats it as unresolved.
- The lease is not an execution permit. A future worker must atomically verify current lease ownership/token, versions, parent state, full audit chain, and authorization immediately before any dispatch or state transition. No handler execution, lease renewal/release, or production side effects are enabled.

- Claim acquisition also rejects an expired child envelope or expired root mission envelope at the SQL boundary; SQLite regressions cover each deadline independently. Implementation: `cae09ad250cf9cbadd9c64bb42f0efe46875f195`; tests: `90d9d34e30eeb61059ed68dcbbeb0ad5d3b710c9`.

- Added a read-only worker-claim inspection boundary that revalidates exact worker/token ownership, current child and parent versions/states, immutable link scope, both task deadlines, and lease expiry. Its success response remains explicitly non-executable; it is not handler authorization. SQLite regressions cover wrong owner, expired lease, and parent cancellation/version drift. Implementation `2bb752e66ba5ea55bb78f577c1a28da36b1b3df9`; tests `f6a9fc4e7b4478e626b9c3c62c725a29e8de7515`.

### Database-enforced claim lifecycle invariants (2026-11-15)
- Added migration `0212_ai_mission_child_claim_guards.sql`: the database rejects claim replacement before the prior lease expires, non-monotonic attempts, version drift, invalid lease windows, and reclaim attempts whose parent/child/link no longer match the required live states and deadlines.
- Claim rows cannot be deleted; append-only attempt events remain immutable. The guard complements, rather than replaces, the conditional claim statement and preflight inspection.
- Added SQLite regressions for early replacement and deletion rejection. Migration: `374f3e0efd50ccd40cf0a7eead6d1eafcc554c30`; tests: `3f2fe886349b26cd8de6117720d90598e1f10d3f`. CI is pending for the current head.

- Added a database trigger requiring every claim-attempt event to match the current claim's task, attempt, worker, task/parent versions, timestamp, and claimed/reclaimed classification. Directly forged or stale events are rejected. Migration `1332bbd71493e86987125697435da27d0f97a1de`; regression `de483afc515c2c4c44e2d3944e18369106c91a27`.

- Initial claim insertion is now database-guarded as well: a row must match an existing immutable child link, live queued child and policy-checked parent, exact versions and tenant/principal, envelope deadlines, and a first-attempt sequence. Direct unbound claim inserts are rejected. Migration `af3e811a60b1f7506334f8af25f75c62cec8e2ed`; regression `61e55d467634b821f72075fde6a91852cc37184b`.

- The five-minute lease maximum is now enforced by SQLite insert/update triggers as well as input validation, preventing direct persistence callers from creating longer leases. Migration `75f7b297fff461847871e1dcbb200e9a4fa1ae58`; regression `b95b360cd783533fbca62b43efbeb6fbe565066f`.

- Persisted dispatch-readiness planning now reads the current claim ledger and defers a child as `active_claim` when its claim matches the verified task/parent versions and remains unexpired. This avoids repeatedly presenting an already-claimed child as available while retaining claim acquisition as the final concurrency boundary. SQLite integration covers recovery and dispatch-readiness behavior for the same live claim. Implementation `73b94ecc7c70e71fe3ca120a7b59cdb8433e15ef`, `552f1c17b79ec21734029e5b9f18d8df95ff35c1`; integration test `a08896bb682931fea1e6d83a3ffbe5cdb17bb125`.
- The same integration now verifies that the readiness planner stops deferring the child as `active_claim` exactly when the lease expires and resumes ordinary readiness checks; it still does not invoke a handler. Test update: `fa972ddfaee2b884568a41ca6547e933e9d22c08`.
- Added a concurrent-worker SQLite regression: two simultaneous claim attempts for the same child produce exactly one durable claim and one append-only attempt event; the competing worker receives a conflict. Test commit: `8b157b9b43741150eb2f8522c8c6eb33f4eea32b`.
- Claim inspection regressions now also verify that advancing the child from its claimed queued version invalidates the old lease preflight. This complements the parent-cancellation/version-drift case. Implementation cleanup `861d8224b4db29207a5e4fd930c5f25657279d02`; test `24ca5d433891f577f845881724fd44475461afc8`.
- Claim acquisition now rejects a child ledger row whose last-update timestamp is later than the claim clock, preventing future-dated state from entering a valid lease. Implementation `1748ff164c630a3bd00197248a281a62805b1e64`; SQLite regression `0b5a386db5e2ea2c70b48f3872ddc201bb73d039`.
- Recovery now fails closed if an apparently active lease is attached to a non-queued child. Valid claims are created only for queued children; any state transition changes the version and invalidates the claim binding. Implementation `d5c9002b6fdf1fab1a6036d5756096304ece7b96`; regression `71351e2257cb18a94d8104b0fd6774d524c668f0`.
- Dispatch-readiness planning now rejects an expired root mission and defers expired queued children to recovery instead of returning them as ready. This complements the SQL claim deadline checks and avoids presenting unusable work to workers. Implementation `e05334c7a904b81b5ca977de018e5755dd67c910`; regressions `5575ce785bb7279a425519b7f1a8b5164c57f42e`.

### Claim/recovery state consistency hardening (2026-11-15)
- Corrected the active-lease recovery fixture so a live claim is associated only with a queued child; a lease attached to a non-queued child is rejected as an invalid snapshot.
- Strengthened database-level initial-claim and reclaim triggers to verify both child and root envelope identity, tenant/principal scope, and non-future task-row timestamps. These invariants now apply even to callers bypassing the TypeScript claim helper.
- Added SQLite regression coverage for direct claim insertion against future-dated child and parent rows.
- Changes: recovery fixture `c0de4e7d74af5b44608ffa5e689ad6b201f01700`; reclaim guard `7c2979112057290c41bf7dc9e76b3bd437b6d3d8`; insert guard `7938a70e9d288653c6827ca13e5d82c1bbe4262e`; regression `70de68fa7e30bd59531b940f671b62dd42123254`.

- Read-only claim inspection now independently rejects future-dated child or parent ledger rows, matching the acquisition boundary. SQLite coverage checks each side after a claim has been acquired. Implementation `26c507090ee71339ba5b74154f497313758254dd`; regression `afc7b91c5427e6fd14988c354fce12eb5be85417`.

- Claim acquisition now validates the complete root and child envelope identity at the SQL boundary: task IDs, root/child parent relationship, tenant, principal, and read-only mode must agree with the relational rows. The database insert/reclaim triggers enforce the same task-ID and mode invariants for direct callers. Regression coverage corrupts each envelope identity/mode and verifies fail-closed behavior. Implementation `e9aaf26380d762aa3e42b40fc980c6e90003caef`, trigger updates `ac9b25f8d592810292ce8af5a5ee8ab9b8010361` and `3f52f235a9e3b7d00481bb5adc788f4130108784`; tests `e9fbaac33f98cddb91164e1af1dbd1c98b385130`, `6c2b23bd18d29c328da2c2f4a2fe18804dd04605`.

- Durable leases are now capped by both task-envelope deadlines, not merely by the five-minute maximum. Acquisition SQL and the SQLite insert/reclaim triggers reject any lease whose expiry extends beyond the child or root mission deadline. Regression coverage tests each deadline independently and direct database insertion. Implementation `8a76c55155f9a3c6b044d867b67f9bdab7749b2a`, trigger updates `f36979e48326593fccfb2c9f2342bd7e1cf857d7` and `c41c6a38adb665b52f12c44f95a54071bb0389d1`; tests `bc654ff9ec03722c4b352f598409e07867da9384`.

- Claim inspection now applies the same complete envelope checks as acquisition: child task ID and read mode, root read mode, principal/tenant scope, and the lease's continued containment within both child and parent deadlines. This closes a gap where a post-claim envelope mutation could otherwise pass a weaker read-only preflight. SQLite regressions mutate child/root envelopes after acquisition and shorten either deadline; inspection fails closed. Implementation `2f5e234749ac5ee2e33c0f9ce168e3fda663010e`; tests `724391666847c33642693c6ee6978df39430972b`.

- Claim acquisition, claim inspection, and SQLite insert/reclaim triggers now require the serialized envelope principal kind to remain `human`, matching the relational task row. This prevents a post-persistence envelope mutation from changing the principal class while retaining the same principal ID. Acquisition and post-claim inspection regressions cover both parent and child envelopes. Changes: ledger `c57a0b83756de9f25facddbf171d3686ccb0e6f4`; triggers `76d924a196362d564c8eedd7446cce593b80e962`, `4076ac23e5fd09b83015b8a966de5c964d40c094`; tests `8e1db0095c3122544eedcabc6cbbf8338df24ac6`.
- Added direct-SQL trigger regressions for attempts to change either the child or root envelope principal kind to `agent` before inserting a claim. Both paths must be rejected independently of the TypeScript helper. Test commit: `d46d914b3db6fbd1d48f3f3fed1d2c4c78d3163b`.
- Reclaim-trigger coverage now also mutates the serialized principal kind after an initial claim and attempts a direct SQL reclaim. Both root and child mutations are rejected while the original attempt remains intact. Test commit: `85d438d67e23df5de537d46895e899083d0397e3`.

- Added the first claim-bound lifecycle transition. `transitionClaimedMissionChildToPolicyChecked` performs one database batch that CAS-transitions a claimed child from `queued` to `policy_checked`, advances the claim's task-version binding without changing its owner/token/attempt/deadline, and appends the immutable task-state event. A migration-level trigger accepts only that exact state/claim coupling or the existing valid expired-lease reclaim path. SQLite regressions cover the successful atomic transition, wrong owner, expired lease, cancelled/stale parent, and direct claim-version tampering. This remains non-executable: no handler is invoked and no side effect is permitted. Migration `0216_ai_mission_child_claim_dispatch_binding.sql`; implementation commit `b329d0cd908c1c149ad469a9665e00c691b1248a`; test commit `aa24e9e4f58617f2be262ac51d1879d8eec2e348`.

- Added a post-transition, read-only claim inspection for the `policy_checked` child version. It verifies the updated claim binding, live lease, unchanged policy-checked parent, immutable transition event identity/time, tenant/principal envelope scope, and both task deadlines. It returns `executable: false`; it is evidence for a subsequent authorization gate, not permission to invoke a handler. SQLite coverage verifies successful inspection plus stale-version, cancelled-parent, and expired-lease rejection. Implementation commit `a272e86804f47f95a9c98cb28cb3c88a13aa6443`; test commit `98bf43975b49dc041d2b17cd9af420c4466e91b3`.

- Implemented the final claimed-child authorization preflight in `mission-child-final-authorization.ts`. It reloads the persisted task envelope and row identity/state/version, verifies the claim before and after authorization, re-runs capability/role/tenant/principal/resource-scope authorization, resolves the agent through the deterministic server registry, and requires an own data-property handler registration. It returns only a read-only authorization result (`executable: false`); no handler invocation, task transition, or external side effect occurs. SQLite tests cover successful authorization without invoking the handler, principal identity drift, and missing handler registration. Implementation `d1491f70aa504e19321e12ba85e66ea93ad8907d`, input-snapshot hardening `7e658a241e5300bdffbe37b0eb1adb4e9a433f22`, tests `a2e502fae5781a8893a4dbfafd56bcd9af22da84`.


### Final authorization registry snapshot hardening (2026-11-15)
- The final claimed-child authorization gate now copies every own data-property handler registration into a frozen null-prototype snapshot before its first asynchronous database read.
- Subsequent caller mutation or replacement of the original handler map cannot change which server-owned function was validated for the deterministic agent route. Accessor-backed registrations and symbol keys fail closed without invoking getters.
- Added SQLite regressions for registry replacement during the authorization read and accessor rejection. The gate remains read-only and returns `executable: false`; no handler is invoked.
- Implementation commit `518bf7cb0727f1f7ec7fd865e27e60f2be4d1bf2`; regression commit `3996e1692ec98d1ee79ca568ecab3f597b8fdb21`. CI verification is pending for the resulting branch head; local Bun execution is not claimed.


### Atomic durable mission-child dispatch receipt (2026-11-15)
- Added migration `0217_ai_mission_child_dispatch_receipts.sql` with a unique receipt per child task, immutable audit retention, and a database insert guard binding the receipt to the exact live worker lease, claim attempt, task/parent versions, tenant/principal, read-only task envelope, and both deadlines.
- Added `commitAuthorizedMissionChildDispatch`: one database batch CAS-transitions the child from `policy_checked` to `dispatched`, inserts the immutable receipt with the deterministic agent ID and authorization/dispatched timestamps, and appends the matching state event. Any failed statement rolls back the batch; the unique task receipt and state/version CAS prevent replay.
- The operation is deliberately non-executable (`executable: false`). It records the authorized dispatch decision only; it does not invoke a handler, create external work, or permit side effects.
- Added SQLite regressions for successful atomic commit, duplicate/replay rejection, exactly-one receipt/event, and receipt update/delete rejection. Migration `0217`, implementation commit `b4e59670e4b18bc65edc189fbbe133aaf2a334dd`, regression commit `f1e175658e80582e347ce9603451fc4ceb15a89c`.
- CI verification is pending for the resulting branch head; local Bun execution is not claimed.

- Follow-up database hardening binds the receipt's `dispatched_at` exactly to the child row's committed `updated_at`, preventing a receipt timestamp from drifting from the atomic lifecycle transition. Migration guard commit `a45c05276271edabda88a295b6d52bc1f70f1698`.

- Added `authorizeAndCommitMissionChildDispatch` as the server orchestration boundary. It snapshots caller-owned identity/authorization inputs, runs the final read-only authorization gate, and only then attempts the fresh database CAS/receipt commit. A SQLite integration regression verifies the handler is not invoked. Service implementation `7cf568b08eceefea2a1c4e2389db9916b24afe95`, integration test `20e89e3986be9a9ead2fce463cf563ff14626053`.

- Dispatch persistence now repeats child/root envelope identity checks at the database CAS and immutable-receipt trigger boundaries, rather than relying solely on the preceding authorization read. Commits: migration `212d2f148d4699281b648371486d433d5f66bb5b`, CAS implementation `321741768e1bb99376722eebeee3ce2f786f7143`.

### Single-consumer execution lease boundary (2026-11-15)
- Added migration `0218_ai_mission_child_execution_leases.sql` and `claimMissionChildExecutionLease` / `settleMissionChildExecutionLease`.
- A durable dispatch receipt can acquire only one execution lease (`UNIQUE` dispatch/task); the lease is bound to the dispatch receipt, child state/version, parent authorization state, worker, and deadline. The terminal transition is one-way and timestamp-checked in both application SQL and SQLite triggers; lease records cannot be deleted.
- Expired/failed leases are terminal in this phase. No automatic retry or handler invocation is permitted; retry policy must be separately authorized and idempotency-safe.
- Added SQLite coverage for unique acquisition, no handler invocation, one-time settlement, and replay rejection. Implementation `3eba9087074390010701743932c92fee30f41e77`, tests `38cf4a67798f8688e39f56872aeed04a5e3598e7`, trigger hardening `ecf52fc32e142de7e4f3949f8ce87c50a95cc535`.

### Execution start boundary and crash-outcome classification (2026-11-15)
- Added migration `0219_ai_mission_child_execution_phase.sql` with an explicit phase machine: `reserved` → `running` → (`completed` | `failed` | `outcome_unknown`), or `reserved` → `expired_before_start`.
- `startMissionChildExecution` is the durable boundary immediately before a handler could be invoked. This phase still does not invoke handlers; all results remain `executable: false`.
- An expired reservation is classified `expired_before_start` because the handler-start boundary was never recorded. An expired running execution is classified `outcome_unknown`, because a side effect may have happened before the worker lost contact. `outcome_unknown` is terminal and must not be retried automatically.
- Completion/failure is accepted only from `running` and before lease expiry. SQLite trigger enforces legal phase transitions and immutable lease identity. Regression tests cover successful start/settlement and both crash classifications.
- Migration `ff00c6d8c831097f440e5ed5b205c110ccd2d5a4`; implementation `b6f48c560126b693691754fc43878a2fcd49eee0`; tests `7b730c082f14a46656c234604380f834173b5240`.

- Added `createMissionChildIdempotencyContract`, producing a deterministic key from `(taskId, agentId, attempt)` and explicitly forbidding retry unless the handler has a verified idempotency guarantee or transactional effect receipt. This is a contract artifact only; it does not make the existing handler dispatcher durable or executable. Implementation `ab7e2dac31fa0473c873da652f1a8e4b766fee2a`; tests `52054c2e49b73113dd3388ebe34127b6b373e8a0`.

### Durable external effect journal (2026-11-15)
- Added migration `0220_ai_mission_child_effect_journal.sql` with immutable effect intents and one immutable outcome receipt per effect. An intent is accepted only for the exact dispatched agent/attempt while its execution lease is in `running` and still live.
- Intent records retain target, operation, stable idempotency key, retry mode, and SHA-256 payload digest; the raw payload is not stored in this ledger. Outcome receipts retain provider receipt reference (when available), evidence digest, observation time, and `succeeded` / `failed` / `outcome_unknown` classification.
- `createMissionChildEffectContract`, `prepareMissionChildEffect`, and `recordMissionChildEffectOutcome` provide deterministic identity and persistence boundaries. Duplicate intents/outcomes are rejected; records cannot be updated or deleted.
- A prepared intent without a receipt is unresolved, not permission to resend. `outcome_unknown` is not automatically retried. Provider-keyed retry is only a declared contract mode; no provider invocation or retry worker is enabled by this change.
- SQLite integration tests cover intent binding to a running lease, receipt persistence, duplicate rejection, immutable records, and rejection without a running execution. Additional tests cover deterministic effect keys.
- Migration `b7a789c7ba4f552da6b0a040c4787b7d011cd914`; service `08b5310fef248040026b87fc2403e5362c5ca8a2`; integration tests `9dcf9ab8b6b397a70c5043fa4862bccd5576b91`; key tests `eb1acd2408cb5990f8bdb6d0e693c0dac93c9983`.

- Persistence-boundary hardening recomputes the effect idempotency key from the supplied task/agent/attempt/effect identity and retry mode; caller-supplied forged keys are rejected. Regression coverage added for forged keys (`d0a77f41f119fe52c19ec49b5c2c7d539cdcc03f`, `52f4bb35ce591543144b4e39089578d031d18aad`).

- Effect intent schema also persists the canonical `effect_name` alongside target, operation, payload digest, and idempotency key so the external-effect identity can be audited without retaining raw payload data (`cb4454bb484ca4dcda925ee72d9b13a392b6ed12`, `dfd0e812e9e5e4d390b8a48511ff7602b1fea766`, `2827f842524f65937c7e5fe2aabfb020bf1c5e59`).

- The effect-intent SQL guard revalidates the parent task's tenant, principal, read mode, policy-checked state/version, and expiry at preparation time, in addition to the child and execution lease (`a97589820356469e962eaab83aa8ff4b7b8cfcbe`).

### Evidence-backed effect reconciliation (2026-11-15)
- Added migration `0221_ai_mission_child_effect_reconciliation.sql` and `recordMissionChildEffectReconciliation`.
- The original `outcome_unknown` receipt remains immutable. A later reconciliation is a separate append-only record containing resolved outcome, provider receipt reference, evidence digest, reconciliation timestamp, and reconciler identity. Only one reconciliation is accepted per effect, and it must follow an existing unknown outcome.
- Reconciliation records an evidence-based finding only; it does not invoke or replay the external operation. Tests verify that the original unknown receipt remains unchanged and duplicate reconciliation is rejected.
- Migration `fe53db92bcdbd60e8350e474ceb3d605e91c5f65`; service `9406af327d74d45c581f8820b67dd923cd29b22f`; SQLite integration tests `648cdec989e665404e2113b9f23e5bb6ee6832a9`.

- Idempotency replay handling now distinguishes an exact duplicate intent from a conflicting reuse of the same key with a different payload digest or effect identity. Conflicting payloads fail closed as `idempotency_payload_mismatch`; exact replays remain rejected as already prepared. SQLite regression tests cover both cases (`81f27c36e7869dee5d972ba5c17d4bf80be2ab69`, `3153656949ddd22647051e1205f7a76ff4000bb2`).

- Added a read-only recovery inspection API that distinguishes `prepared_unresolved`, `outcome_unknown`, terminal provider outcomes, and evidence-backed `reconciled` state. It never authorizes retry or invokes a provider; invalid input and database inspection failure are distinct from a genuinely missing effect. SQLite coverage verifies unresolved, missing, unknown, reconciled, and invalid-input states (`f14506d40c80e9983e6adb123d1dff50c8bedfbd`, `14f04b9f8c1334c9a34327b8b279091a6070e6d0`, `a88d8e89d42c956f2f476674434c367841ee92b0`).

- Added canonical SHA-256 payload hashing using sorted JSON object keys, so semantically identical object payloads produce the same digest while changed payloads produce a different digest. Unsupported non-JSON payloads fail closed. The effect-preparation API now accepts the JSON-shaped payload and computes its canonical SHA-256 digest internally after a defensive plain-data snapshot; callers can no longer provide or forge the persisted payload digest. Provider execution remains disabled. Tests cover key-order stability, changed payloads, and unsupported values (`64938071a179802dd4abb7fd35342ea2e9885ae0`, `e96c510cd0abaa4726a04887db62e503c99dd146`).

- Idempotency replay equivalence now binds the full operation identity: task, agent, attempt, effect name, retry mode, target, operation, and payload digest. Reusing the same key with a changed operation/target/retry contract is rejected as a conflict, not treated as a harmless duplicate (`2322721941fbd7cf8646167fba8c8a5a9330fae7`, `f87cb970a344a7cd4fb555517c33fb2309b126b6`).

- Additional regression guards prove that a known `succeeded` outcome cannot be reconciled as though it were unknown, and that the original outcome receipt cannot be rewritten. This preserves the distinction between authoritative provider outcomes and later reconciliation evidence (`d0c87c2cf775a9a7d61bd0f806702a120bee030b`).


### Persistence-boundary payload hashing (2026-11-15)
- `prepareMissionChildEffect` now accepts the effect payload itself instead of a caller-supplied `payloadSha256` value.
- It snapshots and validates the payload as plain JSON data, computes the canonical SHA-256 digest internally, and persists that computed digest. Invalid/non-JSON payloads and accessor-backed payloads fail closed before the insert; regression coverage verifies that getters are not invoked.
- The SQLite regression now verifies the persisted digest equals the digest computed from the actual payload, that changed payload content conflicts under the same idempotency key, and that equivalent payload replay remains a duplicate.
- This closes the caller-forged-digest gap at the persistence API boundary. It does not enable provider invocation, automatic retries, or external effects.
- Verification for this increment is pending CI on the exact resulting branch head; no local Bun test run is claimed.

- Reconciliation authorization remains an explicit server-boundary requirement: `reconcilerId` is audit metadata, not an authorization credential. Any future route invoking `recordMissionChildEffectReconciliation` must authenticate and authorize a privileged reconciler independently; no such route or production reconciliation permission is enabled by this ledger service.


### Durable execution readiness bridge (2026-11-15)
- Added `inspectMissionChildExecutionReadiness` as a read-only join across the durable execution lease, dispatch receipt, child task, parent task, and original claim attempt.
- It verifies worker/token ownership, reserved phase, live execution and claim leases, task/parent tenant-principal bindings, task versions, read-only mode, and dispatch/expiry timestamps before reporting the reservation as ready for the next gate.
- The result explicitly remains `executable: false` and names `trusted_handler_binding` as the next gate. It returns no handler reference, does not transition the lease to running, and cannot invoke agent code.
- Regression coverage verifies successful inspection and rejection of a mismatched worker identity.
- Remaining boundary: handler registration must be bound to a server-owned registry and a separate authorized invocation gate before any execution can be enabled. The legacy `dispatchAgentTask` handler path is not yet governed by this durable ledger; no claim of end-to-end durable enforcement is made.
- CircleCI verification for this increment is pending on the exact branch head; no local test run is claimed.


### Integrated durable execution preparation (2026-11-15)
- Added `prepareMissionChildExecution` as the service-level coordinator between durable dispatch and execution reservation.
- The service snapshots caller input, reserves the unique execution lease, then invokes the read-only readiness join to revalidate the dispatch receipt, child/parent task state, tenant/principal, claim attempt, worker/token ownership, and live lease boundaries.
- Successful output is explicitly `executable: false`, `state: reserved`, and `nextGate: trusted_handler_binding`. The service does not start execution, select/invoke a handler, or perform an external effect.
- Added an integration regression that drives claim → policy_checked → authorized durable dispatch → execution preparation and verifies the persisted lease remains in `reserved`.
- The legacy `dispatchAgentTask` direct handler path remains separate and is not yet governed by this durable service. Server-owned handler binding and a single authorized invocation boundary remain prerequisites before execution can be enabled.
- Verification for this exact increment is pending CI; no local test run is claimed.


### Durable handler authorization hardening (2026-11-15)
- Added a deployment-owned, module-private trusted handler registry with no request-facing registration or mutation API. It remains intentionally empty; final authorization fails closed with `handler_unavailable` until a reviewed deployment binding is introduced.
- Removed caller-supplied handler maps from `authorizeClaimedMissionChildForDispatch` and `authorizeAndCommitMissionChildDispatch`. Unknown `handlers` fields are rejected, and the durable dispatch service cannot commit a receipt while the trusted registry has no matching handler.
- Updated SQLite integration coverage to assert fail-closed authorization and to exercise lower-level dispatch-receipt/lease/effect-ledger invariants independently of handler authorization. No handler is invoked by those ledger tests.
- The active commerce-read path still uses `dispatchAgentTask` as a separate transitional server-side path. Current inspected call sites construct their handler maps inside server code from server-owned adapter factories; that path is not yet linked to the durable dispatch/lease/effect ledgers and must not authorize future side-effecting agents.
- Exact branch head `0da692185b2173bbf8d46766595be40381ac417e`: CircleCI `ci/circleci: verify` passed. No local Bun test run is claimed. PR #75 remains Draft/open/unmerged; no deployment or handler activation occurred.

### Transitional dispatcher input boundary hardening (2026-11-15)
- `dispatchAgentTask` now validates its top-level input shape before property access, rejects unknown fields and accessor-backed inputs, and accepts only plain handler maps containing own data properties with function values.
- Its authorization context is copied through the plain-data snapshot utility and checked for required identity, role, tenant, timestamp, and resource-owner structure before routing.
- Added regression coverage for top-level getters, unknown input keys, inherited handler maps, and accessor-backed handler entries. CircleCI passed on exact branch head `ded79c2202ce42b8393b904f064a07453b6a660d`.
- This is input hardening only. The legacy read dispatcher still uses server-supplied handler maps and remains outside the durable mission-child dispatch, execution-lease, and effect-journal chain. No side-effecting handler was enabled; no local test run, merge, or deployment is claimed.


### Server-owned read-handler composition — 2026-11-15

- Centralized construction of the four read-only specialist adapters in `src/lib/ai/server-commerce-read-handlers.ts`.
- The authenticated commerce endpoint now composes one frozen, request-scoped handler map from its server-bound D1 handle and reuses it for the selected read capability.
- Added focused composition tests. This removes repeated inline handler-map construction without claiming the transitional dispatcher is now governed by durable mission execution.
- Remaining gate: connect any future executable handler only through deployment-controlled trusted bindings and the durable dispatch/lease/effect ledger. The trusted registry remains empty; no side-effecting handler is enabled.


### Server-only commerce read dispatch — 2026-11-15

- The commerce API now calls a dedicated server-side wrapper that constructs the four frozen read-only adapters internally; call sites no longer pass a handler map.
- Added regression coverage for caller-injected handler data and authorization denial before database access.
- This hardens the server composition boundary only. Durable mission-child dispatch/lease/effect integration and security-reviewed deployment bindings remain outstanding; no executable or side-effecting agent is enabled.


### Execution-start authorization revalidation — 2026-11-15

- Added a CAS-time and database-trigger guard that revalidates the child, parent, immutable dispatch receipt, and exact active claim attempt at the actual start instant.
- Added immutable `execution_started_at` evidence via migration 0222. A reserved lease cannot advance after parent cancellation or claim expiry, even if the execution lease itself remains live.
- SQLite regression tests cover authorization drift and attempts to bypass the service with direct SQL. Handler binding/invocation remains a separate, disabled gate.


### Effect-aware execution settlement — 2026-11-15

- Completed/failed execution states are now blocked while any prepared effect lacks an outcome receipt or any unknown effect lacks independent reconciliation evidence.
- Migration 0223 adds the database-level guard; SQLite regression coverage includes direct-SQL bypass attempts.
- External effect execution/retry remains disabled. Reconciler authorization still needs its own privileged identity boundary before any production use.


### Claim-bounded execution reservations — 2026-11-15

- Execution reservations are now bounded by the exact dispatch claim's expiry in both the service query and SQLite insert guard (migration 0224).
- Failed reservations return before inserting a lease, avoiding stranded single-use dispatches.


### Effect-intent start-time binding — 2026-11-15

- Migration 0225 binds each effect intent's prepared timestamp to the immutable execution start timestamp; pre-start effect intents are rejected.
- Added SQLite regression coverage for pre-start rejection and post-start acceptance.


### Settlement timestamp consistency — 2026-11-15

- Migration 0226 and the settlement service now reject terminal timestamps earlier than the persisted execution start; expired-before-start remains a separate null-start path.
- Added SQLite regression checks for both service and direct SQL.

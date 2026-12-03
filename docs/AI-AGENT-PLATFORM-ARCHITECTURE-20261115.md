> **CURRENT AGENT POLICY BOUNDARY (2026-11-27).** Agents may explain and reconcile only the canonical commission/referral policy; they must consume authoritative domain calculations and cannot select policy versions or mutate financial records. Current policy: [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

# SWENETR AI Agent Platform Architecture
**Date:** 2026-11-15  
**Status:** Additive architecture specification. Implementation status is separated from target design.

## 1. Objective

Build one governed agent platform, not a collection of independent chatbots or duplicated orchestrators. Every specialist agent uses the same identity, policy, task, execution, evidence, memory and audit contracts. Domain agents own bounded expertise and workflows, but cannot create their own authority model, bypass server-owned business rules or write financial state outside approved domain commands.

The platform translates an authorized objective into a bounded plan, dispatches work to specialist agents and deterministic services, verifies evidence and reports actual outcomes. Recommendation, preparation, approval, execution and settlement are separate stages.

## 2. Non-negotiable invariants

1. One authority model: identity and authorization are resolved centrally; agent names, prompts, UI roles or user claims never grant permissions.
2. Least privilege: each task carries tenant, principal, agent, capability, resource scope, expiry, policy version and approval requirements.
3. Human authority remains explicit: owner-only policy decisions, financial policy changes, legal activation and public release require configured human authority. An agent cannot approve its own proposal.
4. Fail closed: missing, stale, contradictory or unverifiable evidence blocks the effect.
5. Server-owned commerce: agents use approved projections and domain commands; they do not directly mutate price, stock, order, commission, reserve, reward, wallet, payout or settlement facts.
6. Prepare is not execute: an effect intent is inert until a live execution lease and required approvals are validated.
7. Idempotency and recovery: retries reuse stable identities; ambiguous acknowledgements trigger readback, not blind replay.
8. Evidence before completion: a model response alone is not proof.
9. Append-only accountability: material decisions, approvals, attempts, effects, reversals and policy changes retain attributable evidence.
10. No implied production authority: a designed capability is not enabled merely because its schema, interface, test fixture or documentation exists.

## 3. Shared platform layers

### 3.1 Identity and principal resolution
Resolve the initiating human, service or agent from authenticated server context. Record tenant, principal kind/ID, account status, role claims, owner status and delegation chain. An agent identity is a workload identity, not a human account. Delegation is explicit, scoped, time-bounded and revocable.

### 3.2 Capability and policy registry
Represent permissions as capabilities over resource types and operations, not broad role labels. Each policy decision records policy version, evaluated subject, requested capability, resource scope, constraints, decision, reason and expiry. Denials are first-class audit events. Policy evaluation must be reproducible from persisted inputs.

### 3.3 Intent and planning
Normalize the request into objective, constraints, success criteria, risk tier, required evidence, budget/time limits and prohibited outcomes. The planner creates a dependency graph of typed tasks. It may propose alternatives but cannot upgrade authority or remove a hard constraint. Missing mandatory information produces clarification or abstention.

### 3.4 Mission and task orchestration
A mission groups related tasks and owns the objective, dependency graph and terminal outcome. Each task has a stable ID, immutable input envelope/version, owner agent, capability set, deadline, retry policy and expected output schema. Parent-child relationships preserve provenance and initiating authority. Child tasks cannot exceed parent scope or expiry.

### 3.5 Agent registry and dispatch
Each registered agent declares purpose, domain, version, allowed capabilities, accepted input/output schemas, risk ceiling, dependencies and health state. Dispatch selects an eligible agent using policy, not prompt text. Dispatch records bind agent identity, task version, parent task, principal and attempt number. An agent may claim only its own eligible dispatch.

### 3.6 Execution leases and runtime
A claimed task receives a persisted, expiring execution lease. The runtime records an explicit execution-start boundary before preparing any effect. Lease renewal is bounded; expired, superseded or mismatched attempts cannot create effects. Concurrent claims are serialized or rejected through database constraints and compare-and-set semantics.

### 3.7 Tool and domain adapters
All external tools and internal domain services are accessed through typed adapters. Adapters validate arguments, capability, resource scope, data classification, rate limits and output schemas. Commerce actions call server-owned commerce commands; finance actions call separately governed financial services. No agent receives raw database credentials or unrestricted SQL access.

### 3.8 Effect preparation and commit
An effect intent describes exact action, target, payload hash, idempotency key, initiating task/agent, approval snapshot, expiry and expected postcondition. Preparation is not a side effect. Immediately before execution, the runtime revalidates live lease, task state, parent authority, approval, policy version, payload hash and expiry. Only then may the adapter execute. Persist external reference and exact outcome; ambiguous outcomes require authoritative readback.

### 3.9 Result verification and closure
Validate outputs against schemas and task-specific postconditions. High-risk outcomes require independent verification or a second control path. A task cannot be marked successful because a tool returned HTTP success alone. Terminal states distinguish succeeded, failed, denied, expired, cancelled, abstained and needs-human-review. Partial completion is explicit and propagated to the mission.

### 3.10 Memory, knowledge and evidence
Separate working context (short-lived task inputs), operational memory (approved reusable facts with provenance/scope/retention), policy memory (versioned reserved decisions) and evidence store (immutable source/result references, hashes, timestamps and verification outcomes). Agents may propose memory updates. A policy gate validates source, sensitivity, conflicts and retention before promotion. Unverified model-generated claims never become authoritative memory.

### 3.11 Observability and audit
Emit correlated events for mission, task, dispatch, lease, tool call, effect, approval, verification and closure. Record latency, retries, token/tool cost, failure class and safety denials without leaking secrets or unnecessary personal data. Dashboards are read models, not authority sources.

## 4. Standard agent contract

Every specialist agent follows the same lifecycle:
1. Receive a versioned task envelope and authenticated workload identity.
2. Validate schema, parent scope, deadline and required inputs.
3. Request only declared capabilities; abstain on missing authority or mandatory facts.
4. Produce a typed plan and expected postconditions.
5. Claim a dispatch and obtain a live execution lease.
6. Persist execution start before preparing any external effect.
7. Prepare effect intents with deterministic payload hashes and idempotency keys.
8. Pass approval and policy revalidation before execution.
9. Execute only through approved adapters.
10. Persist result evidence and perform readback/verification.
11. Return typed result, status, evidence references, costs and unresolved risks.
12. Close or escalate; never silently convert partial work into success.

## 5. SWENETR agent families

These are domain roles on the shared platform, not separate security systems.

| Agent family | Bounded responsibility | Hard boundary |
|---|---|---|
| Executive Orchestrator | Mission decomposition, sequencing, delegation and consolidated status | Cannot grant authority, approve reserved actions or write domain ledgers |
| Architecture & Product | Architecture graph, dependency impact and change proposals | Owner approval for policy/vision changes; evidence before implementation claims |
| Commerce Orchestrator | Product discovery, offer comparison, order preparation and route coordination | Server-owned price, stock, order and fulfillment commands |
| Merchant Operations | Listing, inventory, order queue and merchant workflow assistance | Merchant-scoped authorization; no cross-merchant access |
| Supplier & Procurement | RFQ, supplier matching, availability and PO preparation | No supplier commitment or payment without approval and domain controls |
| Finance & Reconciliation | Read financial projections, reconcile ledgers, detect anomalies and prepare cases | No payout, release, wallet transfer, FX settlement or ledger mutation by agent discretion |
| Referral & Association | Explain eligibility, trace route participation and prepare evidence | Commission formula and eligibility remain deterministic policy/SQL-owned rules |
| Accounting & Audit | Independent reconciliation, evidence checks and exception reporting | Cannot alter source facts while auditing them |
| Legal & Compliance | Jurisdictional research, obligations register and review preparation | No legal conclusion or jurisdiction activation without qualified review/owner gate |
| Trust, Safety & Fraud | Risk signals, abuse detection and case triage | No unsupported accusations or irreversible account action without governed process |
| Customer & Merchant Support | Explain status, collect missing facts and prepare support actions | Strict record ownership and data minimization |
| Growth & Marketing | Campaign planning, attribution analysis and content preparation | No deceptive claims, unauthorized data use or paid placement overriding customer constraints |
| Knowledge & Research | Source-backed research, competitor monitoring and knowledge synthesis | Sources and proposals remain distinct from approved product decisions |
| Reliability & Security | CI evidence, incident triage, dependency and permission review | Cannot report tests as passed without exact-head evidence |

## 6. Canonical data contracts

The following are required design contracts, not a claim that every field already exists in the current schema.

**Task envelope:** task_id, mission_id, tenant_id, parent_task_id, principal_kind, principal_id, agent_id, capability_refs, resource_scope, input_schema_version, input_hash, policy_version, approval_requirement, risk_tier, created_at, expires_at, deadline, idempotency_key.

**Execution record:** execution_id, task_id, dispatch_id, attempt, lease_status, lease_expires_at, execution_started_at, worker_identity, runtime_version, started_at, heartbeat_at, terminal_at.

**Effect intent:** effect_id, execution_id, task_id, agent_id, attempt, effect_type, target_ref, payload_hash, idempotency_key, prepared_at, approval_ref, policy_version, expires_at, expected_postcondition.

**Result evidence:** result_id, task_id, execution_id, status, output_schema_version, output_hash, source_refs, tool_refs, verification_method, verification_result, completed_at, unresolved_items.

Sensitive payloads and personal data should be stored separately under explicit retention and access controls; immutable hashes and references should be used where possible.

## 7. State machines and concurrency

**Mission:** draft → planned → authorized → running → succeeded / partially_succeeded / failed / cancelled / needs_human_review.

**Task:** queued → policy_checked → dispatched → claimed → running → succeeded / failed / denied / expired / cancelled / abstained / needs_human_review.

**Effect:** prepared → approval_pending (when required) → authorized → executing → committed / rejected / outcome_unknown. outcome_unknown blocks duplicate execution until authoritative readback resolves the outcome.

Transitions are compare-and-set operations with explicit allowed predecessors. Terminal states are immutable except through separately recorded compensation/recovery events. A retry creates a new attempt under stable task/effect identity rules; it cannot erase prior attempts. Parent cancellation, expiry or revocation propagates to unstarted children and blocks new effects. Committed external effects require domain-specific compensation, never a generic rollback assumption.

## 8. Risk tiers and approval

- R0 — Read-only public/low-sensitivity: approved public data and public projections; no personal data or state change.
- R1 — Scoped private read: authenticated owner-scoped data; least privilege, audit and purpose limitation.
- R2 — Reversible preparation: drafts, recommendations, quote comparisons, RFQs and support case preparation; no external commitment.
- R3 — Bounded operational write: reversible domain actions with idempotency and verified postconditions; approval depends on capability/resource.
- R4 — Material or externally binding action: purchase/order commitment, supplier acceptance, customer communication at scale or contract acceptance; explicit human approval and domain validation.
- R5 — Reserved/high-impact: owner policy, legal activation, payout/release, custody, live-currency movement, public launch, security authority and irreversible deletion; human authority and independent review where required. Some capabilities remain disabled until legal and technical gates are satisfied.

Risk tier is the maximum impact of the requested effect, not the agent's self-assessment. Combined low-risk actions must be evaluated for aggregate impact.

## 9. Financial and commerce isolation

The agent platform may explain and reconcile SWENETR's approved commission policy (2.50% of gross sale value; new payer split buyer 1.25% / seller 1.25%; destination 50% project / 10% Association / 20% horizontal / 20% vertical) and route/Association rules, but it consumes authoritative calculations and persisted ledger facts. It must not calculate a competing payable amount or mutate ledger rows. The shared buyer/seller payer split remains a commercial rule, not an agent-selected option.

The vertical and horizontal mechanisms are independent 20% pools. Horizontal is merchant-only; if no eligible horizontal merchant exists, its share goes to Budget Surplus and never to vertical. Vertical remains a separate two-sided 20% pool. Unverified evidence is held. Merchant transaction routing, eligibility, three-sale thresholds, restock epochs and entitlement caps remain deterministic domain rules. Association exact-product eligibility and in-stock conditions remain database-enforced.

FX is presentation-only for indicative foreign-product price display; it must not enter order, commission, reserve, wallet, settlement or payout calculations. TAHAWY is exact sub-minor-unit precision (100,000,000 TAHAWY per smallest live-currency unit) bound to the original currency context, not a spendable currency or parallel commission ledger. Agents must read TAHAWY values from authoritative domain calculations and the canonical journal. Budget Surplus, reserves, held entitlements and payout boundaries remain separate. Agents may detect discrepancies and prepare exception cases, but only authorized domain writers may post facts or compensation.

## 10. Failure and adversarial controls

- Duplicate delivery: stable idempotency key plus exact payload hash; altered payload under an existing key is rejected.
- Lease expiry: no new effect; stale workers cannot commit.
- Lost acknowledgement: read authoritative state before retry.
- Partial batch: domain transaction invariants and readback determine whether committed.
- Tool compromise or malformed output: schema validation, allowlists, sandboxing and quarantine.
- Prompt injection: retrieved content is untrusted data; it cannot modify policy, identity, capability or task scope.
- Cross-tenant access: enforce tenant/resource scope in server handlers and database predicates.
- Agent collusion/self-approval: separate requester, executor and approver identities where required.
- Memory poisoning: provenance, review, versioning, expiry and conflict detection.
- Cost runaway: per-task and per-mission budgets, bounded retries, tool allowlists and stop conditions.
- Model uncertainty: ask, abstain or escalate; never fabricate a tool result or claim completion without evidence.

## 11. Architecture impact propagation

Every approved architecture change is a versioned change proposal with rationale, source/owner, affected bounded contexts, data contracts, capabilities, APIs, UI surfaces, user journeys, tests, migration impact, operating cost, legal dependencies and rollback/compensation plan.

A dependency graph identifies impacted artifacts. A change is not complete until architecture, API contracts, policy registry, data model, agent instructions, UI states, user journeys, documentation and acceptance tests are reconciled. Affected-but-not-updated artifacts remain open work. Generated changes remain proposals until reviewed and approved; documentation approval never triggers deployment or public release.

## 12. Ordered implementation programme

**A0 — Evidence baseline:** inventory existing AI task tables, dispatch/lease/effect-intent migrations, server functions, route exposure, tests and CI at exact branch head. Separate implemented, test-covered, untested, proposed and disabled capabilities.

**A1 — Execution integrity:** complete task/dispatch/lease state-transition audit; align execution-start, lease, parent-version, expiry and effect-intent guards; add negative, concurrency, retry, lost-ack and stale-worker tests.

**A2 — Identity and policy:** define canonical agent registry, workload identity, capability registry, tenant/resource scope, revocation and approval snapshots. Prove server-side enforcement and database defense-in-depth.

**A3 — Typed orchestration:** unify mission/task envelopes, dependency graph, dispatch, retries, cancellation, deadlines and partial-result propagation. Preserve existing task IDs and migration compatibility.

**A4 — Effect gateway:** typed adapters, prepared intents, approval gate, idempotency, external references, postcondition readback and outcome_unknown reconciliation.

**A5 — Evidence and memory:** source provenance, immutable result evidence, controlled memory promotion, retention and audit correlation.

**A6 — Specialist agents:** onboard domain agents incrementally against the common contract, beginning with read-only research/audit and low-risk commerce assistance. No agent-specific permission bypass.

**A7 — Human control plane:** owner review queue, approval snapshots, revocation, exception handling, audit explorer, mission status and cost controls.

**A8 — Cross-domain integration:** connect approved commerce, supplier, support, marketing, legal and finance projections through domain APIs. Financial writes remain separately authorized and gated.

**A9 — Operational hardening:** load/concurrency tests, threat modelling, observability, backup/recovery drills, retention review, cost ceilings and staged pilot acceptance.

## 13. Acceptance gates

A phase is complete only when applicable evidence exists: ordered migrations tested against clean and populated disposable databases; API and database authorization; concurrency, replay, payload tampering, expiry, revocation, tenant isolation and ambiguous-outcome tests; exact-commit test and CI evidence; read models showing persisted states; attributable audit evidence; and proof that no financial or public-release boundary was crossed unintentionally.

## 14. Repository evidence and status — 2026-11-15

**Repository-history correction (2026-11-15):** commit f0584ed61528e5e01cfbd81deee8105fde1258f5 briefly introduced migration 0225_ai_mission_child_effect_start_timestamp_guard.sql on the default-branch history. The subsequent commit fcdb29615cff7aefd07c7313db5720c3cac66463 explicitly reverted that migration from the default branch. A direct file lookup on fix/commission-reserve-terminal-states also returned NOT_FOUND for that migration path. Therefore migration 0225 is historical/reverted evidence only and MUST NOT be counted as present or implemented on the current working branch. Its SQL expresses a proposed execution-start/effect-intent guard, not a currently verified platform control.

**Current branch evidence limitation:** the working branch's AI platform source inventory remains incomplete. The existence and behavior of AI mission/task/dispatch/lease/effect-intent tables, server entrypoints, policy checks and tests must be established from files that actually exist on this branch before any implementation or test claim is made. The earlier migration-based baseline is superseded by this correction.

**Not established:** full agent registry, unified capability registry, complete mission state machine, every task transition, production effect-adapter coverage, universal approval workflow, memory governance, independent result verification, end-to-end specialist-agent readiness or production deployment.

**Branch safety:** keep architecture and implementation work on fix/commission-reserve-terminal-states. The default-branch history shows reverts of unplanned changes; do not place exploratory files or test fixtures on main. Do not merge or publish without explicit owner direction.

**Verification:** this document is a design artifact. No runtime code, migration, database, ledger, payout, deployment or public interface is changed by this specification. No tests are claimed as run by this document.


## Working-branch source-readiness result — 2026-11-15

See `docs/AI-AGENT-SOURCE-INVENTORY-20261115.md`. The inspected branch's root source, migration and test trees do not expose a SWENETR-owned AI-agent runtime. Vendored FNF/FNF-React/Quanta AI guides are SDK-consumption instructions, not SWENETR business-agent implementations. The root README explicitly says application source migration is incomplete. Therefore A0 source provenance/migration and platform-binding reconciliation must precede runtime implementation; no parallel orchestrator should be added to the current scaffold.


## Existing commerce command integration constraint — 2026-11-15

The source inventory maps the current `src/lib/api/commerce.functions.ts` server-function families and their observed user/merchant/owner boundaries. These are application entrypoints, not automatically safe internal agent APIs. Before agent execution, extract or define a server-only internal command/service layer that reuses existing validation and domain logic and accepts server-derived principal/capability context. Never fabricate a browser session, inject caller-selected handlers, or duplicate order/commission/referral/TAHAWY SQL in an agent adapter. Customer checkout and owner-reserved financial/policy actions remain outside autonomous agent authority.


### Mission aggregate persistence — 2026-11-16

- [x] Added migration `0206_agent_mission_lifecycle_events.sql`: append-only mission lifecycle event ledger, immutable event rows, and guarded aggregate-status transitions.
- [x] Added `sync-agent-mission-aggregate.server.ts`: derives mission state from persisted task/dependency rows, hashes the exact task snapshot, and compare-and-set updates mission status with its event in one D1 batch.
- [x] Integrated aggregate synchronization after dependency-aware mission scheduling. Scheduler now returns conflict if the aggregate cannot be persisted; dispatching remains bounded and policy-gated.
- [x] Added regression assertions that successful scheduling advances mission `queued -> running` exactly once and a scheduler replay does not duplicate dispatch or mission events.
- [ ] CI for this migration/service/scheduler/test checkpoint is pending. Local Bun execution and production D1 migration are not yet verified.

The aggregate synchronizer is server-only and does not dispatch, retry, execute, or resolve tasks. Human-review and terminal task outcomes remain subject to their existing task-level evidence gates.


- [x] Extended parent mission aggregate reconciliation to task lifecycle completion, evidence-reconciled failure, expired-lease recovery and human-review resolution. Each task transition commits first under its existing task/lease/evidence guards; the server then reconciles the parent mission and exposes `missionAggregateSync` as updated/unchanged/pending rather than misreporting task success if aggregate persistence is unavailable.
- [x] Added regression assertions for a completed task advancing its mission to `succeeded`, a pre-execution expired task advancing the mission to `failed`, and human review resolution advancing/retaining the correct aggregate state.


### Deferred-work mission transition correction — 2026-11-16

- [x] Added migration `0207_agent_mission_deferred_work_transition.sql` to permit `running -> ready` when the active batch has ended but queued/deferred tasks remain.
- [x] Added a regression test that starts with a persisted `running` mission and queued task, reconciles it to `ready`, and verifies the exact append-only lifecycle event.
- [x] Kept `needs_human_review` resume semantics unchanged: no automatic transition to `ready`; any resume remains explicit and separately authorized.
- [x] CircleCI `ci/circleci: verify` passed for implementation checkpoint `1a90b4402117ebd70275240af6006102ff3713b1`. No local Bun run or production migration is claimed.


- [x] Hardened mission aggregate persistence against stale concurrent reads: the atomic compare-and-set now verifies the complete task snapshot and dependency-edge snapshot inside the update transaction before changing the mission state or appending its event. The guard uses JSON snapshot comparison rather than per-edge bind expansion, remaining bounded by the validated 100-task mission limit without approaching SQLite's bind-variable ceiling.


### Expired dispatch recovery aggregate sync — 2026-11-16

- [x] Added parent mission synchronization after an unclaimed dispatch expires. The task/dispatch/event recovery batch remains the authoritative state transition; aggregate sync is a subsequent read-model reconciliation and reports `updated`, `unchanged`, or `pending` explicitly.
- [x] Added regression assertions for a single-task mission: expired dispatch closes the task as `expired`, advances the parent mission to `failed`, and appends exactly the matching mission lifecycle event.
- [ ] CircleCI for this recovery integration pending. Local Bun and production D1 remain unverified.


### Bounded mission recovery sweep — 2026-11-16

- [x] Added `recover-expired-mission-work.server.ts`: a server-only, tenant-scoped recovery sweep requiring an authenticated scheduler principal and explicit recovery authority.
- [x] The sweep examines at most 25 records per invocation, prioritizes expired unclaimed dispatches, then expired worker leases, and invokes the existing evidence-preserving recovery primitives.
- [x] It never retries, redispatches, resumes or executes work. A lease that expired after execution began remains quarantined in `needs_human_review`.
- [x] Added tests for tenant isolation, bounded-input validation, dispatch expiry, and uncertain running-lease quarantine with parent mission reconciliation.
- [ ] CircleCI for this sweep and regression suite pending. No local Bun run or production scheduler wiring is claimed.


### Scheduled recovery Worker entry — 2026-11-16

- [x] Added a scheduled Worker handler to `src/server.ts`. It is inert unless `SWENETR_AGENT_RECOVERY_SCHEDULE_ENABLED=true` and the D1 binding are both present; HTTP requests cannot invoke this handler.
- [x] Added `run-scheduled-mission-recovery.server.ts`, which discovers tenant IDs from persisted expired work, processes tenants sequentially, and enforces a global maximum of 25 recoveries per invocation.
- [x] Added tests for persisted-work discovery, global batch bound and invalid batch rejection.
- [ ] Production cron trigger and feature flag are intentionally not activated. The deployment pipeline generates its own Wrangler configuration and ignores repository-local Wrangler settings; platform deployment metadata must explicitly support scheduled triggers before activation.
- [ ] CI for the scheduled Worker entry pending. No production binding or cron configuration changed.


### Scheduled recovery fairness correction — 2026-11-16

- [x] Recovery candidate selection is now global across tenants and ordered by oldest expiry, with a hard invocation cap. It no longer enumerates a fixed lexical subset of tenant IDs or lets one tenant's backlog monopolize the batch.
- [ ] CI for the fairness correction pending.


### Owner runtime health read model — 2026-11-16

- [x] Added `read-agent-runtime-health.server.ts`: owner-authorized, read-only operational snapshot using aggregate counts only. It exposes no task/workload identifiers, tenant IDs, payloads, credentials or provider data.
- [x] Signals include active agents/workloads, queued and active tasks, stale running heartbeats, expired dispatches/leases, human-review tasks, approval-pending effects, unknown effect outcomes and failed missions.
- [x] Health classification distinguishes `healthy`, `degraded` and `attention_required`; an unknown external-effect outcome or human-review task is never hidden inside a healthy state.
- [x] Workload counts include only workloads whose parent agent is currently active. Heartbeat staleness threshold is bounded to 30–3600 seconds.
- [x] Added regression coverage for owner authorization, aggregate-only output, baseline health and invalid thresholds.
- [ ] CI for this health read model pending. No owner UI route, production scheduler activation or production D1 change is included.


### Owner control-center health integration — 2026-11-16

- [x] Exposed the aggregate health read model through an owner-authenticated GET server function. Owner identity is derived from the existing protected session + `SWENETR_OWNER_USER_ID` check; no client-supplied principal or permission flag is trusted.
- [x] Added the operational health panel to `/agents`, including manual refresh, timestamp, status classification and bounded aggregate counters.
- [x] The UI explicitly states that these are database/runtime-ledger indicators, not live external-provider connectivity checks. No polling, scheduler activation or external effects are enabled.
- [x] Branch-head CI verification: the owner control-center health integration is included in the verified branch state at `f05bd13b8223d0cf227263411d85b2115c6a816a` (`ci/circleci: verify` success).


### Failure-pattern and queue-aging signals — 2026-11-16

- [x] Extended the owner health snapshot with the count of agents having at least three failed-task events in the rolling hour. The signal is derived from append-only task events grouped by assigned agent; it is a detection signal, not an automated accusation or agent suspension.
- [x] Added oldest human-review task age and oldest pending approval age, both computed from persisted timestamps and clamped to nonnegative values.
- [x] Repeated failures and approvals pending longer than one hour mark the aggregate health as degraded. Existing human-review and unknown-effect outcomes continue to require attention.
- [x] Exposed the new aggregate signals in the owner `/agents` panel, with queue ages displayed in minutes.
- [x] Regression coverage added for the rolling-hour repeated-failure threshold and healthy zero-value queue metrics.
- [x] The failure-pattern and queue-aging extension is included in the verified branch state at `f05bd13b8223d0cf227263411d85b2115c6a816a` (`ci/circleci: verify` success). No automatic restart, retry, suspension, reviewer notification, effect execution or financial mutation was introduced.

### Quarantined task human-review inbox — read-only boundary (2026-11-16)

- `read-agent-task-review-inbox.server.ts` provides a bounded, read-only list of tasks in `needs_human_review`.
- Each task must match a live reviewer grant on the exact reviewer user, tenant, capability, resource type, resource ID, operation and policy version. The query excludes expired/revoked grants, self-review by the mission requester, non-human/inactive capabilities, and tasks with an unreleased lease.
- The read model returns metadata only. It never returns task input, result-vault content, effect payloads, lease tokens, credential references or provider data.
- `listMyAgentTaskReviewInbox` derives reviewer identity from the authenticated server session. The reviewer page displays this inbox separately from external-effect approvals and labels it read-only.
- Non-requester terminal review additionally requires an exact active reviewer grant and an active human-review capability; a boolean permission flag alone is insufficient.
- Resolution controls are intentionally absent. The terminal-resolution service still requires trusted reconciliation evidence and is not exposed through a production route. No task is failed, cancelled, resumed or redispatched by this inbox.
- No migration, production D1 change, scheduler activation or external effect was introduced.


### HR0 task-review source audit — 2026-11-16

- [x] Inspected the task-review inbox, task resolver, expired-lease recovery, effect-attempt recovery, effect readback orchestration, mission aggregate synchronizer, task state machine, relevant migrations and persistent-runtime regression suite.
- [x] Corrected a self-review authorization defect: the mission requester can no longer resolve their own quarantined task, even if an exact reviewer grant exists; every resolver must pass an independent live exact-scope reviewer grant before evidence verification.
- [x] Added a regression case asserting self-review is rejected before the evidence verifier runs and the task remains quarantined.
- [x] Recorded the bounded findings and remaining gates in `docs/AI-AGENT-HR0-SOURCE-AUDIT-20261116.md`.
- [x] CircleCI passed for service-only correction `80acdf03d7467b84f2ef164d529b974eaec2e727`.
- [ ] CircleCI failed for follow-up regression-test commit `a8c30293bce5ba670aacf9911170810e730618fa`; failure cause is not yet established and the test is not counted as passed.
- [ ] Task-level evidence aggregation across every effect attempt is not implemented. The existing boolean evidence-verifier callback remains an internal trust boundary and must not be exposed to request data.
- [ ] No resolution UI/API route, resume workflow, external adapter execution, production migration or cron activation is enabled.

- [x] Simplified the regression fixture to isolate the original requester-without-grant bypass; replacement test commit: `fc2bbca059898f63c003af307feda0080da1e639`.
- [ ] CI status for the replacement regression-test commit had not yet been reported at the latest check. See `docs/AI-AGENT-HR0-SOURCE-AUDIT-20261116.md` for the chronology; no test-pass claim is made.


### HR1 task-level reconciliation evidence contract — 2026-11-16

- [x] Defined the canonical task-level evidence snapshot across every effect intent, execution attempt, verifier observation, dispatch and lease; one per-effect success/negative observation cannot stand in for complete task reconciliation.
- [x] Defined fail-closed aggregate classifications: `no_effect_proven`, `all_effects_applied`, `partial_effects`, `outcome_unknown`, `integrity_error` and `no_effects_prepared`.
- [x] Specified provider consistency requirements, immutable/versioned evidence snapshots, invalidation triggers, exact reviewer decision binding and acceptance tests.
- [x] Documented the contract in `docs/AI-AGENT-HR1-TASK-RECONCILIATION-EVIDENCE-CONTRACT-20261116.md`.
- [x] CircleCI passed for the self-review regression test commit `fc2bbca059898f63c003af307feda0080da1e639`.
- [ ] HR1 is a design artifact only; no schema, snapshot query, adapter, resolver rewrite or decision UI has been implemented. HR2a–HR4 remain open.


### HR2a — immutable reconciliation persistence foundation — 2026-11-16

- [x] Added migration `0208_agent_task_reconciliation_evidence.sql` with task-scoped reconciliation cases, immutable/versioned evidence snapshots, append-only case events, exact quarantined-task/tenant/mission binding, monotonic evidence versions, and fail-closed case status advancement.
- [x] Only `no_effect_proven` and `no_effects_prepared` snapshots advance a case to `ready_for_review`; applied, partial, unknown and integrity-error classifications remain blocked.
- [x] Added SQLite coverage for exact quarantined task binding, cross-tenant rejection, non-quarantined rejection, immutable snapshots/events, version sequencing, stale task version and changed input hash rejection, and blocked unknown/partial evidence.
- [x] CircleCI `verify` passed for commit `0bb86cff3dc61077f9465625aabcb6a82258d59f`.
- [x] The initial HR2b reader attempts in commits `c929244cb214198a2bb071159bc7c25a17931e49` and `74d59b47ccd892c8476bd9b59aa04dba3db3c623` failed CI and were reverted in `947fcaed9f2283d267602cc63f617c1fc061999d`; this history is retained as failed iteration evidence, not as current implementation.
- [x] HR2b was subsequently reimplemented and verified; see the HR2b section below.
- [ ] No reconciliation decision route, task retry/resume, provider call, production D1 migration or public deployment was enabled.


### HR2b — read-only task evidence aggregation — 2026-11-16 (verification pending)

- [x] Added `src/lib/agents/read-agent-task-reconciliation-evidence.server.ts` as a read-only aggregator over the quarantined task, effect intents, execution attempts, verifier observations, task leases and dispatches.
- [x] The aggregator validates task/mission tenant agreement, task input digest, effect and payload digests, attempt-to-lease identity/generation, and verification-to-effect digest binding.
- [x] The aggregate is fail-closed: `confirmed_not_applied` is not treated as retry authorization or proof of no effect; a committed effect requires matching attempt outcome, external reference and `confirmed_applied` evidence; unknown and conflicting states remain blocked.
- [x] The returned evidence document is canonicalized and SHA-256 digested. The module performs no writes and does not invoke providers.
- [x] Added tests for deterministic empty-effect quarantine snapshots, request validation, and the absence of snapshot/case writes from the read path.
- [x] CircleCI `verify` passed for implementation-and-test commit `b9d61f900d54b41e8f999d76ba9c5ffa1f9892ac`.
- [ ] Local Bun test/typecheck was not run in this environment; CI is the verification evidence for this commit.

#### Evidence-model constraint discovered during HR2b

- The current migration `0200_agent_effect_execution_attempts.sql` declares `effect_id TEXT NOT NULL UNIQUE`; therefore the persisted model currently allows at most one execution-attempt row per effect intent.
- HR1's canonical contract speaks about collecting every attempt, but the present schema cannot represent multiple attempts for one effect. The reader currently preserves all persisted rows it receives, while the data model itself remains one-attempt-per-effect.
- Before permitting any retry or multi-attempt execution design, a separate architecture decision and migration must define attempt numbering, lease-generation binding, idempotency, and the no-blind-retry invariant. No such permission is introduced by HR2b.


- [x] Follow-up architecture documentation commit `d81adea612482c8415713955eaf4eb932add249e` also passed CircleCI `verify`.
- [x] Added integration assertions to the existing persisted execution lifecycle fixture: an abandoned attempt remains `outcome_unknown`; after a valid independent `confirmed_applied` verifier observation, the effect is assessed as applied while the task aggregate remains `partial_effects` because another prepared effect has not been applied. CircleCI passed for the coverage commit `66ca6dd69c06df08a1acc234fe96f0d0546379e0`.
- [x] Added read-only aggregation fixtures for `no_effect_proven` (prepared effect fenced by lease release, with zero execution attempts) and `integrity_error` (legacy effect policy-version mismatch); both classifications are asserted at the reader boundary. Persisted snapshot-writer acceptance is also covered: `no_effect_proven` advances to `ready_for_review`, while `integrity_error` is persisted but remains `blocked`.


- [x] Corrected two aggregation semantics: a claimed dispatch is not counted as an unclaimed live dispatch; a persisted independent `confirmed_applied` observation on an `outcome_unknown` attempt is recognized as applied evidence pending finalization, rather than misclassified as an integrity error. Correction commit `13ddd4512c77366dea69a638c29f323dab67e821` passed CircleCI.
- [x] Integration test commit `66ca6dd69c06df08a1acc234fe96f0d0546379e0` passed CircleCI `verify`.
- [x] Architecture documentation commit `62138024db123f2436e01c0526167089f8513720` passed CircleCI `verify` on the latest status check.


### HR2b follow-up — atomicity and source validation — 2026-11-16

- [x] Replaced independent parallel reads with one D1 `batch()` containing task, effect/attempt/verification, lease and dispatch reads. This prevents a digest from combining task state from one instant with execution evidence from another.
- [x] Added regression coverage asserting the reader issues exactly one atomic batch and remains read-only.
- [x] Rejects malformed lease/dispatch identity, generation, sequence and expiry data; rejects verifier observations timestamped after the requested observation time.
- [x] Corrected the observation interval so future lease/dispatch expiry deadlines are not misreported as evidence observation timestamps.
- [x] CircleCI `verify` passed for the atomic-read implementation commit `6ccf72b0a546cfcc425a87ec9958ffa3764d650b`, validation commit `ef621c17c43e0a990b83487f30c53879f3c81175`, and regression-test commit `83c39a7e3d50dcf4302f40cfda1e82376923007b`.
### HR2c — persisted evidence freshness invalidation — 2026-11-16

- [x] Added `migrations/0209_agent_reconciliation_evidence_invalidation.sql`.
- [x] A review-ready case is moved to `blocked` when its quarantined task version/status/policy changes, or when effect-intent, lease, dispatch, execution-attempt, or verifier-evidence rows are inserted or updated.
- [x] Each invalidation appends an immutable case event tied to the current evidence version and digest. Historical snapshots are retained; invalidation does not resolve the task, retry work, or authorize a provider action.
- [x] SQLite regression tests cover task-version changes and a newly inserted dispatch; both prove the case is blocked while the original snapshot remains stored.
- [x] CircleCI `verify` passed for migration/test commit `a460d4c5e7ef4c6fc296b39f3e700b59af35ae70`.
- [x] Lease INSERT and UPDATE invalidation are covered independently; both transitions block review readiness. Effect-intent INSERT (legacy row) and UPDATE invalidation are covered. CircleCI `verify` passed for lease coverage commit `d4c2d739f64825201c0e540302b162c43319a72d`, effect-intent update commit `406c522e4c4bc7f2b3686b2661231be4b94fc898`, and legacy insert commit `99a62756a0b96b8076511cdab6f200d4024b156e`.
- [x] Execution-attempt UPDATE invalidation and verifier-evidence INSERT invalidation are covered. CircleCI `verify` passed for attempt-update commit `bdb1b80a029b37c8d83f54dd949ce3c86a390d8f` and verifier-insert commit `133308698fbb73aad7b07deca5cfa00ed395c7a7`.
- [x] Reader fixtures verify `no_effect_proven` after lease fencing and `integrity_error` for a legacy policy-version mismatch; CI passed for `84485e8d464dd9f6d05162edfe7d7fd9e6803432` and `d07a90ff34b7db9d932c95a5a81cebe77b7d1535`.
- [x] Persisted snapshot-writer acceptance tests now cover both `no_effect_proven` (ready for independent human review) and `integrity_error` (blocked); CircleCI `verify` passed for commit `c853a8b58c2d23943f712a2de90a7a059296ed10`. The first combined fixture on `e5cd5cb0df3e8225c070cd7aef4e194c2160297e` failed; it was replaced by two isolated fixtures, and the corrected commit passed.
- [x] Execution-attempt INSERT invalidation is now covered with a legacy-row fixture: the test fences the lease, quarantines the task, creates a review-ready no-effect snapshot, then simulates a legacy writer bypassing the normal execution-attempt insert guard. The INSERT invalidation trigger blocks the case and records `agent_effect_execution_attempts_changed`; CircleCI `verify` passed for `ed9e5ac15875aa3785cf3e94bbfa17fe3db1a5d1`. This verifies the defensive invalidation trigger, not authorization to create attempts after quarantine.
- [x] Verifier-evidence UPDATE is intentionally rejected by the immutable-evidence guard (existing regression test); normal UPDATE cannot reach the defensive invalidation trigger. New verifier observations are append-only INSERTs and are covered. Keep the UPDATE invalidation trigger only as defense-in-depth for legacy/guard-bypassing writes; do not weaken evidence immutability to make it reachable.
- [x] HR2c source-mutation invalidation coverage is complete for task, effect intent, lease, dispatch, execution-attempt INSERT/UPDATE and verifier-evidence INSERT. Verifier-evidence UPDATE is guarded by immutability and remains defense-in-depth only. Remaining architectural limitation: `agent_effect_execution_attempts.effect_id` is UNIQUE, so the schema still permits only one attempt per effect; retries/multiple attempts require a separate approved migration and idempotency design. All HR2c code and documentation commits passed CircleCI `verify` at exact commit heads.
- [x] Added the ordered HR3 resolution-service implementation plan in [AI-AGENT-HR3-RESOLUTION-SERVICE-PLAN-20261116.md](./AI-AGENT-HR3-RESOLUTION-SERVICE-PLAN-20261116.md).
- [x] HR3a snapshot persistence is implemented in `src/lib/agents/persist-agent-task-reconciliation-evidence.server.ts`. It derives evidence exclusively from the read-only HR2b aggregator, persists immutable versioned snapshots and case events in one D1 batch, and treats idempotent replays and concurrent conflicts explicitly. SQLite coverage includes `no_effects_prepared` readiness, idempotent replay, and `outcome_unknown` remaining blocked. CircleCI `verify` passed at `73a3b1b5e0615c65ecc6471f216db6f736306d2c`.
- [x] HR3b server-owned persisted-snapshot verifier implemented in `src/lib/agents/verify-agent-task-reconciliation-snapshot.server.ts`. It binds exact case/task/version/hash, checks current review readiness and active-lease fencing, verifies the immutable JSON digest, and re-derives evidence at the original observation boundary. Tests cover successful verification, wrong-hash conflict and source-change invalidation; CircleCI `verify` passed at `d749ee9d07d758af542cb00082936393bf763e1a` and again after restoring the known-good verifier source at `f89cf2e755dc576b61bead2b8395b79a4705c5a7`.
- [x] HR3c secure resolution path is implemented as `src/lib/agents/resolve-agent-task-review-from-snapshot.server.ts`, with repository migration `migrations/0210_agent_task_review_requires_persisted_reconciliation.sql`. The database requires exact current no-effect evidence and a live scoped reviewer grant, and prevents a reconciliation case from resolving without a matching immutable review record. Positive-path resolution test passed at `9da6817c258d8a7679b2495abe2e2063588c0120`; rejection of unbound review records/case transitions passed at `be54e3cd2e330908dbce767140d689c02c5e5929`.
- [x] HR3c replay and reviewer-security regressions now pass: same-key replay returns `already_resolved` without a duplicate record; requester self-review and revoked reviewer grants are rejected without changing task state. CircleCI `verify` passed at `72cf5c1b887d701c17d07edf6ae788b1230502e3` and `62f722c46030ac8e3293a3ace19a4cb73e29e60c`.
- [x] HR3c conflicting-payload idempotency and concurrent-reviewer tests now pass: altered details under the same key conflict, and competing requests create exactly one terminal review record. CircleCI `verify` passed at `56a546dd7d10c4c7940e64d7486874e31ff894e8` and `f025f4cb9de98c52342af0c9862bab14ff812555`.
- [x] HR3c service/database gate is closed. The application server, agent API functions and both agent routes were inspected: none imports or calls either terminal resolver. The task-review inbox remains read-only; there is no production resolution route to cut over. The legacy Boolean-callback resolver is marked deprecated and remains for historical tests only. The new persisted-snapshot resolver is not route-exposed.
- [ ] Production route exposure remains a separate explicit approval. Migration 0210 is repository-only and has not been applied to production D1. No retry, redispatch, or provider action has been introduced.
- Note: A separate verifier evidence-count tightening attempt failed CI without accessible logs and was reverted; do not infer its cause.
- [x] HR4 read-only task-review detail is implemented: the server derives reviewer identity, checks exact live grant scope and task/mission tenant consistency, returns only allowlisted task/case/snapshot metadata plus a bounded 20-event timeline, verifies the current snapshot pointer/hash pair, and the `/agent-approvals` task section displays it without task decision controls. Tests cover exact reviewer access, payload/evidence JSON exclusion, absent evidence, blocked evidence and active-lease denial. CircleCI `verify` passed at `7ffe1069a3e17756b9d39a95a694096f8066d4e8`; final UI refinement passed at `dcdc864380c6bc8b639765f36471162876e5801e`; pointer/hash consistency passed at `a2b51c44e9f0ebad9478f94d58de3fc58241b9ea`; UI no-decision-control contract passed at `c0e57333c226549211098182cb8c659379bd5b56`.
- [x] HR4 remains read-only; no task-resolution route has been exposed. No production D1 migration was needed.


### Runtime health aggregation correction — 2026-11-16

- [x] Excluded tasks without an assigned agent from the rolling-hour repeated-failure agent count. Unassigned failures remain visible through the general task/mission counters but can no longer be misrepresented as one repeatedly failing agent.
- [x] CircleCI `verify` passed for exact branch commit `f05bd13b8223d0cf227263411d85b2115c6a816a`.


### Scheduled secret quarantine retry extension — 2026-11-17

- [x] Added a separate, explicitly gated scheduled cleanup path for pending workload and verifier secret-quarantine records. The coordinator processes at most 25 oldest pending references per invocation and isolates per-record failures.
- [x] Added per-reference expiring D1 leases with random-token release fencing. Both retry services return `in_progress` when another worker owns a live lease; expired claims can be reclaimed after worker interruption.
- [x] Added integration races for both workload and verifier cleanup, plus coordinator tests across both quarantine families.
- [x] The scheduled handler requires `SWENETR_AGENT_SECRET_QUARANTINE_RETRY_ENABLED=true`, D1, `SWENETR_OWNER_USER_ID`, and configured envelope-key bindings. It is independent of the existing mission-recovery feature flag.
- [ ] The platform deployment pipeline generates its own Wrangler configuration and currently has no repository evidence of scheduled-trigger metadata support. Therefore no cron trigger or feature flag is enabled; scheduled execution is implemented but not activated.
- [ ] Hosted D1 lease/transaction semantics and a non-production Secrets Store crash/retry rehearsal remain open.
- [x] Exact-head CircleCI `ci/circleci: verify` passed for `a2e8a8f092ea5a0d44d2cc0b17bb5572b4b56255`.


## 9A. Canonical financial precision boundary — 2026-11-27

Agents must not describe TAHAWY as an independent currency, wallet or parallel commission ledger. It is exact precision within the original live-currency context: 100,000,000 TAHAWY equals one smallest currency unit. Commission calculations and reports remain in transaction currency; FX is only an indicative foreign-product display facility. No agent may perform FX-based commission valuation, wallet conversion, TAHAWY conversion, or journal posting.

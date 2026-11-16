# SWENETR AI Agent Platform — Implementation Blueprint (1–8)
**Date:** 2026-11-15  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Detailed implementation contract; runtime implementation is blocked by source-provenance/source-migration readiness. This document does not claim any of the eight components is implemented.

## Purpose and completion semantics

This blueprint turns the eight requested platform components into one implementable system. It is subordinate to `AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md` and preserves existing SWENETR commerce, identity, commission, referral, TAHAWY and ledger rules.

A component is not complete merely because its schema, UI, prompt, document or stub exists. Completion requires: source-integrated implementation on the authoritative application revision; server-side authorization; migration compatibility; deterministic state transitions; automated positive and negative tests; concurrency/replay/revocation tests where applicable; exact-head CI success; and evidence that reserved financial/public-release boundaries remain closed.

## Shared implementation rules

1. One control plane and one canonical identity/policy model. Specialist agents are bounded workers, not independent authorities.
2. All caller identity and capabilities are derived from authenticated server context. Never accept agent ID, owner ID, role, tenant, approval state or capability claims as trusted client input.
3. Agent adapters call server-only domain commands. They must not fabricate TanStack sessions, call browser-facing server functions as an impersonation shortcut, issue raw SQL, or copy commerce SQL.
4. No agent can autonomously place customer orders, commit supplier purchases, publish public content, alter commission policy, post ledger entries, release reserves, pay rewards, move currency, issue/convert TAHAWY or change legal status.
5. Financial calculations and attribution remain deterministic commerce-domain policy. The agent layer may read approved projections, explain results and prepare exception cases.
6. Every state-changing external effect is prepared as an inert intent, then re-authorized immediately before execution. Unknown outcomes require authoritative readback, never blind replay.
7. Agent output is untrusted until schema-validated and independently verified according to risk.
8. Every material event is attributable, correlated, append-only and retained under an explicit data policy.
9. Use the existing database and platform binding strategy only after the authoritative application source and actual deployment bindings are reconciled. Do not assume a Durable Object, queue, KV namespace or separate D1 exists.
10. No deploy, public release, secret change, production migration or financial action is authorized by this blueprint.

## 1. Agent Identity & Capability Registry

**Purpose:** Establish authenticated workload identities for agents and a central, versioned capability catalogue.

**Required records/contracts:**
- Agent definition: stable agent ID, name, domain, owner team/system, version, lifecycle state, purpose, input/output schema versions, risk ceiling, allowed tool adapters, health state and effective dates.
- Workload identity: non-human principal ID, credential/key reference (never the secret), issuer, audience, rotation version, expiry and revocation state.
- Capability definition: stable capability ID, resource type, operation, data classification, risk tier, allowed constraints, approval class and policy version.
- Delegation grant: delegator principal, delegate agent, parent task/mission, capability subset, resource scope, not-before/expiry and revocation reason.
- Registry audit event: actor, change, before/after version references, reason and timestamp.

**Enforcement:** An agent identity is not a user account. Registry records cannot grant owner status. Capability resolution is server-side, deny-by-default, resource-scoped, tenant-scoped, time-bounded and policy-versioned. Child tasks may only receive a subset of parent capabilities. Revocation must invalidate pending dispatches, leases and unexecuted effects.

**Acceptance tests:** unknown/disabled agent denied; expired/revoked identity denied; forged agent ID ignored; cross-tenant resource denied; capability escalation rejected; child scope widening rejected; stale policy version re-evaluated; secret values absent from logs and repository.

**Status:** Partially implemented at the pure-policy layer: `src/lib/agents/capability-policy.ts` provides exact-scope grant evaluation and non-escalating delegation checks, with `tests/agent-capability-policy.test.ts`. Additive persistence schema now exists in `migrations/0185_agent_control_plane_identity_and_policy.sql` for the agent registry, workload identity references, versioned capabilities, scoped grants and policy decisions, with DB-side revocation guards. The server registry API, workload credential verification, identity lifecycle service and transactional policy-change audit workflow are NOT implemented. Exact-head CI status is tracked separately; no production or platform identity is established by this helper.

## 2. Unified Mission Orchestrator

**Purpose:** Convert an authorized objective into a bounded mission and dependency graph, coordinate specialists, and report partial or terminal outcomes.

**Mission contract:** mission ID, tenant, initiating principal, objective, constraints, success criteria, risk tier, policy version, deadline, budget/cost ceiling, plan version, parent reference, status and terminal summary.

**Planner contract:** typed task nodes, dependency edges, input/output schema, designated agent/service, required capabilities, expected evidence, retry policy, timeout and prohibited outcomes. The planner may recommend alternatives but cannot remove constraints, increase authority or self-approve.

**Lifecycle:** draft → planned → authorized → running → succeeded / partially_succeeded / failed / cancelled / needs_human_review. A mission becomes authorized only after policy evaluation and any required human approval. Child completion is aggregated without hiding failed, denied, abstained or unresolved tasks.

**Controls:** bounded fan-out/depth; cycle rejection; deterministic plan versioning; deadline propagation; cancellation propagation; budget accounting; duplicate mission idempotency; no hidden recursive delegation; explicit human clarification when required inputs are missing.

**Acceptance tests:** cyclic graph rejected; dependency order preserved; parent cancellation blocks children; partial result remains partial; plan mutation invalidates prior authorization; retries do not duplicate effects; budget/deadline exhaustion stops dispatch.

**Status:** Partially implemented at the pure state-contract layer: `src/lib/agents/mission-state-machine.ts` and `tests/agent-mission-state-machine.test.ts` enforce transition evidence and terminal aggregation. Persistent mission planning, dependency graph, orchestration, authorization persistence, budgets/deadlines and cancellation propagation remain NOT implemented.

## 3. Task Dispatch & Execution Runtime

**Purpose:** Reliably claim, execute, heartbeat, retry and close tasks without duplicate workers or stale execution.

**Task contract:** task/mission/parent IDs, immutable input hash and schema version, assigned agent, capability references, resource scope, policy version, attempt limit, deadline, idempotency key and status.

**Dispatch contract:** dispatch ID, task version, target workload identity, queue/claim state, attempt number, created/claimed timestamps and rejection reason.

**Execution lease:** execution ID, worker identity, lease token reference, lease expiry, heartbeat, start boundary, runtime version and terminal timestamp. Lease acquisition/renewal/release must use atomic compare-and-set or a database uniqueness/transaction strategy proven on the actual platform.

**Lifecycle:** queued → policy_checked → dispatched → claimed → running → succeeded / failed / denied / expired / cancelled / abstained / needs_human_review. Each retry creates a new attempt while retaining prior attempt evidence. Expired or superseded workers cannot prepare effects.

**Acceptance tests:** two workers race to claim; only one wins; stale lease renewal rejected; worker crashes after start; heartbeat expires; retry retains history; cancellation races with claim; delayed worker cannot commit; duplicate delivery is idempotent; lost acknowledgement enters readback/reconciliation.

**Status:** Partially implemented at the pure transition-contract layer: `src/lib/agents/task-execution-state-machine.ts` validates dispatch/claim/lease/execution/result/expiry/cancellation/human-review transitions with focused tests. Persistent dispatch records, queue/claim mechanism, atomic lease acquisition/heartbeat, Worker execution, crash recovery and authoritative outcome readback remain NOT implemented; platform manifest currently does not opt into KV or Durable Objects, and no queue binding is established.

## 4. Permission & Approval Engine

**Purpose:** Centrally evaluate capabilities, risk and human approvals before every protected action.

**Decision input:** authenticated principal, agent, tenant, capability, resource, operation, data classification, mission/task/parent scope, policy version, risk tier, context evidence and requested expiry.

**Decision output:** allow/deny/needs_approval, reason code, constraints, policy version, decision ID and expiry. A denial is auditable. Missing or contradictory facts fail closed.

**Approval record:** exact effect/payload hash, requester, approver identity and authority source, approval scope, decision, rationale, policy version, timestamp and expiry. Approval is bound to one immutable action; edits to payload, target, scope or policy invalidate it. The requester/agent cannot approve its own request.

**Risk mapping:** R0 public read; R1 scoped private read; R2 reversible preparation; R3 bounded reversible write; R4 material/external commitment; R5 owner-reserved/high-impact. The maximum aggregate impact applies. Payouts, wallet/currency movement, commission policy, legal activation, production/public release and irreversible deletion remain reserved.

**Acceptance tests:** no implicit role elevation; approval payload tampering rejected; expired approval rejected; approver authority checked at use time; self-approval rejected; revoked grant blocks execution; policy version drift triggers re-evaluation; R5 remains blocked without designated human authority.

**Status:** Partially implemented at the pure-evidence layer: `src/lib/agents/approval-evidence.ts` validates a trusted approval record against exact effect hash, policy version, approver separation/type/authority, decision, expiry and revocation. The schema migration also adds immutable approval records and append-only revocation events. The approval workflow/API, approver authentication, configured-owner verification at write time, signed payload creation, transactional decision audit and execution-time reauthorization remain NOT implemented. Existing owner/merchant checks remain separate domain guards.

## 5. Shared Memory & Knowledge

**Purpose:** Give agents reusable context without converting unverified model output into authoritative project or policy facts.

**Separate stores/collections:**
- Working context: task-scoped, short-lived inputs and outputs.
- Operational memory: reusable approved facts with source, scope, confidence, owner, effective date, expiry and retention.
- Policy memory: immutable/versioned owner-approved decisions, supersession links and provenance.
- Evidence index: source URI/reference, content hash, retrieval time, author/provider, verification method and access classification.

**Promotion workflow:** proposed → source_checked → sensitivity_checked → conflict_checked → approved / rejected → expired / superseded. Agents can propose, never self-promote policy memory. Conflicting facts remain visible as conflicts; do not overwrite or silently merge. User data minimization, tenant isolation, retention and deletion obligations apply.

**Acceptance tests:** unsupported model assertion cannot be promoted; source hash mismatch detected; conflicting approved policies flagged; tenant leakage denied; expired facts excluded; deletion/retention policy enforced; memory retrieval cites provenance; secret/credential content rejected.

**Status:** Specification defined. No dedicated governed SWENETR agent memory subsystem is evidenced in the inspected branch.

## 6. Independent Audit Agent

**Purpose:** Independently verify mission plans, permissions, execution evidence and domain outcomes without controlling the facts it audits.

**Separation:** Auditor receives read-only evidence and independent identity/capabilities. It must not edit source records, approve its own findings, or share the same unreviewed decision path as the executing agent. High-risk checks may require deterministic validators or a second human/control path rather than another model alone.

**Audit record:** subject mission/task/effect, scope, evidence references/hashes, checks performed, findings/severity, reproducibility data, auditor identity/version, conflicts of interest and disposition. Findings are append-only; corrections use linked resolution records.

**Checks:** capability/scope, policy version, approval binding, idempotency, effect outcome, postcondition, financial conservation evidence, privacy/data access, source provenance, test/CI evidence and boundary violations. The auditor may raise a hold/review case; it cannot release funds or rewrite ledger facts.

**Acceptance tests:** auditor cannot write audited domain tables; missing evidence yields inconclusive/hold; altered evidence hash detected; auditor identity distinct from executor for mandatory independent review; false success claim caught; findings cannot be deleted; audit re-run preserves prior result.

**Status:** Specification defined. No independent SWENETR audit runtime is evidenced in the inspected branch.

## 7. Domain Agent Integration

**Purpose:** Connect specialist agents through shared contracts while retaining existing domain ownership and deterministic business logic.

**Initial onboarding order:**
1. Read-only Knowledge/Research and Reliability/Security evidence agents.
2. Architecture/Product impact analyst.
3. Customer/Merchant Support preparation agent.
4. Commerce discovery and route recommendation agent (read-only/preparation only).
5. Merchant operations assistant (scoped, reversible actions only after approval gates).
6. Supplier/procurement preparation agent.
7. Finance reconciliation and referral/Association audit agents (read-only projections only).
8. Legal/compliance research agent (research and review preparation only).

**Adapter contract:** typed input/output schema, authenticated principal, declared capabilities, resource scope, data classification, timeout, idempotency semantics, rate/cost ceiling, error taxonomy, audit correlation and postcondition. Domain commands remain server-only and reuse current validators and domain services.

**Commerce boundaries:** preserve merchant/customer/owner guards; order placement remains user initiated; commission, referral, Association, TAHAWY, reserves, Budget Surplus and payouts remain authoritative domain/database processes. Agents cannot reproduce or override calculation formulas. Horizontal stockout eligibility and route limits remain domain-enforced.

**Acceptance tests:** cross-merchant access denied; customer PII minimized; agent cannot place order; owner-only action denied to agents; domain validation reused; no duplicated SQL; FX remains presentation-only; commission conservation unchanged; every adapter call correlated to task and audit event.

**Status:** Specification defined. Current commerce server functions are not a safe internal agent API by themselves. Internal service extraction must wait for authoritative source integration.

## 8. Executive Control Center

**Purpose:** Provide the owner/operator a truthful operational view and explicit control over missions, approvals, autonomy and emergency stop.

**Views:** mission queue and outcomes; task dependency/status; agent registry and health; pending approvals; denied/expired/unknown effects; audit findings; cost/token/tool usage; policy versions; source/CI evidence; unresolved blockers.

**Controls:** approve/reject exact effect; revoke agent/grant; pause/resume dispatch; cancel mission; set bounded autonomy/cost ceilings; open evidence and audit trail; emergency stop. The stop control blocks new dispatches and all uncommitted effects; already committed external actions are reported and handled by domain-specific compensation, not fictional rollback.

**Security:** owner/operator identity verified server-side; sensitive views least-privilege; every control action requires CSRF/origin/session protections appropriate to the framework and append-only audit. UI state is a projection, never the authority source. No secret material or unnecessary customer PII in dashboards.

**Acceptance tests:** non-owner cannot access reserved controls; emergency stop blocks queued and prepared-but-uncommitted effects; committed effects remain visible; approval action binds exact payload; stale dashboard cannot authorize; audit log records every control; cost ceiling halts dispatch; accessible mobile/desktop and Arabic/English states.

**Status:** Specification defined. UI implementation is blocked until the authoritative application source and runtime APIs are available.

## Cross-component dependency order

Identity/capability registry (1) → permission/approval engine (4) → mission orchestrator (2) → dispatch/runtime (3) → evidence/memory (5) → independent audit (6) → domain adapters (7) → executive control center (8). In practice, shared contracts and test harnesses are developed together, but no component may bypass an earlier security dependency.

## Repository readiness gate — evidence and blocker

The inspected branch's root README explicitly states that the full application source migration from the current Higgsfield project is incomplete and that the repository is not deployable until source, configuration and platform bindings are migrated and tested. The README does not identify the authoritative source repository/ref, migration commit, or source-to-target mapping. The current branch has meaningful SWENETR commerce code, but no dedicated agent runtime, agent migrations or agent-runtime tests were found in the inspected trees. The package manifest uses TanStack Start/React/Bun and Cloudflare Workers/D1 tooling; the Wrangler configuration contains placeholder resource identifiers and describes deployment-time binding injection. No queue, KV namespace or Durable Object should be assumed.

**Single required owner input to unblock code integration:** provide or authorize access to the authoritative Higgsfield/application source export or repository and its exact revision, including the source-to-GitHub migration status. If the source is already in another accessible repository, its exact owner/repository/ref is sufficient. Do not send secrets, customer exports or production database contents.

Until that source is reconciled, the safe deliverable is this complete implementation contract and a source-readiness decision—not a second runtime built against a possibly temporary scaffold.

## Current completion matrix

| Component | Specification | Runtime code | Tests on exact implementation | CI on exact implementation |
|---|---|---|---|---|
| 1 Identity & capability registry | Defined | Blocked | Not run | Not applicable |
| 2 Unified mission orchestrator | Defined | Blocked | Not run | Not applicable |
| 3 Dispatch & execution runtime | Defined | Blocked | Not run | Not applicable |
| 4 Permission & approval engine | Defined | Blocked | Not run | Not applicable |
| 5 Shared memory & knowledge | Defined | Blocked | Not run | Not applicable |
| 6 Independent audit agent | Defined | Blocked | Not run | Not applicable |
| 7 Domain agent integration | Defined | Blocked | Not run | Not applicable |
| 8 Executive control center | Defined | Blocked | Not run | Not applicable |

**Conclusion:** items 1–8 have a detailed, cross-linked implementation contract. They are not fully implemented or production-ready. Code-level completion is blocked by the missing authoritative application source/revision and platform-binding reconciliation.


### Registry API implementation status update (2026-11-15)

The initial owner-gated API slice is now present: session-derived owner verification against `SWENETR_OWNER_USER_ID`, sanitized overview, atomic draft-agent/capability creation plus audit events, and a read-only owner console route. This does not activate agents or issue credentials/grants. Credential verification, authority lifecycle, policy evaluation, approval workflow, mission/task persistence and execution runtime remain open. Exact-head CI for this slice is pending.


### Owner registry control surface update (2026-11-15)

The owner UI now creates inert draft agent/capability definitions and exposes guarded lifecycle actions. The server derives owner identity from the session and protected owner binding; lifecycle changes and their append-only audit event are batched together. Suspension/retirement/deprecation cascades revoke dependent grants. Runtime workload authentication, credential issuance, capability grant APIs, policy decision evaluation and approval verification remain NOT implemented. Latest UI/API exact-head CI must be verified separately.


### Capability authorization runtime status (2026-11-15)

A server-only authorization service now performs exact D1 grant lookup, workload/agent lifecycle revalidation, risk-ceiling enforcement, approval-class routing and atomic decision/audit persistence. Tests use an isolated SQLite adapter. It deliberately accepts only a `VerifiedAgentWorkload` contract; credential verification/token issuance and trusted middleware are NOT implemented, and this service must not be exposed to browser callers until that boundary exists.


### Authorization and task state-machine hardening (2026-11-15)

The registry enforces one active grant per exact scope. The server-only authorizer rechecks identity and capability lifecycle, risk ceiling, and grant scope; derives time server-side; and atomically stores decision/audit evidence. Task guards now permit explicit policy-denied terminal outcomes and require a human-review resolution record before resumption, re-dispatch authorization and capability revalidation; failure/cancellation from review require effect reconciliation. Workload token verification and queue/lease execution runtime remain NOT implemented.


### Workload credential verification status (2026-11-15)

A server-only verifier now checks short-lived per-workload HS256 bearer credentials against an exact issuer/audience, workload and agent identity, credential version, token time bounds and the current D1 workload lifecycle. Secret material is resolved only through an injected resolver using the credential reference from the trusted registry row; no shared/global key, issuance endpoint, or browser identity input is used. Maximum token lifetime is five minutes. Rotation is defined as a new immutable workload identity/version and secret reference, followed by exact grant provisioning and revocation of the old identity.

The verifier and isolated SQLite tests are present, but the secret resolver is not yet connected to a configured platform secret binding, the owner/credential provisioning path is not implemented, and the verifier is not wired to a live Worker route. Do not claim live workload authentication. Exact-head CI is required before the new tests are marked passing. See `docs/AI-AGENT-WORKLOAD-CREDENTIAL-SECURITY-20261115.md`.


### Credential verifier CI checkpoint — 2026-11-15

The verifier, its isolated SQLite tests, and documentation are committed. CircleCI `ci/circleci: verify` reported **failure** for commit `f78512b9f83046fcd190c20a251a904a64cfe471` ([workflow/job](https://app.circleci.com/workflow/210d5086-1279-4819-ad8d-60aa3b3ee3a9/job/a1163696-d20f-401c-bfca-4bbda964f2df)). The available GitHub status endpoint exposes only the failed state and job URL; CircleCI's detailed job output requires an authenticated session and was not accessible in this run. No failure cause is inferred. No local Bun installation is available in the current execution environment, so no substitute local test claim is made. This checkpoint remains **BLOCKED / NOT TESTED** until the failure log is inspected and the exact-head pipeline passes.


### Follow-up exact-head CI result — 2026-11-15

A subsequent full CircleCI `ci/circleci: verify` run passed for exact branch head `2009eb3afb53f9353440f1b8a5406d6829f0b9ba` ([workflow/job](https://app.circleci.com/workflow/3c1bd364-2fe6-4460-83b5-abb74ca01fcd/job/5787c854-d2d8-42de-82c0-ffcd192f428f)). This head includes the workload verifier and its tests. An earlier run on code commit `f78512b9f83046fcd190c20a251a904a64cfe471` reported failure; its detailed log was inaccessible, and the later successful full run does not identify the earlier transient cause. The exact-head configured CI gate is now **PASS**. Local Bun execution and live Worker/D1/secret-binding verification remain unperformed.


### Credential provisioning primitive (2026-11-15)

Added `src/lib/agents/provision-agent-workload-credential.server.ts` and isolated coverage in `tests/agent-workload-credential-provisioning.test.ts`. The primitive creates a random 256-bit per-workload secret, issues a short-lived HS256 token (30–300 seconds), writes the secret through an injected server-side secret-store contract, and inserts the immutable workload identity plus audit event in one D1 batch. Failed D1 batches trigger secret cleanup; failed cleanup raises a quarantine warning. Rotation allocates a new workload identity and credential version rather than mutating old identity facts. Details: `docs/AI-AGENT-CREDENTIAL-PROVISIONING-20261115.md`.

This is **CODED / CI NOT YET VERIFIED**. It is not connected to an owner endpoint, production secret store, one-time secure delivery channel, or live Worker. No workload can be provisioned operationally until those bindings and controls exist. The prior verifier CI pass at `2009eb3` predates this provisioning addition and does not cover it.


### Credential revocation primitive (2026-11-15)

Added `src/lib/agents/revoke-agent-workload-credential.server.ts`: active/suspended identity revocation and audit are committed together in D1, followed by deletion of the per-workload secret through an injected server-side store. Repeated revocation is idempotent; secret-deletion failure is surfaced for quarantine while the D1 revocation remains effective. Tests cover the lifecycle. Owner endpoint/UI, configured secret-store implementation, and exact-head CI remain open.


### Owner workload identity visibility (2026-11-15)

The owner-only control-plane overview now returns bounded workload identity metadata (workload ID, agent label, credential version, lifecycle status, validity timestamps and revocation timestamp) and the `/agents` console renders it. Secret references, token values and key material are explicitly excluded. Contract tests assert this metadata boundary. This is read-only visibility; it does not issue or revoke credentials through the UI.


### Owner capability grant lifecycle (2026-11-15)

Added owner-authenticated server functions to issue and revoke capability grants. Issuance binds an exact workload, capability, tenant, resource type/ID, operation, policy version, and validity interval; the migration's database triggers remain the authoritative guard for active identity/capability, agent risk ceiling, grant lifetime containment, duplicate active exact scope, and parent-grant non-escalation. Revocation changes only the grant status and timestamp and appends an audit event in the same D1 batch. The owner console now displays bounded grant scope metadata and offers revocation of active grants. No grant is created automatically and no task/financial/external effect is dispatched by these functions. Exact-head CI remains pending.


## Runtime verification checkpoint — 2026-11-15

The persistent task runtime now has source primitives for claim, heartbeat, validated completion, reconciled failure and expired-lease recovery. Validated outputs are isolated in migration 0187's immutable result vault; task event details contain hashes and metadata rather than raw output. Recovery does not automatically retry an expired running task.

SQLite-backed contract tests cover the above paths. CircleCI passed on code-and-test commit `33a3579cd7981b9aa53b2b3fa5c17faf64ff4d30`. This does not establish live Cloudflare D1 behavior. Authenticated Worker endpoints, mission/task orchestration, authorized result retrieval, D1 integration/concurrency testing and production secret-store wiring remain not implemented or unverified.


## Time-bound policy verification — 2026-11-15

Task claim checks the task's `not_before`, the capability grant's `not_before`, and that the allow decision was already created. Heartbeat, success and reconciled failure recheck grant start and policy-decision creation timestamps as well as expiry and exact task scope. CircleCI passed for code commit `8c7f34aabed5d8484d948909318922c46527fbd9`; live D1 remains unverified.


## Mission planning and execution boundary implementation — 2026-11-15

The working branch now contains a side-effect-free mission-plan validator with deterministic canonical JSON and topological layers; an immutable explicit task dependency graph (migration 0188); and a pure mission progress aggregator. The dependency table separates execution dependencies from the existing `parent_task_id` provenance/lineage field.

Migration 0189 persists a one-time execution-start timestamp and database triggers require a claimed-to-running transition to set it. `start-agent-task.server.ts` revalidates lease, workload, agent, exact capability grant and allow-decision scope before atomically recording execution start. Completion now rejects tasks that have not crossed this boundary.

CircleCI passed for code-and-test commit `bba186404fd4a9756615a274e921b412cd2b366a`. The current implementation is still a foundation, not a complete orchestrator: mission creation/persistence, dependency-aware dispatch scheduling, authenticated Worker endpoints, result retrieval authorization, effect gateway, and live D1/concurrency validation remain open.


## Mission creation and dispatch foundation — 2026-11-15

Added a server-only mission draft persistence service. It validates the canonical mission plan and each input/output schema, checks that assigned agents and capabilities are active and version-compatible, persists immutable task scope and multi-edge dependency records, and emits initial task evidence. Requester identity is supplied by trusted server context rather than accepted from the plan payload.

Added a dependency-aware dispatch service. It requires an authenticated workload matching the task's assigned agent, succeeded prerequisites, live task/mission/workload windows and an exact allow decision. It persists policy_checked → dispatched with a bounded dispatch lease and exact grant/policy binding. Approval-required or denied decisions do not dispatch.

Migration 0190 adds immutable per-task input schema versioning. CircleCI passed for code-and-test commit `c928310d1558724cfca2025755a9ce96332f3e56`. No authenticated Worker route exposes these functions yet; live D1 and concurrency tests remain outstanding.


## Prepared effect intent implementation — 2026-11-15

Migration 0191 adds an immutable effect-intent ledger. Each intent is bound to a running task, persisted execution-start timestamp, current lease/dispatch/workload, exact capability grant and allow decision. Payload JSON is canonical and bounded; expiry cannot exceed the authority window. Database guards enforce approval-class and approval-record binding, immutable intent facts and valid status transitions.

The server-only preparation primitive validates the lease token/generation and current authority, creates an effect digest, handles idempotent replay and atomically records the intent with audit evidence. It does not execute any adapter or external effect. CircleCI passed for code-and-test commit `8fc030c9b9939d616d5ad57e241f3062111672cf`.

Still outstanding: approval creation/resolution routes, authorized effect transition, effect execution adapters, postcondition verification/readback, ambiguous-outcome reconciliation, authenticated Worker routes and live D1/concurrency verification.


## Mission visibility and dispatch recovery

Added a tenant-scoped mission progress read model that authorizes either the original requester or a server-authorized tenant reader. It exposes operational status/counts and task keys, not mission/task input or result content. The aggregate escalates a mission when a prerequisite fails and leaves dependent tasks blocked.

Added recovery for an issued dispatch that expires before claim. It atomically closes the task and dispatch as expired and records evidence; it never retries or re-dispatches automatically. CircleCI passed on exact code-and-test commit `6b514bcb0d471b2f0e9eb55948fad7058c35e706`.


## Human-review resolution boundary — 2026-11-15

Migration 0192 records immutable human resolutions for tasks in `needs_human_review`. A server-only resolver requires a verified reviewer, tenant/requester authorization and trusted reconciliation evidence before failure/cancellation. The database rejects resolutions while a lease remains unreleased and prevents status changes without a matching immutable review record. Human-review resume is disabled until fresh authorization and dispatch can be performed.

Prepared effect intents are deliberately non-executable: the current database state machine blocks prepared → authorized and direct execution transitions until a separate approval/authorization service and adapter commit path are implemented. CircleCI passed for code-and-test commit `067e1426f0a8ce0b0b903e7a0b8b0f4d8334f875`.


## Evidence-gated human-review resolution

Added an immutable review-resolution record and a server-only resolver for terminal fail/cancel decisions. The resolver requires a verified reviewer, tenant/requester authorization, no unreleased lease and a trusted reconciliation-evidence verifier. Database triggers require the review record before status transition and block direct task resumption until fresh dispatch authorization is implemented.

CircleCI passed for code-and-test commit `9b173e83ec6c8021d6fd28de8f503dc078c40c5a`.


## Mission scheduler and result-read boundary

Added a bounded mission scheduler that selects only dependency-ready queued tasks, resolves a trusted workload for the assigned agent, and dispatches through the capability authorization service. No task execution or automatic retry is performed.

Added a distinct result-read service. It requires requester ownership or explicit server-derived task-result permission within the tenant and verifies the result hash before returning content. Reading mission progress does not grant access to result payloads.

CircleCI passed for code-and-test commit `abd733da159d86f948998f6199e69c3edff1010e`.


## Claim response ambiguity and token delivery — 2026-11-15

The claim primitive is intentionally one-shot because the raw lease token is returned once and only its SHA-256 digest is persisted. `idempotencyKey` remains the immutable claim-event correlation key; it does not implement bearer-token replay. A regression assertion verifies that a repeated claim cannot mint another lease/event and that only the token digest is stored. If a worker loses the successful claim response, it cannot recover the raw token; lease expiry and the existing recovery path determine the safe terminal/review state. A SQLite runtime scenario now simulates a lost claim response, advances time beyond lease expiry, verifies recovery to `expired` before execution, confirms lease release and rejects a repeated claim. The test is authored but has not yet been locally executed; CI verification remains pending before any Worker route is exposed.


## Human-review replay authorization hardening — 2026-11-15

The review resolver now loads the target task and enforces the reviewer's current tenant/requester authorization before checking the idempotency record. This prevents a matching replay key from disclosing a prior review result outside the caller's currently authorized scope.

**Status:** Code change committed as `a0e9917a7936fb6c5bc7fb6474a78f86a567ead6`. Regression tests for cross-tenant replay and revoked/absent review permission are still required. CircleCI status observed for this exact commit: **pending**. This is coded, not yet tested or accepted.


## Human-review replay regression coverage — 2026-11-15

The persistent task runtime test suite now includes regression cases for cross-tenant replay denial, same-tenant non-requester denial without tenant-wide review authority, and authorized idempotent replay without repeating reconciliation evidence verification.

**Verification status:** Test code committed as `4418bea2e066e6683bf3c4a8e266d236f93eafae`. CircleCI `ci/circleci: verify` was **pending** when checked. These cases are authored but not yet reported passing.


### Concurrent human-review resolution — 2026-11-15

The terminal review resolver contains the atomic persistence race: simultaneous authorized resolutions that pass the initial read/evidence checks cannot create multiple review records because the task and idempotency keys are unique. A losing transaction is returned as a typed `conflict`; the database batch remains atomic and the winning immutable review record is authoritative. A two-caller regression test has been added to the persistent task runtime suite.

**Verification:** source and test are committed on the working branch at `5398b6b78abf31a27b09389bda3f517616ac1d0b`. CircleCI `ci/circleci: verify` subsequently reported **success** for the exact code-and-test commit `5398b6b78abf31a27b09389bda3f517616ac1d0b`. The later documentation-only commit has no reported status. Local Bun execution and live D1 concurrency behavior remain unverified. No production D1 migration or live Worker operation was performed.


### Approval record orphan-prevention boundary — 2026-11-15

Approval records are now database-bound to a pre-existing pending effect intent. The guard checks exact effect digest, policy version, approval class, agent workload requester identity, and expiry containment. Since the current intent creator only supports `none/prepared`, this intentionally fails closed and does not activate the human/owner approval path. A future approval workflow must first implement a separate, fully revalidated `approval_pending` intent creator; it must not relax the existing live-lease, grant, dispatch, and policy checks. No approval route or effect executor is enabled by this migration. CircleCI `ci/circleci: verify` passed for exact migration-and-test commit `f701d24492aa91c8f3db4af5d8a0a3003381e80c`; this confirms the repository's configured CI gate, not live Cloudflare D1 behavior.


### Capability-declared approval pending intent creation — 2026-11-15

The effect-intent preparation boundary now supports policy-declared `human` and `owner` approval classes by creating an immutable `approval_pending` intent, while preserving the full live running lease, dispatch, workload, grant, capability and allow-decision checks. `none` remains `prepared`. The service emits a distinct approval-request audit event. This does not create approval records or enable approval decisions, authorization, adapter execution, or task resume. Direct transitions from pending to authorized/executing remain blocked by the existing database update guard. Migration 0194 changes only the insert trigger's approval-class/status clause; all other predicates are copied unchanged from 0191. CircleCI `ci/circleci: verify` passed for exact code-and-test commit `1c988f6cf9b6e4d2a6980e3fa590627e57018c8f`. The regression covers the `human` approval path; a dedicated positive-path test for `owner` remains outstanding.


### Owner approval decision and atomic effect transition — 2026-11-15

The first approval-decision slice is intentionally limited to `owner`-class approvals. A configured-owner server session is the sole identity source. The decision service revalidates the pending effect's live task, lease, dispatch, workload, agent, grant, capability and policy state; rejects self-approval where the mission requester is the same owner; records immutable approval evidence; and writes an audit event. Migration 0195 enforces current authority at the database boundary, one decision per effect digest, and an atomic post-insert transition: approved `approval_pending → authorized`, rejected `approval_pending → rejected`. At the time of this owner-only slice, human-class approvals were still blocked; migration 0198 and the subsequent server functions now implement tenant-scoped human reviewer grants and decisions. Adapter execution, postcondition checks, and task resume remain separate gates.


The owner decision endpoint's idempotent replay is resolved before pending-state checks, preserving deterministic retries after the first decision has transitioned the effect. New decisions also revalidate that the task's current lease is the exact lease bound to the effect and that the task deadline covers the effect expiry.


### Owner approval revocation

An owner may revoke an approved effect only before it enters `executing`. Migration 0196 requires the effect to remain `authorized`, binds the event to its exact owner approval and effect digest, and atomically transitions the effect to `rejected`. The server endpoint derives identity from the configured-owner session, records a reason and audit event, and supports idempotent replay. An in-flight effect is not described as revoked; any future adapter must perform its own live authorization check immediately before an external call.


### Immutable approval evidence

Migration 0197 makes both approval decisions and revocation events append-only. Neither row type can be updated or deleted; corrections must be represented by permitted new events rather than rewriting prior evidence.


Verification note: CircleCI `ci/circleci: verify` passed for the exact migration-and-test commit `3e19ef59738060c8ce0b03d3f8b24b8c9c014529`. Local Bun execution and live D1 behavior remain unverified.


### Tenant-scoped human approval

Migration 0198 introduces `agent_reviewer_grants` and append-only revocation events. A grant is exact-scope: reviewer user, tenant, capability, resource type and ID, operation, policy version, and validity window. The configured owner issues/revokes grants; an authenticated user can decide only when their session matches a live grant for the exact effect. The approval row stores the grant ID, and the database rechecks all scope joins before accepting the decision.

A grant revocation invalidates approved-but-not-started effects by moving them to `rejected`; a second execution-start guard checks grant liveness immediately before the effect enters `executing`. The global commerce role enum is not expanded: reviewer authority is a separate tenant-scoped grant. No human approval API authorizes a different resource or tenant. The approval queue returns scoped metadata; the detail API returns the payload only after exact-scope and SHA-256/effect-descriptor verification. Browser review UI, adapter execution, outcome reconciliation, and task resume remain separate unimplemented gates.

Verification: CircleCI passed for code-and-test commit `9ccb0e1d66acb734cc378b881fbc7ad4ccdf6371`; the follow-up grant-revocation invalidation commit `12c04677ccf0f9acbfaf476e57775157ee872e79` was pending at documentation time. Local Bun and live D1 remain unverified.


### Human reviewer queue and proposal read integrity

The reviewer queue is metadata-only and is filtered by the authenticated reviewer's exact active grant. It excludes work requested by that same user and requires the task/lease/dispatch/workload/agent/capability/policy chain to remain live. The detail API repeats those checks, verifies the payload digest, recomputes the effect descriptor hash, and only then returns the proposal payload. Reviewer grants cannot use wildcard tenant/resource scope and are limited to 90 days. Revoking a grant writes immutable per-effect invalidation evidence and rejects approved-but-not-started effects. CircleCI passed for code-and-test commit `74a8729464c6534aea89e176e4c3c79667eebbdb` and API commit `5ba494af9576944dabc7dfe1900a030773155b58`. Browser UI, production migration, live D1 and adapter execution remain outstanding.


### Human approval UI

`/agent-approvals` renders the current user's exact-scope review queue, integrity-checked proposal detail, and approve/reject controls. The UI explicitly distinguishes approval from execution. The owner control-plane page includes reviewer-grant issuance, inventory and revocation. Route generation and CircleCI passed for reviewer page commit `6292881c673d9a754292824357fe05e94b0ee25e` and owner UI commit `06721d95cc8a88f54d1c5f246294e03809029ecb`. Notifications and direct role-aware navigation are still open; no adapter or production execution is enabled.


### Approved effect read boundary

The server-only `readAuthorizedAgentEffect` service allows a verified workload to read the approved proposal only while holding the exact live lease ID, generation and token. It revalidates all authority snapshots, approval and reviewer-grant status, then verifies the payload and descriptor hashes. Tests cover successful access, wrong token, wrong workload and revocation. CircleCI passed on `f2da599a628ce212f71f2ab34cb13d0e90cf7e69`. The service is not wired to a Worker route or adapter and performs no external effect.


### Reviewer inbox notifications

Migration 0199 adds a durable, append-only reviewer inbox linked to the exact effect and reviewer grant. Notification rows contain no proposal payload. The effect preparation path notifies all matching active reviewers in the same D1 batch; issuing a grant backfills notifications for matching pending effects. The approval center now displays unread items and opens the separate integrity-checked detail endpoint. Read acknowledgement is one-way and recipient-scoped. CircleCI passed for exact commit `e0a4ffa194b5cd65d1fdac745cf2d90174395c15`. This is in-app delivery only; email/push, background retry and production D1 migration remain outstanding.


The merchant workspace and customer account now expose a direct navigation link to the agent review center. Access remains server-authorized by the authenticated session and exact active reviewer grant; the visible link itself conveys no authority. CircleCI passed for `d1ffdf611098c365ebcc41b0b3febb6193b7b9ff`.


Notification persistence now rejects future creation timestamps and constrains the one-way read acknowledgement to the interval from notification creation through current server time. CircleCI passed for exact migration/test commit `23f8ab472380815199b9e010c6819a6e07e229e8`.


### Execution-attempt boundary and recovery

Migration 0200 adds one immutable execution-attempt identity per effect. `beginAgentEffectExecution` revalidates the approved effect through the lease-fenced read service, then atomically changes `authorized` to `executing`, inserts the unique attempt and writes an audit event. Replays require the same workload/lease/generation/idempotency key and lease-token hash; no second attempt is created.

`recoverAgentEffectExecutionAttempt` is a server-only recovery primitive requiring a verified recovery principal. It refuses recovery while the lease and authority remain live. After lease/authority invalidation it atomically records matching outcome digests on the attempt and effect as `outcome_unknown`. It never retries or infers whether the external action occurred. CircleCI passed on exact implementation/test commit `e788a09337d0ac8006b35fa48d8ef70ee608e43b`. Adapter execution, independent external readback, scheduler identity provisioning and Worker/queue wiring remain disabled.


Follow-up hardening binds execution replay to the registered agent identity and verifies that the attempt digest still matches the current effect. Recovery now revalidates all relevant authority windows and states: workload, grant, dispatch, capability, policy, approval and reviewer grant, including revocation. CircleCI passed for commits `e96086611f542a85b4ba3b8c93a554cdb17af0a4` and `6e57466e526597bb5747b1da42f1d2564333f5c8`.


Recovery time is now derived only from the server clock; callers cannot inject a timestamp to force expiry or future-date outcome evidence. CircleCI passed for exact hardening commit `5499bd9d821740e18391054bcd154d64855c9eb2`.


---

## Current implementation reconciliation — 2026-11-16

This addendum supersedes only the dated implementation-status descriptions above where newer repository evidence exists. It does not change the eight component contracts or completion criteria. All statuses below refer to the SWENETR Trade source on `fix/commission-reserve-terminal-states`; none implies production deployment.

| Component | Verified repository state as of 2026-11-16 | Still open |
|---|---|---|
| 1. Identity & capability registry | Persistent registry/grant/policy schema; exact-scope `authorizeAgentCapability`; workload bearer verification; provision/revoke primitives; atomic per-agent credential-version allocator (migration 0223); concurrent allocation, replay rejection before allocation, partial secret-write cleanup and reference-bearing quarantine tests passed CircleCI. | Platform secret-store binding, owner issuance/revocation API/UI, secure one-time credential delivery and runtime integration must be verified against the actual Worker deployment. |
| 2. Mission orchestrator | Persistent mission/task records, dependency graph, draft creation, dispatch-ready selection, progress aggregation, recovery coordinator, cancellation request/decision/quiescence/finalization services. | Full autonomous planning/orchestration, bounded cost/budget controls, scheduler/queue wiring and authoritative production runtime are not complete. |
| 3. Task dispatch & execution runtime | Persistent dispatch/claim/lease/start/heartbeat/expiry-recovery paths, immutable task result storage, one-shot effect attempts and outcome reconciliation. | No configured queue/worker execution adapter is evidenced; no external provider execution is enabled. |
| 4. Permission & approval engine | Capability policy persistence and revalidation; human/owner approval records and revocation; immutable effect intents; independent verifier evidence; HR3 cancellation controls; HR3k no-approval authorization with exact grant/policy binding and atomic audit. | Provider adapter execution, runtime integration and per-dimension exhaustive stale-authority tests remain open. HR3k final regression commit `7ffbef33f39e73ff9f899f347a2d0530a140a47e` passed CircleCI `verify`. |
| 5. Shared memory & knowledge | Existing project documentation and evidence references only. | No governed agent-memory subsystem or source-promotion workflow is evidenced. |
| 6. Independent audit agent | Trusted verifier registry, independent verification evidence, reconciliation snapshots, immutable audit records and cancellation evidence exist as control-plane primitives. | No separate autonomous audit-agent runtime is evidenced; independent provider read-back remains a fixture in the committed-effect cancellation test. |
| 7. Domain agent integration | Domain-safe read/review services and bounded internal primitives exist. | No production commerce/domain adapter for agent-originated writes is enabled. Orders, commission, referral, Association, wallet, TAHAWY and settlement boundaries remain reserved. |
| 8. Executive control center | Owner-authenticated agent/capability/workload control-plane UI and separate effect-approval workflow exist. HR4 adds a read-only quarantined-task detail view. | No task-decision controls, cancellation UI, autonomous emergency-stop orchestration or public release is authorized by this status. |

### HR3/HR4 verification boundary

- HR3i cancellation finalization preserves a committed, independently verified effect in a backend integration test; the test verifier is a schema-constrained fixture, not a live external provider call.
- HR3j source-revision ledger and request compare-and-set close the pre-insert cancellation snapshot race at repository level. The race regression isolates task-metadata mutation from mission timestamp/task-count guards; lifecycle tests assert source revision advances across dispatch, claim, task start, effect preparation, approval, attempt start, verifier evidence, commit and task completion; a dedicated migration test verifies legacy-v1 request quarantine. Exact-head CircleCI passes are recorded in the HR3j specification.
- HR3k adds migrations 0218–0221, `authorize-no-approval-agent-effect.server.ts`, and a read gate that accepts `approval_class='none'` only with immutable authorization and audit evidence bound to the exact workload, agent, lease generation, grant, policy decision and effect digests. Tests cover replay/concurrency, audit rollback, wrong principal/token, revoked grant, released lease, deprecated capability, forged audit actor, and human-effect rejection.
- HR4 `/agent-approvals` task detail is read-only. Its DTO exposes only allowlisted task/case metadata and a bounded event timeline; regression tests prove event `details_json` is not returned and expired reviewer grants are denied. It does not resolve tasks, refresh evidence, retry execution, cancel missions or invoke provider adapters. CircleCI passed for `493ce71101e319cb3a64fff5c6f078cd5cc74db3` and documentation commit `f2d59433d1827b943ecd4f99638e61c30a58a97d`; revoked-grant regression `6af5a4820c80baddc930a43040d25fd8880593e4`.

### Global rollout status

- All listed implementation and CI evidence is repository/SQLite/CircleCI evidence only.
- No production D1 migration, public deployment, queue binding, provider execution, commerce write, wallet/commission settlement, or public publication has been performed.
- Do not describe the eight-component platform as complete. Completion still requires platform-bound runtime verification, full concurrency/revocation coverage, adapter/domain acceptance tests, operational controls and explicit production rollout authorization.

### Workload credential storage decision — 2026-11-16

The owner approved provider-neutral envelope encryption for workload credentials. The target contract is AES-256-GCM with a fresh per-secret DEK and 96-bit nonce, AAD bound to immutable credential reference/workload/agent/version/schema, and a versioned root key held outside D1. D1 may persist authenticated ciphertext, wrapped DEKs, nonces, key IDs and non-secret metadata only; plaintext credentials and plaintext DEKs must never be persisted or logged. Reads fail closed on malformed envelopes, AAD mismatch, unknown key/schema, authentication failure, revoked identity or unavailable root key. Rotation and independently tested recovery are mandatory gates before production.

Cloudflare Secrets Store remains an optional candidate root-key source, not a hard dependency: official documentation currently identifies it as open beta, with a 100-secret account limit, one store per account, and static Worker bindings. No account secret, binding, API token, production D1 migration or deployment has been created. The ADR is `docs/AI-AGENT-WORKLOAD-SECRET-ENVELOPE-ENCRYPTION-ADR-20261116.md`.

Status: decision recorded; implementation and verification remain open. This does not authorize public rollout or live credential issuance.

### Workload credential envelope adapter implementation — 2026-11-16

Migration 0224 and a server-only D1 adapter now implement the approved envelope contract: AES-256-GCM, fresh per-credential DEK, distinct random 96-bit nonces for wrapping and payload encryption, AAD binding to credential reference/workload/agent/version/purpose/key ID, ciphertext-only D1 persistence, immutable envelope rows and idempotent deletion. The adapter accepts an active root key plus retiring root-key values for staged decryption during rotation. The provisioning primitive now passes exact identity/version context; the authentication resolver supplies trusted registry identity fields when resolving. Tests cover round-trip, ciphertext at rest, wrong-workload denial, deletion and staged key rotation. CircleCI `ci/circleci: verify` passed for adapter/key-rotation commit `f982038a022e928f7f8f3bfe4b75c3f674894216` and exact test commit `dd29ca5f1fd555d4ee21d8981ff52effbc7b19fb`.

Remaining gates: actual server-side secret binding and Worker/D1 runtime test, independent root-key recovery validation, bounded rewrap/retirement implementation, security review, and eventual owner-authenticated one-time delivery. No production resources or deployment have been created.

## Dated implementation-status delta — 2026-11-16

This addendum supersedes only the affected status statements above; the original component requirements and non-goals remain in force. It does not imply that the eight-component platform is complete.

### Component 1 — Agent identity, capability and credential control

- [x] Persistent registry, workload identity, versioned capability and scoped grant foundations are present in migration 0185.
- [x] Server-side workload bearer verification checks the trusted D1 identity, agent lifecycle, issuer/audience, validity interval and exact credential version.
- [x] Credential issuance/revocation primitives, monotonic per-agent version allocation, replay rejection, partial-write cleanup and retryable revocation cleanup are implemented and covered by tests.
- [x] Migration 0224 and the D1 AES-256-GCM envelope adapter persist ciphertext/wrapped DEKs and non-secret metadata only; AAD binds the credential reference, workload, agent and version.
- [x] Staged old/new root-key reads and bounded DEK rewrap are implemented. Rewrap replacement is conditional on the matching row still existing, preventing concurrent deletion from being undone.
- [ ] Production root-key provider/binding, independent key-recovery drill, owner issuance/revocation API, one-time credential delivery, actual Worker/D1 integration and production migration remain open.

### Component 2 — Mission orchestration and cancellation safety

- [x] Persistent mission/task runtime foundations, task evidence reconciliation, cancellation request/decision/quiescence/finalization services and source-revision invalidation are implemented in additive migrations and server-only services.
- [x] Cancellation finalization requires an approved decision, execution fence, ready quiescence evidence, exact current source snapshot and independently verified effects; committed verified effects remain preserved.
- [ ] Full autonomous orchestration, production queue/worker bindings, provider-backed effect readback and live runtime deployment remain open. A test fixture that simulates provider read-back is not evidence of a live external provider integration.

### Verification and deployment boundary

- Exact-head CircleCI `ci/circleci: verify` passed for credential-envelope AAD/rewrap hardening commit `19800d58a4ea2869e9a949c119559fdf7a43bafc`, race regression commits `49b87227c46d94bf926a528fdfc244641618b419` and `19eb4890253d6530a6834c2fb8053f1524771a0e`, and the corresponding credential checkpoint update `2822cbf14f31aa6133ffeb9311294c1bc2c13477`.
- The credential provisioning and control-plane checkpoint documents are the detailed source of truth for credential-specific implementation evidence and outstanding gates.
- No production secret, binding, D1 migration, public release, deployment, or live workload credential issuance is authorized or claimed by this addendum.


### Component 1 — Credential runtime and owner revocation update (2026-11-16)

- [x] Added validated server-only construction of the D1 envelope adapter from protected Worker environment secrets, including bounded staged retiring-key configuration.
- [x] Added a key-independent envelope deletion adapter so credential revocation can proceed without decrypting secrets or depending on root-key availability.
- [x] Added owner-authenticated workload revocation server function; owner identity is session-derived, and the operation rejects cross-origin requests.
- [x] Added owner-console workload metadata and explicit-confirmation revocation UI. No bearer token or key material is displayed in the table.
- [x] CI passed for the runtime factory, Worker binding declarations, key config tests, revocation adapter/API/UI and same-origin guard implementation/test commits. The corresponding final checkpoint documentation CI was pending at last check.
- [ ] Owner issuance UI and one-time bearer delivery remain gated on a reviewed same-origin/CSRF policy and ephemeral-only client handling. No browser issuance endpoint has been created.
- [ ] Worker secrets have not been configured; no production D1 migration or deployment has occurred.

# SWENETR AI Agent Architecture — 2026-11-14

## Architectural decision

Build AI agents as a controlled orchestration layer over the existing capability registry, server-created task envelope, authorization preflight, strict result contract, and task/result ledgers. Do not create a second permission system, task ledger, or generic model tool gateway.

## Implemented components

- The agent registry separates agent identity, lifecycle, trust level, role assignment, and capability assignment from capability policy.
- Four specialist agents are registered: `catalog-guide`, `platform-intelligence`, `merchant-operations`, and `buyer-support`. Their adapters reuse existing commerce queries, SQL ownership filters, and explicit AI projections.
- Public catalog, public merchant directory, aggregate public statistics, merchant-owned inventory/orders/timelines, and customer-owned order history/timelines are routed through their assigned specialists by the authenticated `readAiCommerceResource` server function.
- The deterministic orchestrator accepts exactly one read capability and one resource, resolves exactly one active agent, rechecks the authenticated human principal and tenant/resource authorization, and denies ambiguous or unsupported requests.
- The active commerce-read path constructs its handler map inside the server-only `executeAiCommerceResourceRead` function from server-owned adapter factories; the map is not accepted from client request data. The transitional `dispatchAgentTask` still invokes that internal map directly and remains outside the durable mission-child execution ledger. Its presence is not proof of durable dispatch/lease/effect enforcement. Handler results are validated against the capability-specific output schema and require `sideEffectsPerformed: false`.
- State transition persistence no longer suppresses a task-event uniqueness conflict. If the append-only audit event cannot be inserted, the database batch fails and rolls back the preceding state update; a regression fixture with an occupied future event version verifies the task remains unchanged.
- Task-state transitions now enforce nondecreasing event time at the database update boundary (`julianday(updated_at) <= julianday(now)`) in addition to optimistic version checks. An out-of-order transition is rejected as a state conflict and cannot append an audit event; regression coverage verifies both the unchanged task row and event count.
- The task/result lifecycle persists successful results and reconciles terminal task state using the existing ledgers. Idempotent retries replay the exact stored task result rather than re-running the adapter.
- Dispatch enforces the immutable task deadline with an abort signal and race boundary. Caller cancellation is forwarded, its listener is removed after completion, and handler failures, policy rejections, and timeouts are reconciled to distinct terminal states.
- The bounded conversation request contract accepts message text, locale, a correlation UUID, and an optional stable request UUID. It rejects client-supplied identity, tenant, permissions, handler, tool, and SQL fields. Its normalization strips actual C0 control characters and DEL while preserving Arabic and other Unicode; embedded-control regression coverage is included.
- Intent proposals are treated as untrusted. The server-side gate intersects candidate capabilities with the registry and authenticated role, accepts only one high-confidence read capability, and requires explicit order IDs for order-timeline reads.
- `prepareAiConversationTask` composes request validation, intent gating, and the existing session-bound task factory. It takes the actor from trusted server context and a separate server-generated idempotency key; it does not trust classifier-selected agent IDs or handler implementations.
- The request correlation UUID is propagated unchanged into the generated task envelope. Correlation and idempotency remain separate fields.
- Invalid task-factory context is reported as task creation failure rather than being mislabeled as a role denial.
- `buildAiConversationAnswer` validates the result against the original task scope and capability-specific output schema before presenting it. Completed output/evidence pass through only after validation; blocked and failed responses use fixed safe messages and suppress internal diagnostics.
- `submitAiConversationRead` is now an authenticated message-to-answer server endpoint. It obtains the actor from the current session, applies an account-scoped limit of 60 submissions per 15-minute window, validates the bounded request, runs the server-only deterministic intent proposer, validates its proposal against the registry and role, creates one session-bound task, passes that exact task into the existing read executor, rechecks order ownership, dispatches the specialist, persists the result, and returns the evidence-bound answer. The client cannot submit a classifier proposal. The legacy `readAiCommerceResource` endpoint remains available and now also returns the validated answer.
- A server-only `AiConversationIntentClassifier` port separates intent proposal from the conversation endpoint. `classifyAiConversationIntentSafely` converts adapter exceptions into an empty proposal, so provider/transport/credential failures degrade to the normal clarification path without exposing diagnostics; successful output remains untrusted and is always checked by the capability gate. Its input is limited to message text and the authenticated role; its output is typed as `unknown` and remains untrusted. The current default adapter is dependency-free Arabic/English deterministic rules for a deliberately small set of catalog, merchant directory, public statistics, customer/merchant order, order timeline, and merchant inventory requests. It rejects unsupported filters rather than returning unfiltered data. This is a rules baseline, not an LLM. A future model-backed adapter can implement the same port without changing task authorization or orchestration.
- The `/ai` workspace now exposes a conversational read interface and preserves the same request UUID across ambiguous transport retries. The existing explicit capability controls and task audit/history remain available.
- `getAiAgentControlPlane` exposes a read-only owner/admin view of registered agents, capability policy, and per-capability counts from at most the latest 500 task records. `/admin/ai-agents` presents this registry and usage view; it intentionally does not mutate agent lifecycle or permissions.
- Capability registry table rows in the owner control plane use identity-plus-position keys, so duplicate capability IDs remain visible for diagnosis without React key collisions.
- Readiness also rejects structurally empty policy definitions: an agent with no allowed roles and a capability with no allowed roles, no resource types, or a blank identifier are flagged. The owner diagnostics expose these conditions rather than treating an unreachable policy as ready.
- Registry readiness now detects duplicate capability-definition IDs as a distinct integrity fault. Every agent referencing an ambiguous capability is marked not ready, global coverage fails closed, and the owner control plane exposes the duplicate-definition count and IDs.
- Owner control-plane list keys include the row index alongside registry IDs so duplicate-identity diagnostics remain renderable instead of causing React key collisions while the registry is being investigated.
- Agent-level control-plane metrics now aggregate unique capability IDs only. If registry corruption repeats a capability assignment, the displayed task totals and lifecycle counts cannot be inflated by counting the same capability twice; a focused regression test covers this defensive invariant.
- A global-coverage regression test now verifies that duplicate specialist IDs force the aggregate readiness result to fail, not merely the individual per-agent diagnostics.
- The readiness audit also detects duplicate agent identities, even when the duplicate entries point to different capabilities. Duplicate identities are configuration ambiguity because agent-level metrics and dispatch lookups depend on stable unique IDs; the owner view now labels this condition explicitly and the regression suite covers it.
- Global agent/capability readiness now also incorporates per-agent configuration failures, including references to missing capabilities and agents with no assigned capabilities. This prevents the global coverage indicator from reporting ready when a registered agent is internally misconfigured even if every declared read capability has an active assignment. A focused regression test covers missing references.
- The owner control plane now aggregates recent task counts and lifecycle outcomes per specialist agent as well as per capability. Agent-level success rates use the combined terminal outcomes across that agent's assigned capabilities, while in-flight tasks remain outside the denominator; agents with no observed terminal outcomes show no percentage rather than a misleading zero. The aggregation is derived from the same bounded, validated task sample and does not expose tenant or account identifiers.
- Control-plane task metrics now validate each persisted task envelope and lifecycle state before aggregation, separately count malformed envelopes and unknown states, report in-flight counts, and calculate success rate only across terminal outcomes. Invalid records are excluded rather than silently presented as valid activity; the denominator and 500-row sample boundary are disclosed in the owner UI.
- `evaluateAgentConfigurationReadiness` derives configuration readiness from the agent registry and capability policy. It blocks inactive agents, agents without assigned capabilities, missing capability references, non-read or execution-enabled capabilities, role-policy drift, and ambiguous assignments among active agents. Suspended/retired assignments do not create false active ambiguity. The owner API and `/admin/ai-agents` view expose the result and its reasons. This is explicitly a registry-consistency check, not a runtime health signal for workers, databases, or providers.
- Handler lookup now requires an own property on the server-supplied handler registry; inherited prototype properties cannot be mistaken for registered specialist handlers. A regression test proves an inherited handler is never invoked.
- Before a specialist handler runs, the orchestrator freezes the parsed task envelope, principal, capability list, resource list, and each resource record. The handler therefore receives an immutable scope, and result validation continues against that same frozen task object rather than a handler-mutated scope. A regression test verifies each nested boundary is frozen.
- Task lifecycle helpers now validate state values at runtime. Unknown or malformed persisted states fail closed: they cannot authorize transitions and are not misclassified as terminal. The state predicate and transition guards have focused regression coverage.
- The canonical task envelope now rejects duplicate capability IDs as well as duplicate typed resource identities. This prevents repeated policy entries from creating ambiguous task scope before routing; a focused contract regression test covers it.
- The dormant delegation-envelope contract now rejects repeated resource IDs and repeated capability IDs. This prevents ambiguous duplicated scope from entering any future delegation workflow; it does not activate agent delegation or grant authority.
- The task lifecycle now distinguishes a handler failure from a policy rejection. A new database guard migration permits a task to reach `failed` directly from `policy_checked` when the dispatcher cannot complete a handler.

## Trust boundaries

- A model or browser cannot choose an agent implementation, handler, tenant, principal, resource owner, task expiry, or capability set.
- Agent registry membership does not grant authority; task authorization remains mandatory.
- The model does not receive database access, generic tool access, or raw server functions.
- Public and tenant-scoped reads retain their existing projections and ownership predicates.
- Human session identity is mandatory. An agent principal or delegation envelope is not an active authorization path.
- Prepare/write, financial operations, approvals, publication, deployment, and production side effects remain unavailable to these specialists.

## Current integration boundary

The end-to-end authenticated message-to-answer path is now wired for a bounded read-only intent set. The server endpoint accepts only the bounded message envelope, derives identity from the session, runs the server-side deterministic intent proposer and intent gate, creates the task, and hands the exact prepared task to the existing commerce read executor. The executor performs ownership checks, deterministic specialist dispatch, result persistence and answer composition. The `/ai` workspace exposes this conversational flow.

The current default intent proposer is deterministic keyword/rule matching in Arabic and English. It is a safe functional baseline for a narrow set of intents, not a language model and not general natural-language understanding. A model-provider adapter is deliberately not configured. Unsupported or ambiguous phrasing must request clarification instead of guessing. Order-timeline requests require an explicit order ID; ownership is checked against the authenticated account before dispatch.

Conversation history/memory is not yet persisted. Each request is independently scoped; no cross-message or cross-user memory is assumed.

## Next implementation sequence

1. Implement an optional server-side model-provider adapter behind `AiConversationIntentClassifier` only after provider choice, credentials, cost limits, data minimization, timeout behavior, and deterministic fallback are established; keep its proposal untrusted.
2. Add bounded, tenant-isolated conversation context with explicit retention, deletion, and no cross-user memory reuse.
3. Extend the owner control plane with audited lifecycle/configuration changes only after a persisted policy store, approval model, and rollback behavior are specified.
4. Add verified delegation only after principal identity, capability intersection, tenant/resource inheritance, expiry, revocation, and audit evidence are enforced end-to-end.
5. Expand specialist coverage only when a bounded capability and its data projection are ready.

## Explicitly not enabled

No model-provider integration, autonomous tool discovery, agent-created capabilities, agent-to-agent delegation, writes, financial operations, approvals, publication, deployment, or production side effects are enabled by this architecture slice.

- The timeout helper now validates the supplied clock value against the same strict timezone-qualified ISO timestamp shape used by the task-state ledger. Malformed clock input is rejected before a transition attempt, keeping timeout outcomes deterministic instead of surfacing as a misleading state conflict. A focused regression test verifies that task state and event history remain unchanged.

## Verification record

- Commit `c5cbde99944c0feaac369df39afad40706e74412`: CircleCI `ci/circleci: verify` passed.
- Commit `0af283b8713e806e694745ba4d302dc5b48b6dc1`: CircleCI `ci/circleci: verify` passed after the conversation task-preparation implementation, correlation propagation, and focused tests.
- Exact head `89241fa917046d191c81a100d9e0fecfb501d27e`: CircleCI `ci/circleci: verify` passed after the integrated conversation endpoint, Arabic/English deterministic intent fallback, `/ai` conversational interface, owner control-plane UI/API, abort-listener cleanup, terminal failure-state correction, server-only classification boundary, and account-scoped rate limiting.
- Exact head `6a35bb10771d890d3e00616718e2c177b2408607`: CircleCI `ci/circleci: verify` passed after correcting C0/DEL control-character stripping in conversation input and adding an embedded-control regression test.
- Exact code head `fd2d39b601626b1f4899aa63590044a54aa2e9a2`: CircleCI `ci/circleci: verify` passed after classifier failure isolation and strict-gate regression coverage.
- Exact head `2694a68fbbd43c09e2bf0a02a363041ae898d60c`: CircleCI `ci/circleci: verify` passed after validated control-plane metrics, terminal-only success-rate calculations, data-quality accounting, UI integration, and focused tests.
- New `ai-control-plane-metrics` unit coverage verifies terminal-only success-rate calculation, in-flight exclusion, malformed-envelope and unknown-state accounting, and safe handling of arbitrary intent keys.
- New `ai-agent-configuration-readiness` unit coverage verifies current registry consistency, inactive-agent blocking, role-policy drift, duplicate active assignments, suspended-agent exclusion from active ambiguity, empty-agent rejection, unsafe capability modes, execution enablement, and missing capability references.
- Added a global capability-coverage audit to the owner control plane. It detects read capabilities with no active specialist, duplicate active assignments, and any non-read or execution-enabled capability assigned to an agent; the UI displays counts and affected capability IDs.
- Exact head `7681c51ef95b5c70278565d3c36fb53c3de463b0`: CircleCI `ci/circleci: verify` passed after agent configuration-readiness integration, owner UI reporting, and focused edge-case tests.
- No local Bun test run is claimed; verification statements refer only to the exact-head CircleCI checks.
- Pull request #75 remains Draft and unmerged.


### Unified recovery timestamp validation
- Persisted-result recovery now reuses the canonical strict calendar/timezone validator from the task-state ledger instead of maintaining a weaker duplicate parser.
- Recovery rejects impossible dates before any state transition; regression coverage confirms the persisted task remains unchanged.


### Canonical timestamp contract extraction
- Extracted strict Gregorian/timezone timestamp validation into `task-timestamp.ts`, shared by task envelopes, result envelopes, state transitions, timeout handling, and persisted-result recovery.
- Removed independent timestamp parsing from lifecycle modules so schema validation and recovery use one contract.


### Runtime agent registry immutability
- Agent definitions and their capability/role policy arrays are frozen at runtime. Compile-time readonly annotations alone do not protect exported registry objects from mutation by JavaScript consumers.
- Dispatch therefore consumes stable server-owned agent identity and policy definitions; registry lifecycle remains controlled by source configuration, not runtime mutation.


### Handler registry accessor isolation
- Orchestrator handler lookup now accepts only own data properties whose value is a function. Accessor-backed entries are treated as unavailable without invoking getters, preventing registry lookup from executing arbitrary accessor code.
- Regression coverage verifies an accessor getter is never invoked during dispatch.


### Specialist adapter boundary regression coverage
- Added direct adapter-level regression coverage for aggregate-only platform statistics, merchant inventory SQL ownership binding, buyer order-history ownership binding, and allow-listed response projections.
- Added a fail-closed assertion that a merchant resource mismatch is rejected before the adapter touches its database dependency.
- These tests exercise adapter boundaries with controlled database doubles; they do not claim live database integration or local Bun execution.


### Late-result versus timeout race regression
- Added a SQLite-backed regression that advances an active read task to `timed_out` after its immutable deadline, then attempts to persist a result whose production timestamp was otherwise within the task window.
- The database active-task trigger rejects the late insert and the result ledger remains empty. This verifies the timeout-wins branch of the persisted-result race at the database boundary.


### Order timeline ownership isolation
- Added adapter regressions for both merchant and buyer order timelines. Each asserts that SQL binds the authenticated principal and the requested order ID together, and limits returned event types to the customer/merchant-visible lifecycle allow-list.
- These tests complement the underlying SQL ownership predicates and protect against future adapter refactors that accidentally drop either scope dimension.


### Runtime capability-policy immutability
- The capability registry now freezes every policy object and its role/resource allow-lists at runtime, then freezes the exported registry and each returned registry snapshot.
- This closes the mutation path left by TypeScript `readonly`: server authorization and task construction consume stable policy definitions for the process lifetime.
- Regression coverage verifies the outer registry, returned snapshots, policy records and both allow-list arrays are frozen.


### Trusted resource-owner lookup hardening
- Authorization now resolves owner facts only from own data properties on the server-provided ownership map. Prototype-inherited entries are ignored, and accessor properties are never invoked.
- Missing or accessor-backed private-resource ownership fails closed as `resource_owner_unresolved` before capability authorization.
- Added regressions for inherited owner entries and getter-backed owner entries, including a zero-getter-invocation assertion.


### Task audit-event chronology
- State transitions now require the preceding immutable audit event timestamp to be no later than the proposed transition timestamp, in addition to the task-row chronology guard.
- The event insert is conditional on the matching prior version and timestamp. If the audit chain is missing or chronologically ahead, the atomic D1 batch fails and rolls back the state update rather than committing a state without its corresponding event.
- Regression coverage simulates an ahead-of-state legacy audit timestamp and verifies state/version/time and event count remain unchanged.


### Audit-chain prerequisite for state mutation
- The task-row UPDATE itself now requires the exact preceding audit-event version and a non-future event timestamp. This is checked before mutation, not only during the subsequent event append.
- This closes a partial-commit edge case where a missing prior event could otherwise allow the task row to advance while the append step affected zero rows.
- Added regression coverage that removes a prior event in a controlled in-memory database and verifies the task row remains unchanged.


### Audit source-state continuity
- Both the task-row update and event append now require the exact prior audit-event version, its `to_state` equal to the transition's `from` state, and a timestamp no later than the proposed transition.
- This verifies continuity of the persisted state/event chain before changing task state; missing, future-dated, or state-divergent prior events fail closed.
- Regression coverage includes missing prior events and a prior event whose state diverges from the task transition source.


### Latest audit-chain source-state continuity
- The task-row update and event append both require the exact preceding audit-event version, the event's destination state to equal the transition's declared source state, and a prior event timestamp no later than the proposed transition timestamp.
- This prevents a task row from advancing when its audit chain is missing, future-dated, or inconsistent with the declared source state. The event append repeats the same predicate inside the atomic batch as a second consistency boundary.
- Regression coverage corrupts the prior event's destination state and verifies the transition is rejected without changing the task row.

### Verification — 2026-11-14
- Exact branch head `e797fe220128cc0c6ce2032a7281bf3f6945bcf9`: CircleCI `ci/circleci: verify` passed.
- This verification refers to the remote CI result for that exact commit. No local Bun test run is claimed.
- Pull request #75 remains Draft and unmerged; no production deployment was performed.


### Localized order-timeline answers and event timestamp validation
- The deterministic conversation answer composer now derives the user-facing timeline summary from the latest validated lifecycle event, selecting by event timestamp rather than relying on database row ordering.
- Arabic and English summaries distinguish created, accepted, fulfilled, cancelled, and empty timelines; the validated event projection remains unchanged and is still returned as evidence-bound data.
- The strict result contract now requires every timeline event timestamp to satisfy the shared calendar-aware ISO timestamp validator. Malformed event dates are rejected before answer composition.
- Regression coverage includes Arabic and English summaries, out-of-order event arrays, empty timelines, and impossible calendar timestamps.
- CI status for the current code head is recorded separately in PR #75; no local Bun run is claimed.


### Localized inventory and order-history summaries
- The deterministic answer composer now summarizes merchant inventory using only validated projection fields: total listed products and the count whose stock is exactly zero. It deliberately does not invent a low-stock threshold or infer availability from product status.
- Customer and merchant order-history reads now report the number of returned orders in Arabic or English. The underlying validated order projection remains unchanged and is still included as structured data.
- Regression coverage verifies the inventory zero-stock count and both customer/merchant order-history paths. These are presentation-only changes; ownership checks, SQL projections, task evidence, and read-only execution boundaries are unchanged.


### Public read summaries and count grammar
- The deterministic conversation composer now summarizes public catalog and merchant-directory result counts, and exposes the four validated aggregate platform counters (registrations, products, orders, completed orders) without introducing additional data access.
- English singular/plural wording is selected from the returned count for catalog and order-history summaries. Arabic summaries remain localized and use only schema-validated counts.
- Added regression coverage for empty public catalog results, merchant directory counts, and aggregate platform statistics. All summaries remain presentation-only; structured projections and evidence are passed through unchanged.


### Conservative multilingual intent normalization
- The deterministic fallback normalizes Unicode compatibility forms, removes Arabic diacritics and tatweel, and folds common alef/yaa variants before matching supported intents.
- Explicitly negated display requests (English and Arabic patterns) now return no candidates instead of accidentally triggering a read operation.
- Added regression tests for diacritic-bearing Arabic platform-statistics requests and negated catalog-display requests. This remains a narrow parser improvement; it does not broaden capabilities or bypass the server policy gate.


### Arabic negation and normalized unsupported filters
- Extended conservative negation handling to common Arabic forms such as "لا أريد عرض" and "مش محتاج أشوف"; these return no intent candidates.
- Corrected unsupported-filter keywords to use the same normalized Arabic spellings as the input pipeline. This prevents a normalization step from accidentally making nearby/price/time/stock-filter requests look like supported broad directory or catalog reads.
- Added regression coverage for the additional negation forms. Existing nearest-merchant and low-stock filter tests remain part of the fallback suite.


### Duplicate capability proposal rejection
- The server-side intent gate now rejects a proposal that repeats a capability ID, including repeated IDs with conflicting resource IDs.
- This prevents duplicate candidate entries from being interpreted as independent evidence or from obscuring conflicting target resources. Distinct capabilities still follow the existing ambiguity path and require clarification.
- Added regression tests for repeated catalog capabilities and conflicting order-timeline resource claims. This is proposal validation only; it does not add capabilities or alter authorization scope.


### Ambiguity-before-authorization candidate handling
- Intent resolution now checks whether the proposal contains exactly one candidate before role filtering. Unknown or role-denied alternatives are not silently discarded to make a remaining candidate appear unique.
- A proposal with multiple distinct candidates always requires clarification, including when one candidate is not permitted for the authenticated role or is not registered.
- Added regressions for mixed allowed/role-denied and allowed/unknown candidate sets. Single-candidate role and capability checks remain unchanged.


### Locale-correct clarification responses
- Extracted clarification copy into a pure server-side helper keyed by the validated request locale and the finite clarification-reason union.
- English requests now receive English clarification messages; Arabic requests receive Arabic messages. Fixed copy is used without interpolating classifier diagnostics, credentials, or untrusted values.
- Added coverage for all seven clarification reasons in both locales and a fixed-copy assertion. This is presentation-layer localization; authorization decisions and candidate resolution are unchanged.


### Arabic-Indic order identifier normalization
- The deterministic conversation parser now normalizes both Arabic-Indic and Persian digits to ASCII before extracting an explicitly labeled order ID.
- This allows Arabic users to provide order identifiers using their keyboard's native digit set while preserving the existing requirement that the identifier be explicitly labeled and then ownership-checked by the server.
- Added regression coverage for both digit sets. No identifier is inferred from ordinary status wording.


## Unified ecosystem roster and system-wide delivery plan

- Added `docs/AI-AGENT-ECOSYSTEM-ROADMAP.md` as the cross-agent architecture map: shared runtime, mission planning, policy enforcement, specialist boundaries, autonomy tiers, workstreams, and definition of done.
- Added `src/lib/ai/agent-ecosystem-catalog.ts` as the canonical product-level roster. It distinguishes active product responsibilities from planned specialists and validates that active entries map to real runtime registrations.
- The owner-only control plane now exposes and displays the full roster, each specialist's responsibility, autonomy boundary, dependencies, and whether a runtime registration exists.
- The catalog is descriptive only. Planned finance, engineering, fraud, marketing, channel, shopping, compatibility, demand, opportunity, product-management, and AI-evolution agents receive no executable registration, capability, handler, credential, or data access.
- Added regression coverage for unique catalog identities, runtime reference integrity, immutability, non-dispatchability of planned entries, and approval-gated finance/engineering/evolution boundaries.
- This consolidates the product-level agent ecosystem without falsely enabling unrestricted delegation. Multi-agent mission execution remains a distinct implementation workstream and is explicitly disabled until each child task can be independently authorized, scoped, cancelled, audited, and reduced.


### Bounded mission planning foundation
- Added a strict multi-step mission proposal contract with a maximum of eight steps, unique identities, valid dependency references, duplicate/self-dependency rejection, cycle detection, and stable topological ordering.
- Each step is checked against the server capability registry and resolves to exactly one active registered specialist. Role, read-only mode, execution-disabled state, and explicit order-resource requirements are validated.
- Planner input cannot supply agent IDs, handlers, tools, SQL, URLs, identity, tenant, role, or execution controls.
- The returned plan is explicitly non-executable. It does not create tasks or authorize resources; child tasks still require independent session-bound authorization and audit integration.
- Added regression coverage for graph integrity, policy boundaries, role denial, resource scope, and injection rejection. Mission dispatch/delegation remains disabled.

### Persisted mission recovery integration (2026-11-14)
- The authenticated `getMyAiMissionStatus` read endpoint now uses the persisted reconciliation planner rather than reconstructing child progress from a partial join.
- The read path reloads the immutable plan for the session-derived owner, validates each linked child against its full append-only audit chain, and derives lifecycle and recovery projections from the same verified child snapshot.
- The endpoint returns verified progress, unresolved steps, and a proposal-only parent reconciliation result. It does not apply transitions, timeout children, retry work, cancel in-flight work, or dispatch agents.
- Expired root missions remain eligible for read-only recovery assessment; expiry must not prevent the system from identifying expired child work. A regression test verifies timeout proposals are surfaced while parent and child ledger rows remain unchanged.
- The endpoint currently classifies a child as stale after five minutes without a recorded state event. This is an observation threshold only and does not itself authorize any state change.
- The D1-backed loader, recovery composition, and persisted reconciliation planner have SQLite-backed regression coverage. Local Bun execution remains unverified; CI status must be checked against the exact branch head.


### Durable mission-child claim leases (2026-11-15)
- Added migration `0211_ai_mission_child_execution_claims.sql` with a current-lease table and append-only claim-attempt events.
- Added `claimAiMissionChildExecution`: the database claim is conditional on the exact immutable parent-child link, tenant and human principal, read-only child envelope, queued child state/version, and the exact parent version while the parent remains `policy_checked`.
- A live lease cannot be replaced. An expired lease can be reclaimed only with a new claim attempt; every successful acquisition/reacquisition is recorded in the append-only event ledger.
- Lease duration is bounded to five minutes. Invalid timestamps, stale versions, cancelled/advanced parents, wrong scope, and active competing claims fail closed.
- Claims are coordination metadata only. The task remains `queued`, no handler is called, and no dispatch, retry, approval, financial action, or production side effect is enabled.
- Added SQLite regression coverage for exclusive claims, expiry/reclaim, parent-version/cancellation rejection, and lease-duration bounds.
- Verification is pending for the exact commit containing this increment. Local Bun execution is not claimed.

### Recovery and reconciliation respect durable child leases (2026-11-15)
- The persisted recovery snapshot now loads claim rows only for the authenticated parent mission and recognizes a lease only when tenant, principal, parent version, and child version all match the verified audit snapshot.
- Recovery assessment now separates actively leased children from healthy/stale/expired children. An unexpired matching lease suppresses stale and deadline-timeout proposals; once the lease expires, normal recovery assessment resumes.
- Parent reconciliation treats active leases as unresolved work and cannot propose a terminal parent transition while any child lease remains active.
- Added pure recovery/gate regressions and an SQLite integration test that acquires a durable lease, loads the persisted recovery snapshot, and verifies the still-queued child is classified as leased rather than stale or timed out.
- This remains read-only coordination and assessment. It does not transition a child, renew/release a lease, invoke a handler, or enable side effects.
- Implementation commits: `72c340b7946c73db8e8a32332f6704d6f8b45fad`, `8be187527c7f88be9abd5362b7e1e490cd83bcd8`, `4d090a88e637e8ee1bea7e9cbe055332be1d68ee`. Regression commits: `cc117772914be255adf6f23c4681c82ac6c09c7a`, `095f6b37dd0021918a580762acb906b985b8908c`, `53224a83180370b8e727d625a55664d6c7a0f17c`.

### Read-only claim ownership preflight (2026-11-15)
- Added `inspectAiMissionChildExecutionClaim` to verify the exact worker/token pair against the current durable claim, immutable parent-child link, tenant/principal, queued child state/version, policy-checked parent state/version, both task envelope deadlines, and lease expiry.
- A mismatch or expired lease fails closed. The positive result is explicitly `executable: false`; it is not an authorization decision and cannot invoke a handler.
- Added SQLite regressions for correct ownership, wrong worker, lease expiry, and parent cancellation/version change.
- Implementation: `2bb752e66ba5ea55bb78f577c1a28da36b1b3df9`; tests: `f6a9fc4e7b4478e626b9c3c62c725a29e8de7515`. CI verification is pending for the current branch head.

### Database-enforced claim lifecycle invariants (2026-11-15)
- Added migration `0212_ai_mission_child_claim_guards.sql`: the database rejects claim replacement before the prior lease expires, non-monotonic attempts, version drift, invalid lease windows, and reclaim attempts whose parent/child/link no longer match the required live states and deadlines.
- Claim rows cannot be deleted; append-only attempt events remain immutable. The guard complements, rather than replaces, the conditional claim statement and preflight inspection.
- Added SQLite regressions for early replacement and deletion rejection. Migration: `374f3e0efd50ccd40cf0a7eead6d1eafcc554c30`; tests: `3f2fe886349b26cd8de6117720d90598e1f10d3f`. CI is pending for the current head.

- Added a database trigger requiring every claim-attempt event to match the current claim's task, attempt, worker, task/parent versions, timestamp, and claimed/reclaimed classification. Directly forged or stale events are rejected. Migration `1332bbd71493e86987125697435da27d0f97a1de`; regression `de483afc515c2c4c44e2d3944e18369106c91a27`.

- Initial claim insertion is now database-guarded as well: a row must match an existing immutable child link, live queued child and policy-checked parent, exact versions and tenant/principal, envelope deadlines, and a first-attempt sequence. Direct unbound claim inserts are rejected. Migration `af3e811a60b1f7506334f8af25f75c62cec8e2ed`; regression `61e55d467634b821f72075fde6a91852cc37184b`.

- The five-minute lease maximum is now enforced by SQLite insert/update triggers as well as input validation, preventing direct persistence callers from creating longer leases. Migration `75f7b297fff461847871e1dcbb200e9a4fa1ae58`; regression `b95b360cd783533fbca62b43efbeb6fbe565066f`.

- Persisted dispatch-readiness planning now reads the current claim ledger and defers a child as `active_claim` when its claim matches the verified task/parent versions and remains unexpired. This avoids repeatedly presenting an already-claimed child as available while retaining claim acquisition as the final concurrency boundary. SQLite integration covers recovery and dispatch-readiness behavior for the same live claim. Implementation `73b94ecc7c70e71fe3ca120a7b59cdb8433e15ef`, `552f1c17b79ec21734029e5b9f18d8df95ff35c1`; integration test `a08896bb682931fea1e6d83a3ffbe5cdb17bb125`.
- Claim preflight inspection now also rechecks the immutable envelope identities for both child and root (task/parent IDs, tenant, and principal), not merely the relational rows and version numbers. Implementation: `be4da5a6b37732c34138588811fcc8c54719e1b9`.
- Parent-deadline readiness now has a dedicated typed rejection result, while expired children are explicitly deferred to recovery. Type contract follow-up: `3dd3abfd9862ece37c07e59df15db452b2f48778`.

### Claim/recovery state consistency hardening (2026-11-15)
- Corrected the active-lease recovery fixture so a live claim is associated only with a queued child; a lease attached to a non-queued child is rejected as an invalid snapshot.
- Strengthened database-level initial-claim and reclaim triggers to verify both child and root envelope identity, tenant/principal scope, and non-future task-row timestamps. These invariants now apply even to callers bypassing the TypeScript claim helper.
- Added SQLite regression coverage for direct claim insertion against future-dated child and parent rows.
- Changes: recovery fixture `c0de4e7d74af5b44608ffa5e689ad6b201f01700`; reclaim guard `7c2979112057290c41bf7dc9e76b3bd437b6d3d8`; insert guard `7938a70e9d288653c6827ca13e5d82c1bbe4262e`; regression `70de68fa7e30bd59531b940f671b62dd42123254`.

- Claim acquisition now validates the complete root and child envelope identity at the SQL boundary: task IDs, root/child parent relationship, tenant, principal, and read-only mode must agree with the relational rows. The database insert/reclaim triggers enforce the same task-ID and mode invariants for direct callers. Regression coverage corrupts each envelope identity/mode and verifies fail-closed behavior. Implementation `e9aaf26380d762aa3e42b40fc980c6e90003caef`, trigger updates `ac9b25f8d592810292ce8af5a5ee8ab9b8010361` and `3f52f235a9e3b7d00481bb5adc788f4130108784`; tests `e9fbaac33f98cddb91164e1af1dbd1c98b385130`, `6c2b23bd18d29c328da2c2f4a2fe18804dd04605`.

- Recovery assessment now rejects a live child lease that extends beyond the child task's immutable deadline. A valid lease suppresses stale/deadline proposals only while the queued child itself remains within its envelope lifetime. Implementation `7972d978ab4f37baab8bc78cb2fedc64d1c3fd2a`; regression `e18d79e883e9e847d6015e153207703ac2bb7eeb`.

- Claim inspection now applies the same complete envelope checks as acquisition: child task ID and read mode, root read mode, principal/tenant scope, and the lease's continued containment within both child and parent deadlines. This closes a gap where a post-claim envelope mutation could otherwise pass a weaker read-only preflight. SQLite regressions mutate child/root envelopes after acquisition and shorten either deadline; inspection fails closed. Implementation `2f5e234749ac5ee2e33c0f9ce168e3fda663010e`; tests `724391666847c33642693c6ee6978df39430972b`.

- Claim acquisition, claim inspection, and SQLite insert/reclaim triggers now require the serialized envelope principal kind to remain `human`, matching the relational task row. This prevents a post-persistence envelope mutation from changing the principal class while retaining the same principal ID. Acquisition and post-claim inspection regressions cover both parent and child envelopes. Changes: ledger `c57a0b83756de9f25facddbf171d3686ccb0e6f4`; triggers `76d924a196362d564c8eedd7446cce593b80e962`, `4076ac23e5fd09b83015b8a966de5c964d40c094`; tests `8e1db0095c3122544eedcabc6cbbf8338df24ac6`.

- Added the first claim-bound lifecycle transition. `transitionClaimedMissionChildToPolicyChecked` performs one database batch that CAS-transitions a claimed child from `queued` to `policy_checked`, advances the claim's task-version binding without changing its owner/token/attempt/deadline, and appends the immutable task-state event. A migration-level trigger accepts only that exact state/claim coupling or the existing valid expired-lease reclaim path. SQLite regressions cover the successful atomic transition, wrong owner, expired lease, cancelled/stale parent, and direct claim-version tampering. This remains non-executable: no handler is invoked and no side effect is permitted. Migration `0216_ai_mission_child_claim_dispatch_binding.sql`; implementation commit `b329d0cd908c1c149ad469a9665e00c691b1248a`; test commit `aa24e9e4f58617f2be262ac51d1879d8eec2e348`.

- Added a post-transition, read-only claim inspection for the `policy_checked` child version. It verifies the updated claim binding, live lease, unchanged policy-checked parent, immutable transition event identity/time, tenant/principal envelope scope, and both task deadlines. It returns `executable: false`; it is evidence for a subsequent authorization gate, not permission to invoke a handler. SQLite coverage verifies successful inspection plus stale-version, cancelled-parent, and expired-lease rejection. Implementation commit `a272e86804f47f95a9c98cb28cb3c88a13aa6443`; test commit `98bf43975b49dc041d2b17cd9af420c4466e91b3`.

- Implemented the final claimed-child authorization preflight in `mission-child-final-authorization.ts`. It reloads the persisted task envelope and row identity/state/version, verifies the claim before and after authorization, re-runs capability/role/tenant/principal/resource-scope authorization, resolves the agent through the deterministic server registry, and requires an own data-property handler registration. It returns only a read-only authorization result (`executable: false`); no handler invocation, task transition, or external side effect occurs. SQLite tests cover successful authorization without invoking the handler, principal identity drift, and missing handler registration. Implementation `d1491f70aa504e19321e12ba85e66ea93ad8907d`, input-snapshot hardening `7e658a241e5300bdffbe37b0eb1adb4e9a433f22`, tests `a2e502fae5781a8893a4dbfafd56bcd9af22da84`.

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


### Legacy dispatcher trust-boundary correction (2026-11-15)
- Corrected the dispatcher contract comment: `dispatchAgentTask` accepts a handler map as a function argument, so that API itself does not establish server-owned trusted-registry authority. The currently inspected commerce call sites construct those maps inside server code from server-owned adapter factories; this limits client injection but does not connect the legacy path to the durable execution ledger.
- This legacy path remains outside the durable mission-child dispatch/lease/effect ledgers. It must not be treated as a production-authorized invocation path until it is disabled or refactored to resolve handlers through a server-owned, deployment-controlled registry and the same durable authorization boundary.
- No handler was enabled, no runtime behavior was changed in this documentation/comment-only correction, and no external side effect was introduced. Existing dispatcher tests do not establish server ownership of the handler map.


### Deployment-owned handler registry boundary (2026-11-15)
- Added `trusted-agent-handler-registry.ts` as the only handler lookup source for durable mission-child final authorization.
- Registry is intentionally empty and exposes lookup/list operations only; it has no request-facing registration or mutation API. A caller-supplied handler map cannot authorize durable execution.
- Final authorization now resolves the selected agent from this registry. With no approved deployment-owned handler registered, it fails closed with `handler_unavailable`; durable dispatch remains non-executable.
- Added a regression test asserting the registry starts empty and does not resolve caller-invented agent identifiers.
- The legacy `dispatchAgentTask` path remains a separate transitional API outside the durable lease/effect ledgers and must not be used as production invocation authority. No handlers or external effects were enabled.


## Trusted handler and legacy execution boundary

- `trusted-agent-handler-registry.ts` is a deployment-owned, module-private registry with no public registration or mutation API. It is intentionally empty in this release. Durable final authorization resolves the selected agent only through this registry and fails closed with `handler_unavailable` while no trusted binding exists.
- `authorizeClaimedMissionChildForDispatch` and `authorizeAndCommitMissionChildDispatch` no longer accept caller-supplied handler maps. Unknown `handlers` fields are rejected by the final authorization input contract. The final authorization preflight remains read-only and returns `executable: false`.
- `dispatchAgentTask` is a separate transitional server-side read path. Its current call sites build handler maps within the server implementation using server-owned adapter factories, but it does not yet require a persisted dispatch receipt, execution lease, final durable authorization, or effect journal. It must not be treated as the durable production execution boundary or used as authority for future side-effecting agents.
- Before enabling durable handler bindings, migrate the active read path to the persisted dispatch/lease flow, bind trusted handlers at deployment composition, and prove that execution start, idempotency, effect intent, and terminal outcome are transactionally linked. Until then, no durable handler is enabled and no side-effecting handler may be registered.


### Legacy read-dispatch input hardening (2026-11-15)
- Hardened the transitional `dispatchAgentTask` boundary to reject non-plain request objects, unknown keys, top-level accessors, non-plain handler maps, handler-map accessors, inherited handler entries, and non-function registrations before handler selection.
- The authorization context is copied through the plain-data snapshot utility and structurally checked before routing. The abort-signal race check now uses the validated snapshot reference consistently.
- Added regressions proving top-level accessor getters are never evaluated and unexpected dispatcher fields cannot reach a handler.
- This narrows malformed-input and accidental-injection risk but does not convert the legacy dispatcher into a durable trusted execution path: server call sites still supply the read-only handler map, and persisted dispatch receipts, execution leases, and effect-journal linkage remain separate prerequisites. No side-effecting handlers are enabled.


### Server-owned read-handler composition (2026-11-15)

- Added `server-commerce-read-handlers.ts` as the single server-side composition point for the four existing read-only specialist adapters.
- The authenticated commerce server function now creates one request-scoped handler map from its server-bound D1 database and reuses it across the capability switch. The map is frozen and exposes only the four reviewed read specialist IDs.
- Browser input still cannot supply a handler map or database binding. The composition module accepts a database capability only from server code; it does not add a public registration API.
- Added focused tests for the exact specialist set, runtime immutability, and request-scoped handler instances.
- This is a transitional read-path composition improvement, not the deployment-owned durable mission-child registry. It does not add dispatch receipts, execution leases, effect-journal linkage, retries, or side effects. The durable trusted registry remains empty and final authorization remains fail-closed.
- CI is the required verification source; no local Bun execution or production database acceptance is claimed.


### Server-only commerce read dispatch wrapper (2026-11-15)

- Added `dispatchServerCommerceRead` as the only entry point used by the authenticated commerce server function for the four transitional read specialists.
- The wrapper accepts a server-bound database handle, task, authorization snapshot, and optional abort signal; it does not accept a handler map. It constructs the frozen specialist map internally and delegates to the existing fail-closed read dispatcher.
- Replaced direct generic dispatcher calls in the commerce API with this wrapper. The request boundary therefore no longer passes handler authority at each capability call site.
- Added tests proving injected handler maps are ignored and authorization failures occur before database access.
- This remains a transitional read-only path, not durable mission-child execution. The wrapper must not be reused for side-effecting agents; the deployment-owned durable registry remains empty and the durable execution path remains non-executable.


### Atomic authorization revalidation at execution start (2026-11-15)

- Hardened `startMissionChildExecution`: its compare-and-set now rechecks the immutable dispatch receipt, exact dispatched child state/version/envelope identity, policy-checked parent state/version/envelope identity, and the matching claim attempt/worker/tenant/principal binding.
- The start transition also requires the original claim lease and both task deadlines to remain valid at the actual start instant. A previously reserved execution cannot start after parent cancellation, claim expiry, or identity/state drift.
- Added migration `0222_ai_mission_child_execution_start_binding.sql` with a database-level guard, so direct SQL cannot bypass the same authorization chain. The actual `execution_started_at` timestamp is persisted once and made immutable.
- Added SQLite regression coverage for parent cancellation, claim expiry while the execution lease is still live, direct-SQL bypass attempts, and persisted start timestamps.
- The transition still returns `executable: false`; this authorizes only the durable state transition, not handler resolution or invocation. No trusted handler is enabled and no external effect can be performed through this work.


### Effect-aware execution settlement (2026-11-15)

- Normal `completed` or `failed` settlement now checks that every immutable effect intent has an outcome receipt, and every `outcome_unknown` receipt has later reconciliation evidence.
- Added migration `0223_ai_mission_child_execution_effect_settlement_guard.sql` to enforce the same invariant inside SQLite, preventing direct SQL from bypassing the service check.
- Added SQLite regression coverage for unresolved intents, unknown outcomes, direct-SQL settlement attempts, and successful settlement after independent reconciliation.
- This is a bookkeeping/recovery gate only. It does not execute or retry external effects, and reconciliation authorization remains a separately required security boundary.


### Claim-bounded execution reservations (2026-11-15)

- Execution lease acquisition now joins the exact dispatch-bound claim attempt and requires the claim to be live at reservation time.
- The requested execution lease expiry must not exceed the matching claim expiry. This prevents a reservation from being created that can only fail later at readiness/start and strand the one-time dispatch.
- Added migration `0224_ai_mission_child_execution_claim_deadline.sql` as a database-level insert guard, plus SQLite regression coverage for rejection without creating a lease row.


### Effect-intent start-time binding (2026-11-15)

- Replaced the effect-intent insert guard in migration `0225_ai_mission_child_effect_start_timestamp_guard.sql`.
- Every prepared effect must now be timestamped at or after the immutable `execution_started_at` boundary, while the execution lease and task deadlines remain valid.
- Added SQLite regression coverage proving a pre-start intent is rejected and a post-start intent is accepted.


### Settlement timestamp consistency (2026-11-15)

- Completed/failed/outcome-unknown settlement now requires a persisted execution start timestamp and a finish time not earlier than that start.
- Reserved-to-expired-before-start settlement is explicitly required to retain a null execution start timestamp.
- Added migration `0226_ai_mission_child_execution_settlement_start_time.sql` as a database trigger and SQLite regression coverage for service and direct-SQL attempts to settle before actual start.

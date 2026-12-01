# PDSE Architecture-to-UI Synchronization Contract — 2026-11-11

**Status:** DESIGN CONTRACT / PROPOSED FOR OWNER REVIEW; no UI implementation authorization
**Branch:** `docs/parallel-development-engine-20261110`
**Inputs:** `schemas/pdse-ui-surface-contract.json` v1.1.0 (draft), `docs/PDSE-DESIGN-SYSTEM-AND-UI-SYNCHRONIZATION-AUDIT-20261110.md`, `docs/PDSE-DOMAIN-DEPENDENCY-MAP-20261110.md`, and the current change-manifest contract.

## 1. Objective

Define a deterministic impact pipeline so an approved architecture, data, financial, API or security change produces a traceable set of affected UI surfaces, journeys, design-system checks and tests. The pipeline is an impact-analysis and work-planning mechanism; it is not an autonomous UI code writer and must never infer a missing business rule.

## 2. Authority hierarchy

1. Owner-approved decision / versioned policy is authoritative for business meaning.
2. Frozen domain, schema, API and authorization contracts define the data and state semantics.
3. `pdse-ui-surface-contract.json` maps known domains to reviewable screens and journeys.
4. Design tokens and shared component contracts define presentation constraints.
5. Route implementation and visual tests provide evidence of actual behavior.

A lower layer cannot override an upstream rule. A route or design mock cannot create a financial entitlement, status, permission, currency precision, or transaction outcome absent from an approved upstream contract.

## 3. Change event input

Every candidate change must be represented by a validated manifest with:

- stable `change_id`, title, source reference and approval status;
- affected domain identifiers from the controlled domain vocabulary;
- contract IDs and exact versions, each marked draft, frozen or superseded;
- explicit work packages with stable IDs and dependency edges;
- risk tier, sensitive-action classifications and acceptance evidence;
- source branch and exact source commit when implementation evidence exists.

Missing domain, contract version, approval evidence, source SHA or affected artifact is an unresolved input, not a value the analyzer may guess. A draft contract can generate review tasks only.

## 4. Deterministic impact resolution

Given a validated change manifest and a pinned UI surface-contract version:

1. Resolve each changed domain through `domain_to_surfaces` and `domain_to_journeys`.
2. Union and de-duplicate the affected surface and journey IDs; preserve stable lexical ordering for deterministic output.
3. Resolve each surface ID to its declared route/path, role set, evidence label and current implementation owner.
4. Attach the journey-specific review checks and all `default_review_checks`.
5. Add direct contract consumers from the source→writer→ledger/read-model→API→UI→test lineage inventory when those links are evidenced.
6. Propagate blocking dependencies from upstream contracts; do not schedule a downstream UI implementation package while a required contract is draft, unresolved, superseded or blocked.
7. Emit an impact record with source references and confidence for every edge. Unknown edges remain explicitly unknown.

Output order and IDs must be stable for identical inputs. The impact result must include canonical manifest and UI-contract hashes, SHA-256 hashes for every affected screen/journey source file, the combined impact fingerprint, and the analyzer version. The current CLI emits no generation timestamp or Git branch/commit metadata; those must be supplied by the invoking CI/workflow if required.

## 5. Surface and journey resolution baseline

| Changed domain | Surfaces resolved by current v1.1.0 contract | Journeys resolved |
|---|---|---|
| `finance` | storefront, merchant_dashboard, owner_developer_dashboard | customer_checkout, merchant_order_management, owner_accounting_review |
| `commerce_backend` | storefront, merchant_dashboard | customer_browse_and_order, merchant_inventory_and_fulfillment |
| `data_schema` | storefront, merchant_dashboard, owner_developer_dashboard | none directly declared; derive no additional journey |
| `api_contracts` | storefront, merchant_dashboard, owner_developer_dashboard | none directly declared; derive no additional journey |
| `design_system` | shared_design_system | none directly declared; attach default review checks |
| `security` | login, merchant_dashboard, owner_developer_dashboard | authentication_and_session, role_gated_merchant_controls, owner_only_accounting_access |
| `ux_journeys` | none directly declared; journey source files are pinned separately | customer_browse_and_order, customer_checkout, merchant_order_management, owner_accounting_review, public_information_and_feedback |

Important: absence from a mapping is not permission to invent a mapping. It creates a contract-maintenance review task. For example, data_schema and api_contracts currently resolve screens but do not define direct journey mappings.

## 6. Work-package generation rules

Generated work packages are classified as:

- `impact_review`: read-only source/consumer mapping;
- `contract_update`: proposed contract changes, blocked until owner approval where business semantics change;
- `design_review`: non-production design proposal using existing tokens/components;
- `ui_implementation`: route-level implementation against frozen API, role and state contracts;
- `accessibility_review`: keyboard, labels, focus, RTL/LTR, responsive and reduced-motion checks;
- `visual_regression`: screenshot/baseline comparison after an approved UI change;
- `integration_verification`: exact-head build/test evidence after implementation.

Each package must identify owned files, inputs, outputs, acceptance criteria, dependencies, risk, branch and evidence. Shared files (`src/styles.css`, shared navigation, typography, global tokens) receive one serialized integration owner. Route-level work may be parallel only after shared contracts are frozen and file ownership is non-overlapping.

## 7. Hard gates and no-go conditions

UI implementation must remain blocked when any of the following applies:

- owner decision or business policy is unresolved;
- API/DTO, schema, role or state contract is draft or stale;
- a monetary surface lacks immutable amount/currency precision provenance and a verified read model;
- server authorization behavior is not approved and evidenced;
- source domain is superseded, terminal, rejected or has unresolved dependencies;
- shared design tokens/component ownership is not frozen;
- impact edges are inferred rather than source-evidenced;
- exact source head changed after approval or test evidence.

Financial UI must distinguish held, eligible, reversed, blocked, pending and confirmed states only where the upstream contract defines them. It must not collapse incompatible currencies, display capped samples as complete totals, or infer claimability from a source accrual.

## 8. Design-system constraints

- Preserve the Quanta token layer and SWENETR brand token layer as separate vocabularies; do not introduce a third palette or spacing/radius system.
- Resolve active typography from CSS cascade and component usage, not font import presence.
- Treat `src/styles.css` as a serialized shared resource; no concurrent edits.
- Preserve RTL/LTR, mobile/desktop breakpoints, keyboard/focus behavior, accessible labels and `prefers-reduced-motion` behavior.
- Keep visual exploration and annotated proposals separate from production source until the relevant contract is frozen and the owner authorizes implementation.

## 9. Required output record

Every impact run should emit:

- `change_id`, canonical manifest content hash and approval state;
- UI surface-contract ID/version/content hash;
- analyzer version and ordered affected source paths with content hashes;
- combined `impact_fingerprint` over the canonical manifest, surface contract and affected source files;
- ordered affected surfaces, journeys and direct consumer edges;
- per-edge evidence reference and confidence (`confirmed`, `partial`, `unknown`);
- generated work-package IDs, file ownership and dependency DAG;
- blocking reasons and missing-contract tasks;
- `execution_authorized: false` and `write_operations: false` for the current PDSE phase.

Re-running with identical pinned inputs must produce byte-stable semantic output. A changed input produces a different fingerprint. The CLI accepts `--expect-fingerprint <sha256>` and exits with status 3 when the supplied previously accepted fingerprint differs from the current one. The caller/workflow must persist and supply the accepted fingerprint; the analyzer does not store prior plans or revoke external artifacts.

## 10. Acceptance tests required before implementation

1. Each domain mapping in the current UI surface contract resolves exactly the declared surfaces/journeys; no undeclared route or journey is emitted.
2. Multiple domains de-duplicate shared surfaces and journeys deterministically.
3. Unmapped domain-to-journey relationships produce an explicit missing-mapping task, not an inferred journey.
4. Draft/superseded contracts and unresolved dependencies block implementation packages while preserving read-only impact-review packages.
5. Monetary UI packages block when currency precision provenance or verified read-model evidence is missing.
6. Security UI packages block when server-side role/authorization contract is missing.
7. Shared stylesheet/token work is serialized; independent route work can be parallel only after contract freeze.
8. RTL/LTR, breakpoints, keyboard/accessibility and reduced-motion checks are attached to affected UI packages.
9. Identical canonical inputs produce identical SHA-256 fingerprints; changed manifest, contract or affected-source content changes the fingerprint. The invoking workflow must compare it with the previously accepted fingerprint to reject stale output.
10. Every generated result retains `execution_authorized=false` and `write_operations=false`; no code write, branch dispatch, migration, payout, merge or deployment is reachable from the impact analyzer.

## 11. Current gaps and sequencing

1. The current UI surface contract is draft; freeze its route/role/state evidence before implementation scheduling.
2. Add direct journey mappings for `data_schema` and `api_contracts` only after evidence review; do not assume they are identical to finance.
3. Extend the source→writer→ledger/read-model→API→UI→test inventory beyond the currently bounded commerce API/referral writer trace.
4. Expand deterministic impact-output fixtures and add caller-side stale-fingerprint rejection before any executor or downstream task consumer exists.
5. Complete manifest schema/runtime validator conformance before any executor or write-capable scheduler exists.
6. Build the first UI mock contracts only for non-financial screens or fully frozen API states; monetary UI remains blocked by P0-A provenance and reconciliation gates.
7. Keep shared CSS/token refactoring serial and route-level design/accessibility exploration parallel.

## 12. Explicit non-claims

This contract does not implement an event bus, autonomous agents, task dispatch, UI code generation, design-token mutation, runtime synchronization, API/schema changes, financial logic, or a production scheduler. It does not mark any UI screen complete or authorize implementation. It is a proposed deterministic planning contract for owner review.

## 13. Analyzer implementation follow-up — 2026-11-11

A concrete one-sided-mapping defect was found in the existing dry-run analyzer: it classified a domain as unmapped only when both its surface and journey mappings were empty. A domain with screens but no declared journeys (for example, `data_schema` and `api_contracts`) therefore passed without producing a mapping-gap review task; the reverse case was also not separately represented.

The analyzer now:
- reports `unmapped_surface_domains` and `unmapped_journey_domains` separately;
- reports their sorted union as `unmapped_domains`;
- emits proposed `mapping_gap_review` tasks for the missing side only;
- does not invent any screen or journey;
- preserves a stable output shape for terminal rejected/superseded manifests; and
- keeps `execution_authorized=false` and `write_operations=false`.

A regression test was added for the one-sided cases across `data_schema`, `api_contracts` and `ux_journeys`, while confirming unrelated documentation-only domains do not become false UI gaps.

**Implementation status:** analyzer and test source changes are committed on the PDSE documentation branch. The new test is authored but not yet executed; exact-head CircleCI must provide verification. This is impact-planning logic only, not UI generation or execution authorization.


### Follow-up — fully unmapped required domains

A second edge case was found while reviewing the one-sided mapping correction: a required UI/UX domain could have neither a declared surface nor a declared journey and still produce no gap because the previous logic only classified one-sided results. The analyzer now uses explicit required-mapping domain sets. A UI change whose scope names no known route produces a surface-mapping review task; documentation-only and other intentionally non-UI domains do not become false positives. A regression test covers this distinction. Test execution remains pending.


### Source-backed public information and feedback mapping

The route inventory confirms that `/about`, `/contact`, `/suggestions` and `/policies` share `src/components/public-page.tsx`; contact and suggestions submit public messages for review, while the copy explicitly distinguishes preview-stage capabilities and disabled services. The versioned surface contract now records this shared public-information surface and a `public_information_and_feedback` journey with checks for claim accuracy, form pending/success/error states, non-automatic suggestion approval and navigation. The UI impact resolver can select this surface when the change scope names its exact source path. The journey-only `ux_journeys` domain is intentionally not treated as a missing-surface defect. Regression coverage is authored; execution is pending.


### Mapping contract precision follow-up

The required-mapping domain sets now distinguish domains that require a surface, a journey, or both. In particular, `ux_journeys` is intentionally journey-only; treating its lack of a direct screen mapping as a defect would create false positives. The source-backed public information/feedback journey is included in the UX journey contract, while its shared component surface is selected only when a UI change scope names `src/components/public-page.tsx`. Regression tests cover both decisions. The analyzer remains advisory and non-writing; CI/test execution is still pending.


### Version 1.1.0 — journey source evidence and deterministic fingerprints

The UI surface contract now records exact source paths for each mapped journey. The analyzer emits SHA-256 fingerprints for the canonical manifest, the raw surface-contract file, all affected screen and journey source files, and the combined impact input. Object keys are canonicalized so semantically identical manifests produce the same fingerprint. Missing or repository-escaping source paths fail closed. The fingerprint is a snapshot: consumers must compare it with the previously accepted fingerprint; the analyzer does not persist prior plans or automatically invalidate external artifacts.


### Evidence fingerprint implementation boundary

The analyzer now calculates the canonical manifest hash, raw UI surface-contract hash, hashes for source files referenced by affected screens and journeys, and a combined impact fingerprint. The test suite includes key-order invariance, manifest-change sensitivity, exact source-path collection and existence checks. This is fingerprint generation, not autonomous invalidation: no prior plan is persisted, no external plan is revoked, and no task executor consumes the fingerprint yet. CI/test verification remains pending.


Journey source references are maintained in the contract's `journey_sources` map. They are intentionally separate from the screen map because a journey can span multiple route files and shared components. The analyzer hashes the union of impacted screen paths and impacted journey source paths, de-duplicating shared files.


### Caller-supplied stale fingerprint guard

The CLI now accepts `--expect-fingerprint <sha256>`. It emits the current plan and returns exit code 3 with a stale-plan diagnostic when the supplied previously accepted fingerprint differs. A malformed/missing expected hash is a usage error (exit code 2). This creates a usable comparison gate without introducing hidden state: CI or another caller must persist the accepted fingerprint and pass it on each subsequent run. Regression tests cover matching and stale values.


## Owner-approved monetary contract impact record — 2026-11-12

The shared monetary read semantics were approved by the owner on 2026-11-12. This entry applies the architecture-to-design/UI synchronization discipline to that decision without authorizing route implementation.

### Source decision and contract baseline
- Decision source: `docs/PDSE-P0A-OWNER-DECISION-PACKET-20261112.md`.
- Semantic baseline: `docs/PDSE-MONETARY-READ-MODEL-CONTRACT-DRAFT-20261112.md`.
- Domain impact: finance, data schema, commerce backend, API contracts, design system, UX journeys and UI.
- Contract state: owner-approved semantic baseline; detailed DTO/API/schema/UI implementation contract still requires a versioned technical specification and separate implementation authorization.

### Evidence-backed affected surfaces and journeys

| Surface | Route evidence | Affected journeys | Required design synchronization |
|---|---|---|---|
| Public storefront/catalogue | `src/routes/index.tsx` | `customer_browse_and_order`, `customer_checkout` | Product price DTO, verified/legacy_unknown display, shared exact formatter, currency context |
| Merchant dashboard | `src/routes/dashboard.tsx` | `merchant_inventory_and_fulfillment`, `merchant_order_management` | Inventory and stockout-candidate price context, order snapshot display, grouped sales totals |
| Owner/developer dashboard | `src/routes/developer.tsx` | `owner_accounting_review` | Exact-string ledger details, full-context totals, explicit unknown rows, TAHAWY separation |

These mappings identify impacted design surfaces from current source evidence; they do not freeze the UI surface schema or prove that every listed route currently consumes the proposed DTO.

### Parallel design work packages (dependency ordered)

1. **Shared contract specification:** finalize exact DTO fields, verified/legacy_unknown/invalid representation, reason vocabulary, stable group identity and unknown-row non-aggregation rule.
2. **Read-query design:** define source lineage and exact SQL/API projections for product, order, merchant KPI, stockout candidate and owner ledgers; preserve authorization and read-only semantics.
3. **Formatter design:** define a single exact string-based formatter contract using persisted precision only; no hard-coded two digits, unsafe Number arithmetic or runtime-Intl historical inference.
4. **Storefront design:** specify price and unknown-provenance presentation for catalogue and checkout without changing order behavior.
5. **Merchant design:** specify inventory/order/stockout price context and grouped KPI treatment.
6. **Owner design:** specify row-level source evidence, tuple-aware totals, unknown/integrity states and exact TAHAWY domain separation.
7. **Verification design:** map every API and UI acceptance case to source-level, migrated-database, browser/accessibility and hosted-D1 evidence as applicable.

Shared money semantics and DTO rules are designed once; API, design system, route UI and journeys are reviewed in parallel against that single baseline. A downstream surface cannot invent a different monetary interpretation.

### Hard boundary
All work packages above are currently `design_review` / `contract_update` only. No API, route, formatter, CSS, migration, database query, test or production source was modified by this impact record. The existing UI surface contract remains draft; no consumer-registry assignment is implied. `execution_authorized=false` and `write_operations=false` remain binding.


## Exact amount propagation — additional UI/API design constraints — 2026-11-12

The source recheck identified a boundary that must be addressed before any coordinated UI implementation:

1. SQL minor-unit integers must be selected as `CAST(amount_column AS TEXT)` before crossing the Worker/JavaScript driver boundary. A `BigInt` conversion after an unsafe JS number is already produced is too late.
2. The storefront, merchant inventory, order history, stockout candidate cards and owner ledger must consume the same `MoneyAmountDTO` contract. No independent route-level `amount / 100` or runtime-Intl precision inference.
3. The owner Budget Surplus table must display the full verified tuple (currency, source precision and release identity) or an explicit `legacy_unknown`/invalid state; it must not format a row whose context is incomplete.
4. Merchant KPI groups require a safe consistent read snapshot. Do not use SQLite `SUM` on a potentially overflowing monetary integer, nor replace it with `total()`/REAL.
5. Unknown monetary rows remain individually inspectable; no aggregate total may combine unlike unknown contexts. TAHAWY remains its separate exact-string domain.

These constraints apply to design and API/UI contract work only. No implementation or consumer binding is authorized by this entry.


## 14. Cross-layer architecture propagation — integrated graph contract

**Purpose:** make the approved PDSE target architecture operate on one evidence-linked change graph rather than separate, disconnected architecture, API, UI and test checklists. This section extends the design contract; it does not authorize an executor, runtime code generation, schema mutation, financial writes, or UI implementation.

### 14.1 Canonical architecture layers

Every change is resolved across these ordered layers. The layers describe dependency direction, not a requirement that every change touch every layer.

| Layer | Canonical concern | Required impact evidence |
|---|---|---|
| A0 | Owner decision, business policy and effective version | Decision/ADR ID, approval state, effective date, supersession link |
| A1 | Domain model and invariants | Domain/aggregate identity, state transitions, ownership and invariants |
| A2 | Persistence contract | Table/column/index/constraint/trigger and migration identity |
| A3 | Write model and domain events | Exact writer/helper, event identity, idempotency, replay and reversal behavior |
| A4 | Ledger and read model | Source lineage, grouping, provenance, reconciliation and unknown-state behavior |
| A5 | API and DTO contract | Endpoint/function, request/response schema, authorization scope and contract version |
| A6 | Design system and UI surface | Component/token ownership, route, role, loading/empty/error/blocked states |
| A7 | User journey and interaction | Entry point, ordered steps, consent, recovery, notification and terminal outcomes |
| A8 | Verification and assurance | Unit/contract/migration/Worker-D1/security/accessibility/browser tests and exact evidence |
| A9 | Release and operations | Build, migration readiness, monitoring, rollback, legal/security approval and owner release decision |

### 14.2 Evidence-bearing graph edges

The impact graph must distinguish edge types rather than treating all co-occurrence as dependency:

- `governed_by`: an implementation or contract is controlled by an owner decision/policy.
- `persists_as`: a domain fact is stored by a specific schema object.
- `written_by`: a persisted fact is created/changed by an exact writer.
- `derived_from`: a ledger/read-model value traces to exact immutable source facts.
- `exposed_by`: an API/DTO exposes a defined source projection.
- `rendered_by`: a UI surface consumes a named API/DTO contract.
- `experienced_through`: a user journey traverses a surface/state.
- `verified_by`: an invariant or behavior is covered by a named test/evidence artifact.
- `released_through`: an accepted change passes a defined release gate.

Each edge must carry an evidence reference, source revision/hash, and confidence of `confirmed`, `partial`, or `unknown`. File co-occurrence, naming similarity, import presence, and visual resemblance are candidate evidence only; they cannot create a required dependency. Unknown edges create explicit mapping work and must not be silently traversed as confirmed dependencies.

### 14.3 Change propagation algorithm

For each accepted change manifest:

1. Resolve the exact owner decision and policy versions; reject ambiguous or superseded authority.
2. Resolve declared domain and aggregate identifiers against canonical registries.
3. Traverse confirmed/partial graph edges from the changed source nodes; retain confidence and evidence at every hop.
4. Resolve persistence, writer, ledger/read-model, API/DTO, UI surface, journey, and verification consumers independently.
5. Union duplicate affected nodes by stable canonical identity while retaining every distinct evidence edge.
6. Emit a work package for each independently reviewable deliverable, with exact owned files, input/output contract pins, dependency IDs, acceptance criteria and required evidence.
7. Mark unknown or partial edges as impact-review packages; do not invent routes, APIs, financial states, or test coverage.
8. Calculate the impact fingerprint from the canonical manifest, pinned contract/registry versions and all traversed source hashes.
9. Re-run impact analysis when any pinned source or contract hash changes; stale packages become review-required and cannot inherit prior acceptance.
10. Keep all output advisory until a separate human acceptance and authorization process is satisfied.

### 14.4 Parallel design/build synchronization

Parallelism is based on stable interfaces, not on department labels:

- Architecture/policy and domain-contract work is upstream and sequential when it changes business meaning.
- Database schema, writers, ledger/read models and API DTOs follow the approved domain contract. Shared financial invariants and migrations are serialized.
- Design and journey work may proceed concurrently with backend implementation only against the same frozen, version-pinned DTO/state/authorization contract or explicitly labeled non-production mock.
- UI implementation may begin only after the API/DTO, role, state, monetary provenance and surface mappings required by that route are frozen and evidenced.
- Independent route-level design/accessibility work may run in parallel when file ownership is disjoint. Shared tokens, global styles, navigation and typography are serialized integration resources.
- Tests are derived from the same graph: source invariants, schema/migration, API contract, authorization, UI states, journeys and integration evidence. A test plan cannot substitute for implementation or runtime evidence.
- Integration is a join gate: all dependent packages must reference the same contract versions and compatible source fingerprints before the combined change can be accepted.

### 14.5 Independent readiness dimensions

A package/report must never collapse these dimensions into one generic `ready` flag:

1. structural validity;
2. source-evidence completeness;
3. domain/contract readiness;
4. persistence and writer readiness;
5. read-model/API readiness;
6. UI surface/journey readiness;
7. dependency readiness;
8. owner approval and authenticated approval evidence;
9. security/risk authorization;
10. test/integration evidence;
11. release authorization.

A package may be ready for architecture review while blocked for implementation. A frozen UI surface map cannot satisfy a functional API contract. A passing unit test cannot satisfy hosted D1 or browser acceptance. CI cannot authorize a financial writer or release.

### 14.6 Required graph-level acceptance

Before this integrated model can replace the current bounded impact logic:

- Every traversed edge resolves to an exact source reference and pinned source revision/hash.
- Confirmed, partial and unknown edges remain distinguishable in serialized output.
- Input order does not change canonical node/edge ordering or the impact fingerprint.
- One changed upstream contract marks all and only its evidenced descendants as affected.
- Unrelated consumers remain unaffected; missing bindings fail closed for the bounded implementation package.
- API/DTO changes produce review impacts for every evidenced route and journey consumer.
- UI surface and functional contract gates remain independent.
- Shared-file ownership and financial-writer serialization are represented in the dependency graph.
- A changed source fingerprint invalidates downstream review evidence.
- All dry-run output retains `execution_authorized: false`, `implementation_authorized: false`, `dispatch_allowed: false`, and `write_operations: false`.

**Adoption boundary:** this is the integrated target model for architecture review. It does not approve the currently proposed manifest-v2 binding fields, populate the 15-consumer registry, freeze the UI surface contract, or authorize implementation/cutover. Those remain separate, explicit gates.


### Follow-up — architecture-only change propagation (2026-11-13)

The read-only PDSE analyzer now treats an architecture-scoped change as a cross-workstream review event rather than an ARC-only item. It emits:

- **ARC:** evidence-backed ownership review tasks for unresolved layers L3, L5, L6, L7 and L8. Each task carries its candidate workstreams, source references and a layer-specific decision focus derived from the domain dependency/readiness evidence. Candidates remain non-binding and cannot create scheduler dependencies.
- **DSN:** a shared design-system impact review using the contract's default review checks and the design-system constraints in this document.
- **UI:** an explicit surface-mapping review when the architecture change has no evidence-backed screen mapping.
- **UX:** an explicit journey-mapping review when the architecture change has no evidence-backed journey mapping.

These tasks are grouped into the existing dependency-ordered review batches and are surfaced separately from implementation work packages by the human-review readiness projection. The plan-artifact verifier checks that every review task is assigned exactly once, remains in its declared workstream, and retains source references; ownership tasks also require a layer-specific decision focus, while design-system tasks require the default review checks.

This propagation does not infer a screen, journey, financial rule or workstream owner. It does not implement UI changes, mutate design tokens, dispatch work, authorize writes, enable settlement, or authorize release. The exact-head CircleCI result for the current implementation is pending; the tests are authored but are not reported as passed until CI completes.

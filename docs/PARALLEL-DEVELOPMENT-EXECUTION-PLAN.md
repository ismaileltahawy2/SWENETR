# SWENETR Parallel Development & Synchronization Engine — Execution Plan

**ADR:** ADR-PARALLEL-DEVELOPMENT-SYNCHRONIZATION-ENGINE.md  
**Approval:** Owner-approved, 2026-11-10  
**Current state:** Stage 0 — repository baseline and dependency inventory, IN PROGRESS  
**Execution mode:** documentation and read-only analysis first; no autonomous production writes.

## Objectives

Convert a single approved change into synchronized, traceable work across architecture, finance, backend, design, UX, tests, security, and documentation while preserving dependency order and human approval boundaries.

## Workstream topology

| ID | Workstream | Inputs | Outputs | Parallel rule |
|---|---|---|---|---|
| GOV | Governance & decision registry | Owner request, prior decisions | Decision record, effective date, supersession | First; gates all |
| ARC | Architecture & domain contracts | GOV, current source/schema | ADRs, domain model, API/schema/event contracts | Sequential until contract freeze |
| FIN | Finance & accounting | ARC, approved financial policies | Ledger/source contracts, invariants, reconciliation requirements | Restricted; owner approval for policy/write changes |
| BE | Backend & persistence | Frozen ARC/FIN contracts | Services, migrations, writers, read models | Parallel only after contracts and ownership boundaries freeze |
| DSN | Design system & visual design | Frozen domain/UI contract | Tokens, components, responsive states | Parallel after UI contract |
| UX | User journeys & interaction | Frozen role/state contract | Journey maps, screen states, copy requirements | Parallel after role/state contract |
| QA | Test engineering | Contracts + impact graph | Unit/contract/migration/integration/security/E2E matrix | Can draft in parallel; execution depends on code/environment |
| SEC | Security & assurance | Threat model, permissions, data flows | Threat model, abuse cases, independent review | Early analysis; approval gates before release |
| DOC | Documentation & reporting | All work packages/evidence | Updated master plan, execution register, changelog | Parallel, reconciled at integration gate |
| INT | Integration & release gate | All package evidence | Drift report, acceptance decision, release recommendation | Final sequential gate |

## Initial domain dependency inventory (bounded, not exhaustive)

| Domain | Depends on | Can proceed in parallel now? | Known constraints / evidence |
|---|---|---|---|
| Owner decisions & historical policy | None | Yes, as registry work | Existing architecture governance requires record-first, implementation-second |
| Currency precision / definition provenance | Owner-approved evidence authority + canonical source contract | No runtime parallelization | Existing financial audits identify missing immutable source-time definition propagation |
| Product → order → allocation financial snapshot | Currency contract + commerce source model | Contract review only | Do not implement a product-only or descendant-only partial migration |
| Referral settlement / reversal | Source-family, actor, role, provenance, idempotency contracts | No production writer parallelization | PR #72 remains Draft; current reversal evidence is not production writer proof |
| Association paired projections | Paired source/projection invariants | No | Keep paired controls and historical compatibility |
| Transaction referral multi-row ledger | Reserve/reward/route/role evidence | No | Cannot use generic single-row reversal assumptions |
| UI design and screen inventory | Stable role/state/API mock contracts | Yes, as read-only inventory/design | UI must reflect actual finance/eligibility states, not invent them |
| UX journeys | Role/state contracts | Yes, as mapping | Error/hold/review/empty/loading states must be included |
| Contract/test inventory | Existing schema/API and risk domains | Yes, as inventory | Test presence is not proof of complete end-to-end acceptance |
| CI/integration gate | Repository workflow definitions and branch policy | Read-only audit now | Never equate CI success with production readiness |

## Change lifecycle

1. **Intake:** assign a unique change ID; preserve source wording, owner approval, date, and scope.
2. **Normalize:** split the change into atomic requirements and explicit non-goals.
3. **Impact analysis:** map affected domains, code paths, schema, APIs/events, read models, screens, journeys, tests, docs, security and release gates.
4. **Dependency planning:** create a directed acyclic graph; identify cycles, shared-file conflicts, contract owners, and sequential gates.
5. **Contract freeze:** version API/schema/event/UI mocks and record compatibility policy.
6. **Work package generation:** produce bounded tasks with inputs, outputs, dependencies, acceptance criteria, risk tier, and target branch.
7. **Parallel execution:** schedule only tasks whose dependencies are complete and contracts frozen. Isolate branches and prevent concurrent edits to the same authoritative file.
8. **Synchronization:** compare outputs to contract versions; detect drift, missing consumers, duplicate work, and unresolved conflicts.
9. **Verification:** run only environment-supported checks and attach exact commit/test/run evidence.
10. **Integration gate:** independent review, acceptance decision, execution-register update, and owner authorization where required.

## Work package state model

PROPOSED → OWNER-APPROVED → READY → IN PROGRESS → CODED → TESTED → REVIEWED → ACCEPTED

Additional states: BLOCKED, SUPERSEDED, REJECTED. A blocked task retains the highest independently evidenced state; a green CI check does not make it production-verified.

## Risk tiers and permissions

- **R0 — Documentation/planning:** may draft after owner approval; no runtime side effect.
- **R1 — Isolated UI/tests/mocks:** may be prepared inside frozen contracts; no financial/auth behavior changes.
- **R2 — API/schema/backend implementation:** requires architecture review; database migrations and auth/authorization changes require explicit owner approval before implementation.
- **R3 — Financial/legal/security-sensitive:** commission policy, attribution/eligibility, ledgers, reversals, reserves, currency activation, settlement, payout, legal terms, production data/secrets/access. Always fail closed and require direct owner approval plus independent review.
- **R4 — Release actions:** merge protected PR, deploy, publish, change DNS/access, production migration. Require separate explicit owner authorization at the time of action.

## Initial implementation backlog

| ID | Priority | Deliverable | State | Exit evidence |
|---|---|---|---|---|
| PDSE-001 | P0 | Reconcile active branch/PR/CI baseline and branch relationships | IN PROGRESS | Exact refs, heads, statuses, overlap and supersession map |
| PDSE-002 | P0 | Reconcile governance docs and authoritative ordering | IN PROGRESS | Master plan + execution register + architecture governance pointers aligned |
| PDSE-003 | P0 | Build domain/source/consumer inventory | NOT STARTED | Evidence-linked schema → writer → ledger → read model → UI/API/test matrix |
| PDSE-004 | P0 | Build dependency DAG and conflict/ownership map | NOT STARTED | Acyclic graph, owners, serial gates, parallel-ready set |
| PDSE-005 | P0 | Define and validate change manifest schema | IN PROGRESS | JSON Schema + valid/invalid fixtures |
| PDSE-006 | P1 | Deterministic read-only impact analyzer | NOT STARTED | Repeatable dry-run report against sample changes |
| PDSE-007 | P1 | Work-package planner and contract version checks | NOT STARTED | Tasks include dependencies and pinned contract versions |
| PDSE-008 | P1 | Dry-run branch/task orchestration | NOT STARTED | No branch mutation without explicit run authorization; conflict-safe plan |
| PDSE-009 | P1 | UI/UX synchronization adapter | NOT STARTED | Domain changes map to affected screens and journeys |
| PDSE-010 | P1 | Test impact engine and evidence aggregator | NOT STARTED | Required checks derived from risk and changed domains |
| PDSE-011 | P1 | Integration gate and owner approval enforcement | NOT STARTED | Sensitive actions blocked; audit trail retained |
| PDSE-012 | P2 | Limited automation rollout | NOT STARTED | Security review, emergency stop, budget guard, audit and opt-in |

## First vertical slice

Implement no autonomous runtime yet. First prove the workflow on one non-financial, documentation/UI-only sample change:

- Input: an approved copy/label change to one non-sensitive screen.
- Analyzer: identify owning route, translation keys, UI states, accessibility/RTL checks, docs and tests.
- Planner: generate independent documentation, design/UX and test tasks.
- Executor: dry-run only; no production branch or deployment writes.
- Gate: report missing contract/evidence and deterministic task graph.

Only after this slice works should the team consider a second slice that includes backend contracts.

## Stop conditions

Stop or block progression if the active branch/head is unknown; a dependency cycle exists; contracts are mutable or ambiguous; a task overlaps an unresolved migration; owner approval is absent; tests cannot run in the supported environment; budget/provider access is unclear; or an independent reviewer is unavailable for a sensitive change.


## 2026-11-10 execution checkpoint — PDSE-001 partial evidence

The first repository baseline is recorded in [PDSE-REPOSITORY-BASELINE-20261110.md](PDSE-REPOSITORY-BASELINE-20261110.md).

- GitHub search returned 53 open PRs and 74 branches.
- Verified the stacked referral/stockout/settlement chain #72 → #70 → #69 → #68 → #66 → #65 → #64 → #60 → #56, with #57 as a side branch based on the #60 head.
- Verified the commission/account-role chain #52 → #51 → #50 → #49 → #48 → #47.
- #71 remains open/Draft and is explicitly marked superseded by #72; no action taken.
- The remaining PRs and branches still need exact head/base SHA, changed-file overlap, and unique-content reconciliation.
- The PDSE branch CI check was PENDING at the latest recorded check; no passing result is claimed.

**State correction:** PDSE-001 is partially evidenced, not complete. PDSE-002 has the initial records in place but the full governance cross-link audit remains open. The manifest and JSON Schema were parsed as valid JSON and required manifest keys were checked; full JSON Schema conformance testing and negative fixtures remain outstanding.


## 2026-11-10 checkpoint — initial dependency map recorded

- Repository baseline: 53 open Draft PRs and 74 branches; all 53 PR head/base relationships are recorded in `docs/PDSE-REPOSITORY-BASELINE-20261110.md`.
- Major stacked PR families and siblings are identified. The referral/settlement core includes repeated changes to shared attribution, snapshot, API, CI and test files; this is a sequential integration lane, not unrestricted parallel work.
- Evidence-linked domain layers and data lineages are recorded in `docs/PDSE-DOMAIN-DEPENDENCY-MAP-20261110.md`.
- Existing P0-A precision and FX source-provenance work remains upstream of generalized multi-currency financial writers and monetary UI behavior.
- **PDSE-001:** metadata inventory complete for the snapshot; full branch-tip SHA, ahead/behind and patch-semantic audit remains open.
- **PDSE-003:** initial domain/source/consumer map documented; detailed source-family mapping and confidence labels remain open.
- **CI:** CircleCI status for the latest checked PDSE branch commit was PENDING; no green status is claimed.

## 2026-11-10 — first read-only analyzer slice authored

Added `scripts/pdse-impact-analyzer.mjs`, exposed as `pdse:impact`, plus `tests/pdse-impact-analyzer.test.ts`.

The analyzer:
- Reads a change manifest and performs a deterministic subset of structural checks.
- Maps impacted domains into governance, architecture, finance, data, backend/API, design, UX/UI, security, QA, documentation and integration workstreams.
- Builds dependency-aware parallel batches using a topological sort; it rejects cycles and unknown dependencies.
- Emits a JSON dry-run plan with explicit human gates and hard-coded `execution_authorized: false` / `write_operations: false`.
- Does not create branches, edit files, dispatch agents, run migrations, or perform any external action.

**Validation boundary:** the JSON Schema and owner manifest were previously parsed as JSON and required manifest keys were checked. The new analyzer unit tests are authored but have not been executed in this environment. Full JSON Schema conformance, test execution, lint/typecheck and exact-head CI are still required. This is a prototype, not an autonomous orchestrator.

- The analyzer was tightened to generate no work packages for rejected or superseded change manifests and to require an approver identity when status is owner_approved. A regression test was added. These tests remain authored/unexecuted pending exact-head CI.


## 2026-11-10 — patch-level conflict audit update

Targeted patch inspection has now confirmed concrete conflict classes:
- #39's migration/test patch is a strict subset of #40's corresponding change; #40 adds an additional failed-transition assertion. #38 adds distinct immutability assertions to the same test file.
- #29/#30 share pricing helper and test files but encode legacy 1% uplift/separate-fee semantics, which do not match the current approved 2.5% separate commission policy.
- #21/#35 are broad main-based foundational drafts with overlapping commerce/API/migration/UI/CI surfaces.
- #49/#52 share the commerce API file within a stacked role/commission sequence.
- Referral settlement PRs repeatedly modify attribution, snapshot, API, CI and test paths.

This is sufficient to classify these areas as serial/conflict-sensitive, but it is not a full patch review of all 53 PRs. No PR was closed, merged, retargeted or deleted.

## CI evidence update — 2026-11-10

The latest CircleCI status for PDSE branch HEAD `c68952ed241e207a3216978e47db5a27d5751a28` is **FAILURE** (`ci/circleci: verify`). The GitHub status endpoint exposes the failing check link but not the CircleCI step/test output. Direct job-page retrieval returned login-required, so the exact failing step and assertion are **UNKNOWN**.

Do not attribute the failure to the new analyzer or to an existing financial test without the actual CircleCI job log. Do not make speculative changes or claim tests passed. The branch remains Draft. Obtain the authenticated CircleCI job output or an exported test-results/log artifact, then fix only the proven failure and rerun exact-head validation.

## 2026-11-10 — read-only UI/UX surface synchronizer slice

The analyzer now derives a review-only surface impact map from the changed domains:
- Finance maps to the three confirmed monetary consumers: storefront/customer checkout, merchant dashboard, and owner/developer accounting controls.
- Security maps to login and the role-gated merchant/owner surfaces.
- Commerce backend, schema and API contract changes map to the affected storefront/dashboard consumers.
- UX domains emit customer, merchant and owner journey review checklists.
- Domains without a confirmed route mapping are reported as unmapped rather than assigned invented screens.
- The output explicitly sets `implementation_authorized: false`; no screen, design token, route, copy or user data is changed.

Focused tests cover finance and security surface mappings and journey checklists. Exact commit `bf8e304d751a549ac6af506845a33fa8c81e544e` passed CircleCI `ci/circleci: verify`. The configured job ran lint, typecheck, the full Bun test suite, local D1 migration smoke test and production bundle build. This verifies the read-only analyzer prototype on that commit; it does not mean the UI has been automatically implemented or that the product is production-ready.

## 2026-11-10 — explicit contract-freeze gate added

The analyzer now treats versioned contracts as an upstream execution prerequisite:
- Missing contract declarations block implementation workstreams that consume or mutate shared contracts (DB, backend, UI, external adapters).
- Contracts in `draft` or `deprecated` state are reported as unresolved and block those dependent implementation workstreams.
- Only `frozen` contracts are considered contract-ready; even then, the analyzer remains dry-run only and does not authorize execution.
- Each generated workstream carries an explicit `execution_status` of `blocked_until_contract_freeze` or `planning_only`.
- The owner-approved PDSE manifest currently references a **draft** contract, so its UI implementation lane is correctly blocked; design/UX review mapping remains advisory.

Regression tests now cover missing, draft, and frozen contract states and assert that the hard execution/write flags remain false. The latest exact-head CircleCI check is **PENDING** at commit `75b8ef9ea473ebe3c32bb1fcf39c3cc9b95782c6`; no result is claimed until it completes.

## 2026-11-10 — design-system source audit added

Added `docs/PDSE-DESIGN-SYSTEM-AND-UI-SYNCHRONIZATION-AUDIT-20261110.md` from the current global stylesheet. It records the Quanta/HF semantic token layer alongside the separate SWENETR black/gold brand layer, the later CSS overrides, competing global font declarations, responsive breakpoints, RTL/LTR rules, and reduced-motion behavior.

This identifies a concrete design-synchronization prerequisite: the PDSE must not blindly generate CSS or choose typography from import statements. A canonical token/font ownership contract and serialized global stylesheet ownership are required before automated UI implementation. No visual or UI source files were modified.


## 2026-11-10 — explicit work-package DAG added

The read-only analyzer now handles both:
1. Domain/workstream dependency batches (architecture, finance, schema, backend/API, design, UX/UI, security, QA, documentation, integration).
2. Explicit `work_packages[]` from the change manifest, including deterministic topological batches.

New checks reject duplicate package IDs, unsupported package domains, duplicate dependency IDs, unknown dependency references, self-dependencies, and cyclic work-package graphs. The manifest JSON Schema now constrains work-package domains and unique dependency lists. The analyzer still emits advisory output only and keeps execution/write authorization false.

Focused tests cover deterministic parallel package batches, unknown/duplicate/cyclic dependency rejection, and inclusion in dry-run output. These tests were authored but are **not yet verified on the latest head**: the exact-head CircleCI check for `91b91b9162fa6068b61fd9ad5b83663348c50029` is currently PENDING. The preceding head `dc07927d302e5d5e3f73af319cdf5664d3c5ac34` had `ci/circleci: verify = success`, but that result does not validate the later changes.

## 2026-11-10 — dependency scheduling fail-closed correction

A review of the first PDSE analyzer slice found that unresolved change-level dependencies were reported in human_gates but did not change the status attached to generated workstream and explicit work-package batches. That presentation could be misread as permission to schedule dependent work before its prerequisite change had been accepted.

Correction recorded on the isolated PDSE branch:
- The plan now emits scheduling_status: blocked_unresolved_change_dependencies whenever the manifest declares unresolved change dependencies.
- Every generated workstream and explicit work package receives execution_status: blocked_until_change_dependencies_resolved in that case.
- Terminal approval states remain separately blocked and continue to generate no workstream or explicit work-package batches.
- Regression coverage asserts both workstream-level and explicit-package-level blocking.

Commits:
- Analyzer correction: 6536f6a6a2e551e9c7bc6bd1ed8bb90074887ccf.
- Regression tests: f683125b243dc409284826fa54ac1e6027fb4f52.

**Verification:** changes are committed to the PDSE branch. Test execution and exact-head CI are pending; no passing result is claimed. The change affects only the read-only planning analyzer and tests. It does not authorize branch automation, financial writes, migrations, settlement, payout, merge, or deployment.

## 2026-11-10 — explicit work-package contract enforcement

A second fail-closed review found that contract gating applied to generated workstreams but explicit work packages were still labeled planning_only even when their domain mapped to a blocked implementation workstream.

Correction:
- Explicit work packages now inherit contract blocking from their domain-to-workstream mapping.
- UI implementation packages remain blocked until the UI/design/API contract gate is frozen.
- Documentation and other non-implementation packages can remain planning_only while implementation packages are blocked.
- The overall scheduling status now distinguishes blocked_unfrozen_contracts from unresolved change dependencies and terminal approval.
- Regression coverage asserts that a UI implementation package is blocked while a documentation package remains planning-only.

Commits:
- Analyzer: fdfc82b0d4af46ccc83892eee612b2418664ff94.
- Regression test: cd453d6b8d5e616c2fa31fc5c019d1ca04bd720b.

**Verification:** the preceding PDSE documentation head had a successful CircleCI check. The latest analyzer/test commits have been pushed, but their exact-head CI status has not yet appeared; this new behavior is not yet claimed as tested.


## 2026-11-10 — authenticated approval evidence design gate

A proposed governance contract is documented in `docs/PDSE-AUTHENTICATED-APPROVAL-EVIDENCE-CONTRACT-20261110.md`. It treats manifest approval fields as untrusted claims and specifies digest-bound, scoped, expiring, revocable, anti-replay evidence; separation of duties; fail-closed verification; and acceptance tests. The contract is explicitly **proposed / not approved / not implemented**. No identity provider, cryptographic algorithm, signing key, approval API, verifier, executor, or database schema is selected or created. The read-only and hard-false execution/write invariants remain unchanged.


## 2026-11-10 — authentication, business authorization, approval and DB integrity reconciled

Added `docs/PDSE-AUTHENTICATION-AND-APPROVAL-BOUNDARY-RECONCILIATION-20261110.md`. The crosswalk separates four non-substitutable control planes: current-request authentication, business/resource authorization, exact-payload approval, and database integrity. It reconciles the already owner-approved reversal policy with the still-proposed technical approval-evidence contract and records path-specific actor checks without implying a repository-wide authorization layer. The route-to-writer inventory remains an explicit prerequisite before any future protected-write implementation. Documentation only; PDSE hard-false execution/write invariants remain unchanged.

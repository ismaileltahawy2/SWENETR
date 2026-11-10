# PDSE Work-Package Taxonomy and Classification Rules — 2026-11-11

## Status

**Proposed classification policy; not adopted or applied to any manifest.** No current package is reclassified by this document.

Baseline: PR #74 branch `docs/parallel-development-engine-20261110`, commit `d768ea2a45079848c11c537ef813c7d6f44c564a`.

## 1. Purpose

The contract resolver needs to distinguish work that only plans or reviews a change from work that modifies executable artifacts. Domain labels alone cannot make that distinction. A `documentation` domain package could still alter executable scripts, and a `testing` package could add executable test code. Classification must therefore be explicit and based on the package's deliverable and permitted side effects.

## 2. Proposed closed vocabulary

| `package_kind` | Meaning | Examples | Contract gate |
|---|---|---|---|
| `implementation` | Creates or modifies executable/runtime behavior, schemas consumed by runtime, migrations, test harness code, build/CI automation, or deployable assets | Analyzer code, application code, schema implementation, executable tests, workflow code | Required or evidence-backed none-required policy; unresolved blocks |
| `planning` | Produces a bounded plan, inventory, dependency graph, impact map or sequencing proposal without modifying executable artifacts | Work breakdown, source inventory, dependency plan | Not applicable to implementation readiness; planning gate applies |
| `review` | Inspects existing artifacts and records findings without modifying the inspected executable artifact | Security review, financial control review, source audit | Not applicable to implementation readiness; review gate applies |
| `documentation` | Creates or updates explanatory records, ADRs, runbooks, architecture notes, knowledge-base documents or user-facing help text that does not alter runtime behavior | ADR, architecture proposal, decision record | Not applicable to implementation readiness; documentation checks apply |

The enum is closed. Unknown values fail schema validation. Do not infer a kind from the domain, package ID, branch name, file extension or title.

## 3. Classification decision procedure

Classify by the highest-impact deliverable included in the package:

1. If any acceptance criterion requires executable code, runtime configuration, executable tests, schema consumed by code, migration, CI workflow behavior or deployable asset, classify as `implementation`.
2. Otherwise, if the deliverable is an assessment of existing artifacts with findings and no modifications to those artifacts, classify as `review`.
3. Otherwise, if the deliverable is a plan, inventory, architecture proposal or dependency analysis, classify as `planning`.
4. Otherwise, if the deliverable is explanatory or reference documentation only, classify as `documentation`.
5. If acceptance criteria mix categories, split the package into independently reviewable packages. Do not use a planning label to bypass implementation prerequisites.

Examples:
- Writing a proposal for a resolver interface: `planning` or `documentation`, depending on whether the primary acceptance is a plan or a durable reference document.
- Adding tests to `tests/pdse-impact-analyzer.test.ts`: `implementation`, even though the domain is `testing`.
- Reading analyzer source and reporting a gap: `review`.
- Changing `scripts/pdse-impact-analyzer.mjs`: `implementation`.
- Updating an ADR only: `documentation`.
- Updating a CI workflow to run new checks: `implementation`.

## 4. Contract policy interaction

For `implementation`:
- `contract_policy: required` means at least one exact applicable required binding must resolve and every applicable required pin must be frozen.
- `contract_policy: none_required` is an explicit bounded exemption requiring rationale and evidence reference; it cannot override a required binding.
- `contract_policy: unresolved` blocks implementation readiness.
- Package policy must be explicit; missing policy is unresolved, not an implicit exemption.

For `planning`, `review` and `documentation`:
- `contract_gate_status` should be `not_applicable` for implementation readiness, not `clear`.
- Their own planning/review/documentation acceptance checks remain active.
- They may be schedulable while implementation packages remain contract-blocked.
- Their outputs do not satisfy implementation contracts and cannot make dependent implementation eligible unless a separate dependency rule explicitly says the prerequisite artifact is complete and reviewed.

No package kind can authorize execution, writes, deployment, financial posting or production mutation.

## 5. Mixed packages and dependency semantics

A package must have one kind. If a task includes both documentation and code changes, split it:
- documentation package creates the design/decision record;
- implementation package changes executable artifacts and references the accepted design artifact as a dependency.

A dependency means the dependent package requires the predecessor's accepted output; it does not mean the predecessor's package kind or gate status transfers to the dependent. A planning package being eligible does not clear an implementation package's contract gate.

Recommended package dependency facts:
- `depends_on` establishes ordering and required predecessor completion.
- `dependency_acceptance` records the required predecessor state (for example `reviewed` or `accepted`) and evidence.
- Do not treat `in_progress`, `coded` or `tested` as accepted unless a separate project state model explicitly defines the semantics.

## 6. Current manifest classification exercise (illustrative only)

The checked-in manifest `SWN-20261110-PDSE-001` currently contains:

| Package | Domain | Current acceptance summary | Candidate kind | Reason |
|---|---|---|---|---|
| `PDSE-001` | governance | Record architecture decision and link owner decision to ADR | `documentation` or `planning` | The package combines a governance record and an architecture decision; split if it also changes executable governance tooling |
| `PDSE-002` | documentation | Update master plan/execution register and evidence-based status labels | `documentation` | Explicitly updates project records only |
| `PDSE-003` | architecture | Link domain inventory to source/schema evidence and validate DAG | `planning` or `review` | Source inventory is review; DAG validation may be planning analysis. Split if adding executable validation code |
| `PDSE-004` | testing | Add valid/invalid schema fixtures and ensure deterministic analyzer dry-run | `implementation` if it adds executable tests/fixtures or test code; otherwise split review plan from test implementation | Test code and executable fixtures alter the verification system |

These candidate classifications are not authoritative changes. The current manifest has no `package_kind` field and must not be silently interpreted as if it did.

## 7. Schema and semantic requirements for future adoption

- Add required `package_kind` to every v2 work package.
- Add required `contract_policy` only to `implementation` packages, or define an explicit closed policy object for all kinds with non-implementation values forced to `not_applicable`; choose one model before schema implementation.
- Reject missing kind and unknown kind.
- Reject an implementation package with missing/unresolved contract policy.
- Reject a non-implementation package carrying a policy that claims implementation contract clearance.
- Reject mixed deliverables where acceptance criteria indicate both planning/review/documentation and executable implementation without an explicit split.
- Preserve the original legacy package as `legacy_unclassified`; do not infer its kind from its domain or name.
- Keep package ID and domain validation independent from kind classification.

## 8. Required diagnostics (proposed)

| Code | Meaning |
|---|---|
| `PDSE.PACKAGE.KIND_MISSING` | V2 package has no explicit kind |
| `PDSE.PACKAGE.KIND_INVALID` | Unknown kind |
| `PDSE.PACKAGE.MIXED_DELIVERABLES` | Acceptance scope mixes planning/review/docs with executable implementation |
| `PDSE.PACKAGE.IMPLEMENTATION_POLICY_MISSING` | Implementation package lacks explicit contract policy |
| `PDSE.PACKAGE.NON_IMPLEMENTATION_POLICY_CONFLICT` | Non-implementation package claims implementation contract clearance |
| `PDSE.PACKAGE.LEGACY_UNCLASSIFIED` | Legacy package kind is not declared and remains unresolved |

These codes are proposals and must be reconciled with the diagnostic contract before adoption.

## 9. Acceptance tests

1. Each of the four kinds is accepted with valid required fields.
2. Missing and unknown kind fail closed.
3. An executable test package in the testing domain is classified as implementation.
4. A source audit in the security domain is classified as review.
5. A plan in the architecture domain is classified as planning.
6. An ADR-only package is classified as documentation.
7. Mixed acceptance criteria produce a split-required diagnostic.
8. Planning/review/documentation packages never report implementation contract status as clear.
9. Implementation with unresolved policy is blocked.
10. Legacy packages remain unclassified until explicitly migrated.
11. A schedulable planning dependency does not clear a blocked implementation dependent.
12. Both hard-false execution/write flags remain false for every package kind.

## 10. Owner decisions required

1. Approve the four-kind closed vocabulary or provide a replacement taxonomy.
2. Confirm whether `PDSE-001` should be split into governance decision recording and architecture ADR/documentation.
3. Confirm whether `PDSE-003` remains planning/review or contains executable DAG validation work.
4. Confirm the exact scope of `PDSE-004`: fixture files only, executable tests, analyzer changes, or all three. Split these if necessary.
5. Choose whether non-implementation packages omit `contract_policy` entirely or carry an explicit non-applicable value.
6. Approve the proposed diagnostics or reconcile them with the diagnostic contract.

## 11. Evidence and safety statement

The four package IDs, domains, states and acceptance descriptions above were read from the current checked-in PDSE manifest. Candidate kinds are recommendations only. No manifest field was added, no package was reclassified, and no executable source or test was changed. No local test was run.

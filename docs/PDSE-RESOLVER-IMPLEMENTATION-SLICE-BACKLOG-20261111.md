# PDSE Resolver Implementation Slice Backlog — 2026-11-11

## Status and authorization

**Proposed implementation backlog only. No implementation is authorized by this document.** It decomposes the existing resolver proposals into reviewable, dependency-ordered slices and defines the evidence required to start each one. It does not supersede the owner-approved PDSE ADR or the master execution plan.

Baseline: `docs/PDSE-INTEGRATED-DECISION-IMPLEMENTATION-GATE-MATRIX-20261111.md`  
Branch: `docs/parallel-development-engine-20261110`  
Baseline commit: `6983a4a976fb4a60d0dfc046370baa003af7448c`

## 1. Non-negotiable implementation invariants

Every slice must preserve:

- Read-only planning behavior; no task dispatch, branch creation, file writes, migrations, external calls or production mutations.
- Literal `execution_authorized: false`, `write_operations: false`, and `implementation_authorized: false` in every applicable output path.
- Existing owner decisions, historical policy, financial entitlements, currency precision and transaction snapshots.
- Fail-closed behavior for unsupported versions, unknown identifiers, missing required evidence, invalid dependency graphs and unresolved approval.
- Separation of structural validity, planning readiness, contract readiness, UI surface readiness, approval, authorization and execution.
- Deterministic results for equivalent normalized inputs.
- Legacy behavior preserved until explicit migration adoption; no implicit conversion of old manifests into v2 exemptions.

## 2. Entry gate before the first code slice

The following decisions are blockers, not implementation details to be guessed by an engineer:

| Decision | Required owner action | Blocked work |
|---|---|---|
| Consumer binding model | Approve exact target types, exact matching, required/reference-only semantics and package policy | Resolver and schema changes |
| Package taxonomy | Approve package-kind vocabulary and which kinds require contracts | Package validation and gate composition |
| Manifest versioning | Approve version discriminator and legacy dispatch contract | Schema and validator changes |
| Diagnostic contract | Approve stable diagnostic codes, scope, source pointers and compatibility rules | Diagnostic implementation |
| Resolver I/O contract | Approve stage result/status types and partial-failure semantics | Stage decomposition |
| Evidence policy | Approve evidence identity, trust and unavailable-evidence behavior | Exemption and approval evidence handling |
| INT identifier | Resolve whether INT is an orchestration lane only or requires a canonical domain mapping | Canonical registry changes |

No approval is inferred from the existence of a proposal, fixture, successful CI run or this backlog.

## 3. Ordered implementation slices

### S0 — Immutable legacy baseline harness

**Purpose:** make future changes comparable to the current analyzer before refactoring.

- Inputs: current manifest, schema, handwritten validator, analyzer, test suite and exact source commit.
- Changes: add test-only golden fixtures and a harness that invokes the current implementation without changing production logic.
- Acceptance:
  1. Capture normalized legacy report for the owner-approved manifest.
  2. Capture representative valid, invalid, blocked, dependency-cycle and terminal-state cases.
  3. Verify repeated invocation yields byte-stable normalized output.
  4. Preserve existing exit status and diagnostic semantics.
  5. Record exact source hashes and test command.
- Required tests: golden parity, repeatability, fixture immutability and failure propagation.
- Risk: R0/R1; test-only.
- Dependencies: none beyond baseline access.
- State: PROPOSED; no harness has been implemented by this backlog.

### S1 — Version dispatch and structural validation

**Purpose:** separate legacy and v2 interpretation without changing either semantic resolver.

- Inputs: owner-approved versioning contract; S0.
- Changes: a pure dispatcher, version-specific validators and explicit unsupported-version result.
- Acceptance:
  1. Existing manifests dispatch to the legacy path under the approved compatibility rule.
  2. V2 manifests are validated only against the v2 schema.
  3. Unsupported future versions fail closed with stable diagnostics.
  4. Unknown fields/enums and malformed nested records are rejected consistently by schema and runtime validation.
  5. No validator silently repairs input.
- Required tests: versionless/legacy, supported v2, unsupported future, malformed, unknown enum, schema/runtime parity.
- Risk: R1/R2 depending on manifest consumers.
- Dependencies: S0 + owner adoption of manifest versioning and diagnostics.
- State: BLOCKED pending owner decisions.

### S2 — Canonical registry and package graph validation

**Purpose:** validate references and DAG structure before semantic contract resolution.

- Inputs: approved canonical ID vocabulary; package taxonomy; S1.
- Changes: pure registry lookup and graph validator; no fuzzy matching or inferred aliases.
- Acceptance:
  1. Unknown domains, workstreams, package IDs and contract IDs produce scoped failures.
  2. Duplicate package IDs, duplicate dependency edges, self-edges and unknown dependency references fail closed.
  3. Cycles are detected deterministically with stable diagnostics.
  4. Existing INT scheduling identifier is not silently promoted to a domain.
  5. Input ordering does not alter normalized graph results.
- Required tests: exact lookup, unknown target, duplicate, self-edge, missing edge target, cycle, deterministic topological order.
- Risk: R1.
- Dependencies: S1 + canonical registry/package taxonomy decisions.
- State: BLOCKED pending owner decisions.

### S3 — Exact consumer-binding resolver

**Purpose:** replace global contract gating with explicit package/workstream/domain-to-contract resolution only after model adoption.

- Inputs: approved consumer-binding semantics; approved package policy; S2.
- Changes: pure resolver that returns applicable bindings and unresolved reasons per exact target.
- Acceptance:
  1. Match only exact declared target types and IDs.
  2. Required bindings block only their exact consumers while unresolved.
  3. Reference-only bindings remain visible but do not block.
  4. Missing required bindings follow the approved package policy; no default exemption.
  5. A frozen unrelated contract cannot clear a different consumer's missing contract.
  6. A draft unrelated contract cannot block unrelated packages.
  7. Contract versions remain exact and pinned.
  8. Deprecated, missing, ambiguous and unsupported records fail closed.
- Required tests: DUAL-005–023, CF-001–CF-025, especially DUAL-011 and DUAL-012.
- Risk: R2; affects planning semantics.
- Dependencies: S2 + consumer-binding/package-policy adoption.
- State: BLOCKED pending owner decisions.

### S4 — Independent gate evaluation

**Purpose:** prevent one gate from substituting for another.

- Inputs: S3; approved UI surface contract; approved planning/dependency/approval semantics.
- Changes: independent evaluators for planning, contract, UI surface, dependency, approval and authorization status.
- Acceptance:
  1. A frozen UI surface contract does not satisfy a functional UI contract.
  2. Contract readiness does not imply dependency readiness.
  3. Planning readiness does not imply owner approval.
  4. Owner approval claims do not imply authenticated approval evidence.
  5. Authentication does not imply resource authorization or payload approval.
  6. No gate emits execution authorization.
- Required tests: DUAL-024–029 plus authentication/approval boundary fixtures.
- Risk: R2/R3 where approval semantics are concerned.
- Dependencies: S3 + UI surface contract review + approval/evidence decisions.
- State: BLOCKED pending owner decisions.

### S5 — Diagnostic normalization

**Purpose:** emit stable, machine-readable, scoped diagnostics from every stage.

- Inputs: approved diagnostic contract; S1–S4.
- Changes: diagnostic constructors, deduplication by stable identity, deterministic ordering and source-pointer normalization.
- Acceptance:
  1. Consumers never need to parse prose to infer status.
  2. Codes are stable; wording is non-semantic.
  3. Every diagnostic identifies its narrowest known scope.
  4. Deduplication does not merge distinct package/binding failures.
  5. Equivalent inputs produce identical serialized diagnostic arrays.
  6. Unknown diagnostic versions fail closed.
- Required tests: DUAL-030–034 and golden structured diagnostics.
- Risk: R1.
- Dependencies: approved diagnostic contract and stage result types.
- State: BLOCKED pending owner decisions.

### S6 — Impact projector and evidence fingerprint

**Purpose:** build an auditable dry-run plan from validated graph and independent gate results.

- Inputs: S2–S5; approved impact projection and evidence identity rules.
- Changes: pure projector; stable package ordering; exact source provenance; fingerprinting over normalized inputs and resolver version.
- Acceptance:
  1. Projection does not widen declared impact without explicit mapping evidence.
  2. Unmapped domains/surfaces are reported as unmapped, not guessed.
  3. Partial failure retains successful independent diagnostics without masquerading as complete success.
  4. Equivalent normalized inputs produce identical plans/fingerprints.
  5. Every output keeps all hard-false execution/write flags.
- Required tests: DUAL-035–038, permutation tests, partial failure, provenance and hard-false invariants.
- Risk: R1/R2.
- Dependencies: S2–S5 + evidence fingerprint policy.
- State: BLOCKED pending owner decisions.

### S7 — Legacy/v2 dual evaluation

**Purpose:** prove v2 behavior without silently changing legacy behavior.

- Inputs: S0–S6; canonical DUAL matrix and traceability plan.
- Changes: test-only harness invoking legacy and v2 paths independently and producing a comparison report.
- Acceptance:
  1. Legacy output matches S0 baseline unless an explicitly approved compatibility delta is recorded.
  2. Every DUAL case maps to an executable assertion and fixture.
  3. No legacy analog is counted as v2 coverage.
  4. False broad blocking/unblocking cases are explicitly tested.
  5. All test failures block adoption.
- Required tests: all 38 DUAL cases plus S0 golden parity.
- Risk: R1.
- Dependencies: S0–S6.
- State: BLOCKED until all earlier slices are complete.

### S8 — Controlled adoption recommendation

**Purpose:** prepare a human-reviewed recommendation, not automatic cutover.

- Inputs: S7 evidence, independent review, exact-head CI.
- Changes: documentation/report only; no default behavior switch.
- Acceptance:
  1. Exact tested commit and full CI run are linked.
  2. All semantic deltas are enumerated and approved.
  3. Rollback/compatibility path is documented.
  4. Owner explicitly approves any later cutover in a separate action.
- Risk: R2.
- Dependencies: S7.
- State: BLOCKED until evidence is complete.

## 4. Parallel work lanes

Before owner adoption, safe parallel work is limited to independent documentation review, source inventory, fixture specification, UI surface inventory and threat-model review. No parallel task may edit the same authoritative schema, analyzer or test file.

After S0, fixture authoring for separate resolver stages may proceed concurrently if fixture ownership and shared vocabulary are frozen. S1–S6 semantic implementation remains dependency-ordered. S7 and S8 are integration gates and remain sequential.

## 5. File ownership proposal

| File family | Primary owner lane | Change rule |
|---|---|---|
| `schemas/change-manifest.schema.json` | ARC / manifest versioning | Single-writer; only after S1 entry gate |
| `scripts/pdse-impact-analyzer.mjs` | ARC / resolver | Single-writer; preserve legacy adapter during migration |
| `tests/pdse-impact-analyzer.test.ts` | QA | Test additions tied to slice IDs; no untraced bulk rewrites |
| New resolver modules | ARC | Pure modules; explicit imports/exports and no hidden I/O |
| New fixture corpus | QA | Immutable named fixtures; each references DUAL/CF case IDs |
| UI surface schema and mappings | DSN / UX | Separate from functional contract registry |
| Diagnostics schema/docs | ARC / QA | Versioned; no message-text branching |

This ownership proposal is not a branch-per-agent authorization and does not create an executor.

## 6. Required pull-request evidence per slice

Every future implementation PR must include:

- slice ID and approved decision references;
- exact base/head SHA and changed-file list;
- input/output contract version references;
- test names mapped to DUAL/CF case IDs;
- exact commands and actual results;
- CI link for the exact head SHA;
- compatibility delta and rollback note;
- security/financial impact statement;
- explicit statement that execution/write flags remain false.

A PR that changes behavior without its corresponding fixture and traceability update is not ready for review.

## 7. Current status

| Slice | State | Reason |
|---|---|---|
| S0 | PROPOSED | Immutable golden harness not yet implemented |
| S1 | BLOCKED | Versioning/diagnostic adoption required |
| S2 | BLOCKED | Canonical registry and package taxonomy decisions required |
| S3 | BLOCKED | Consumer binding and package policy decisions required |
| S4 | BLOCKED | Independent gate and approval semantics require adoption |
| S5 | BLOCKED | Diagnostic contract requires adoption |
| S6 | BLOCKED | Projector and evidence policy require adoption |
| S7 | BLOCKED | Depends on S0–S6 |
| S8 | BLOCKED | Depends on S7 and separate owner cutover approval |

This status is a planning assessment, not evidence that implementation has started. The next technically safe implementation candidate is S0 because it is test-only and can preserve the current analyzer as an immutable reference; even S0 requires normal repository review and exact-head verification.

## 8. Explicit non-goals

This backlog does not authorize:
- changing or freezing any business, financial, commission, referral, currency or transaction policy;
- schema migrations or database writes;
- financial writers, settlement, payout, reserves, reversals or ledger operations;
- authenticated approval infrastructure or authorization changes;
- autonomous agent dispatch, branch/task automation or code generation;
- UI runtime generation or visual changes;
- merge, deployment or public release.

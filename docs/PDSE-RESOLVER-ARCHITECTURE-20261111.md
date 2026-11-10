# PDSE Resolver Architecture — 2026-11-11

## Status and authority

**Proposed architecture only. Not adopted and not implemented.**

Baseline inspected: PR #74 branch `docs/parallel-development-engine-20261110`, commit `3b4c1299e17038ec4e1b1efaec27638e3c7c06f4`.

This document specifies a future decomposition of the current read-only impact analyzer. It does not authorize changes to executable code, schemas, manifests, CI, UI runtime, finance, commerce, production data, migrations, merge or deployment.

## 1. Architectural objective

Separate the current analyzer's responsibilities into deterministic stages with explicit input/output contracts:

1. manifest version dispatch and structural validation;
2. canonical reference and package-graph validation;
3. consumer-binding resolution;
4. independent gate evaluation;
5. diagnostic normalization and aggregation;
6. impact-plan projection and evidence fingerprinting;
7. serialization through a read-only CLI.

The resolver is a pure planning component. It must not create branches, edit files, dispatch agents, run tasks, write ledgers, release reserves, pay commissions, execute migrations or authorize deployment.

## 2. Current source baseline

The inspected analyzer currently combines these responsibilities in `scripts/pdse-impact-analyzer.mjs`:

- manifest shape and semantic checks in `validateChangeManifest`;
- domain-to-workstream selection and dependency construction in `buildWorkstreamNodes`;
- topological ordering in `topologicalLayers` and `buildWorkPackageLayers`;
- UI surface and journey mapping in `deriveSurfaceImpacts`;
- global contract gating inside `buildImpactPlan`;
- evidence hashes and impact fingerprint in `computeEvidenceHashes`;
- CLI argument parsing, file loading and output in `main`.

The global contract gate currently treats any absent or non-frozen manifest contract as a blocker for selected DB/BE/UI/EXT workstreams, with an independent UI surface gate. Work-package contract blocking is then inferred through the package domain's workstream mapping. This source baseline is the behavior to preserve in the legacy path until an explicitly approved migration.

## 3. Proposed logical components

### A. CLI adapter

Responsibilities:
- parse arguments and select the manifest path;
- read bytes and parse JSON;
- select a parser/resolver by declared manifest version;
- invoke the application service;
- serialize the normalized report;
- preserve documented exit-code semantics.

Must not contain contract policy, target matching, package eligibility or diagnostic decisions. Filesystem access remains at this boundary.

### B. Version dispatcher

Input: parsed JSON value.

Output: a typed versioned input envelope:
- `legacy`: route to the existing legacy semantic path and mark consumer-contract readiness `legacy_unresolved`;
- supported `v2`: route to v2 schema and semantic validation;
- unsupported declared version: reject with a stable unsupported-version diagnostic.

No legacy manifest may be silently upgraded, assigned `none_required`, or treated as consumer-clear.

### C. Schema validator

Responsibilities:
- validate the selected manifest version against its immutable schema;
- report structural errors and JSON pointers;
- reject unsupported fields, enum values and invalid record shapes;
- keep schema validation distinct from semantic target resolution.

Prefer a standards-compliant JSON Schema Draft 2020-12 validator for schema conformance. Runtime-specific semantic checks remain separate and must not be described as full schema validation.

### D. Canonical registry adapter

Provides read-only canonical identifiers for:
- domain IDs;
- workstream IDs and domain-to-workstream mapping;
- manifest-local package IDs;
- UI surface and journey IDs.

The adapter validates exact identifiers. It must not normalize aliases, guess from display names or perform fuzzy matching. Registry version/hash should be included in evidence metadata when registry changes can affect results.

### E. Pure semantic resolver

Input: validated versioned manifest plus canonical registry snapshot.

Responsibilities:
- resolve package, workstream and domain consumer targets by exact ID;
- collect the union of applicable bindings;
- enforce exact `contract_id + version` pins;
- distinguish `required` from `reference_only`;
- evaluate `required`, `none_required` and `unresolved` package policies;
- emit normalized resolution facts and diagnostics.

The resolver must be a pure function: no filesystem, network, environment, clock, random values, mutable global state or writes. Evidence existence checks belong in a separate adapter; the pure resolver receives the result as explicit input.

### F. Independent gate evaluators

Evaluate independent dimensions without allowing one gate to impersonate another:

- planning eligibility;
- consumer contract readiness;
- UI surface contract readiness;
- package and change dependency readiness;
- owner approval;
- elevated-risk and sensitive-action authorization;
- terminal package/change state;
- hard execution boundary.

The UI surface contract remains independent from functional UI package contracts. Contract clearance never implies approval or execution permission.

### G. Diagnostic normalizer and aggregator

Responsibilities:
- validate diagnostic records against the proposed diagnostic contract;
- deduplicate only by the agreed diagnostic identity tuple;
- preserve distinct failing contract/version records;
- sort diagnostics deterministically;
- aggregate package diagnostics into workstream and plan summaries without widening scope.

Diagnostic identity must include at least `code`, gate, exact scope, contract ID/version where applicable, and source pointer. Do not deduplicate by message text.

### H. Impact-plan projector

Consumes resolved facts and gate outcomes to produce:
- impacted domains and workstreams;
- package planning batches;
- screen and journey review impacts;
- per-package planning and contract statuses;
- plan-level counts and blocked IDs by reason;
- evidence fingerprint inputs;
- explicit hard-false execution fields.

It must not re-run matching logic or reinterpret diagnostics. It is a projection layer over already resolved facts.

### I. Evidence adapter and fingerprint service

Keep two distinct operations:
1. evidence-reference verification (repository adapter; read-only and potentially unavailable);
2. deterministic fingerprint calculation from explicit byte/hash inputs.

A syntactically valid evidence reference is not proof that the target exists. If verification is unavailable, report `evidence_unverified`/warning according to the adopted policy; never silently claim evidence was verified. Fingerprint inputs must include the selected manifest bytes/normalized representation, relevant contract/schema/registry versions and referenced source hashes as explicitly defined by the adopted evidence policy.

## 4. Data flow

```text
CLI / read-only file adapter
          |
          v
JSON parse + manifest version dispatch
          |
          +---- legacy ----------------> legacy analyzer path
          |                               (conservative behavior)
          |
          +---- supported v2 ----------> v2 schema validation
                                          |
                                          v
                                  canonical registry snapshot
                                          |
                                          v
                                  pure semantic resolver
                                          |
                      +-------------------+-------------------+
                      |                   |                   |
                      v                   v                   v
                planning gate       contract gate       UI surface gate
                      |                   |                   |
                      +-------------------+-------------------+
                                          |
                                dependency / approval /
                                authorization / terminal gates
                                          |
                                          v
                              diagnostic normalization
                                          |
                                          v
                               impact-plan projection
                                          |
                                          v
                              evidence + deterministic output
                                          |
                                          v
                              JSON report (read-only)
```

The diagram expresses logical responsibilities, not a commitment to a specific file layout or asynchronous orchestration framework.

## 5. Proposed module boundaries

Candidate module map (names are provisional):

| Module | Pure? | Permitted dependencies | Prohibited responsibility |
|---|---|---|---|
| `pdse-cli-adapter` | No | filesystem, JSON parser, application service | gate semantics |
| `manifest-version-dispatcher` | Yes | version constants | implicit migration |
| `manifest-schema-validator` | Adapter | pinned schema validator | contract readiness |
| `canonical-registry` | Yes/snapshot | immutable registry data | fuzzy target inference |
| `consumer-binding-resolver` | Yes | typed input + registry snapshot | filesystem/evidence lookup |
| `gate-evaluators` | Yes | resolved facts | execution authorization |
| `diagnostic-contract` | Yes | diagnostic schema/constants | message-based branching |
| `diagnostic-aggregator` | Yes | normalized diagnostics | globalizing package failures |
| `surface-impact-resolver` | Yes | surface contract snapshot | functional contract substitution |
| `dependency-planner` | Yes | validated graph | authorizing blocked dependents |
| `evidence-adapter` | No/read-only | repository reads | writes or automatic acceptance |
| `impact-plan-projector` | Yes | resolved facts + gate outcomes | repeating resolver decisions |
| `fingerprint-service` | Yes | explicit bytes/hash records | hidden file reads |
| `legacy-analyzer` | Existing behavior | current legacy code | interpreting v2 fields |

A first implementation may retain fewer physical files, but these logical interfaces must remain testable independently. Do not split files merely for appearance.

## 6. Core typed interfaces (illustrative)

```ts
type ContractState = "draft" | "frozen" | "deprecated";
type ConsumerRole = "required" | "reference_only";
type ConsumerTargetType = "workstream" | "domain" | "work_package";
type ContractPolicy =
  | { kind: "required" }
  | { kind: "none_required"; rationale: string; evidenceRef: string }
  | { kind: "unresolved" };

interface ContractPin {
  contractId: string;
  version: string;
  state: ContractState;
}

interface ConsumerBinding {
  contractId: string;
  version: string;
  targetType: ConsumerTargetType;
  targetId: string;
  role: ConsumerRole;
  rationale: string;
  evidenceRef: string;
  ownerRole: string;
}

interface PackageResolution {
  packageId: string;
  planningStatus: "eligible" | "blocked" | "not_applicable";
  contractGateStatus: "clear" | "blocked" | "unresolved" | "not_applicable";
  applicableBindings: ConsumerBinding[];
  requiredPins: ContractPin[];
  diagnosticIds: string[];
}

interface ResolverResult {
  validationStatus: "valid" | "invalid";
  packageResolutions: PackageResolution[];
  diagnostics: Diagnostic[];
  executionAuthorized: false;
  writeOperations: false;
}
```

These TypeScript types are conceptual. Field casing, discriminated-union representation, runtime schema and exact status vocabulary require owner adoption before implementation.

## 7. Failure and compatibility behavior

- Schema-invalid input does not enter semantic resolution.
- Unsupported future versions fail closed; do not fall back to legacy parsing.
- Legacy input follows the current conservative path and reports consumer semantics as unresolved. Do not use v2 exemptions for legacy.
- Unknown target IDs, duplicate bindings, conflicting roles and duplicate contract/version records are validation failures.
- A package with `required` policy and no exact required binding is blocked.
- A package with `none_required` requires complete rationale/evidence and cannot override an applicable required binding.
- Every applicable required pin must resolve to its exact frozen version. No latest-version substitution.
- Reference-only records neither block nor satisfy required readiness.
- A UI surface contract cannot satisfy an ordinary functional UI contract.
- Dependency, approval, risk, sensitive-action and terminal-state gates remain independent.
- If evidence verification is unavailable, expose that fact; do not convert uncertainty into verified evidence.
- Every report retains `execution_authorized: false` and `write_operations: false`.

## 8. Testing architecture

Test each pure boundary independently, then integration composition:

1. version dispatcher: legacy, supported v2, unsupported future;
2. schema validator: valid/invalid fixtures for each supported version;
3. registry adapter: canonical IDs, unknown IDs, exact matching;
4. consumer resolver: scope union, role behavior, pinning, exemptions, isolation;
5. gate evaluators: independent dimensions and terminal states;
6. diagnostic normalizer: code stability, scope, multiplicity, ordering;
7. projector: no reinterpretation, package/workstream/plan aggregation;
8. evidence adapter: missing/unavailable/resolved targets, read-only behavior;
9. end-to-end differential tests: legacy output unchanged and v2 behavior matches DUAL matrix.

Every test must assert structured fields and reason codes; avoid message snapshots as the sole assertion. Use deterministic fixtures and injected registry/evidence snapshots. No network or repository access inside pure unit tests.

## 9. Migration sequence

| Gate | Deliverable | Exit criterion |
|---|---|---|
| A — owner adoption | Approved consumer model + diagnostic contract + package taxonomy + versioning | Explicit owner decision recorded |
| B — versioned contracts | v2 schema, schemas tests, immutable fixtures | Schema validator passes all fixtures |
| C — resolver core | Pure resolver and diagnostic normalizer | DUAL-002–023 pass |
| D — gate composition | Independent gate evaluators and projector | DUAL-024–029 pass |
| E — deterministic proof | Ordering, evidence and hard-false tests | DUAL-030–038 pass |
| F — compatibility proof | Legacy/v2 dual evaluation | Legacy output preserved; no unexplained delta |
| G — adoption | Reviewed implementation and explicit cutover decision | Existing conservative gate retained until approval |

No stage implicitly authorizes the next. CI success validates only the commit and commands represented by that CI workflow; it does not approve the architecture.

## 10. Open decisions

1. Approve the logical boundaries and the legacy dispatcher behavior.
2. Confirm whether the v2 resolver accepts only manifests or a manifest plus separately injected immutable registry/evidence snapshots.
3. Confirm canonical registry ownership and versioning.
4. Decide the exact `package_kind` vocabulary and whether workstream-level implementation tasks are prohibited unless represented by packages.
5. Approve evidence verification failure semantics.
6. Approve exact output envelope/version policy and status vocabulary.
7. Decide whether the first implementation remains in one module with pure functions or is split into files by boundary.

## 11. Non-goals and safety boundary

This architecture does not introduce event buses, autonomous agents, parallel task dispatch, automatic code/UI generation, write-capable plugins, financial posting, commission settlement, reserve release, payouts, production migrations, public deployment or merge automation. It does not alter the SWENETR business or financial rules.

## 12. Evidence statement

The current analyzer source was inspected at the baseline commit stated above. This document is an architecture proposal derived from source inspection and previously recorded PDSE design artifacts. No executable code, schema, tests, manifest, CI workflow or runtime was changed by authoring this document. No local tests or commands were executed for this document.

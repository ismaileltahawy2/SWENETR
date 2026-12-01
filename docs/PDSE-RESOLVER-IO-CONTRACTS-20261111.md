# PDSE Resolver Input/Output Interface Contracts — 2026-11-11

## Status and boundary

**Proposed interface specification only.** This document makes the resolver architecture testable at component boundaries. It is not an adopted API, JSON schema, implementation, or authorization to change the analyzer.

Baseline: PR #74, branch `docs/parallel-development-engine-20261110`, inspected head `a0eca90e06a21cfd26bbe54879bf12177c1def2a`.

No financial, commerce, security, production-data, migration, ledger, reserve, payout, UI runtime, CI workflow, merge or deployment behavior is changed.

## 1. Interface design rules

- Inputs are explicit immutable values; no hidden reads from disk, environment, clock, network or mutable globals inside pure components.
- Each stage returns a discriminated result. A failed stage cannot be mistaken for an empty successful result.
- Preserve source identity and provenance from parse through report projection.
- Never infer a contract binding, package exemption, target alias, approval or evidence verification.
- Do not silently repair invalid input. Normalization may canonicalize ordering only after validation and must not alter business meaning.
- Diagnostics are structured data; consumers must not parse message text.
- Output ordering is deterministic and independent of input object-key order.
- A successful planning result never authorizes execution or writes. Both safety flags are literal false in every result variant.

## 2. Shared primitive types

The following TypeScript notation is conceptual. Runtime validation must accompany it; TypeScript types alone do not validate JSON.

```ts
type JsonPointer = string;
type ManifestVersion = "legacy" | "2";
type ContractState = "draft" | "frozen" | "deprecated";
type ConsumerRole = "required" | "reference_only";
type ConsumerTargetType = "workstream" | "domain" | "work_package";
type PackageKind = "implementation" | "planning" | "review" | "documentation";
type ContractPolicy =
  | { kind: "required" }
  | { kind: "none_required"; rationale: string; evidenceRef: string }
  | { kind: "unresolved" };

interface SourceLocation {
  pointer: JsonPointer;
  file?: string;
}

interface Diagnostic {
  code: string;
  severity: "error" | "warning" | "info";
  gate: string;
  scope: Record<string, string>;
  message: string;
  details: Record<string, unknown>;
  remediation: string;
  source: SourceLocation;
  resolver_version: string;
}

interface SafetyBoundary {
  execution_authorized: false;
  write_operations: false;
}
```

Do not use `unknown` fields in serialized output without a corresponding code-specific runtime schema. The notation above is a concise interface sketch, not a license for arbitrary payloads.

## 3. Stage contracts

### 3.1 JSON parse adapter

**Input**
- raw manifest bytes;
- source file identifier supplied by caller.

**Output**
```ts
type ParseResult =
  | { ok: true; value: unknown; sourceFile: string; rawSha256: string }
  | { ok: false; diagnostics: Diagnostic[]; sourceFile: string };
```

**Invariants**
- Parse failure returns no partial manifest.
- Hash is computed from the exact bytes read, not a reserialized object.
- This is the only stage that reads the manifest file.
- No path supplied by manifest content may be opened by this stage.

### 3.2 Version dispatcher

**Input:** parsed JSON value.

**Output**
```ts
type DispatchResult =
  | { ok: true; version: "legacy"; manifest: LegacyManifest; compatibility: "legacy_unresolved" }
  | { ok: true; version: "2"; manifest: V2Manifest }
  | { ok: false; diagnostics: Diagnostic[] };
```

**Invariants**
- Legacy classification is explicit and preserves the legacy input.
- A declared but unsupported future version is rejected; never fall back to legacy.
- A malformed/missing version is classified only according to a documented legacy discriminator. Ambiguous inputs fail closed.
- No migration or field synthesis occurs.

### 3.3 Schema validator

**Input:** discriminated versioned manifest.

**Output**
```ts
type SchemaResult<T> =
  | { ok: true; value: T; schemaId: string; schemaVersion: string }
  | { ok: false; diagnostics: Diagnostic[]; schemaId: string };
```

**Invariants**
- The validator runs only the schema selected by the dispatcher.
- Errors include stable codes and JSON pointers.
- A v2 schema error prevents semantic resolution.
- The validator reports schema conformance only; it does not claim evidence existence, contract readiness or approval.

### 3.4 Canonical registry provider

**Input:** manifest version plus registry snapshot selector.

**Output**
```ts
interface RegistrySnapshot {
  registryVersion: string;
  registrySha256: string;
  domains: readonly string[];
  workstreams: readonly { id: string; domains: readonly string[] }[];
  uiSurfaces: readonly string[];
  journeys: readonly string[];
}
```

**Invariants**
- Package IDs are manifest-local and are not supplied as globally valid registry IDs.
- The snapshot is immutable for one analysis.
- Aliases and fuzzy matching are forbidden.
- Registry loading is an adapter concern; semantic resolution receives the snapshot as an argument.
- If a registry version cannot be selected or verified, return an explicit failure rather than an empty registry.

### 3.5 Evidence verification adapter

**Input**
```ts
interface EvidenceRequest {
  evidenceRef: string;
  expectedKind: "repository_path" | "decision_id" | "other";
  sourceScope: Record<string, string>;
}
```

**Output**
```ts
type EvidenceResult =
  | { status: "verified"; evidenceRef: string; contentSha256?: string }
  | { status: "unresolved"; evidenceRef: string; reasonCode: string }
  | { status: "unavailable"; evidenceRef: string; reasonCode: string };
```

**Invariants**
- Read-only access only.
- A syntactically valid reference is not automatically verified.
- Unavailable evidence is not converted into verified evidence.
- The pure resolver receives evidence results as explicit input; it never performs I/O.
- Evidence verification policy (whether warning or blocking) remains an owner decision.

### 3.6 Pure consumer-binding resolver

**Input**
```ts
interface ResolverInput {
  manifest: V2Manifest;
  registry: RegistrySnapshot;
  evidence: readonly EvidenceResult[];
  resolverVersion: string;
}
```

**Output**
```ts
interface BindingResolution {
  packageId: string;
  policy: ContractPolicy;
  applicableBindings: readonly ConsumerBinding[];
  requiredPins: readonly ContractPin[];
  referenceBindings: readonly ConsumerBinding[];
  status: "clear" | "blocked" | "unresolved" | "not_applicable";
  diagnosticIds: readonly string[];
}

type ResolverResult =
  | {
      ok: true;
      packageResolutions: readonly BindingResolution[];
      diagnostics: readonly Diagnostic[];
      execution_authorized: false;
      write_operations: false;
    }
  | {
      ok: false;
      diagnostics: readonly Diagnostic[];
      execution_authorized: false;
      write_operations: false;
    };
```

**Invariants**
- Exact package/workstream/domain target matching only.
- Applicable bindings are the union of exact matches.
- Exact `contract_id + version` pins only; never substitute latest.
- Every applicable required contract must be frozen.
- Reference-only bindings are informational and neither satisfy nor block required policy.
- No applicable required binding under `required` policy is a blocker.
- `none_required` requires complete rationale/evidence and cannot override a required binding.
- Duplicate records, conflicting roles, unknown targets and duplicate contract/version records fail closed.
- Output is deterministic under permutation of input arrays after canonical sorting.
- Resolver does not mutate input objects.

### 3.7 Independent gate evaluators

**Input:** validated package graph, resolver facts, UI surface facts, approval/risk/sensitive-action facts, dependency facts.

**Output**
```ts
interface GateResult {
  scope: Record<string, string>;
  planning_status: "eligible" | "blocked" | "not_applicable";
  contract_gate_status: "clear" | "blocked" | "unresolved" | "not_applicable";
  ui_surface_gate_status: "clear" | "blocked" | "unresolved" | "not_applicable";
  dependency_status: "clear" | "blocked" | "unresolved" | "not_applicable";
  approval_status: "approved" | "pending" | "rejected" | "superseded";
  authorization_status: "not_required" | "required" | "granted" | "blocked";
  diagnostics: readonly Diagnostic[];
  execution_authorized: false;
  write_operations: false;
}
```

**Invariants**
- Each gate reports its own result; one gate cannot satisfy another.
- Planning eligibility may be true for planning/review/documentation packages while implementation contract readiness is not applicable.
- A contract-clear result does not imply owner approval or authorization.
- UI surface contract and functional UI package contracts remain separate.
- Terminal state and unresolved dependencies remain effective blockers.
- Both safety flags remain false.

### 3.8 Diagnostic normalizer

**Input:** diagnostics emitted by validators and gate evaluators.

**Output:** validated, deduplicated and ordered diagnostics plus stable diagnostic IDs.

**Invariants**
- Deduplication uses structured identity, never message text.
- Distinct contract IDs/versions and package scopes remain distinct.
- Ordering follows the diagnostic contract specification.
- Message localization or wording changes do not change identity.
- Unknown codes are preserved only if the compatibility policy explicitly allows pass-through; otherwise return an explicit compatibility diagnostic and fail closed.

### 3.9 Impact-plan projector

**Input:** validated manifest, workstream/package graph, gate results, surface impacts, diagnostics, evidence metadata.

**Output**
```ts
interface ImpactPlan {
  engine: "SWENETR-PDSE";
  manifest_id: string;
  manifest_version: ManifestVersion;
  validation_status: "valid" | "invalid";
  planning_status: "eligible" | "blocked" | "mixed" | "not_applicable";
  package_results: readonly GateResult[];
  diagnostics: readonly Diagnostic[];
  evidence: EvidenceSummary;
  execution_authorized: false;
  write_operations: false;
}
```

**Invariants**
- Projector does not perform target matching or recompute gate decisions.
- Package status is primary; workstream and plan statuses are derived aggregations.
- Aggregation retains package IDs and reason codes.
- No unrelated package failure becomes a global blocker.
- Output does not claim implementation or runtime execution.

### 3.10 Serializer and CLI exit mapping

The serializer accepts only a fully formed report envelope and emits canonical JSON. It does not add, remove or reinterpret diagnostics.

Proposed exit-code categories (exact mapping needs owner approval):
- `0`: report generated; manifest valid; no fatal analysis error. A plan may still be blocked.
- `1`: semantic analysis rejected or manifest invalid.
- `2`: CLI usage, file read or JSON parse error.
- `3`: caller-supplied expected fingerprint mismatch.
- `4`: unsupported version or diagnostic-contract compatibility failure, if not already represented under schema/semantic rejection.

Do not collapse "report generated but blocked" into process failure unless the CLI contract explicitly chooses that policy. A nonzero exit code must never be used as a proxy for execution authorization.

## 4. Cross-stage envelope and provenance

Every successful report should carry:
- manifest ID and version;
- exact source file identifier and raw-byte SHA-256;
- schema ID/version;
- resolver version;
- registry version/hash;
- diagnostic contract version;
- relevant UI surface contract ID/version/hash;
- normalized impact fingerprint and the declared algorithm;
- timestamp only if explicitly supplied by the caller; the pure resolver must not read the clock.

Missing provenance must be explicit. Do not fabricate versions, hashes, timestamps or source pointers.

## 5. Failure propagation table

| Failure | Stops which stage? | May planning-only work continue? | May implementation be clear? |
|---|---|---|---|
| JSON parse failure | Entire analysis | No manifest-derived work | No |
| Unsupported manifest version | Entire analysis | No | No |
| Schema invalid | Semantic resolution | No, unless a separately defined safe partial-report mode is adopted | No |
| Registry unavailable | Consumer target resolution | No v2 target-dependent plan | No |
| Unknown binding target | v2 validation/resolution | Only unrelated planning if explicitly supported and reported | No for affected scope |
| Required binding absent | Package contract gate | Yes, if package is independently planning-only | No for affected package |
| Required contract draft/deprecated | Package contract gate | Yes, where planning scope is independent | No for affected package |
| Evidence unavailable | According to adopted evidence policy | Possibly | Never infer clear from unavailable evidence |
| UI surface contract unresolved | UI surface gate | Non-UI planning may continue | No for affected UI surface |
| Dependency unresolved | Dependent package planning | Independent packages may continue | No for dependent package |
| Approval absent | Approval gate | Planning/review may continue | No authorization |
| Serializer failure | Report delivery | No trustworthy report | No |

Partial planning is permitted only if the report clearly identifies omitted/blocked scopes and does not hide a failed prerequisite.

## 6. Interface acceptance suite

The following tests are required before implementation is adopted:

1. Parse adapter returns exact raw-byte hash and no partial object on invalid JSON.
2. Dispatcher preserves legacy bytes/meaning and rejects unsupported future versions.
3. Schema validator selects the correct schema and stops v2 semantic resolution on errors.
4. Registry adapter returns immutable canonical IDs and fails when unavailable.
5. Evidence adapter distinguishes verified, unresolved and unavailable.
6. Resolver is pure: same input gives deeply equal output; input remains unchanged.
7. Resolver target matching is exact and union semantics are stable under input permutations.
8. Required/reference-only role semantics and exact version pinning are enforced.
9. Independent gates do not substitute for each other.
10. Diagnostic normalization preserves distinct scopes and contract versions.
11. Projector does not recalculate or widen resolver decisions.
12. Serializer output is byte-stable for equivalent normalized input.
13. All success and failure result variants retain both hard-false safety flags.
14. Legacy differential output is captured and compared before any cutover.

## 7. Implementation sequencing

1. Owner adoption of consumer model, diagnostic contract, package taxonomy and manifest versioning.
2. Freeze the interface types and JSON schemas as versioned design artifacts.
3. Implement dispatcher and schema validation without changing legacy behavior.
4. Implement pure resolver with fixture-driven tests.
5. Implement independent gate evaluators and diagnostics.
6. Integrate projector and evidence adapters.
7. Run dual evaluation against legacy fixtures and prove no unexplained differences.
8. Obtain explicit adoption approval before replacing the conservative gate.

No code implementation should start solely because this document exists.

## 8. Unresolved owner decisions

- Whether a v2 report can include partial planning results when one package fails schema-semantic validation, or whether validation is manifest-global.
- Whether evidence verification unavailable is warning or blocking for `none_required`.
- Whether source pointer is mandatory for every diagnostic or optional for aggregate diagnostics.
- Whether CLI exit code 4 is necessary or compatibility errors use code 1.
- Whether timestamp is omitted entirely or supplied as an explicit caller field.
- Whether workstream-level implementation tasks are disallowed unless represented by work packages.

## 9. Evidence and safety statement

This document is a design specification based on source and proposal inspection. It is not executable code or test output. No local commands or tests were run for its authoring. No analyzer, schema, test, manifest, workflow, UI runtime, finance/commerce logic, production data, migration, ledger, reserve, payout, merge or deployment was changed.

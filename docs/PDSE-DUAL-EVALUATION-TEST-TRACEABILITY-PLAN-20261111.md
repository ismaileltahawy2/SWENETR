# PDSE Dual-Evaluation Test Traceability and Fixture Plan — 2026-11-11

## Authority and baseline

**Planning artifact only.** This plan does not introduce executable v2 tests, change current behavior, adopt the consumer-binding proposal, or authorize execution.

Repository: `ismaileltahawy2/SWENETR`  
Branch: `docs/parallel-development-engine-20261110`  
Baseline commit inspected: `0655f19c14a8f609556cecf6bcb3696fbf628a20`  
Current test source blob: `81bd77ef249abcd3b982d0e7326b818ff37ebb23`  
Current test declarations counted from source: **35**  
Acceptance matrix: **38 DUAL cases**

The current 35 tests are legacy analyzer tests. A related legacy test is not counted as satisfying a v2 case.

## Traceability matrix

| DUAL case | Existing legacy test / coverage | V2 test to add after adoption | Required fixture / assertion |
|---|---|---|---|
| 001 | `builds a dry-run plan from the actual owner-approved PDSE change record` (partial) | `dualEval_preservesCurrentManifestAsLegacyUnresolved` | Immutable input + normalized legacy JSON golden; v2 adds diagnostics only |
| 002 | None | `dispatchesVersionlessManifestToLegacyUnresolved` | Versionless legacy input; no implicit exemption |
| 003 | None | `validatesSupportedV2ManifestWithV2SchemaOnly` | Minimal valid v2 manifest; reject legacy-only interpretation |
| 004 | None | `rejectsUnsupportedFutureManifestVersion` | Future version number; stable unsupported-version diagnostic |
| 005 | `blocks implementation when contracts are missing or still draft` (legacy global behavior only) | `blocksRequiredPackageWithoutApplicableBinding` | Required implementation package, zero applicable required bindings |
| 006 | Same legacy test (partial) | `blocksExactRequiredBindingWhenDraft` | Required exact binding to draft contract; include contract ID/version in cause |
| 007 | Same legacy test (partial) | `clearsOnlyConsumerWithFrozenExactVersion` | Exact pinned frozen version; sibling package remains independently evaluated |
| 008 | None | `doesNotSubstituteNewerFrozenVersionForPinnedVersion` | Pinned 1.0 draft, 1.1 frozen; package remains blocked |
| 009 | Same legacy test (partial) | `blocksDeprecatedPinnedVersion` | Exact pinned deprecated contract |
| 010 | None | `referenceOnlyDraftBindingIsInformational` | Draft reference-only binding; no required-gate block |
| 011 | None | `unrelatedFrozenContractCannotUnblockPackage` | Target A required binding unresolved + unrelated frozen contract B |
| 012 | None | `unrelatedDraftContractCannotBlockPackage` | Target A no relation to draft contract B |
| 013 | None | `resolvesPackageTargetOnlyForExactPackageId` | Exact package ID and near-match ID; no fuzzy alias |
| 014 | None | `resolvesWorkstreamBindingOnlyWithinExactWorkstream` | One matching and one nonmatching workstream package |
| 015 | None | `resolvesDomainBindingOnlyWithinCanonicalDomain` | Canonical domain plus unknown/near-match domain |
| 016 | None | `unionsApplicableBindingScopesDeterministically` | Package + workstream + domain bindings; stable deduplication identity |
| 017 | None | `rejectsDuplicateConsumerBinding` | Duplicate contract/version/target/role record |
| 018 | None | `rejectsConflictingRolesForSameBindingTarget` | Same contract/target with required and reference_only |
| 019 | None | `rejectsUnknownConsumerTargetId` | Unknown package/workstream/domain ID |
| 020 | None | `rejectsUnknownConsumerTargetType` | Target type outside closed enum |
| 021 | None | `acceptsEvidenceBackedNoneRequiredForScopedPackage` | Non-implementation package; rationale + evidence ref; scoped outcome only |
| 022 | None | `rejectsNoneRequiredWithoutEvidence` | Missing rationale and/or evidence; fail closed |
| 023 | None | `rejectsNoneRequiredWhenRequiredBindingApplies` | Conflicting exemption and applicable required binding |
| 024 | UI surface contract tests (partial) | `keepsDraftSurfaceGateIndependentFromFrozenFunctionalContract` | Frozen functional contract + draft surface contract |
| 025 | UI surface contract tests (partial) | `keepsMissingFunctionalBindingBlockedWithFrozenSurfaceContract` | Frozen surface contract + absent required functional binding |
| 026 | `builds deterministic batches and allows UI, UX and docs to proceed after their contracts` (partial) | `documentationPlanningDoesNotImplyImplementationReadiness` | Documentation package, explicit package kind, contract not-applicable |
| 027 | Dependency ordering tests (partial) | `planningDependencyCannotSatisfyImplementationContractGate` | Eligible planning prerequisite + implementation dependent with missing contract |
| 028 | `keeps declared blocked and terminal work packages...` | `terminalPackageStateDominatesContractClearance` | Blocked/superseded/rejected packages with otherwise frozen bindings |
| 029 | `rejects dependency cycles rather than scheduling blocked tasks` | `rejectsMixedPlanningImplementationDependencyCycle` | Cycle across package kinds; deterministic error |
| 030 | `pins deterministic manifest...` (partial) | `dualEvaluationOutputIsByteStable` | Repeated same manifest; normalized diagnostics and ordering |
| 031 | Same deterministic evidence test (partial) | `dualEvaluationIgnoresObjectKeyOrder` | Deep key-order permutations; identical normalized result |
| 032 | None | `consumerOrderDoesNotChangeResolution` | Permuted consumer arrays; canonical output order |
| 033 | None | `unresolvedEvidenceTargetProducesDiagnostic` | Missing evidence target; resolver adapter result separated from pure semantics |
| 034 | None | `evidenceDoesNotSatisfyFrozenStateRequirement` | Existing evidence target + draft required contract |
| 035 | Approval-gate tests (partial) | `clearContractsDoNotImplyOwnerApproval` | All required contracts frozen; approval missing |
| 036 | `keeps execution and writes disabled...` (partial) | `ownerApprovalStillCannotEnableExecutionOrWrites` | All gates clear + owner approval; both hard-false flags |
| 037 | Legacy malformed-manifest tests (partial) | `v2InvalidFixturesReturnStableDiagnosticsWithoutCrash` | Invalid v2 fixture corpus; stable codes and no permissive fallback |
| 038 | Hard-false invariant tests (partial) | `executionAndWritesRemainFalseAcrossDualFixtureCorpus` | Parameterized all valid/invalid v2 fixtures; both flags false |

## Proposed fixture layout (after explicit adoption)

Keep v2 fixtures separate from current production manifests and legacy fixtures:

- `tests/fixtures/pdse/legacy/` — immutable current-format manifests and normalized legacy output.
- `tests/fixtures/pdse/v2/valid/` — supported minimal and representative valid v2 manifests.
- `tests/fixtures/pdse/v2/invalid/` — schema and semantic rejection cases.
- `tests/fixtures/pdse/v2/consumers/` — target-scope, role, version and unrelated-contract isolation cases.
- `tests/fixtures/pdse/v2/dual-evaluation/` — legacy/v2 comparison fixtures and normalized expected outcomes.

This layout is a recommendation, not an existing repository structure.

## Execution order and dependencies

1. **Gate A — model adoption:** owner approves consumer roles, target types, package policy, version pinning, evidence-reference semantics and legacy dispatch. Until then, stop at design artifacts.
2. **Gate B — schema contract:** publish a versioned schema and fixtures; validate with a standards-compliant JSON Schema Draft 2020-12 validator. Do not alter the current legacy schema in place.
3. **Gate C — pure resolver:** implement deterministic exact-match resolution with stable diagnostics; no filesystem/network side effects in the semantic resolver.
4. **Gate D — focused tests:** implement DUAL-002–023 first (version dispatch and consumer semantics), then DUAL-024–029 (independent gates and dependency interaction), then DUAL-030–038 (determinism, evidence, approval and safety invariants).
5. **Gate E — differential proof:** capture legacy output with the declared runtime; prove no legacy block is cleared and no execution/write flag changes.
6. **Gate F — project validation:** focused tests, complete test suite, lint/type checks, JSON Schema validation, then exact-head CI. Report each result separately.

## Acceptance rules

- A matrix row is covered only by an executable test asserting the stated v2 behavior; naming similarity or a legacy analog is insufficient.
- Each test must identify the fixture and the exact gate/status/diagnostic asserted.
- Cross-target isolation tests (DUAL-011 and DUAL-012) are release-critical and must be independently readable, not hidden inside a broad snapshot.
- UI surface and functional contract gates must have separate assertions.
- Legacy golden output is immutable once captured; intentional changes require an explicit reviewed migration classification.
- Any unclassified legacy/v2 difference fails the migration gate.
- No test, approval or contract status may set `execution_authorized` or `write_operations` to true.

## Current evidence limitations

The source-level count and mapping above were derived by inspecting the current test declarations and matrix. No Bun command, test runner, analyzer CLI, JSON Schema validator or local environment command was executed for this document. The traceability table is a proposed implementation plan, not a test report.

## Safety boundary

No analyzer, schema, current manifest, executable test, finance or commerce rule, production data, migration, UI runtime, ledger, payout, reserve, CI configuration, merge or deployment was changed.

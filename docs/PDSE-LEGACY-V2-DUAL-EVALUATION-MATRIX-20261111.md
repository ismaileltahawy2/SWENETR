# PDSE Legacy/V2 Dual-Evaluation Acceptance Matrix — 2026-11-11

## Status and authority

**Design artifact only. Not an adopted contract policy, executable test suite, or authorization to modify the analyzer.**

This matrix operationalizes the compatibility gate in `PDSE-CONTRACT-BINDING-MIGRATION-GATE-20261111.md`. Its purpose is to make the future migration falsifiable: each fixture has a defined input class, expected legacy result, expected v2 result, and invariant. No fixture may authorize writes or execution.

## Evaluation dimensions

The implementation must report these dimensions independently; a single flattened `ready` flag is insufficient:

- `manifest_validation`: valid, invalid, unsupported_version, or legacy_valid.
- `planning_status`: schedulable, dependency_blocked, terminal, or invalid.
- `contract_gate_status`: clear, blocked, unresolved, or not_applicable.
- `surface_gate_status`: independently evaluated UI/surface contract outcome.
- `approval_status`: proposed, approved, rejected, or missing.
- `execution_authorized`: always false in this PDSE scope.
- `write_operations`: always false in this PDSE scope.

## Acceptance matrix

| ID | Fixture | Legacy-path expectation | Versioned-path expectation | Release-blocking invariant |
|---|---|---|---|---|
| DUAL-001 | Current checked-in manifest, unchanged | Preserve captured legacy output | Mark implementation contract readiness legacy-unresolved; compare only | No more-permissive result |
| DUAL-002 | Legacy manifest missing version | Legacy validator behavior unchanged | Explicit legacy dispatch; never infer `none_required` | No silent exemption |
| DUAL-003 | Supported v2 manifest | Not applicable | Validate against only v2 schema and semantics | No mixed-version interpretation |
| DUAL-004 | Unsupported future version | Not applicable | Reject with stable code | Fail closed |
| DUAL-005 | Required policy, no binding | Not applicable | Contract blocked | Empty binding set is not implicit exemption |
| DUAL-006 | Required binding to draft contract | Not applicable | Contract blocked with exact contract/version reason | Draft never satisfies required gate |
| DUAL-007 | Required binding to frozen exact version | Not applicable | Contract clear if all other required bindings clear | Exact pin only |
| DUAL-008 | Required binding to newer frozen version only | Not applicable | Contract blocked | No version substitution |
| DUAL-009 | Required binding to deprecated pinned version | Not applicable | Contract blocked | Deprecated does not satisfy |
| DUAL-010 | Reference-only draft contract | Not applicable | Informational; does not block | Role semantics respected |
| DUAL-011 | Unrelated frozen contract | Preserve legacy behavior | Must not clear another package's required gate | No false unblocking |
| DUAL-012 | Unrelated draft contract | Preserve legacy behavior | Must not block unrelated package | No false broad blocking |
| DUAL-013 | Package-level binding | Not applicable | Applies only to exact package ID | Exact target matching |
| DUAL-014 | Workstream-level binding | Not applicable | Applies to packages in exact workstream | No fuzzy matching |
| DUAL-015 | Domain-level binding | Not applicable | Applies to packages in exact domain | Canonical domain registry |
| DUAL-016 | Package + workstream + domain bindings | Not applicable | Union of applicable bindings, de-duplicated by identity/version/role rules | Deterministic union |
| DUAL-017 | Duplicate identical binding | Not applicable | Reject or canonicalize only if explicitly specified; preferred: reject duplicate | No order-dependent result |
| DUAL-018 | Conflicting roles for same contract/target | Not applicable | Reject as ambiguous | Fail closed |
| DUAL-019 | Unknown target ID | Not applicable | Reject with target-specific diagnostic | No inferred aliases |
| DUAL-020 | Unknown target type | Not applicable | Reject | Closed target-type enum |
| DUAL-021 | `none_required` with rationale/evidence | Not applicable | Contract gate clear for that package only | Exemption is scoped and evidenced |
| DUAL-022 | `none_required` without evidence | Not applicable | Contract gate blocked/invalid | No unsupported exemption |
| DUAL-023 | `none_required` plus required binding | Not applicable | Reject policy conflict | No contradictory package policy |
| DUAL-024 | UI package with frozen functional UI contract but draft surface contract | Preserve independent surface gate | Contract gate may clear; surface gate remains blocked | UI gate independence |
| DUAL-025 | UI package with frozen surface contract but missing required functional contract | Preserve legacy behavior | Surface gate may clear; contract gate remains blocked | One gate cannot substitute for another |
| DUAL-026 | Documentation-only package with no implementation effect | Preserve schedulability | Planning may be schedulable; implementation readiness remains separate | No accidental execution eligibility |
| DUAL-027 | Planning package required by implementation package | Preserve dependency semantics | Dependency may schedule; does not satisfy dependent contract gate | Dependency is not a contract |
| DUAL-028 | Blocked/superseded/rejected package | Preserve terminal-state semantics | Planning status terminal/non-eligible | Terminal state cannot be overridden by contract clearance |
| DUAL-029 | Dependency cycle involving planning and implementation packages | Preserve fail-closed DAG behavior | Reject cycle deterministically | No partial scheduling around invalid graph |
| DUAL-030 | Same manifest evaluated repeatedly | Stable output | Byte-stable normalized diagnostics and ordering | Determinism |
| DUAL-031 | Permuted object key order | Same semantic result | Same normalized result | Key order irrelevant |
| DUAL-032 | Permuted consumer list order | Same semantic result after canonical sorting | Same normalized result | List order does not change eligibility |
| DUAL-033 | Missing evidence reference target | Not applicable | Evidence-resolution diagnostic; never auto-approve | Evidence existence is not assumed |
| DUAL-034 | Valid evidence reference but non-frozen contract | Not applicable | Required contract remains blocked | Evidence does not freeze contract |
| DUAL-035 | All contract gates clear, approval absent | Preserve approval gate | Planning/contract clear; approval missing | No implied authorization |
| DUAL-036 | All gates clear and owner approval present | Preserve current human gates | Still `execution_authorized=false` | Approval is not executor activation |
| DUAL-037 | Any invalid fixture | Existing fail-closed behavior | Stable validation diagnostics | No crash or permissive fallback |
| DUAL-038 | Any valid or invalid fixture | Existing output semantics | `execution_authorized=false`, `write_operations=false` | Hard safety invariant |

## Differential acceptance rules

1. Store the baseline input manifest, schema hash, analyzer hash, and normalized legacy output as immutable test fixtures.
2. Compare semantic outcomes, not incidental object-key ordering or timestamps.
3. For legacy inputs, v2 dual-evaluation may add diagnostics but must never clear a legacy block or imply a v2 exemption.
4. A v2-only fixture must be evaluated only by the versioned path; it must not be coerced into the legacy schema.
5. Differences must be classified as expected additive diagnostics, intended scoped behavior, or regression. Unclassified differences fail the migration.
6. The resolver must be pure and deterministic. File/network reads for evidence resolution belong in a separate adapter and cannot mutate gate outcomes silently.
7. Diagnostics must include stable machine-readable codes and target identity; prose messages are supplemental.
8. Aggregation must preserve package-level causes. A plan summary may summarize, but cannot erase which package or independent gate is blocked.

## Required evidence bundle before implementation

- Exact source commit and SHA-256 hashes for current manifest, schema, analyzer, and tests.
- Captured legacy analyzer JSON and command/environment description.
- Proposed v2 schema plus positive and negative fixtures.
- Semantic resolver unit tests for all applicable rows above.
- Existing analyzer regression suite results.
- Standards-compliant JSON Schema Draft 2020-12 validation result.
- Exact-head CI status for the migration commit.
- Reviewed diff proving no finance, commerce, production-data, migration, UI runtime, payout, reserve, merge, or deployment changes.

## Non-goals

This matrix does not define the final consumer schema, canonical target IDs, evidence URI grammar, or final diagnostic code names. Those remain design decisions. It does not authorize freezing any contract, changing the owner-approved manifest, replacing the global legacy gate, or enabling an executor.

## Current next action

Before touching implementation, capture the current manifest/analyzer output and source hashes using the repository's declared runtime and commit them as a read-only baseline artifact. If the required runtime is unavailable, record the missing evidence and do not substitute an unverified local execution.

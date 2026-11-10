# PDSE Dual-Evaluation Test Coverage Gap Audit — 2026-11-11

## Status

Source-level test inventory only. This document does not add or execute tests, implement v2 contract consumers, or approve a migration. The checked-in test file was read from branch `docs/parallel-development-engine-20261110` at snapshot `06a05034854c4bacb9510a9106d2696a16a38186`.

## Evidence

- Test source: `tests/pdse-impact-analyzer.test.ts`
- Git blob SHA: `81bd77ef249abcd3b982d0e7326b818ff37ebb23`
- Count of top-level `test("...")` declarations: **35**.
- Design matrix: `docs/PDSE-LEGACY-V2-DUAL-EVALUATION-MATRIX-20261111.md`
- Matrix cases: **38**.
- The 35 tests exercise the current legacy schema/analyzer behavior. The matrix is explicitly design-only and its v2 consumer-binding examples are not valid under the current manifest schema.

## Coverage classification

Legend:
- **Legacy analog** — a current test exercises a related existing behavior, but does not prove the v2 acceptance condition.
- **Partial** — some invariant is tested, but important dimensions or exact expectations are absent.
- **Gap** — no test in the current suite proves the stated v2 condition.

| Matrix IDs | Classification | Evidence / gap |
|---|---|---|
| DUAL-001 | Partial | The checked-in manifest is passed through the analyzer, but normalized output is not stored as an immutable golden baseline for differential comparison. |
| DUAL-002–004 | Gap | No manifest-version dispatch, legacy-unresolved mode, v2 schema path, or unsupported-future-version behavior exists in the current tests. |
| DUAL-005–010 | Gap | No `required` / `reference_only` consumer role semantics, package contract policy, exact consumer resolution, or exact version pinning tests. |
| DUAL-011–012 | Gap | No test proves unrelated frozen contracts cannot unblock a target or unrelated draft contracts cannot block it. |
| DUAL-013–016 | Gap | No package/workstream/domain consumer binding targets or deterministic union/deduplication semantics are implemented or tested. |
| DUAL-017–020 | Gap | No duplicate consumer binding, conflicting role, unknown target ID, or unknown target type validation exists. |
| DUAL-021–023 | Gap | No evidence-backed `none_required` policy or its conflict/missing-evidence cases are represented in the current manifest model. |
| DUAL-024 | Partial | Current tests establish that the UI surface contract can independently block UI, but there is no separate v2 functional-contract gate on the same package. |
| DUAL-025 | Partial | The suite checks a frozen functional-looking contract alongside a draft UI surface contract, but does not test the converse with a frozen surface contract and a missing required functional binding. |
| DUAL-026 | Legacy analog | Documentation-only work can remain planning-only while implementation workstreams are gated; no explicit package-kind / not-applicable contract status exists. |
| DUAL-027 | Gap | Existing dependency tests cover graph ordering/blocking, not the rule that a schedulable planning prerequisite cannot satisfy an implementation package's contract gate. |
| DUAL-028 | Legacy analog | A current test covers blocked, superseded and rejected packages plus transitive dependents; it does not combine those states with v2 contract-consumer resolution. |
| DUAL-029 | Partial | Cycles are rejected in the current DAG, but no fixture specifically combines planning and implementation package kinds. |
| DUAL-030–031 | Partial | Deterministic planning and object-key-order-independent evidence are tested; no normalized dual-evaluation diagnostic output exists. |
| DUAL-032 | Gap | Consumer-list permutation cannot be tested until consumer bindings exist. |
| DUAL-033–034 | Gap | Evidence references are descriptive strings today; no resolver verifies target existence or separates evidence resolution from gate semantics. |
| DUAL-035–036 | Legacy analog | Approval and sensitive-action gates are tested, and hard-false execution/write flags are asserted; no v2 all-contracts-clear package-level differential cases exist. |
| DUAL-037 | Partial | Several malformed legacy manifests are tested; there is no v2 validation corpus or stable diagnostic-code contract. |
| DUAL-038 | Legacy analog | Multiple tests assert hard-false execution/write flags; a single exhaustive property-style invariant over every v2 valid/invalid fixture is absent. |

## Confirmed current-suite coverage (35 tests)

The existing tests cover:
- UI surface and journey source mapping, deterministic evidence hashes, and reference existence.
- Current manifest structural validation, nested required fields, malformed dates, title/approval identity parity and dependency validation.
- Current global contract gate behavior for missing, draft, deprecated and frozen contract records.
- Separate UI surface-contract gating.
- Approval, elevated-risk and sensitive-action human gates.
- Change dependencies, work-package dependency DAG ordering, cycle rejection and terminal package-state propagation.
- Hard-false execution and write flags.

These are useful legacy safeguards. They do not constitute implementation or test coverage for the proposed consumer-binding model.

## Key conclusions

1. The 35-test suite is not a 35/38 pass against the dual-evaluation matrix. The matrix describes future semantics and most rows have no executable counterpart.
2. The most consequential untested risk remains cross-target isolation: unrelated contracts must neither block nor clear another package's required contract gate.
3. Version dispatch, exact version pinning, evidence-backed exemptions, and legacy/v2 differential comparison are entirely future work.
4. UI surface readiness must remain independent from functional UI/API contract readiness.
5. Existing global contract-gate tests should be retained as legacy regression tests; do not rewrite their expected behavior until the migration is explicitly adopted.
6. No test result is claimed here. This is a source inventory only.

## Recommended implementation gate

After explicit owner adoption of the consumer-binding model:
1. Define v2 manifest versioning and a closed schema for consumers and package contract policy.
2. Add isolated schema fixtures for CF-001 through CF-025 and DUAL-002 through DUAL-023.
3. Implement a pure resolver and stable diagnostic codes.
4. Add differential legacy/v2 fixtures for DUAL-001, DUAL-024 through DUAL-038.
5. Preserve existing legacy tests unchanged and compare captured legacy output against the baseline.
6. Run the focused Bun suite, full checks, and exact-head CI. Do not infer runtime test execution from CI documentation or source inspection.

## Safety boundary

No production source, analyzer, schema, manifest, test, dependency, CI configuration, finance/commerce behavior, migration, UI runtime, ledger, payout, reserve, merge or deployment changed in producing this audit.

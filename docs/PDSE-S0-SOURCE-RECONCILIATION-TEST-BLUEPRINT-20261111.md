# PDSE S0 Source Reconciliation and Test-Implementation Blueprint
**Date:** 2026-11-11  
**Status:** Source-reconciled design artifact; 11 characterization tests and four fixtures are now present; execution remains unverified  
**PR:** #74 — `docs/parallel-development-engine-20261110`

## 1. Exact source baseline
The following files were fetched from the PR branch at head `3069b96718dd9136250e91e87a8883dd8df3e04e` before preparing this blueprint.

| Source | Blob SHA |
|---|---|
| `scripts/pdse-impact-analyzer.mjs` | `924258ce44a55e9f7f8d5ca0c406cc35923f6981` |
| `schemas/change-manifest.schema.json` | `f2f0d615684d2c2c87be294bc2d26f3079d849cc` |
| `tests/pdse-impact-analyzer.test.ts` | `81bd77ef249abcd3b982d0e7326b818ff37ebb23` |
| `schemas/pdse-ui-surface-contract.json` | `bc47ca8596b0ac03c017382d7bd6ae0d6b9a1faf` |
| `changes/SWN-20261110-PDSE-001.json` | `0aa5420eb137d0dd5c1bee64b5d5984e3d26cb9f` |
| `package.json` | `42099cb558ae9fc0c224bd59d78076fd8972e02e` |

These are Git blob identifiers returned by GitHub, not locally recomputed SHA-256 digests.

## 2. Source-confirmed behavior
The analyzer source confirms the following current behavior:

1. `buildImpactPlan` validates the manifest before building the plan (source around lines 580 onward).
2. A manifest with no functional contracts is classified as `missing`.
3. Any supplied contract whose state is not `frozen` is unresolved.
4. If functional contracts are missing or any supplied contract is unresolved, the analyzer applies a fixed global gate to whichever of `DB`, `BE`, `UI`, and `EXT` are present in the workstream graph (lines 581–600).
5. The UI surface contract is checked separately when the `UI` workstream is present. Its unresolved status independently blocks `UI` (lines 584–600).
6. The aggregate contract gate reports `missing`, `not_frozen`, or `frozen`; it always sets `implementation_authorized: false` (lines 601–607).
7. The final plan always sets `execution_authorized: false` and `write_operations: false` (around lines 727–728).
8. Work-package and workstream scheduling status propagates the aggregate contract block (around lines 688–723).

This confirms the known scope mismatch: the analyzer has no explicit contract-to-consumer binding in the current manifest record. Do not treat the observed global gate as the intended V2 contract policy.

## 3. Existing test inventory reconciliation
The fetched test file contains **35 top-level test declarations** under `PDSE read-only impact analyzer`. Existing coverage already includes:
- missing/draft/deprecated/frozen contract state behavior;
- UI surface contract remaining a separate unresolved prerequisite;
- execution/write hard-false invariants;
- package and workstream dependency scheduling;
- schema/manifest validation;
- deterministic evidence fingerprinting;
- CLI success and stale-fingerprint exit behavior.

Therefore S0 must not blindly duplicate those assertions. Its incremental value is to preserve selected legacy output signatures as a separately named characterization layer and to make the known global-scope behavior explicit in a compact, reviewable baseline.

## 4. S0 case-to-source mapping
| S0 case | Existing source evidence | Incremental characterization assertion needed |
|---|---|---|
| S0-001 valid checked-in manifest | existing test: dry-run plan from actual manifest | Capture selected stable output fields and manifest identity |
| S0-002 invalid manifest | validator tests and CLI test | Capture error prefix and ensure no plan is returned |
| S0-003 missing functional contracts | existing contract-gate test | Preserve current `missing` status and exact affected IDs |
| S0-004 unrelated draft contract | global gate source lines 581–600 | Preserve current broad blocking as legacy behavior, explicitly labeled undesirable |
| S0-005 frozen unrelated contract | existing frozen assertion + source lines 582–599 | Preserve current broad unblocking behavior as legacy behavior, explicitly labeled undesirable |
| S0-006 UI surface contract draft | source lines 584–600 and existing UI test | Assert UI remains independently blocked |
| S0-007 hard-false execution | source lines 605–607, 727–728 and existing hard-false tests | Preserve all false invariants in baseline signature |
| S0-008 deterministic repeat | existing evidence fingerprint test | Compare normalized selected plan signature across repeated invocations |

S0-004 and S0-005 are essential regression sentinels for the known false-positive/false-negative scope defect. Their expected outputs must not be copied into V2 expected outputs.

## 5. Proposed implementation location and shape
Implemented test file: `tests/pdse-s0-legacy-baseline.test.ts` (11 top-level test declarations).

Checked-in fixtures:
- `tests/fixtures/pdse-s0/legacy-no-contracts.json`
- `tests/fixtures/pdse-s0/legacy-unrelated-draft-contract.json`
- `tests/fixtures/pdse-s0/legacy-unrelated-frozen-contract.json`
- `tests/fixtures/pdse-s0/legacy-ui-surface-unresolved.json`

The implemented test imports `buildImpactPlan`, loads the four checked-in fixtures, and asserts the documented legacy signature plus deterministic evidence/source mapping, missing mapping diagnostics, security surface mapping, and fingerprint sensitivity. The fixture set is `legacy-no-contracts.json`, `legacy-unrelated-draft-contract.json`, `legacy-unrelated-frozen-contract.json`, and `legacy-ui-surface-unresolved.json`. Avoid snapshots of the entire report because evidence hashes depend on referenced source contents and can create noisy, unrelated churn.

A normalization helper may select:
- `contract_gate.status`;
- `contract_gate.unresolved_contracts`;
- `contract_gate.blocked_implementation_workstreams`;
- workstream IDs and `execution_status`;
- `execution_authorized`;
- `write_operations`.

Do not normalize away diagnostic order, gate status, blocked IDs, or authorization flags.

## 6. Implementation safety gates
For any further S0 changes:
1. Re-fetch the target-branch source and confirm the current branch head before writing.
2. Inspect the complete analyzer return shape and fixture validation requirements.
3. Verify the proposed fixture domains produce no unrelated UI surface path dependencies unless the case specifically tests UI.
4. Confirm no fixture implies owner approval beyond its test-only synthetic context.
5. Add only demonstrably uncovered characterization tests; do not modify analyzer, schema, surface contract, or real change manifests under the legacy S0 baseline.
6. Run the focused Bun test file, then the repository test command if runtime access is available.
7. Report exact commit and exact-head CI status. If no local runtime is available, state that tests are unexecuted.

## 7. Status
| Deliverable | Status |
|---|---|
| S0 specification | Documented |
| Source re-fetch and blob identity | Confirmed again on the target branch; blob SHAs recorded in the implementation reconciliation note |
| Existing test inventory | Reconciled: 35 top-level tests in the main analyzer suite; 11 additional top-level S0 characterization tests |
| Incremental S0 assertions | Implemented: 11 test declarations in `tests/pdse-s0-legacy-baseline.test.ts` |
| Fixture files | Present: four fixtures under `tests/fixtures/pdse-s0/` |
| Local tests | Not run |
| Analyzer/schema/runtime changes | None |
| V2 consumer-binding approval | Still required |

## 2026-11-12 — filesystem-boundary regression

Impact evidence hashing now resolves each referenced source file through the filesystem before reading it. The analyzer rejects a source whose symlink target resolves outside the canonical repository root; ordinary in-root source files remain accepted. This closes a gap that lexical `resolve()` plus string-prefix containment alone could not detect.

- Implementation commits: `3a8a49403634b02d236007333829a579a5605044` and `eec0b9acf604be1d0e024551c94192bca8578650`; both observed CircleCI success.
- Regression test commit: `9a992bdabf7e4a054d1a9f14b60c88ca66d8b44e`; observed CircleCI success.
- The test creates temporary in-root and out-of-root directories, points an in-root symlink to the external directory, asserts rejection, and confirms an ordinary in-root file resolves.
- This protects impact-evidence file reads only; it does not claim a complete sandbox or remove all filesystem race conditions.


## 2026-11-12 — manifest timestamp schema/runtime parity follow-up

The change-manifest schema declares RFC 3339 date-time values. Runtime validation previously restricted numeric UTC offsets to 14:00, which was narrower than the schema's RFC 3339 format. The runtime guard now permits the RFC 3339 offset range through 23:59, while rejecting offsets above 23:59. Regression coverage includes both timestamp fields and invalid offset boundaries.

- Runtime commit: cf1d759c72647e217e67e11ef5d26d338765912e.
- Test commit: 3670d143e47bbf87324915c19fcef0c1f7f956a1.
- Exact-head CI is pending verification; local Bun tests were not run.
- This is a validation-parity correction only. It does not change execution authorization or the read-only status of the impact analyzer.


## 2026-11-12 — RFC 3339 parity extended to consumer review evidence

The consumer resolver reviewed_at parser is now aligned with the date-time format declared by the consumer registry schema: case-insensitive T/Z and offsets through 23:59 are accepted; out-of-range offsets, impossible calendar dates, invalid clock values, and timestamps without a timezone remain rejected.

- Implementation commit: 316267213b1dd527118f718ee7740cd56de7d27e — CircleCI success.
- Regression test commit: b64f3fc8ba4f05c1c67e6a25969e074803502bb8 — CircleCI success.
- Consumer inventory remains 15 entries with all mappings unreviewed; no implementation authorization is implied.

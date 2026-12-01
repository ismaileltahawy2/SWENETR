# PDSE S0 — Legacy Behavior Baseline Test Specification
**Date:** 2026-11-11  
**Status:** Proposed specification — not approved, not implemented, not executed  
**Scope:** Read-only characterization of the current PDSE impact analyzer before any resolver or contract-consumption implementation.

## 1. Purpose and safety boundary
S0 establishes an evidence-backed behavioral baseline for the existing analyzer. It is intended to distinguish intentional legacy behavior from defects already identified in the contract-consumption audit. It does not authorize changing the analyzer, schema, manifests, CI configuration, financial logic, production data, or execution permissions.

The baseline must record current outputs as observed, including undesirable behavior. A captured result is not an endorsement of that behavior and must not be used to define V2 semantics.

## 2. Preconditions
Before implementation of the baseline suite:
1. Re-fetch the exact PR head and source files; do not rely on a prior commit SHA or copied snippets.
2. Confirm the target branch and working tree are the intended PR branch.
3. Capture the current analyzer, schema, test file, and representative manifest blob SHAs.
4. Confirm the existing test command and runtime version from repository configuration.
5. Preserve the current suite unchanged as the comparison point.

If any source cannot be fetched completely, mark the relevant case **blocked by evidence gap**; do not reconstruct missing source from memory.

## 3. Baseline capture dimensions
For every scenario, capture:
- input manifest identity and content hash;
- analyzer version/source commit;
- normalized output JSON and exit code;
- diagnostics, including code, severity, scope, and ordering;
- generated workstream/package impact and blocked/review states;
- human approval and execution flags;
- whether the output is deterministic across repeated runs.

Store raw output separately from normalized comparison output. Normalization may remove only explicitly volatile fields; it must not reorder diagnostics or discard semantically meaningful values.

## 4. Characterization scenario catalogue
| ID | Scenario | What to record | Classification |
|---|---|---|---|
| S0-001 | Current valid legacy manifest | Full output, exit code, impact projection | Required |
| S0-002 | Missing manifest / unreadable input | Error shape and exit code | Required |
| S0-003 | Schema-invalid manifest | Validation diagnostics and whether analysis continues | Required |
| S0-004 | Existing draft manifest contract | Exact effect of draft manifest-definition contract | Required |
| S0-005 | No functional contracts present | Current global gate behavior | Required |
| S0-006 | One unrelated non-frozen contract | Which workstreams/packages are blocked | Required |
| S0-007 | One frozen contract with unrelated scope | Whether unrelated workstreams appear unblocked | Required |
| S0-008 | UI surface contract absent | UI-specific gate behavior | Required |
| S0-009 | UI surface contract present but non-frozen | UI-specific gate behavior | Required |
| S0-010 | Package with no explicit contract policy | Current fallback/default behavior | Required |
| S0-011 | Multiple workstreams share a package | Propagation and duplicate handling | Required |
| S0-012 | Repeated identical invocation | Byte-level and semantic determinism | Required |
| S0-013 | Unsupported or malformed contract state | Failures and diagnostic stability | Required |
| S0-014 | Approval/execution flags | Verify hard-false output invariants | Required |

The catalogue characterizes only behavior supported by the current source. If a scenario cannot be represented without inventing an input field or bypassing validation, record that limitation rather than changing the schema to make the test possible.

## 5. Evidence and fixture requirements
Each executable case must have:
- a minimal input fixture checked into a dedicated baseline-fixture location;
- a human-readable statement of the behavior being characterized;
- a committed expected output (or narrowly scoped assertions where output contains justified volatility);
- provenance linking the fixture to the source manifest/schema version;
- an explicit note when the captured behavior is known to be incorrect or overly broad.

Do not reuse the existing V2 reference fixtures as legacy expected outputs. Keep legacy characterization fixtures and V2 acceptance fixtures in separate namespaces.

## 6. Comparison rules
1. A baseline mismatch means the current implementation changed; it does not automatically mean the change is wrong.
2. Any intentional behavior change must be paired with an approved V2 requirement and a corresponding V2 test.
3. Never weaken an assertion solely to make a changed output pass.
4. Never update snapshots without recording the reason, old/new output, reviewer, and linked requirement.
5. Diagnostic ordering is part of the baseline unless the current implementation explicitly defines it as nondeterministic; any later ordering change requires its own acceptance decision.

## 7. Relationship to the V2 dual-evaluation matrix
S0 captures legacy outputs only. It does not satisfy DUAL-001..038 and cannot close consumer-binding gaps. In particular:
- DUAL-011 and DUAL-012 remain critical acceptance cases for unrelated-contract false blocking/unblocking.
- V2 exact consumer matching, required/reference-only semantics, package policy, and version dispatch require independent assertions.
- UI-surface readiness remains an independent gate.
- Planning readiness, contract readiness, approval, and execution remain separate dimensions.

## 8. Exit criteria
S0 may be marked **implemented** only when fixtures and tests exist in the repository. It may be marked **verified** only after the documented test command passes on the exact commit and the output is retained as evidence.

Exit criteria:
- all representable Required cases have fixtures and assertions;
- unrepresentable cases are explicitly documented with reasons;
- repeated-run determinism is measured;
- baseline outputs are reviewed for accidental secrets or production data;
- exact-head CI status is recorded;
- no production behavior, schema, or execution authority has changed.

## 9. Current status
| Item | Status |
|---|---|
| S0 specification | Proposed |
| Source re-fetch for implementation | Required |
| Fixture creation | Not started |
| Test implementation | Not started |
| Local test execution | Not run |
| Exact-head CI for this specification commit | Pending verification |
| V2 resolver implementation | Blocked pending owner decisions and preceding gates |

## 10. Explicit non-goals
S0 does not freeze any functional contract, approve the consumer-binding model, classify packages, resolve legacy manifests, alter financial policy, or authorize parallel agents to write code. It is a characterization step only.

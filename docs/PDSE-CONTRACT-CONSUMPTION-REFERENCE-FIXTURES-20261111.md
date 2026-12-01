# PDSE Contract Consumption Reference Fixtures — 2026-11-11

## Status

**Reference-only design fixtures.** These examples are not valid under the current manifest schema and are not consumed by the analyzer. They illustrate the proposed contract-consumption model only. Do not copy them into `changes/` or treat them as adopted project policy.

## Fixture A — Explicit contract consumers and implementation package policy

```json
{
  "manifest_version": 2,
  "change_id": "SWN-20261111-EXAMPLE-001",
  "contracts": [
    {
      "contract_id": "DB-SCHEMA-COMPATIBILITY",
      "version": "2.1.0",
      "state": "frozen",
      "consumers": [
        {
          "target_type": "workstream",
          "target_id": "DB",
          "role": "required",
          "rationale": "The package changes persisted schema compatibility.",
          "evidence_ref": "docs/decisions/DB-COMPATIBILITY.md",
          "owner": "data_owner"
        }
      ]
    },
    {
      "contract_id": "API-ERROR-ENVELOPE",
      "version": "1.4.0",
      "state": "draft",
      "consumers": [
        {
          "target_type": "work_package",
          "target_id": "API-ERRORS-001",
          "role": "required",
          "rationale": "This package changes the externally consumed API error envelope.",
          "evidence_ref": "docs/decisions/API-ERROR-ENVELOPE.md",
          "owner": "api_owner"
        }
      ]
    },
    {
      "contract_id": "OBSERVABILITY-GUIDE",
      "version": "1.0.0",
      "state": "draft",
      "consumers": [
        {
          "target_type": "domain",
          "target_id": "documentation",
          "role": "reference_only",
          "rationale": "The guide informs documentation but is not a prerequisite.",
          "evidence_ref": "docs/observability/README.md",
          "owner": "architecture_owner"
        }
      ]
    }
  ],
  "work_packages": [
    {
      "package_id": "DB-INDEX-001",
      "domain": "data_schema",
      "package_kind": "implementation",
      "contract_policy": "required",
      "depends_on": [],
      "state": "proposed",
      "acceptance": ["DB compatibility contract remains frozen"]
    },
    {
      "package_id": "API-ERRORS-001",
      "domain": "api_contracts",
      "package_kind": "implementation",
      "contract_policy": "required",
      "depends_on": [],
      "state": "proposed",
      "acceptance": ["API error envelope contract frozen"]
    },
    {
      "package_id": "DOC-GUIDE-001",
      "domain": "documentation",
      "package_kind": "documentation",
      "depends_on": [],
      "state": "proposed",
      "acceptance": ["Guide references current observability conventions"]
    }
  ]
}
```

Expected conceptual outcome:

- `DB-INDEX-001`: contract gate clear for this package only; this does not authorize execution.
- `API-ERRORS-001`: blocked because its exact required contract version is draft.
- `DOC-GUIDE-001`: may be eligible for documentation planning; reference-only contract does not block or satisfy implementation prerequisites.
- Plan-level summary must preserve the three distinct outcomes and must not globally block DB because API is draft.

## Fixture B — Missing binding must fail closed

```json
{
  "package_id": "BE-CHECKOUT-001",
  "domain": "commerce_backend",
  "package_kind": "implementation",
  "contract_policy": "required",
  "depends_on": [],
  "state": "proposed",
  "acceptance": ["Checkout invariants are enforced"]
}
```

If no applicable required contract binding resolves to this package, its contract status is `blocked_required_contract_binding_missing`. The existence of any unrelated frozen contract must not clear it.

## Fixture C — Evidence-backed no-contract declaration

```json
{
  "package_id": "DOC-INDEX-001",
  "domain": "documentation",
  "package_kind": "documentation",
  "contract_policy": "none_required",
  "contract_policy_rationale": "This package only reorganizes static documentation links and changes no external or persisted contract.",
  "contract_policy_evidence_ref": "docs/decisions/DOC-INDEX-001-SCOPE.md",
  "depends_on": [],
  "state": "proposed",
  "acceptance": ["All links resolve"]
}
```

This is a conceptual example only. Under the proposed model, a no-contract declaration must be rejected if any applicable required contract binding exists. A documentation package remains non-executable even if its planning work is schedulable.

## Fixture D — Exact version pinning

A package binding to `API-ERROR-ENVELOPE@1.4.0` is not satisfied by `API-ERROR-ENVELOPE@1.5.0`, even if 1.5.0 is frozen. The package must explicitly update its binding to 1.5.0 in a reviewed manifest change. A deprecated pinned version remains unsatisfied. An unbound deprecated historical record has no consumer-gate effect.

## Required validation fixture matrix

| ID | Input condition | Expected schema/analysis result |
|---|---|---|
| CF-001 | Duplicate contract ID + version | Schema/semantic validation error |
| CF-002 | Duplicate consumer target binding in same contract | Validation error |
| CF-003 | Unknown workstream target ID | Validation error; fail closed |
| CF-004 | Unknown domain target ID | Validation error; fail closed |
| CF-005 | Unknown package target ID | Validation error; fail closed |
| CF-006 | Missing rationale or evidence reference | Validation error |
| CF-007 | Unsupported consumer role | Validation error |
| CF-008 | Implementation package has unresolved policy | Blocked unresolved |
| CF-009 | Required policy but no applicable required binding | Blocked missing binding |
| CF-010 | Required binding is draft | Blocked; identify exact contract/version |
| CF-011 | Required binding is deprecated | Blocked; deprecated never satisfies |
| CF-012 | Required binding is frozen | Contract gate clear for exact consumer only |
| CF-013 | Reference-only binding is draft | No blocking effect |
| CF-014 | Two required bindings apply, one draft | Block; report both, identify draft |
| CF-015 | Newer frozen version exists but pinned version is draft | Block pinned version |
| CF-016 | Unbound deprecated historical contract | No consumer-specific block |
| CF-017 | none_required with complete rationale/evidence and no required binding | Clear only contract gate; never execution authorization |
| CF-018 | none_required conflicts with required binding | Block policy conflict |
| CF-019 | Planning/documentation package has no contract policy | Planning status may be eligible only if its package kind and scope validate; implementation gate remains not applicable, not clear |
| CF-020 | Planning package is a dependency of implementation package | Planning completion alone cannot satisfy the implementation package's contract gate |
| CF-021 | UI surface contract is draft | UI package independently blocked regardless of other frozen contracts |
| CF-022 | Legacy manifest without manifest_version | Legacy-unresolved; never default to exemption |
| CF-023 | Unsupported future manifest version | Reject with stable unsupported-version diagnostic |
| CF-024 | Same contract bound at domain and package levels | Union semantics: both applicable required records are evaluated |
| CF-025 | Unrelated API draft and DB frozen | DB package remains independently clear; API package blocked |

## Status model: do not collapse independent dimensions

The proposed analyzer output should keep at least these separate fields:

- `planning_status`: eligibility for non-writing planning/review.
- `contract_gate_status`: readiness of implementation contract prerequisites.
- `dependency_status`: whether declared prerequisites are resolved.
- `approval_status`: owner/risk/sensitive-action gates.
- `execution_authorized`: hard-coded false in this advisory engine.
- `write_operations`: hard-coded false in this advisory engine.

A planning-only package may be `planning_status: eligible` while its `contract_gate_status: not_applicable`. An implementation package may be `planning_status: eligible` while its `contract_gate_status: blocked`. Neither case authorizes execution.

## Implementation sequence after explicit model adoption

1. Finalize manifest version and legacy compatibility policy.
2. Add schema definitions and invalid/valid schema fixtures.
3. Extend semantic validation for cross-field invariants and exact references.
4. Implement a pure contract resolver with no side effects.
5. Add analyzer package-level and aggregate statuses while retaining the global execution/write hard-false values.
6. Add regression tests for all CF-001 through CF-025 cases.
7. Run focused tests, full project tests, lint, type/check commands, and CI against the exact resulting head.
8. Compare analyzer output for the unchanged legacy manifest before/after; ensure no legacy plan becomes more permissive.
9. Only then request review/adoption of the implementation.

## Safety boundary

No code, current manifest, current schema, analyzer, tests, UI, financial rules, migration, CI configuration, production data, branch protection, merge, or deployment is changed by these fixtures.

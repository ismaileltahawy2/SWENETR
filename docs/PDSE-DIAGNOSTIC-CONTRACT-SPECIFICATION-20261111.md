# PDSE Diagnostic Contract Specification — 2026-11-11

## Status

**Proposed interface contract; not adopted and not implemented.** This document defines the shape, semantics, stability rules and examples for diagnostics emitted by the future consumer-aware PDSE resolver. It does not change the current analyzer, manifest schema, test suite, execution policy or CI.

## 1. Design requirements

Every diagnostic must be:

1. **Machine-readable:** consumers must not parse human prose to determine behavior.
2. **Stable:** `code` is the compatibility key; wording may improve without changing the code.
3. **Scoped:** identify the narrowest affected manifest, package, workstream, domain, contract binding or surface.
4. **Deterministic:** same normalized input and resolver version produce the same ordered diagnostics.
5. **Actionable:** explain what failed and the evidence or input needed to resolve it.
6. **Fail-closed:** unknown enum values, unresolved targets, unsupported versions and malformed bindings cannot silently clear a gate.
7. **Non-authorizing:** diagnostics never authorize execution, writes, finance operations or deployment.

## 2. Proposed diagnostic record

A diagnostic record should contain these required fields:

| Field | Type | Semantics |
|---|---|---|
| `code` | stable string | Namespaced reason code; consumers branch only on this |
| `severity` | `error` / `warning` / `info` | Validation failure, unresolved gate, or informational reference |
| `gate` | enum | `schema`, `planning`, `contract`, `ui_surface`, `dependency`, `approval`, `authorization`, `execution_boundary` |
| `scope` | object | Exact affected entity identity |
| `message` | string | Human-readable summary; not a machine contract |
| `details` | object | Structured code-specific facts; no prose parsing |
| `remediation` | string | Human-readable next action |
| `source` | object | JSON pointer and/or stable source reference |
| `resolver_version` | string | Resolver semantics version that emitted the record |

Recommended `scope` fields (include only known values): `manifest_id`, `package_id`, `workstream_id`, `domain_id`, `contract_id`, `contract_version`, `target_type`, `target_id`, `surface_id`.

Recommended `source` fields: `pointer` (RFC 6901 JSON Pointer), `evidence_ref`, `file`, `line` only when source tooling can establish it. Do not invent line numbers.

Recommended envelope:

```json
{
  "diagnostic_version": "1.0.0",
  "resolver_version": "0.1.0",
  "diagnostics": [
    {
      "code": "PDSE.CONTRACT.REQUIRED_BINDING_MISSING",
      "severity": "error",
      "gate": "contract",
      "scope": {
        "manifest_id": "SWN-EXAMPLE",
        "package_id": "PKG-BE-001",
        "workstream_id": "BE",
        "domain_id": "commerce_backend"
      },
      "message": "No required contract binding resolves to this implementation package.",
      "details": {
        "contract_policy": "required",
        "matched_required_bindings": 0
      },
      "remediation": "Add an exact required contract binding or submit an evidence-backed policy decision.",
      "source": {
        "pointer": "/work_packages/0/contract_policy"
      },
      "resolver_version": "0.1.0"
    }
  ]
}
```

The example is illustrative only; it is not a current manifest or observed analyzer output.

## 3. Stable reason-code catalog

### Schema and manifest version

| Code | Severity | Gate | Meaning |
|---|---|---|---|
| `PDSE.SCHEMA.INVALID` | error | schema | Manifest fails its selected versioned schema |
| `PDSE.SCHEMA.UNSUPPORTED_VERSION` | error | schema | Manifest declares an unsupported future/unknown version |
| `PDSE.SCHEMA.LEGACY_UNRESOLVED` | warning | contract | Legacy manifest has no explicit consumer-binding semantics |
| `PDSE.SCHEMA.DUPLICATE_CONTRACT_VERSION` | error | schema | Duplicate `contract_id + version` record |
| `PDSE.SCHEMA.UNKNOWN_DOMAIN` | error | schema | Domain is not in the canonical registry |
| `PDSE.SCHEMA.UNKNOWN_WORKSTREAM` | error | schema | Workstream is not in the canonical registry |

### Package policy and consumer binding

| Code | Severity | Gate | Meaning |
|---|---|---|---|
| `PDSE.CONTRACT.POLICY_UNRESOLVED` | error | contract | Package has missing or unresolved contract policy |
| `PDSE.CONTRACT.POLICY_INVALID` | error | schema | Package policy enum/value is invalid |
| `PDSE.CONTRACT.EXEMPTION_INCOMPLETE` | error | contract | `none_required` lacks rationale or evidence reference |
| `PDSE.CONTRACT.POLICY_CONFLICT` | error | contract | `none_required` conflicts with an applicable required binding |
| `PDSE.CONTRACT.REQUIRED_BINDING_MISSING` | error | contract | `required` policy has no exact applicable required binding |
| `PDSE.CONTRACT.BINDING_TARGET_UNKNOWN` | error | schema | Consumer target ID does not exist in the declared registry/manifest |
| `PDSE.CONTRACT.BINDING_TARGET_TYPE_INVALID` | error | schema | Consumer target type is outside the supported enum |
| `PDSE.CONTRACT.BINDING_DUPLICATE` | error | schema | Duplicate binding identity |
| `PDSE.CONTRACT.BINDING_ROLE_CONFLICT` | error | schema | Same contract/target has conflicting roles |
| `PDSE.CONTRACT.REQUIRED_CONTRACT_ABSENT` | error | contract | A referenced required contract record is absent |
| `PDSE.CONTRACT.REQUIRED_CONTRACT_DRAFT` | error | contract | Applicable required contract is draft |
| `PDSE.CONTRACT.REQUIRED_CONTRACT_DEPRECATED` | error | contract | Applicable required contract is deprecated |
| `PDSE.CONTRACT.PINNED_VERSION_UNAVAILABLE` | error | contract | Exact pinned version is unavailable; no latest-version substitution |
| `PDSE.CONTRACT.REFERENCE_ONLY_UNRESOLVED` | info | contract | Reference-only contract is absent/unfrozen; it does not block readiness |
| `PDSE.CONTRACT.EVIDENCE_UNRESOLVED` | warning | contract | Evidence reference is syntactically present but target cannot be verified |

### Independent gates and aggregation

| Code | Severity | Gate | Meaning |
|---|---|---|---|
| `PDSE.UI_SURFACE.CONTRACT_MISSING` | error | ui_surface | Required UI surface contract is absent |
| `PDSE.UI_SURFACE.CONTRACT_UNFROZEN` | error | ui_surface | UI surface contract is not frozen |
| `PDSE.DEPENDENCY.UNRESOLVED` | error | dependency | A declared dependency is not eligible/resolved |
| `PDSE.DEPENDENCY.CYCLE` | error | dependency | Dependency graph contains a cycle |
| `PDSE.PLANNING.PACKAGE_NOT_ELIGIBLE` | warning | planning | Package cannot enter a planning batch |
| `PDSE.APPROVAL.OWNER_APPROVAL_MISSING` | warning | approval | Owner approval is absent |
| `PDSE.AUTHORIZATION.ELEVATED_APPROVAL_MISSING` | warning | authorization | Explicit elevated-risk/sensitive authorization is absent |
| `PDSE.EXECUTION_BOUNDARY.EXECUTION_DISABLED` | info | execution_boundary | Execution remains disabled by design |
| `PDSE.EXECUTION_BOUNDARY.WRITES_DISABLED` | info | execution_boundary | Write operations remain disabled by design |

Severity is not a substitute for gate status. A warning can coexist with a blocked planning or approval state; consumers must use structured gate results, not severity alone.

## 4. Code semantics and aggregation rules

- One diagnostic is emitted per distinct failing binding/state pair. If two required contracts are draft, emit two contract-state diagnostics, not one generic message that hides one.
- Missing required binding is one package-scoped diagnostic. Do not emit it if one or more exact required bindings resolve, even if one of those contracts is separately draft; emit the draft diagnostic instead.
- A required binding is applicable only through exact package, workstream or canonical domain target resolution. Never match prefixes, display names, inferred product scope or free text.
- `reference_only` never satisfies a `required` binding and never blocks implementation solely due to its own state.
- A newer frozen version does not satisfy an older pinned version. A deprecated pinned version remains blocked.
- A contract not bound to the affected package/workstream/domain cannot produce a package-scoped contract-blocking diagnostic.
- The UI surface gate is separately scoped and separately reported; its clearance cannot satisfy ordinary UI functional contracts.
- A planning-only package can have `planning_status: eligible` while its implementation contract gate is `not_applicable`. Do not label this `contract_gate_status: clear` for implementation.
- Workstream and plan diagnostics are deterministic aggregations of package-level results. Preserve originating package scope in details; do not widen an unrelated package failure into a global blocker.
- Diagnostic presence is explanatory evidence, not a grant of authority.

## 5. Deterministic ordering

Sort diagnostics by this tuple:

1. gate rank: schema, planning, contract, ui_surface, dependency, approval, authorization, execution_boundary;
2. scope type rank: manifest, package, workstream, domain, contract, surface;
3. canonical scope ID (Unicode code-point order);
4. code (ASCII lexical order);
5. contract version (normalized semantic-version comparison where valid; lexical fallback only for explicitly opaque versions);
6. source pointer (ASCII lexical order).

Do not sort by localized `message`. Localized messages are presentation only. The same normalized input must yield byte-stable serialized output after the agreed canonical JSON normalization.

## 6. Validation versus readiness

The future resolver should return separate top-level dimensions:

- `validation_status`: `valid` or `invalid`;
- `planning_status`: `eligible`, `blocked`, or `not_applicable`;
- `contract_gate_status`: `clear`, `blocked`, `unresolved`, or `not_applicable`;
- `ui_surface_gate_status`: `clear`, `blocked`, `unresolved`, or `not_applicable`;
- `approval_status`: independent approval state;
- `execution_authorized`: literal `false`;
- `write_operations`: literal `false`.

A valid manifest may still be blocked. A planning-eligible package is not necessarily implementation-ready. A contract-clear package is not necessarily approved. No combination of these statuses changes the two hard-false fields.

## 7. Consumer compatibility

- Consumers branch on `code`, `gate`, `severity`, `scope` and structured `details`; they must not parse `message` or `remediation`.
- New diagnostic codes are additive minor-version changes only if old consumers safely ignore unknown codes. Changing the meaning or required fields of an existing code requires a major diagnostic-contract version.
- Never recycle a retired code for a different meaning. Mark it deprecated and document replacement.
- Include `diagnostic_version` and `resolver_version` in every serialized report.
- If a resolver encounters an unsupported diagnostic schema version, the caller must fail closed and surface an explicit compatibility error.

## 8. Acceptance tests required before adoption

1. Schema validation for every diagnostic record and envelope.
2. Stable code and required-field assertions independent of message text.
3. Exact package/workstream/domain scoping and unrelated-consumer isolation.
4. Multiple required contracts produce all distinct state diagnostics.
5. Reference-only records do not block or satisfy required bindings.
6. Pinned version mismatch and deprecated-version behavior.
7. Independent UI surface and functional contract diagnostics.
8. Deterministic ordering under permutations of contract, consumer and package arrays.
9. Stable output under object-key permutations.
10. Legacy manifests emit legacy-unresolved and do not gain implicit exemptions.
11. Planning, contract, approval and execution dimensions remain independent.
12. Every valid and invalid fixture preserves `execution_authorized: false` and `write_operations: false`.

## 9. Open decisions for owner review

1. Approve or revise the proposed field set and whether `source.pointer` is mandatory for all diagnostics.
2. Approve the initial code namespace/catalog, including whether informational execution-boundary diagnostics are emitted per report or represented only as top-level booleans.
3. Decide whether `severity: error` is reserved for invalid input and blocked prerequisites, or whether prerequisite blocks should use a distinct `blocking` severity.
4. Approve deterministic ordering and versioning compatibility rules.
5. Confirm localization ownership for `message` and `remediation`.

No implementation should begin until the consumer-binding model and this diagnostic interface are explicitly adopted.

## 10. Evidence and safety boundary

This is a specification artifact based on the previously inspected proposal and the current PDSE design constraints. It is not emitted analyzer output and is not an implementation result. No schema, analyzer, tests, workflow, UI runtime, financial or commerce logic, production data, migration, ledger, reserve, payout, merge or deployment was changed.

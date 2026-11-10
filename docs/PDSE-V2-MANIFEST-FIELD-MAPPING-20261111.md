# PDSE V2 Manifest Field-Mapping and Legacy Compatibility Matrix — 2026-11-11

## Status

**Design-only migration map.** No manifest schema or checked-in manifest is changed by this document. The proposed v2 field names and rules require owner adoption before implementation.

Baseline manifest: `changes/SWN-20261110-PDSE-001.json`  
Baseline schema: `schemas/change-manifest.schema.json`  
Baseline inspected commit: `c6b103d682645ba043e1e7327d341764a87ba349`

## 1. Migration objective

Introduce explicit consumer-binding semantics without allowing legacy manifests to become more permissive, silently exempted, or inconsistently interpreted by the JSON Schema validator and the handwritten analyzer validator.

The migration must be version-dispatched. A legacy manifest remains on the legacy path. A v2 manifest is validated and interpreted only under the v2 contract. Unsupported versions fail closed.

## 2. Top-level field mapping

| Current field | V2 treatment | Migration rule |
|---|---|---|
| `change_id` | Retain | Same identity semantics; immutable for the change record |
| `title` | Retain | Same validation intent |
| `source` | Retain | Evidence/provenance remains explicit |
| `approval` | Retain, versioned semantics | Approval remains independent from contract readiness |
| `created_at` | Retain | Preserve original timestamp; do not rewrite during migration |
| `scope` | Retain | Scope text is descriptive, never a consumer-binding matcher |
| `domains` | Retain with canonical registry | Exact domain IDs only; no aliases |
| `risk_tier` | Retain | Existing R0–R4 semantics unchanged |
| `dependencies` | Retain with explicit dependency semantics | Change-level dependencies remain distinct from package dependencies |
| `contracts` | Extend contract records | Add explicit consumers and exact version pins; no implicit target inference |
| `work_packages` | Extend package records | Add package kind; add policy only according to adopted kind model |
| `acceptance` | Retain | Acceptance remains a deliverable criterion, not proof of completion |
| `sensitive_actions` | Retain | Authorization remains a separate gate |
| `manifest_version` | Add, required in v2 | Selects the exact schema and semantic path; unsupported values rejected |

## 3. Contract-record field mapping

Current record:
```json
{
  "contract_id": "PDSE-CHANGE-MANIFEST",
  "version": "1.0.0",
  "state": "draft"
}
```

Proposed v2 extension:
```json
{
  "contract_id": "EXAMPLE-CONTRACT",
  "version": "1.2.0",
  "state": "draft",
  "consumers": [
    {
      "target_type": "work_package",
      "target_id": "PKG-EXAMPLE",
      "role": "required",
      "rationale": "This package implements behavior governed by this contract.",
      "evidence_ref": "docs/decisions/ADR-EXAMPLE.md",
      "owner": "architecture_owner"
    }
  ]
}
```

Rules:
- Identity remains the exact pair `contract_id + version`.
- Each consumer is an explicit exact target; allowed target types are `workstream`, `domain`, and `work_package`.
- Role is `required` or `reference_only`.
- A newer frozen version never substitutes for the exact pinned version.
- Duplicate identity pairs and duplicate/conflicting consumer records are invalid.
- No consumer is inferred from contract title, free text, domain similarity or the existence of the contract record.

## 4. Work-package field mapping

Current package fields:
- `package_id`
- `domain`
- `depends_on`
- `state`
- optional `branch`
- `acceptance`

Proposed v2 additions:
- `package_kind`: one of `implementation`, `planning`, `review`, `documentation`.
- `contract_policy`: for implementation packages, one of `required`, `none_required`, `unresolved` with required rationale/evidence on the exemption variant.

Two schema alternatives remain open:
1. Omit `contract_policy` for non-implementation packages and require it for implementation packages using conditional schema validation.
2. Require a discriminated `contract_policy` object for every package, with explicit `not_applicable` for non-implementation packages.

Alternative 1 is the simpler model and avoids falsely suggesting a non-implementation package has passed an implementation contract gate. It is a recommendation, not adopted policy.

## 5. Current manifest package migration worksheet

The current four package records are listed below as an assessment only. No v2 field values are inserted into the current manifest.

| Package | Current domain | Candidate kind | Contract policy candidate | Open issue |
|---|---|---|---|---|
| PDSE-001 | governance | planning/documentation | not applicable if non-implementation | Split decision recording from ADR/documentation if acceptance expands to executable governance tooling |
| PDSE-002 | documentation | documentation | not applicable | Confirm execution-register updates are documentation-only and not generated runtime configuration |
| PDSE-003 | architecture | planning/review | not applicable unless it adds executable graph validation | Separate source inspection from executable DAG validator work |
| PDSE-004 | testing | implementation if executable tests/fixtures are added | unresolved until consumer requirements are explicitly mapped | Clarify whether it is test-design only or actual test-code work |

No package is classified by domain alone. These candidate values must not be copied into a v2 manifest without review.

## 6. Legacy dispatch and preservation matrix

| Input condition | Required behavior | Forbidden behavior |
|---|---|---|
| No `manifest_version`, valid legacy shape | Legacy validator and legacy analyzer path; consumer readiness marked `legacy_unresolved` | Treat as v2 or infer `none_required` |
| Explicit supported v2 version | v2 schema then v2 semantic resolver | Run legacy semantics over v2 consumer fields |
| Unsupported future version | Stable version diagnostic; stop semantic resolution | Fallback to legacy |
| Malformed version field | Schema/dispatch error | Guess intended version |
| Legacy contract frozen globally | Preserve existing legacy interpretation in legacy path | Infer that every implementation package has an applicable frozen contract |
| Legacy contract draft/missing | Preserve existing conservative legacy behavior | Remove old blockers before v2 adoption |
| Mixed v1/v2 records in one manifest | Reject unless a future explicit mixed-version contract is adopted | Resolve some records under each version implicitly |

## 7. Validator parity obligations

For every v2 field:
- JSON Schema declares type, requiredness, enums, lengths and structural constraints.
- Runtime semantic validation checks cross-record identity, exact target existence, duplicates, role conflicts, dependency references and policy consistency.
- Schema and runtime validator must share fixture cases and expected diagnostic categories.
- A field accepted by one validator and rejected by the other is a release-blocking defect.
- Do not claim full JSON Schema conformance from handwritten checks alone.

## 8. Data-preservation rules

- Preserve legacy manifest bytes and hash as the baseline evidence.
- Do not rewrite legacy timestamps, approvals, scope text, domains, package states, branches, dependencies or acceptance criteria during schema migration.
- Do not change a contract state to frozen to clear an analyzer blocker.
- Do not populate package exemptions from absence of data.
- Any v2 representation derived from a legacy manifest must be generated as a separately reviewed artifact with explicit unresolved fields; it must not replace the legacy source record.
- Financial and commerce records are outside this migration and must not be read-modify-written by the PDSE resolver.

## 9. Required migration fixtures

Create fixtures only after versioning and field semantics are adopted:

- `legacy/no-version-current-manifest.json`: exact baseline copy.
- `legacy/missing-contracts.json`: missing contract list; legacy behavior retained.
- `legacy/draft-contract.json`: current draft behavior retained.
- `v2/valid/minimal-implementation-required.json`.
- `v2/valid/minimal-planning-only.json`.
- `v2/valid/evidence-backed-none-required.json`.
- `v2/invalid/unsupported-version.json`.
- `v2/invalid/missing-package-kind.json`.
- `v2/invalid/unknown-consumer-target.json`.
- `v2/invalid/duplicate-contract-version.json`.
- `v2/invalid/conflicting-consumer-roles.json`.
- `v2/invalid/required-policy-without-binding.json`.
- `v2/invalid/exemption-conflicts-with-required-binding.json`.
- `v2/invalid/pinned-version-not-frozen.json`.
- `v2/dual/unrelated-frozen-contract-does-not-unblock.json`.
- `v2/dual/unrelated-draft-contract-does-not-block.json`.
- `v2/dual/ui-surface-remains-independent.json`.

Fixture names are proposed; no such files are asserted to exist.

## 10. Migration acceptance gates

1. Owner approves manifest versioning and the exact v2 field model.
2. Baseline legacy source hashes and normalized output are captured.
3. V2 JSON Schema and runtime validator share the same valid/invalid fixture corpus.
4. Dispatcher rejects unsupported versions and never silently falls back.
5. Legacy output remains conservative and is compared against the captured baseline.
6. V2 consumer resolution passes exact-target, role, version, exemption and isolation tests.
7. UI surface gate remains independent.
8. Planning, contract, dependency, approval and authorization statuses remain separate.
9. Deterministic output and diagnostic compatibility tests pass.
10. All fixtures retain `execution_authorized: false` and `write_operations: false`.
11. Exact-head CI succeeds and the migration diff receives independent review.
12. Explicit owner adoption is recorded before any replacement of the current global gate.

## 11. Explicit non-goals

This matrix does not implement a schema version, modify a manifest, freeze a contract, reclassify a package, migrate project data, alter commission or referral policy, change a ledger or wallet, add executor behavior, create agents, write to production, merge or deploy.

## 12. Evidence statement

The current schema and the current owner-approved PDSE manifest were inspected at the baseline commit stated above. Candidate classifications and proposed v2 fields are design recommendations only. No tests or local commands were run for this document.

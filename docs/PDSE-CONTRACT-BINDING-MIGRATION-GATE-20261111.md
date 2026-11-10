# PDSE Contract-Binding Migration and Compatibility Gate — 2026-11-11

## Status

**Read-only migration assessment. Not an adopted policy and not implementation authorization.**

This assessment uses the checked-in manifest schema, handwritten validator, impact analyzer, current owner-approved manifest, and the proposed consumer-binding fixtures. It identifies the compatibility conditions that must be satisfied before the proposed model can replace the current global gate.

## Current compatibility facts

1. The schema's top-level `required` list has no `manifest_version`; the analyzer's `MANIFEST_KEYS` allowlist likewise has no version field.
2. Contract records currently allow only `contract_id`, `version`, and `state`. Consumer bindings and role semantics are not accepted.
3. Work packages currently have no `package_kind`, `contract_policy`, or exemption evidence fields.
4. The current analyzer uses a global empty/unresolved-contract condition and a fixed blocked workstream set. It does not resolve exact contract consumers.
5. The checked-in owner-approved manifest contains a draft change-manifest contract and four work packages. Its current behavior must be captured as a baseline before any migration.
6. The independent UI surface contract gate must remain independent throughout migration.

These facts mean that adding consumer fields without versioning and coordinated validator/analyzer changes would make the manifest invalid or produce inconsistent interpretation across layers.

## Migration hazards

| Hazard | Failure mode | Required safeguard |
|---|---|---|
| Schema/runtime split | Schema accepts a field the handwritten validator rejects, or vice versa | Paired schema and semantic-validator fixtures for every new field |
| Silent legacy exemption | Old manifests acquire an implicit `none_required` interpretation | Legacy manifests remain explicitly unresolved for implementation contract readiness |
| Silent legacy broad block | Old global gate is accidentally removed before per-consumer bindings exist | Preserve conservative legacy behavior until the new resolver is complete |
| Mixed-version ambiguity | A v1 manifest is interpreted partly using v2 semantics | Dispatch validation by explicit manifest version; reject unsupported future versions |
| Frozen unrelated contract | A frozen record clears a consumer it does not govern | Exact consumer matching only; no name/domain inference |
| Missing required binding | Implementation package appears clear because no binding exists | `required` policy with zero applicable required bindings is blocked |
| Exemption collision | `none_required` coexists with a required binding | Deterministic policy-conflict error |
| Version drift | Newer frozen version silently replaces the pinned version | Pin exact `contract_id + version`; require reviewed manifest edit to change pin |
| UI gate substitution | General UI contract is mistaken for surface/journey readiness | Preserve independent surface-contract prerequisite |
| Aggregate status loss | One package's block is misreported as a global plan block or clear | Report package, workstream, and plan counts/reasons separately |

## Recommended migration protocol

### Phase 0 — Baseline capture (read-only)

- Capture current analyzer JSON for the checked-in manifest at a recorded commit and hash.
- Record per-workstream execution/planning statuses, global contract-gate status, human gates, UI surface gate, and hard-false executor fields.
- Preserve the exact current schema and analyzer source hashes alongside the baseline.
- Do not change current behavior during this phase.

### Phase 1 — Versioned schema design

- Introduce an explicit top-level manifest version in a new schema revision.
- Define exact version-specific required fields and reject unsupported versions.
- Define consumer target registries and package-local ID resolution.
- Define the contract binding, package kind, policy, rationale, and evidence-reference shapes.
- Keep legacy schema validation isolated; do not reinterpret legacy manifests as v2.

### Phase 2 — Pure semantic resolver

- Implement exact target matching as a pure function with no I/O or side effects.
- Resolve package, workstream, and domain bindings as a union.
- Validate duplicate contract identity/version pairs and duplicate target bindings.
- Require all applicable required bindings to be frozen at the exact pinned version.
- Keep reference-only records informational.
- Keep planning eligibility, contract readiness, dependencies, approval, and execution authorization as separate dimensions.

### Phase 3 — Dual evaluation and parity

- Evaluate the unchanged legacy manifest through both the legacy path and the proposed resolver in a non-authoritative comparison mode.
- The new path must label legacy implementation contract readiness unresolved; it must not make the legacy manifest more permissive.
- For v2 fixtures, compare expected package outcomes with resolver outcomes.
- Verify deterministic JSON output and stable reason codes.
- Preserve `execution_authorized: false` and `write_operations: false` under every fixture.

### Phase 4 — Explicit adoption gate

- Add standards-compliant Draft 2020-12 schema validation as a declared, reproducible test dependency.
- Run schema fixtures, semantic resolver tests, existing analyzer tests, full project tests, lint, and type/check commands.
- Require exact-head CI success and independent review of the migration diff.
- Adopt the new interpretation only through a separately reviewed and explicitly approved change.
- Do not freeze contracts or alter current manifest policy as part of mechanical migration.

## Required release-blocking tests

1. Legacy manifest without a version remains legacy-unresolved for implementation contract readiness.
2. Unsupported future version is rejected with a stable diagnostic.
3. A v2 package with `required` policy and no applicable required binding is blocked.
4. A v2 package with `unresolved` policy is blocked even when an unrelated frozen contract exists.
5. A v2 package with complete `none_required` evidence clears only its contract gate and never execution authorization.
6. A conflicting `none_required` policy and required binding is rejected.
7. Exact package/workstream/domain target matching is deterministic and union-based.
8. Unknown, duplicate, malformed, or ambiguous targets fail closed.
9. Exact version pinning prevents newer-version substitution.
10. Deprecated required versions never satisfy a package.
11. Reference-only contracts never satisfy or block required prerequisites.
12. A draft UI surface contract independently blocks UI implementation.
13. Planning/documentation work may remain schedulable without clearing implementation readiness.
14. A planning dependency cannot satisfy a dependent implementation package's contract gate.
15. Legacy analyzer output is not silently made more permissive by the migration.
16. Both executor/write flags remain hard false for all valid and invalid fixtures.

## Current recommendation

Do not edit the production schema or analyzer yet. First establish and store the baseline output and source hashes, then prepare a versioned schema proposal with a deliberately isolated legacy path. The current global gate is imprecise, but removing it before consumer-specific resolution is tested would risk false unblocking. The safe intermediate state is conservative legacy behavior plus a non-authoritative v2 design/test path.

## Scope and verification

This document is static architecture analysis. It does not change the schema, analyzer, tests, manifest, dependencies, CI, UI, finance, commerce behavior, migrations, production data, branch protection, merge, or deployment. No tests are claimed as executed.

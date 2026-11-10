# PDSE Manifest and Consumer Inventory — 2026-11-11

## Purpose

Inventory the currently tracked change manifests and work packages before selecting a manifest-versioning and legacy-transition strategy for the proposed contract-consumption model. This is a source inventory, not an approval to alter the schema or analyzer.

## Repository inventory at inspected head

The recursive Git tree at `2d43607fb768b0eff223c703a76a93c7e3932db0` contained exactly one JSON file under `changes/`:

- `changes/SWN-20261110-PDSE-001.json`

No additional checked-in change manifests were present under `changes/` at that head. This inventory is bounded to that repository tree and branch; it does not assert that no untracked/local or external manifests exist.

## Current manifest facts

- Change: `SWN-20261110-PDSE-001`
- Approval record: `owner_approved` (recorded approver label: `Project owner`)
- Domains: governance, architecture, finance, commerce backend, data schema, API contracts, design system, UI, UX journeys, security, testing, documentation, release
- Contract records: one, `PDSE-CHANGE-MANIFEST@1.0.0`, state `draft`
- Work packages: four

| Package | Domain | Current state | Acceptance scope | Provisional classification for review |
|---|---|---|---|---|
| PDSE-001 | governance | in_progress | branch/PR baseline and owner decision reference | planning/governance |
| PDSE-002 | documentation | in_progress | master plan and execution register; evidence-based statuses | documentation/planning |
| PDSE-003 | architecture | proposed | domain inventory and acyclic dependency DAG | architecture/review |
| PDSE-004 | testing | proposed | manifest schema fixtures and deterministic analyzer dry-run | validation/test-design; may become implementation-capable if it edits executable schema/analyzer/tests |

The classifications in the last column are provisional interpretations of package acceptance text. They are not manifest fields, do not change analyzer behavior, and require review before being used as gate policy.

## Migration impact

Because only one tracked manifest exists, a future migration can be narrowly inventoried, but the manifest spans multiple domains and contains one unbound draft contract. It is unsafe to automatically mark the existing four packages `none_required` merely because their current acceptance text is primarily planning-oriented:

- PDSE-001 and PDSE-002 appear documentation/governance-oriented, but their state and historical approval do not establish an exemption policy.
- PDSE-003 is architecture review/inventory, but any later package expansion into implementation must require explicit classification.
- PDSE-004 includes schema fixtures and analyzer dry-run acceptance. Test design can remain planning-only; editing the production schema/analyzer or adding executable regression tests is implementation-capable and needs an explicit contract policy.

No automatic migration or exemption should be applied to this manifest. For a transition fixture, preserve the original manifest unchanged and add a separate versioned fixture copy that demonstrates legacy behavior as unresolved. Do not rewrite historical approval, package states, contracts, or evidence hashes.

## Versioning recommendation for review

Prefer a manifest schema version marker (for example, a required top-level `manifest_version`) with a new version for explicit consumer policy. Avoid silently changing the meaning of existing `contracts[]` or treating missing consumer declarations as `none_required`.

A safe transition has three distinct outcomes:

1. **Legacy manifest:** parsed under its legacy schema; consumer-specific contract status is reported as `legacy_unresolved`, never implicitly clear.
2. **New manifest with explicit package policy:** validate exact consumer targets and evaluate required/reference-only bindings.
3. **Unsupported future version:** reject with a stable unsupported-version diagnostic; do not fall back to permissive legacy interpretation.

Whether the analyzer should temporarily support both schema versions or require a one-time repository migration remains an explicit decision. The compatibility implementation must not make legacy plans more permissive than today's gate.

## Canonical target inventory

The current analyzer's domain registry maps to these canonical workstreams:

| Domain | Workstream |
|---|---|
| governance | GOV |
| architecture | ARC |
| finance | FIN |
| commerce_backend | BE |
| data_schema | DB |
| api_contracts | API |
| design_system | DSN |
| ui | UI |
| ux_journeys | UX |
| security | SEC |
| testing | QA |
| integrations | EXT |
| documentation | DOC |
| release | REL |

The analyzer also has an integration workstream `INT` used in dependency scheduling; it is not currently a domain mapping. A future target registry must distinguish canonical workstream IDs from domain IDs and manifest-local package IDs. It must not infer that every workstream is a valid domain target or that every package target exists outside the current manifest.

## Decisions still required

1. Adopt a version marker and determine the supported legacy transition.
2. Approve the package classification vocabulary and decide whether planning-only packages require an explicit exemption record or may use a tightly constrained package type.
3. Decide if consumer bindings live inline in each contract record or in a separately versioned contract registry; inline bindings are the simpler first step but must remain immutable with the manifest snapshot.
4. Define canonical target registries and package-ID uniqueness/namespace rules.
5. Define whether evidence references are syntax-validated only or must resolve to repository content.
6. Approve stable diagnostic codes and package/workstream/plan aggregation semantics.

## Safety and verification boundary

This is documentation and source inventory only. No manifest, JSON Schema, analyzer, test, runtime, UI, financial policy, database migration, production data, CI configuration, merge, or deployment was changed. No tests were executed. The existing conservative contract gate remains in force.

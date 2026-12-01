# PDSE Workstream-to-Contract Binding Gap Audit — 2026-11-11

## Purpose

Audit whether the current change-manifest contract records and impact analyzer prove that each implementation workstream is gated by the specific frozen contracts it consumes.

## Evidence inspected

- `schemas/change-manifest.schema.json`: each `contracts[]` item currently requires only `contract_id`, `version`, and `state` (`draft`, `frozen`, or `deprecated`). There is no field identifying affected domains, consuming workstreams, package IDs, or required/optional status.
- `scripts/pdse-impact-analyzer.mjs`: `contractsMissing` is a global `contracts.length === 0` check. Any non-frozen contract is collected as unresolved. If the list is empty or contains any unresolved record, the analyzer blocks the fixed workstream set `DB`, `BE`, `UI`, and `EXT` when those streams are present.
- The shared UI surface contract is handled as a separate UI-only gate when a UI workstream is present and that contract is not frozen.
- Work-package contract blocking is inferred from `workPackage.domain -> DOMAIN_TO_WORKSTREAMS` and membership in that fixed blocked-workstream set; no individual contract is matched to a package or workstream.
- The current owner-approved PDSE manifest declares one draft contract, `PDSE-CHANGE-MANIFEST@1.0.0`, while its work packages cover governance, documentation, architecture, and testing.

## Finding

The current gate is conservative in some cases, but it is not contract-specific and cannot establish consumer coverage.

1. **False broad blocking:** one unrelated draft/deprecated contract can block DB, BE, UI, and EXT together, even when only one stream consumes it.
2. **False broad unblocking:** one frozen contract can make the global contract list appear resolved, even if a different implementation workstream's required contract is absent.
3. **Unbound frozen records:** a frozen record has no declared relationship to the workstream or package it is meant to authorize.
4. **Coverage asymmetry:** API, finance, security, architecture, and release workstreams are not part of the generic fixed blocked set, so a missing change-specific contract does not uniformly block every implementation-relevant stream.
5. **Global/local status ambiguity:** the plan-level scheduling status can report blocked because one listed workstream is gated while other workstream batches remain `planning_only`. That is not necessarily wrong for independent work, but the output must make the scope explicit.

This is a **contract-model and analyzer-precision gap**, not evidence that an implementation was incorrectly executed. The analyzer remains read-only and hard-codes `execution_authorized=false` and `write_operations=false`.

## Required design before code changes

Introduce explicit contract applicability and consumption semantics rather than treating the contract list as a global boolean. The next contract revision should, at minimum, define:

- stable contract identity and version;
- contract state;
- explicit `applies_to_workstreams` and, where needed, `applies_to_domains` or `work_package_ids`;
- whether the contract is required for implementation or is review/reference-only;
- the evidence/source reference and owner for the contract decision.

The analyzer should then calculate required contracts independently for each workstream/package and block only the consumer whose required contract is missing, deprecated, draft, or otherwise unresolved. A workstream with no declared required contract must not silently become authorized: its contract policy must explicitly say either that no additional contract is required for that bounded package or that the mapping is unresolved and needs review. The shared UI surface contract remains an independent UI prerequisite.

## Acceptance tests required

1. A frozen contract bound to DB must not unblock BE, API, or EXT.
2. A draft contract bound to API must block API implementation packages without automatically blocking unrelated streams.
3. Missing required contract binding for a package must fail closed with a named mapping-gap reason.
4. Multiple required contracts for one package must all be frozen before that package can leave the contract-blocked state.
5. A deprecated contract must not satisfy a required contract binding.
6. Review/documentation packages remain schedulable where policy permits, even when implementation packages are blocked.
7. Global scheduling summary and per-workstream/per-package statuses must report consistent scope and reasons.
8. Surface-contract draft state continues to block UI implementation independently of other contracts.

## Decision boundary

This audit does not revise the manifest schema, analyzer, tests, package dependencies, workstream policy, financial behavior, UI runtime, migrations, CI configuration, or release state. No contract is frozen and no implementation is authorized by this document. A schema revision and code change require a separate reviewed change record with explicit acceptance criteria.

## Verification

Source/schema/manifest inspection only. No test suite was executed in this audit. Exact-head CircleCI status is tracked separately; a successful CI result does not close this design gap.

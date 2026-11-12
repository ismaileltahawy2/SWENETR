# PDSE Scoped Contract-Consumer Model — Superseded Review Note

**Status:** SUPERSEDED AS A DESIGN PROPOSAL — retained as historical review evidence.
**Date:** 2026-11-12
**Reviewed branch head:** `13bc68d064f1194df8fcf06813ff6a893e1836f5`

## Disposition

This note was created during the architecture-priority review, before the existing PDSE contract-consumer artifacts had been fully reconciled. Repository inspection at the exact head above found that the project already contains a more complete, earlier design family and a limited implemented registry resolver:

- `schemas/pdse-contract-consumer-map.json` and `schemas/pdse-contract-consumer-map.schema.json` define the 15-workstream consumer inventory and the `unreviewed` / `reviewed_none` / `reviewed_requirements` states.
- `scripts/pdse-contract-consumer-resolver.mjs` and `tests/pdse-contract-consumer-resolver.test.ts` implement and test resolution for that registry. This is not yet the v2 manifest-to-package/workstream/domain binding resolver.
- `docs/PDSE-CONTRACT-CONSUMER-INVENTORY-20261111.md` records source-confirmed workstream IDs and explicitly says no consumer assignment is approved.
- `docs/PDSE-V2-MANIFEST-FIELD-MAPPING-20261111.md`, `docs/PDSE-CONTRACT-BINDING-MIGRATION-GATE-20261111.md`, `docs/PDSE-LEGACY-V2-DUAL-EVALUATION-MATRIX-20261111.md`, `docs/PDSE-RESOLVER-ARCHITECTURE-20261111.md`, and `docs/PDSE-RESOLVER-IO-CONTRACTS-20261111.md` are the richer canonical design/evidence set for a future versioned manifest consumer model.

The simplified package-only proposal below is therefore not a new canonical architecture and must not be implemented or used to overwrite those earlier decisions. In particular, it omits the previously designed consumer target union (`workstream`, `domain`, `work_package`), binding roles (`required`, `reference_only`), package kinds/policies, versioned manifest dispatch, stable diagnostic contract, and full legacy/v2 dual-evaluation obligations.

## Corrected architecture finding

There are three distinct layers; do not conflate them:

1. **Workstream consumer inventory registry:** already present, but all 15 entries are currently `unreviewed`, with empty required-contract lists and registry status `inventory_pending`. Empty lists are not exemptions.
2. **Registry-scoped resolver:** already implemented as a pure advisory helper and tested. It evaluates one registry consumer against observed contracts and keeps `implementation_authorized=false`. It does not resolve manifest v2 contract bindings to package/workstream/domain targets.
3. **Manifest v2 consumer-binding resolver and cutover:** still design-only / not adopted. The current manifest schema and handwritten analyzer remain legacy; they do not accept manifest version, contract consumers, package kind, or package contract policy. The global legacy gate must remain unchanged until the migration gate is explicitly adopted and all parity prerequisites are met.

## Authoritative follow-up

Continue from the existing design/evidence set above, not this simplified proposal. First reconcile exact current source hashes and the consumer registry inventory; then resolve the owner decisions recorded in the migration gate and resolver backlog. Do not change analyzer semantics, infer consumer assignments, or expand test volume until the required model and migration gates are approved.

## Evidence boundary

This is a documentation correction based on static repository source inspection at the exact head above. It does not claim local Bun execution, schema conformance, resolver execution, owner approval, v2 implementation, analyzer cutover, CI on a subsequent commit, or any execution/write authorization. No manifest, analyzer, schema, test, finance/commerce source, migration, production data, merge, or deployment was changed by this correction.

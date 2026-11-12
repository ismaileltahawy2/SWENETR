# PDSE Architecture Review Reconciliation — 2026-11-12

**Status:** source-backed correction and next-priority record; no owner policy approval inferred.
**Reviewed source HEAD:** `13bc68d064f1194df8fcf06813ff6a893e1836f5`
**Branch:** `docs/parallel-development-engine-20261110`
**Exact-head CircleCI at inspection:** `ci/circleci: verify = success`.

## 1. Correction to the 2026-11-12 priority review

The first review correctly identified that manifest-level contract gating is global and lacks exact consumer scoping. However, its immediate recommendation to create a new simplified package-only consumer model did not fully reconcile existing artifacts already present in the repository. The separate simplified proposal has therefore been marked superseded and retained as historical review evidence.

The existing architecture is richer and must remain the canonical basis:

- `schemas/pdse-contract-consumer-map.json` and `schemas/pdse-contract-consumer-map.schema.json` define 15 workstream consumer IDs and explicit review states.
- `scripts/pdse-contract-consumer-resolver.mjs` and `tests/pdse-contract-consumer-resolver.test.ts` implement/test a registry-scoped resolver.
- `docs/PDSE-CONTRACT-CONSUMER-INVENTORY-20261111.md` records the source-defined workstream vocabulary and explicitly leaves assignments unapproved.
- `docs/PDSE-V2-MANIFEST-FIELD-MAPPING-20261111.md`, `docs/PDSE-CONTRACT-BINDING-MIGRATION-GATE-20261111.md`, `docs/PDSE-LEGACY-V2-DUAL-EVALUATION-MATRIX-20261111.md`, `docs/PDSE-RESOLVER-ARCHITECTURE-20261111.md`, `docs/PDSE-RESOLVER-IO-CONTRACTS-20261111.md`, and `docs/PDSE-RESOLVER-IMPLEMENTATION-SLICE-BACKLOG-20261111.md` describe the proposed v2 model, compatibility, stage boundaries and adoption gates.

These artifacts establish three distinct states of work:

1. **Consumer inventory registry exists:** its 15 consumers are currently `unreviewed`; each has an empty required-contract list; registry status is `inventory_pending`. Empty lists are not exemptions.
2. **Registry-scoped resolver exists:** it evaluates one registry consumer against observed contracts and remains advisory. It is not the v2 manifest-to-package/workstream/domain resolver.
3. **Manifest v2 consumer binding is not adopted or integrated:** the current manifest schema and handwritten analyzer still use legacy semantics. They do not accept `manifest_version`, manifest contract `consumers`, package `package_kind`, or package `contract_policy`.

Therefore, do not create another consumer vocabulary, do not populate the registry from filename co-occurrence, and do not replace the existing richer design with a package-only model.

## 2. Corrected P0-2 work sequence

1. Reconcile the exact source hashes and current branch pointers for the consumer registry, schema, resolver, tests, manifest schema, analyzer and active manifest.
2. Run/inspect the bounded read-only source-evidence inventory through the existing `bun run pdse:inventory` CI path; classify sightings as candidates only. A source sighting or relative import edge is not a contract dependency.
3. Complete evidence-backed review of the 15 registry consumers. Do not mark any consumer `reviewed_none` or `reviewed_requirements` without an accountable review record and a resolvable source/decision reference.
4. Resolve the existing owner-decision blockers in the migration gate and resolver backlog: target union, role semantics, package-kind/policy, manifest version discriminator, diagnostics, evidence policy, canonical IDs and legacy dual-evaluation.
5. Only after explicit owner adoption, implement the coordinated versioned manifest schema, semantic validator, v2 resolver and dual-evaluation. Keep the legacy analyzer path unchanged until the separately approved cutover.

## 3. Currency provenance P0-A2 correction

The repository contains a 3,299-line currency writer inventory and multiple read-model/presentation audits, but the writer inventory header still identifies a historical branch and a 2026-11-09 checkpoint, and explicitly calls itself partial/non-exhaustive. The existence of a large inventory is not proof that it is current or exhaustive.

A later read-model/presentation audit identifies concrete defects that remain architectural blockers for multi-currency support:

- merchant dashboard sales KPI is a scalar sum across fulfilled orders without grouping by currency, precision or definition release;
- merchant/order formatting historically assumes two digits in the audited path;
- owner Budget Surplus presentation resolves scaling from runtime Intl and API projections omit release identity;
- TAHAWY aggregation read models group by currency/digits but omit definition-release identity;
- conversion provenance does not yet pin source and target currency-definition releases.

The 0184 product/order numeric precision snapshot work improves the source-time exponent path, but it does not establish a versioned currency-definition release. Existing legacy unknowns remain unknown. Do not create a partial seed or registry migration until the source-artifact, licensing, exact-byte and full lineage gates are satisfied.

## 4. Revised priority queue

| Order | Work item | Current disposition | Exit evidence |
|---|---|---|---|
| P0-1 | Current branch/commit/CI governance pointers | Current branch pointer reconciled; older snapshots remain historical | Exact branch SHA and exact-head CI |
| P0-2a | PDSE consumer artifact reconciliation | This addendum records the distinction between registry resolver and v2 manifest resolver | Source hashes and reconciled inventory |
| P0-2b | 15-consumer evidence review | Open; all entries remain unreviewed | Individually supported review evidence; no inferred empty exemption |
| P0-2c | V2 owner decisions and migration gate | Open; existing design docs remain proposed | Explicit decisions for every migration blocker |
| P0-3 | Currency source/writer/descendant/read-model/export/UI inventory | In progress; prior writer inventory is historical/partial | Current exact-head source paths, schemas, read models, DTOs, exports and gaps |
| P0-4 | UI/UX contract and source lineage | Draft/partially mapped | Frozen, source-backed route/journey/API state mapping |
| P0-5 | Security, migration-chain, Worker/D1 and rollback evidence | Open | Reproducible environment-specific results and exact commit |
| P1 | TAHAWY claim/reversal and other financial race matrices | Defer additional expansion until P0 architecture gates | Existing matrix executed against approved implementation and required D1 evidence |

## 5. Non-negotiable safety boundaries

- PDSE remains read-only/advisory; all execution and write authorization flags remain false.
- No consumer assignment is inferred from names, directory structure, co-occurrence, import edges or domain similarity.
- No consumer is reviewed-none without explicit accountable evidence.
- Legacy manifests preserve legacy interpretation; missing bindings do not imply exemptions.
- UI surface readiness remains independent from functional contract readiness.
- Currency registry activation, historical backfill, conversion, payout, settlement, production writes, merge and deployment remain separately gated.
- CI success is exact-commit evidence only and does not prove local Bun, hosted D1 concurrency or production acceptance.

## 6. Work performed for this reconciliation

The duplicate simplified 2026-11-12 consumer proposal was marked superseded and now points to the richer existing artifact set. No runtime code, schema, manifest, tests, finance/commerce logic, migration, financial state, production data, branch protection, merge or deployment was changed.

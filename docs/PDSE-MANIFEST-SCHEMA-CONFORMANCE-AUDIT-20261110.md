# PDSE Change Manifest — Schema/Validator Conformance Audit

Date: 2026-11-10
Branch: `docs/parallel-development-engine-20261110`
Status: static contract audit; no validator implementation change

## Finding

The repository has two related but non-identical contracts:

1. `schemas/change-manifest.schema.json` is a JSON Schema Draft 2020-12 document.
2. `validateChangeManifest()` in `scripts/pdse-impact-analyzer.mjs` is a handwritten runtime validator used by the analyzer and its tests.

The current test named “parses the checked-in manifest schema and validates the owner-approved change record” parses the schema JSON, checks that its required top-level fields exist in the sample manifest, and then calls the handwritten validator. It does **not** execute a JSON Schema implementation against valid/invalid fixtures. The repository package manifest does not declare an Ajv/JSON Schema validation dependency. Therefore, current CI coverage proves selected handwritten-validator behavior and schema JSON parseability, not full Draft 2020-12 conformance or parity between the two contracts.

## Current schema/validator comparison

The earlier table below has been superseded by the title and schema-alignment follow-ups later in this document. The current comparison is:

| Area | JSON Schema Draft 2020-12 | Handwritten validator | Remaining gap |
|---|---|---|---|
| `title` | `minLength: 5` plus a pattern requiring five non-whitespace characters | Counts non-whitespace characters and requires at least five | Unicode/code-point counting semantics are not proven equivalent by a standards validator. |
| `source.reference` | String, `minLength: 1`, and non-whitespace pattern | Requires non-empty after trim | Whitespace definition and Unicode edge cases have not been cross-validated. |
| `contracts[].contract_id/version` | String, non-empty and non-whitespace | Requires non-empty after trim | Unicode whitespace edge cases remain unverified. |
| `work_packages[].package_id` | String, non-empty and non-whitespace | Requires non-empty after trim and unique package IDs | Package-ID uniqueness remains a semantic runtime-only rule. |
| `approval.approved_by` | Required as string or null; conditional non-empty string for `owner_approved` | Enforces type and non-empty owner identity | Full conditional parity has not been exercised through a Draft 2020-12 implementation. |
| `approval.approved_at` / `created_at` | `format: date-time`; assertion depends on validator configuration | Custom ISO-like parser plus calendar/clock checks and `Date.parse` | RFC 3339 edge cases (including leap-second handling) and format-assertion behavior remain unverified. |
| Work-package dependencies | String array with unique items | Also checks known IDs, self-dependency and DAG cycles | Graph integrity is intentionally semantic runtime validation, not a JSON Schema responsibility. |
| `sensitive_actions` | Enum items; duplicate array items are allowed | Accepts duplicates, then impact plan deduplicates them | Duplicate-sensitive-action policy remains undocumented as a schema-level constraint. |

Structural parity has improved, but the schema and runtime validator are still not proven equivalent. In particular, schema format assertion, Unicode string semantics, and semantic graph validation remain separate evidence requirements.

## Current tests that exist

`tests/pdse-impact-analyzer.test.ts` currently covers:
- surface-contract references and route existence;
- schema JSON parseability and required-field presence in the checked-in manifest;
- CLI execution on the owner-approved manifest;
- deterministic dry-run planning and hard-false execution/write flags;
- contract gates, finance/security surface mapping and review-only task generation;
- unresolved change dependencies and explicit work-package dependencies;
- duplicate, unknown, self-referencing and cyclic work-package dependencies;
- malformed nested values, unsupported fields and terminal rejected/superseded manifests.

These tests exercise the handwritten validator and planner. They do not run a standards-compliant JSON Schema validator or establish schema/validator equivalence over a fixture corpus.

## Required conformance work

1. Choose one validation authority: either add a pinned Draft 2020-12 validator dependency and make runtime semantics explicit, or formally declare the handwritten validator authoritative and generate/maintain schema parity tests. Do not silently keep two diverging definitions.
2. Build a fixture corpus with valid baseline, owner-approved, proposed, rejected, superseded, optional contracts, optional work packages, and sensitive-action cases.
3. Add invalid fixtures for whitespace-only strings, invalid/normalized calendar dates, missing/null/incorrect approval fields, duplicate package IDs, unknown/self/cyclic dependencies, invalid enums, additional properties, wrong nested types and duplicate-sensitive-action policy.
4. Run every fixture through both authorities (if both remain) and assert the expected acceptance/rejection and error category.
5. Keep graph validation as a semantic layer after structural schema validation; JSON Schema alone cannot establish that dependency IDs resolve or the DAG is acyclic.
6. Add deterministic planner snapshots for each fixture class and verify `execution_authorized=false` and `write_operations=false` in every result, including malformed/terminal paths.
7. Keep the analyzer read-only. Schema conformance must never create branches, dispatch work, authorize writes, release reserves, pay rewards, merge or deploy.

## Scope and boundary

Static comparison of `schemas/change-manifest.schema.json`, `validateChangeManifest()`, `tests/pdse-impact-analyzer.test.ts` and `package.json`. No package dependency, schema, analyzer, test source, manifest, runtime, branch automation, financial state or release behavior changed. No local Bun execution is claimed.


## Follow-up implementation — strict calendar validation

After this static audit, the handwritten `isDateTime()` validator was tightened to reject impossible calendar days and out-of-range clock/offset fields before accepting a parseable timestamp. Regression coverage was added for February 31, April 31 with an offset, invalid clock fields, and a valid leap-day timestamp with fractional seconds and a timezone offset.

The updated helper was exercised in an isolated Node.js check for those five examples: four expected outcomes passed (three invalid rejected, two valid accepted). This is a narrow helper check only; it is not the Bun suite, JSON Schema Draft 2020-12 conformance, or CircleCI verification. A standards-compliant schema validator and fixture parity corpus remain open.


## Follow-up schema alignment

The JSON Schema now mirrors additional handwritten structural rules: at least five non-whitespace characters for titles, non-whitespace content for source references and approval identity, non-empty contract IDs/versions and package IDs, and a conditional requiring a non-empty `approved_by` when approval status is `owner_approved`.

This narrows known schema/runtime drift but does not solve semantic package-ID uniqueness, dependency resolution/cycle validation, or prove Draft 2020-12 execution. No standards-compliant validator has yet been added or run.


## Follow-up: title minimum-length parity — 2026-11-10

A focused comparison found that the handwritten validator counted embedded whitespace toward the five-character title minimum, while the JSON Schema pattern requires five non-whitespace characters. The runtime check now removes whitespace before counting, and a regression test covers both a failing three-character title ("a b c") and a passing five-character title ("ab cde"). This narrows one known schema/runtime mismatch; it is not a substitute for a standards-compliant Draft 2020-12 validator.


## Reconciliation note — current evidence

The original "Confirmed schema/validator differences" table was stale after the later title and schema-alignment commits. It has been replaced with the current comparison above so the audit does not continue reporting already-addressed mismatches as open. The unresolved conformance gate remains unchanged: no Draft 2020-12 validator has been run against a shared valid/invalid fixture corpus, and graph semantics still require the handwritten semantic layer.


## Dependency and lockfile assessment — 2026-11-10

The checked-in `bun.lock` contains multiple Ajv versions, but the lockfile evidence does not make Ajv a direct project dependency:

- Ajv 6.15.0 is present as a transitive dependency (including ESLint's dependency graph); it does not provide the Draft 2020-12 implementation needed by this schema.
- Ajv 8.20.0 and `ajv-formats` 3.0.1 are present under nested/transitive dependency paths associated with other packages.
- `package.json` does not declare either package as a direct dependency.

Decision for this pass: do not import a transitive Ajv package by relying on package-manager hoisting or internal nested paths. That would make the PDSE test depend on an incidental dependency graph and could break on a lockfile refresh. A reliable Draft 2020-12 test requires explicit direct development dependencies (Ajv 8 plus compatible format support) and a lockfile update generated by Bun. The current environment did not run Bun, so no dependency or lockfile mutation was made.

This is a tooling constraint, not proof that schema validation is impossible. Until the explicit dependency is added and CI runs the fixture corpus, the standards-conformance gate remains open.


## Additional parity defect fixed — approval identity

A targeted field-by-field comparison found one remaining concrete mismatch: the schema applies the non-whitespace `\\S` pattern to every string value of `approval.approved_by`, regardless of approval status. The handwritten validator previously enforced non-blank identity only for `owner_approved`, so a `proposed` manifest with `approved_by: "   "` passed runtime validation while failing the schema.

The runtime validator now rejects whitespace-only strings for every status while continuing to allow `null` for non-approved records. A regression test covers both the whitespace-only rejection and the null acceptance. This closes that identified mismatch; it does not establish full Draft 2020-12 conformance.

Fix commit: `9e1ecd5200de0c9e455dab0241abf4ff6a0a5a4b`. Exact-head CI state at documentation update: `success`.

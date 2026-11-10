# PDSE Change Manifest — Schema/Validator Conformance Audit

Date: 2026-11-10
Branch: `docs/parallel-development-engine-20261110`
Status: static contract audit; no validator implementation change

## Finding

The repository has two related but non-identical contracts:

1. `schemas/change-manifest.schema.json` is a JSON Schema Draft 2020-12 document.
2. `validateChangeManifest()` in `scripts/pdse-impact-analyzer.mjs` is a handwritten runtime validator used by the analyzer and its tests.

The current test named “parses the checked-in manifest schema and validates the owner-approved change record” parses the schema JSON, checks that its required top-level fields exist in the sample manifest, and then calls the handwritten validator. It does **not** execute a JSON Schema implementation against valid/invalid fixtures. The repository package manifest does not declare an Ajv/JSON Schema validation dependency. Therefore, current CI coverage proves selected handwritten-validator behavior and schema JSON parseability, not full Draft 2020-12 conformance or parity between the two contracts.

## Confirmed schema/validator differences

| Area | JSON Schema behavior | Handwritten validator behavior | Consequence |
|---|---|---|---|
| `title` | `minLength: 5` counts all characters | Requires at least five non-whitespace characters after trim | Runtime is stricter; schema can accept a value runtime rejects. |
| `source.reference` | `minLength: 1` | Requires non-empty after trim | Whitespace-only reference passes schema but fails runtime. |
| `contracts[].contract_id/version` | Type string only | Requires non-empty trimmed strings | Runtime is stricter; schema fixtures do not communicate the full rule. |
| `work_packages[].package_id` | Type string only | Requires non-empty trimmed string and unique IDs | Semantic uniqueness is runtime-only; schema `uniqueItems` would compare whole objects, not package IDs. |
| `approval.approved_by` | Required string or null | Same type rule; additionally non-empty when status is `owner_approved` | Conditional owner-approval invariant is runtime-only. |
| `approval.approved_at` / `created_at` | `format: date-time`; format assertion depends on validator configuration | Custom ISO-like regex plus `Date.parse` | No actual JSON Schema format-assertion test exists; malformed calendar-date edge cases need explicit tests. |
| Work-package dependencies | Schema checks string array and uniqueness | Also checks known IDs, self-dependency and DAG cycles | Graph integrity is semantic runtime validation and needs dedicated fixtures. |
| `sensitive_actions` | Enum items; duplicate array items are not prohibited | Accepts duplicates, then impact plan deduplicates them | Behavior is deterministic, but duplicate policy is not explicitly documented as part of the schema contract. |

Other custom checks include rejection of unknown object properties, supported enum values, duplicate domains/dependencies, and terminal approval handling. These checks are valuable, but should not be mistaken for complete JSON Schema validation.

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

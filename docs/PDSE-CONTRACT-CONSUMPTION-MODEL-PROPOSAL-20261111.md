# PDSE Contract Consumption Model Proposal — 2026-11-11

## Status and scope

**Status:** design proposal; not an adopted schema or execution policy.

This proposal follows the source-level gap recorded in `PDSE-WORKSTREAM-CONTRACT-BINDING-GAP-AUDIT-20261111.md`. It defines a reviewable contract-to-consumer model before any schema or analyzer implementation. It does not freeze a contract, authorize implementation, or change any financial, commerce, security, migration, UI-runtime, or release behavior.

## Design objective

Replace the analyzer's global "any contract unresolved blocks a fixed set of streams" rule with explicit, explainable, fail-closed contract evaluation for each implementation work package. A frozen contract must satisfy only the consumers to which it is explicitly bound. An absent binding must not be interpreted as proof that no contract is needed.

## Proposed data model

### 1. Contract record

Retain the existing stable identity tuple:

- `contract_id`
- `version`
- `state`: `draft`, `frozen`, or `deprecated`

Add a `consumers[]` list. Each entry identifies one exact consumer target:

- `target_type`: `workstream`, `domain`, or `work_package`
- `target_id`: canonical identifier from the manifest vocabulary
- `role`: `required` or `reference_only`
- `rationale`: non-empty explanation of why the contract applies
- `evidence_ref`: repository path, ADR/decision identifier, or other stable source reference
- `owner`: accountable role/person label

A `required` binding is a prerequisite. A `reference_only` binding is discoverability/context only and never blocks or satisfies a required prerequisite. Do not infer bindings from contract names, domain similarity, free-text scope, or the presence of a contract in the array.

### 2. Consumer-side declaration

Every implementation-capable work package must declare an explicit `contract_policy`:

- `required`: at least one required contract binding must resolve to this package; every applicable required contract must be frozen.
- `none_required`: no additional versioned contract is required for this bounded package; a non-empty rationale and evidence reference are mandatory.
- `unresolved`: default for missing, incomplete, or not-yet-reviewed policy; this state blocks implementation planning eligibility.

Documentation, governance, architecture review, and test-design packages may be classified as non-implementation planning work only when their package type and acceptance criteria make that scope explicit. They do not become implementation-authorized by being schedulable.

### 3. Target resolution

For a package, collect contract bindings whose target is:

1. the exact `work_package` ID;
2. its exact `workstream` ID; or
3. its exact `domain` ID.

The applicable set is the union of these matches. More-specific bindings do not silently erase broader required bindings. Duplicate bindings for the same contract/version/target are validation errors, not a precedence mechanism.

If the manifest has a workstream implementation task that is not represented by a work package, it must receive an equivalent explicit consumer policy before it can be considered contract-clear. The long-term preferred invariant is that implementation work is represented by work packages, while workstream rows are summaries.

## Deterministic evaluation

For each implementation package:

1. Validate the package's declared `contract_policy`.
2. Resolve applicable contract bindings using exact identifiers only.
3. If policy is `unresolved`, emit `blocked_contract_policy_unresolved`.
4. If policy is `none_required` but a required binding applies, emit `blocked_contract_policy_conflict`; if rationale/evidence is missing, emit `blocked_contract_exemption_incomplete`.
5. If policy is `required` and no required binding resolves, emit `blocked_required_contract_binding_missing`.
6. If any applicable required contract is absent, draft, or deprecated, emit a blocked status naming every affected contract and state.
7. Only when the package policy is valid and every applicable required contract is frozen may the package receive `contract_gate_status: clear`.

A clear contract gate is **not** execution authorization. Approval, risk tier, sensitive-action authorization, dependency readiness, package state, independent review, and the hard-false executor boundary remain separate gates. The analyzer must continue to report `execution_authorized: false` and `write_operations: false`.

## Summary semantics

- Package status is authoritative for the package's contract gate.
- Workstream status is an aggregation of its implementation packages: blocked if any in-scope implementation package is contract-blocked; clear only if every in-scope implementation package is clear; otherwise unresolved/not-applicable with explicit counts.
- Plan-level status must report counts and IDs by gate reason. It must not imply that one blocked package blocks unrelated packages, nor that one frozen contract clears unrelated consumers.
- The shared UI surface contract remains an independent UI prerequisite and is combined with (not substituted for) ordinary UI package contract requirements.
- A missing or ambiguous target, unknown target identifier, duplicate binding, or conflicting consumer policy fails closed with a stable diagnostic code.

## Compatibility and rollout

Do not silently reinterpret existing manifests. Before implementation:

1. Decide whether the new fields require a manifest schema version bump or an explicitly versioned optional transition.
2. Inventory all checked-in manifests and work packages and classify each as implementation-capable or planning-only.
3. Add a migration/compatibility fixture set showing old manifests are reported as legacy-unresolved rather than accidentally cleared.
4. Add valid and invalid JSON Schema fixtures and run a standards-compliant Draft 2020-12 validator.
5. Add analyzer tests for exact target matching, union semantics, missing/duplicate/unknown bindings, exemptions, multiple required contracts, deprecated contracts, summary aggregation, and UI surface independence.
6. Verify deterministic output and stable reason codes before changing the existing gate.
7. Keep the old conservative gate in force until the new model is implemented, tested, reviewed, and explicitly adopted.

## Acceptance scenarios

| Scenario | Expected result |
|---|---|
| Frozen DB contract bound only to DB | DB package may clear its contract gate; BE/API/EXT remain independently evaluated |
| Draft API contract bound to API | API package blocked; unrelated consumers unaffected |
| No binding for a package with `required` policy | Block with named missing-binding reason |
| Package has `unresolved` policy | Block, even if an unrelated frozen contract exists |
| Two required contracts apply; one is draft | Block and name the draft contract |
| Required contract is deprecated | Block; deprecated never satisfies |
| `reference_only` contract is draft | No prerequisite effect; retain it as reference metadata |
| `none_required` with complete rationale/evidence and no required binding | Contract gate clear for that package only |
| `none_required` conflicts with a required binding | Block with policy-conflict reason |
| UI surface contract is draft | UI package remains blocked independently |
| Documentation/review package is independently schedulable | May remain planning-only; never execution-authorized |
| Unknown/duplicate target or binding | Validation error / fail closed |

## Open design decisions before code

1. Canonical workstream and domain identifier registries: confirm one source of truth and reject aliases.
2. Whether contract owner is a stable role key or a human-readable accountable label.
3. Evidence-reference format and whether evidence must resolve to a repository object at analysis time.
4. Exact package classification vocabulary that distinguishes planning/review from implementation-capable work.
5. Manifest versioning and legacy-manifest transition behavior.
6. Whether contract records are embedded in each change manifest or referenced from a separately versioned registry. The first implementation should avoid introducing a global mutable registry unless ownership, version pinning, and audit history are specified.

## Non-goals and safety boundary

This proposal does not create an executor, agent dispatch, event bus, automatic UI generation, branch automation, migration, test dependency, financial writer, ledger operation, reserve release, payout, production write, merge, or deployment. No financial or commercial policy is changed.

## Verification

Documentation/design work only. No schema, analyzer, test, runtime, or CI source was modified by this proposal. No test suite was executed as part of authoring this document.


## Current test-suite coverage cross-check — 2026-11-11

A static inspection of `tests/pdse-impact-analyzer.test.ts` found existing coverage for the current global contract gate, draft/deprecated/frozen states, the independent UI surface gate, domain-to-workstream ordering, and implementation-package blocking inherited from the package domain. The source contains 35 named `test(...)` declarations; this is a source inspection count, not an executed test count.

The current suite does **not** exercise contract consumer bindings, exact target resolution, required versus reference-only roles, package-side `contract_policy`, exemption evidence, unknown/duplicate consumer targets, or cross-consumer isolation. In particular, the existing test titled "blocks explicit implementation packages until their required contracts are frozen" supplies no contract-to-package binding; it verifies the existing domain-derived/global gate. Therefore it must not be treated as evidence that consumer-specific binding is implemented.

The current workstream registry maps domains to `GOV`, `ARC`, `FIN`, `BE`, `DB`, `API`, `DSN`, `UI`, `UX`, `SEC`, `QA`, `EXT`, `DOC`, and `REL`. A future binding schema should validate target identifiers against these canonical mappings (and package IDs against the current manifest), rather than accepting arbitrary strings.

This cross-check is source inspection only. The 35 declarations were not executed by this review; no tests or runtime code were changed.


## Concrete false-positive/false-negative proof from the current PDSE manifest

The only tracked change manifest at the inspected tree is `SWN-20261110-PDSE-001`. Its `contracts[]` contains exactly one record: `PDSE-CHANGE-MANIFEST@1.0.0`, currently `draft`. The manifest's domains include finance, commerce backend, data schema, API contracts, design system, UI, UX, security, testing, documentation, and release; its four explicit packages are GOV, DOC, ARC, and QA.

The current analyzer does not inspect what `PDSE-CHANGE-MANIFEST` governs. It treats every non-frozen contract record as globally unresolved and blocks whichever of DB, BE, UI, and EXT appear in the workstream graph. This creates a concrete mismatch:

- While `PDSE-CHANGE-MANIFEST` is draft, DB/BE/UI/EXT can be blocked despite the contract's identity describing the change-manifest format rather than those consumer-specific functional contracts.
- If that same record were changed to frozen, the current global check would stop blocking DB/BE/EXT (and UI only remains separately blocked if the UI surface contract is unresolved), even though no DB, backend, or integration contract has been shown to exist or to be satisfied.

This is stronger than a hypothetical missing-binding concern: the current manifest's actual contract identity and the analyzer's fixed global blocked set have different scopes. The record must not be frozen merely to clear the gate. The safe resolution is explicit consumer binding and a separately versioned contract for each real prerequisite, or an evidence-backed `none_required` policy for a bounded package. No such policy has been adopted here.


## Additional semantic precision required before implementation

### Version pinning

A consumer binding must pin an exact `contract_id + version` pair. A newer frozen version must not silently satisfy a package that still pins an older version, and a deprecated pinned version remains blocked until the package binding is deliberately updated and reviewed. This avoids "latest version" resolution changing a previously reviewed plan without a manifest edit.

A manifest must not contain two records with the same `contract_id + version`. If two versions of one contract are intentionally relevant to one package, both must be explicitly bound and both must be frozen. A deprecated record that is no longer bound to any consumer is historical metadata and must not globally block unrelated packages.

### Recommended defaults for the open decisions

These are design recommendations, not adopted policy:

1. **Versioning:** add a required top-level `manifest_version` to the next schema revision. Keep legacy parsing isolated and label its consumer-contract result `legacy_unresolved`; never infer an exemption.
2. **Binding location:** keep bindings inline in the manifest's contract records for the first version. This makes the applicability snapshot travel with the change and avoids a mutable global registry. A future external registry would need immutable version pins and ownership/audit history.
3. **Owner field:** use a stable accountable role key (for example, `architecture_owner` or `security_owner`) rather than a personal name; resolve the role to a person through the project's separately controlled ownership registry.
4. **Evidence:** require a non-empty stable repository path or decision identifier syntactically; add a separate evidence-verification diagnostic when the reference cannot be resolved. Do not silently discard a missing evidence target.
5. **Package classification:** prefer explicit `package_kind` values such as `implementation`, `planning`, `review`, and `documentation`. Only `implementation` requires contract policy evaluation for implementation eligibility. Planning/review/documentation may be schedulable as planning work, but they remain non-executable and cannot authorize dependent implementation.
6. **Canonical targets:** define a single explicit registry for domain and workstream identifiers; package IDs remain manifest-local and must resolve exactly in the same manifest.

### Important distinction: planning eligibility versus contract readiness

A planning-only package may proceed to produce inventories, specifications, test designs, or review findings while an implementation package remains contract-blocked. This is not a contract exemption and must not be represented as `contract_gate_status: clear` for implementation. Report at least two independent dimensions:

- `planning_status`: whether the package may be scheduled for non-writing planning/review work;
- `contract_gate_status`: whether implementation prerequisites are satisfied.

The analyzer must continue to expose the global hard boundary `execution_authorized: false` and `write_operations: false` regardless of either dimension.

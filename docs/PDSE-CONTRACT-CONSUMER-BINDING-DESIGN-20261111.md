# PDSE Contract-to-Consumer Binding Design
**Date:** 2026-11-11  
**Status:** Registry, schema, resolver, and diagnostic analyzer integration implemented; production mappings remain unreviewed; verification in progress  
**Scope:** Replace the legacy global contract gate with explicit, consumer-scoped prerequisites  
**Related:** PR #74; `SWN-20261110-PDSE-001`; S0 legacy characterization baseline

## 1. Problem statement

The current analyzer collects all manifest contracts, treats an empty list or any non-frozen contract as a global prerequisite failure, then blocks whichever of `DB`, `BE`, `UI`, and `EXT` happen to be present. A frozen unrelated contract can therefore make the aggregate gate appear frozen without proving that the actual consumer's prerequisite is satisfied. The UI surface contract is checked separately, but its scope is currently represented by a special-case condition.

This is a scope defect, not merely a status-label defect. Contract readiness must be evaluated against the workstream (consumer) that requires the contract.

## 2. Design objective and invariants

1. A contract can block only the consumers explicitly registered as requiring it.
2. A frozen contract can satisfy only its own registered prerequisite; it cannot satisfy another contract or consumer.
3. Missing required contracts block their consumers even if unrelated contracts are frozen.
4. Draft, deprecated, unknown, or version-mismatched required contracts do not satisfy a prerequisite.
5. A workstream with no registered contract prerequisite is not blocked by an unrelated contract.
6. Unknown consumer IDs or malformed requirement-map entries fail closed for the affected scope; they never silently broaden to every workstream.
7. The analyzer remains advisory: `implementation_authorized`, `execution_authorized`, and `write_operations` remain hard-false.
8. Contract readiness is not owner approval, risk authorization, sensitive-action authorization, or release authorization. Those gates remain independent.

## 3. Proposed source of truth

Introduce a versioned registry, tentatively `schemas/pdse-contract-consumer-map.json`. It must enumerate all 15 source-defined workstream IDs: `GOV`, `ARC`, `FIN`, `DB`, `BE`, `API`, `DSN`, `UX`, `UI`, `SEC`, `EXT`, `QA`, `DOC`, `REL`, and `INT`.

Each consumer entry carries a review state and a `required_contracts` array. Each requirement currently records one exact `contract_id` and one exact semantic `version` (not an `accepted_versions` range). Review evidence is required for either reviewed state. The checked-in registry currently remains `inventory_pending`, with all 15 entries `unreviewed`. The review states are:
- `unreviewed`: no dependency conclusion is available; never treat this as an empty/no-prerequisite mapping.
- `reviewed_none`: an authorized review explicitly confirmed that no contract prerequisite applies.
- `reviewed_requirements`: an authorized review recorded one or more exact contract IDs and exact required versions.

Illustrative shape only:

```json
{
  "registry_id": "PDSE-CONTRACT-CONSUMER-MAP",
  "version": "1.0.0",
  "consumers": [
    {
      "consumer_id": "DB",
      "review_state": "unreviewed",
      "required_contracts": []
    },
    {
      "consumer_id": "DOC",
      "review_state": "unreviewed",
      "required_contracts": []
    }
  ]
}
```

The empty arrays above are placeholders under `unreviewed`, not a statement that DB or DOC has no prerequisites. The exact contract inventory and consumer mappings have not yet been established. Existing fixture IDs such as `ORDER-API` and `UI-API` do not prove a complete production contract catalogue. The separate UI surface contract is confirmed as an existing analyzer input, but its final consumer set must be reviewed before replacing the special-case gate.

The registry is the only source of required-consumer relationships. The analyzer supplies observed state/version evidence from manifest contract records and, separately, the dedicated UI surface-contract input. The resolver matches only exact contract IDs declared for the selected consumer.
## 4. Evaluation algorithm

For each impacted workstream:

1. Resolve the exact registry consumer entry by `consumer_id`.
2. Read each exact `contract_id` and `version` from that consumer's `required_contracts` list.
3. Resolve it against observed contract evidence by exact ID; require exactly one record, an exact version match, and state `frozen`.
4. If the contract is absent, duplicated, non-frozen, or version-mismatched, return a consumer-scoped blocked result or configuration error. The resolver reports expected and observed versions/states; it does not authorize implementation.
5. A consumer with `review_state: reviewed_none` and an empty `required_contracts` array has no contract prerequisite. An `unreviewed` consumer remains unresolved and must not be treated as clear. A missing or duplicated consumer entry is a configuration error and is blocked locally.
6. Aggregate gate status is derived from the per-consumer results. It is diagnostic only and must never be used to re-block unrelated consumers.

The required contract set is read only from the exact consumer entry in the registry, never inferred from the contracts supplied in the manifest. This is the key safeguard against a frozen unrelated contract falsely satisfying a missing prerequisite.

## 5. Work-package propagation

A work package's domain is already mapped to a workstream. Its contract readiness must be inherited only from that mapped workstream and its declared dependencies. A documentation-only package must remain eligible for planning when a finance or UI contract is unresolved, unless it explicitly depends on a blocked package. No package is promoted to executable by this change; the existing global authorization hard-false invariants remain.

## 6. Diagnostics and report shape (proposal)

The current resolver returns a deterministic per-consumer result with:

- `consumer_id`
- `status` (`blocked_unreviewed`, `blocked_prerequisites`, `clear_for_independent_review`, or `configuration_error`)
- `unresolved_contracts` (required and observed version/state)
- `errors`
- `implementation_authorized: false`

The current resolver distinguishes missing prerequisites, version/state mismatch, duplicate observed records, and malformed evidence. Fine-grained `reason` codes and a richer `satisfied_contracts` report remain future refinements.

The analyzer currently exposes `consumer_contract_diagnostics` and `consumer_gate_migration` as diagnostic-only outputs. The legacy `contract_gate` remains authoritative and still controls scheduling. The migration evaluator compares the selected consumers' blocked set with the legacy blocked set, but it cannot authorize replacement; registry review and exact parity are still prerequisites.

## 7. Required regression matrix

| Scenario | Expected result |
|---|---|
| No contracts; impacted DB and BE have registered prerequisites | DB and BE blocked only |
| Frozen unrelated contract; required DB contract absent | DB remains blocked |
| Draft contract required by UI; unrelated BE contract frozen | UI blocked; BE unaffected if its own requirement is satisfied |
| Required contract frozen at exact required version | Its registered consumers pass the contract gate |
| Required contract frozen at unsupported version | Its consumers blocked with `version_mismatch` |
| Required contract deprecated | Its consumers blocked |
| Duplicate records for one required contract | Its consumers blocked with duplicate diagnostic |
| UI surface contract unresolved | UI/UX consumers listed by registry blocked; unrelated consumers unaffected |
| Consumer absent from registry | That consumer blocked with configuration diagnostic |
| Documentation-only work package plus unrelated unresolved finance contract | Documentation package remains planning-only |
| Any contract combination | All execution/write authorization flags remain false |

S0-004 and S0-005 remain legacy characterization tests. Their current broad-blocking/unblocking signatures must not be copied into the V2 expected behavior.

## 8. Migration and rollout

1. Complete the repository-wide contract ID/version inventory from checked-in schemas, manifests, API definitions, and tests.
2. Populate all 15 consumer entries as `unreviewed`; promote an entry only when exact evidence and authorized review support the mapping.
3. Add schema validation and positive/negative fixtures for the registry.
4. Implement a pure resolver that returns per-consumer contract results without changing scheduling.
5. Add resolver unit tests for every row in the regression matrix.
6. Integrate the resolver into `buildImpactPlan`, preserving the hard-false authorization invariants.
7. Run the main analyzer suite and S0 legacy characterization suite; then compare old and new outputs for all fixtures.
8. Remove the global fallback only after tests and review pass. Do not silently reinterpret existing manifests during migration.

## 9. Safety and approval boundary

This document records architecture and implementation boundaries. It does not approve a production contract inventory, alter financial rules, freeze any contract, authorize implementation, enable writes, merge PR #74, or deploy anything.

## 10. Current evidence status

- Implemented: versioned consumer-map schema and checked-in registry enumerate the 15 analyzer workstreams.
- Implemented: all checked-in consumer entries remain `unreviewed`; registry lifecycle remains `inventory_pending`; no production dependency mapping has been approved.
- Implemented: pure consumer-scoped resolver validates review evidence, exact semantic versions, frozen state, duplicate/malformed required evidence, and local configuration failures.
- Implemented: analyzer imports the registry and resolver and emits diagnostic-only consumer results plus a legacy-parity evaluation. The legacy global gate remains authoritative.
- Test cases authored: resolver unit cases, registry/schema inventory consistency, migration parity cases, malformed inventory inputs, and consumer isolation cases. Local execution has not been performed.
- Not yet established: exhaustive repository-wide contract inventory and owner-reviewed consumer mappings.
- Not performed: local Bun test execution.
- CI: latest verification for commit `b95fd9683aefaac3698462be79983f931ebf72cc` was pending at the last status check; do not treat it as passed until a completed status is observed.


## 11. Follow-up — API journey evidence and current boundary — 2026-11-12

The dedicated `PDSE-UI-SURFACE-CONTRACT` is now version `1.2.0`. Its `api_contracts` domain maps to five existing, route-backed journeys: customer browse/order and checkout (`src/routes/index.tsx`); merchant order management and inventory/fulfillment (`src/routes/dashboard.tsx`); and owner accounting review (`src/routes/developer.tsx`). These are explicit UI/UX impact targets, not entries in `required_contracts` for the API consumer or any other workstream.

The architecture domain remains intentionally without a journey mapping. The impact analyzer emits explicit UI/UX mapping-gap review tasks for architecture; it does not infer an architecture journey.

CircleCI verification is confirmed successful for the mapping, contract-version, regression-test, and inventory-documentation commits. The consumer registry remains `inventory_pending`; all 15 consumer entries remain `unreviewed`. The legacy global contract gate remains authoritative, consumer-scoped diagnostics remain non-authoritative, and implementation authorization remains false.

No exhaustive repository-wide contract catalogue, owner-reviewed consumer mapping, local Bun test execution, finance mutation, production migration, merge, or deployment is claimed.

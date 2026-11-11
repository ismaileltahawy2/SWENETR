# PDSE Contract-to-Consumer Binding Design
**Date:** 2026-11-11  
**Status:** Proposed architecture; not implemented; owner review required  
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

Introduce a versioned registry, tentatively `schemas/pdse-contract-consumer-map.json`, with a stable schema version and explicit requirement entries. Illustrative shape:

```json
{
  "registry_id": "PDSE-CONTRACT-CONSUMER-MAP",
  "version": "1.0.0",
  "consumers": [
    {
      "consumer_id": "DB",
      "required_contracts": [
        { "contract_id": "ORDER-PERSISTENCE-CONTRACT", "accepted_versions": ["1.0.0"] }
      ]
    },
    {
      "consumer_id": "BE",
      "required_contracts": [
        { "contract_id": "ORDER-PERSISTENCE-CONTRACT", "accepted_versions": ["1.0.0"] },
        { "contract_id": "ORDER-API-CONTRACT", "accepted_versions": ["1.0.0"] }
      ]
    },
    {
      "consumer_id": "UI",
      "required_contracts": [
        { "contract_id": "ORDER-API-CONTRACT", "accepted_versions": ["1.0.0"] },
        { "contract_id": "PDSE-UI-SURFACE-CONTRACT", "accepted_versions": ["1.1.0"] }
      ]
    },
    {
      "consumer_id": "UX",
      "required_contracts": [
        { "contract_id": "PDSE-UI-SURFACE-CONTRACT", "accepted_versions": ["1.1.0"] }
      ]
    },
    { "consumer_id": "DOC", "required_contracts": [] }
  ]
}
```

The entries above are illustrative only. They are not asserted as the project's approved contract inventory. The actual IDs, versions, and consumer sets must be derived from repository contracts and reviewed before activation.

The registry is consumer-oriented and must enumerate every supported workstream exactly once, including consumers with an intentionally empty `required_contracts` array. An absent consumer entry is a registry configuration error; an empty array is an explicit declaration that no contract prerequisite applies. Manifest contract records continue to provide the state/version evidence for the current change. The UI surface contract should be represented through the same registry path instead of a separate hard-coded gate once parity tests are in place.

## 4. Evaluation algorithm

For each impacted workstream:

1. Resolve the exact registry consumer entry by `consumer_id`.
2. For every resolved entry, find the matching manifest contract by exact `contract_id`.
3. Require exactly one matching record, a state of `frozen`, and a version in `accepted_versions`.
4. If the contract is absent, duplicated, non-frozen, or version-incompatible, mark only that consumer as `blocked_until_contract_freeze` and emit a structured diagnostic containing the contract ID, expected versions, observed state/version, and consumer ID.
5. An explicit consumer entry with an empty `required_contracts` array has no contract prerequisite. A missing consumer entry is a configuration error and is blocked locally.
6. Aggregate gate status is derived from the per-consumer results. It is diagnostic only and must never be used to re-block unrelated consumers.

The required contract set is read only from the exact consumer entry in the registry, never inferred from the contracts supplied in the manifest. This is the key safeguard against a frozen unrelated contract falsely satisfying a missing prerequisite.

## 5. Work-package propagation

A work package's domain is already mapped to a workstream. Its contract readiness must be inherited only from that mapped workstream and its declared dependencies. A documentation-only package must remain eligible for planning when a finance or UI contract is unresolved, unless it explicitly depends on a blocked package. No package is promoted to executable by this change; the existing global authorization hard-false invariants remain.

## 6. Diagnostics and report shape (proposal)

Add a deterministic per-consumer result, for example:

- `consumer_id`
- `required_contracts`
- `satisfied_contracts`
- `unresolved_contracts`
- `execution_status`

Each unresolved contract diagnostic should include `reason`: `missing`, `not_frozen`, `deprecated`, `version_mismatch`, `duplicate_manifest_record`, or `unregistered_consumer`.

Keep the existing aggregate `contract_gate` temporarily as a compatibility summary, but derive it from per-consumer results. Do not allow the aggregate status to drive consumer blocking. Remove the old global fallback only after characterization tests and consumer-scoped tests both pass.

## 7. Required regression matrix

| Scenario | Expected result |
|---|---|
| No contracts; impacted DB and BE have registered prerequisites | DB and BE blocked only |
| Frozen unrelated contract; required DB contract absent | DB remains blocked |
| Draft contract required by UI; unrelated BE contract frozen | UI blocked; BE unaffected if its own requirement is satisfied |
| Required contract frozen at accepted version | Its registered consumers pass the contract gate |
| Required contract frozen at unsupported version | Its consumers blocked with `version_mismatch` |
| Required contract deprecated | Its consumers blocked |
| Duplicate records for one required contract | Its consumers blocked with duplicate diagnostic |
| UI surface contract unresolved | UI/UX consumers listed by registry blocked; unrelated consumers unaffected |
| Consumer absent from registry | That consumer blocked with configuration diagnostic |
| Documentation-only work package plus unrelated unresolved finance contract | Documentation package remains planning-only |
| Any contract combination | All execution/write authorization flags remain false |

S0-004 and S0-005 remain legacy characterization tests. Their current broad-blocking/unblocking signatures must not be copied into the V2 expected behavior.

## 8. Migration and rollout

1. Inventory existing contract IDs and versions from checked-in schemas, manifests, API definitions, and tests.
2. Build the registry from evidence; label inferred mappings as proposed until reviewed.
3. Add schema validation and positive/negative fixtures for the registry.
4. Implement a pure resolver that returns per-consumer contract results without changing scheduling.
5. Add resolver unit tests for every row in the regression matrix.
6. Integrate the resolver into `buildImpactPlan`, preserving the hard-false authorization invariants.
7. Run the main analyzer suite and S0 legacy characterization suite; then compare old and new outputs for all fixtures.
8. Remove the global fallback only after tests and review pass. Do not silently reinterpret existing manifests during migration.

## 9. Safety and approval boundary

This document proposes an architecture and test strategy only. It does not approve a new contract inventory, alter financial rules, freeze any contract, authorize implementation, enable writes, merge PR #74, or deploy anything. No analyzer, schema, manifest, or runtime source file is changed by this proposal.

## 10. Current evidence status

- Confirmed: current analyzer uses a global contract gate for `DB`, `BE`, `UI`, and `EXT`, plus a separate UI surface-contract check.
- Confirmed: manifest contract records currently contain only `contract_id`, `version`, and `state`; they do not declare consumers.
- Confirmed: the analyzer hard-codes execution and write authorization to false.
- Proposed: the registry and evaluation algorithm in this document.
- Not yet done: repository-wide contract inventory, registry implementation, resolver tests, local Bun test execution, and CI verification.

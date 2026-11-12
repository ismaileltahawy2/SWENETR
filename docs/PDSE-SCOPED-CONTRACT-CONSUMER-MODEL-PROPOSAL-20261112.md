# PDSE Scoped Contract-Consumer Model — Proposal for Owner Review

**Status:** PROPOSED / DESIGN ONLY — not approved for implementation.
**Date:** 2026-11-12
**Basis:** `docs/PDSE-BASELINE-SOURCE-EVIDENCE-20261111.md` and the architecture priority reset.
**Purpose:** Correct contract-gate scope without weakening fail-closed behavior or silently migrating legacy manifests.

## 1. Problem statement

The current impact analyzer evaluates the manifest's contracts as one global unresolved list. A draft contract unrelated to a work package can block that package's implementation workstream. Conversely, a frozen but unrelated contract can reduce a global blocker list without proving the package has its required functional contract.

The analyzer is advisory today. This proposal does not authorize an executor, task dispatch, code generation, database writes, financial operations, merge, or deployment.

## 2. Design principles

1. A contract blocks only the consumers that explicitly depend on that exact contract version.
2. Missing dependency evidence fails closed. Absence of a binding never means `none_required`.
3. Contract IDs and versions are immutable references; consumers pin exact versions.
4. Draft, missing, superseded, rejected, or otherwise unresolved required contracts block their bound package.
5. A package may declare no functional contract only through an explicit, auditable empty binding with a reason and evidence.
6. The UI surface contract remains an independent UI prerequisite; it is not implicitly satisfied by a finance/API contract.
7. Legacy manifests are not silently reinterpreted. Existing behavior remains available through a versioned compatibility path until migration is explicit.
8. Resolution is deterministic and read-only. The current hard-false execution/write flags remain unchanged.

## 3. Proposed manifest shape

The following is illustrative, not a schema change:

```json
{
  "contracts": [
    {
      "contract_id": "ORDER-SNAPSHOT",
      "version": "2.1.0",
      "state": "frozen"
    },
    {
      "contract_id": "PDSE-CHANGE-MANIFEST",
      "version": "1.0.0",
      "state": "draft"
    }
  ],
  "contract_consumers": [
    {
      "package_id": "PKG-ORDER-API",
      "binding_state": "bound",
      "required_contracts": [
        {
          "contract_id": "ORDER-SNAPSHOT",
          "version": "2.1.0"
        }
      ],
      "evidence": [
        {
          "kind": "source",
          "reference": "src/lib/api/order.functions.ts"
        }
      ]
    },
    {
      "package_id": "PKG-DOC-ONLY",
      "binding_state": "explicit_none",
      "required_contracts": [],
      "reason": "Documentation-only package with no runtime contract consumer",
      "evidence": [
        {
          "kind": "plan",
          "reference": "docs/..."
        }
      ]
    }
  ]
}
```

The example does not establish that these illustrative contract IDs exist in the repository. Actual IDs, versions and evidence must come from the contract inventory.

## 4. Proposed resolution semantics

For each work package:

- `bound`: every listed exact contract reference must exist once in the manifest/approved contract catalog and be in the accepted frozen state.
- `explicit_none`: allowed only with an empty required-contract list, a non-empty rationale, and evidence. This is not a wildcard exemption from independent security, UI, finance, or release gates.
- missing `contract_consumers` entry: `blocked_missing_consumer_binding`.
- duplicate package binding or duplicate contract reference: schema/semantic validation error.
- unknown contract ID or version mismatch: `blocked_unresolved_contract_reference`.
- required contract in draft/superseded/rejected/blocked state: `blocked_required_contract_state`.
- required contract absent from source evidence: `blocked_missing_contract_evidence`.
- stale source branch/commit or fingerprint: `blocked_stale_inputs`.

The analyzer should emit per-package blockers and a deterministic union summary. It must not convert a package-level blocker into a global blocker for unrelated packages. Shared workstream scheduling may still be blocked when a package dependency edge explicitly propagates the blocker.

## 5. Compatibility and migration proposal

- Introduce a new manifest schema version; do not mutate the meaning of the current schema version in place.
- Legacy manifests with no consumer bindings enter an explicit `legacy_unscoped` mode. Preserve the current conservative global gate and emit a migration-required diagnostic.
- Do not auto-generate bindings from package domain names or workstream labels; that would infer dependencies.
- During a migration period, run old and new resolvers side by side in read-only parity mode for manifests with complete bindings.
- Compare package-level statuses, blocker reasons, and workstream propagation. Any unexplained difference blocks adoption.
- Require an explicit migration record for each legacy manifest, pinned contract versions, and source evidence.
- Do not treat an empty or unreadable manifest as a valid manifest with no contracts.

## 6. Independent gates retained

Scoped functional contracts do not replace these independent gates:

- UI surface-contract state and exact screen/journey source evidence.
- Authentication, tenant/owner authorization, security and sensitive-action review.
- Currency precision/provenance and financial source/read-model evidence.
- Migration ordering and local Worker/D1 acceptance.
- Human approval for policy changes and any sensitive operation.
- Exact-head CI and stale-fingerprint checks.

A package that passes its functional contract binding may still be blocked by any applicable independent gate.

## 7. Required acceptance evidence if approved

1. Valid binding to one frozen contract allows only its intended package to pass the contract gate.
2. An unrelated draft contract does not block a package that does not consume it.
3. A required draft/superseded/missing/version-mismatched contract blocks its exact consumer.
4. Missing consumer binding blocks new-schema packages; it never becomes an implicit empty binding.
5. Explicit `none_required`/ `explicit_none` requires rationale and evidence and does not bypass independent gates.
6. Duplicate bindings/references and unknown IDs fail schema or semantic validation.
7. Legacy manifests preserve the old conservative behavior until explicitly migrated.
8. Old/new resolver parity output is deterministic and identifies every semantic difference.
9. Workstream blockers propagate only through declared package dependency edges.
10. Analyzer output continues to state `execution_authorized=false` and `write_operations=false`.

These are acceptance criteria for a future implementation, not tests executed by this proposal.

## 8. Decisions required before implementation

Owner review is required for:
- acceptance of package-level exact consumer bindings as the authoritative dependency model;
- the explicit no-contract binding semantics;
- the duration and retirement criteria for legacy dual-evaluation;
- whether a separate approved contract catalog is required or the manifest remains the pinned source for this stage.

Until those decisions are made, keep the analyzer unchanged and continue only read-only evidence inventory and documentation work.

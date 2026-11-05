# SWENETR Currency Precision Contract — P0-A2 Design

**Status:** Design contract; not an activation authorization.  
**Scope:** Currency minor-unit precision for TAHAWY source records, aggregation claims, and currency conversion arithmetic.  
**Safety invariant:** No cash movement, TAHAWY settlement, SWENETR issuance, conversion, or fee posting is enabled by this document.

## Problem statement

`src/lib/commerce/currency-minor-units.ts` currently resolves digits through the running JavaScript `Intl`/ICU data. Persisting only `source_minor_digits` preserves the number that was observed, but not the policy/data provenance that produced it. A later runtime can resolve a different supported-currency set or precision while old rows remain unchanged. A database range check (0–4) cannot prove that a currency/digit pair is canonical.

## Required contract for new financial source records

1. **Versioned project-owned registry.** Precision used for financial records must come from a project-maintained, versioned registry whose entries are reviewed and testable. Each registry version has an immutable identifier; each entry identifies an uppercase currency code, minor-unit digits, and the policy/source reference used to approve it. Do not label runtime `Intl` output as a reproducible registry version.
2. **Fail closed.** A source currency without an entry in the explicitly active registry version cannot create a new record that depends on its precision. Do not guess two digits or silently fall back to the host runtime.
3. **Snapshot at source creation.** New monetary source records preserve currency code, integer minor amount, resolved digits, and registry version together. Aggregation claims must match those values to their source entitlement, not just match the currency and nominal amount.
4. **Database enforcement.** Use a registry table or another immutable schema representation with unique version/code keys and constrained digits. New records must reference a known version/code pair and match the registry digits. Registry versions and referenced entries must not be mutated in place; publish a new version for corrections.
5. **Runtime independence.** Arithmetic and validation for an already-snapshotted record must use the persisted precision contract, not re-resolve its historical precision from current `Intl` data. Runtime metadata may be used only as a diagnostic comparison, never as the historical authority.
6. **No cross-currency addition.** Keep TAHAWY and source amounts partitioned by currency and precision context. A common-currency valuation requires its own approved, timestamped FX evidence; currency precision is not FX evidence.
7. **No financial activation.** This contract does not establish a canonical SWENETR value or authorize conversion, fee calculation/posting, debit/credit, issuance, redemption, or settlement.

## Existing rows and migration policy

- Do not backfill a historical registry version by guessing the runtime or ICU version.
- Do not rewrite historical source amounts or precision values merely to satisfy a new constraint.
- Preserve existing rows as explicitly **legacy / provenance unknown** until evidence supports a deterministic mapping.
- New writes should require a known registry entry after the registry and migration have been reviewed.
- Existing unknown rows must not be promoted into an operational conversion or settlement path. If read-only reporting is retained, label the provenance gap clearly.
- Migration acceptance must cover both a clean database and a populated pre-migration database. Any backfill must be evidence-based, reversible where possible, and separately reviewed.

## Implementation sequence

1. Inventory every writer and reader of `currency`, `amount_minor`, and `source_minor_digits` across reward accrual, Association pools, referral rewards, conversion snapshots, and TAHAWY aggregation.
2. Choose and record an auditable source for the initial registry; enumerate all currencies actually required by existing code/tests. Do not create a misleading partial registry that appears to support every ISO currency.
3. Add immutable versioned registry schema and reviewed seed data; add constraints/triggers for currency/version/digit agreement.
4. Update source writers to snapshot the active registry version and digits atomically with the amount/currency.
5. Update aggregation claim creation and replay validation to compare the full source precision context; keep client-supplied precision ignored.
6. Add tests for known/unknown currency, wrong digits, unknown version, attempted registry mutation, mismatch between source and claim, duplicate/replay behavior, reversals, and mixed-currency partitioning.
7. Test migration from a clean schema and a populated pre-migration fixture. Preserve legacy unknown provenance rather than fabricating it.
8. Recheck CircleCI on the exact final commit and inspect failures before acceptance.

## Current evidence and open items

- `getCurrencyMinorDigits` currently uses runtime `Intl` metadata and fails closed for unsupported/malformed codes.
- TAHAWY aggregation claim creation derives precision on the server; clients cannot supply it.
- Migration `0119_tahawy_aggregation_source_amount_required.sql` enforces source amount/currency matching for new claims.
- The current aggregation book persists `source_minor_digits`, but not a registry/policy version that can reproduce its provenance.
- The exact approved initial registry data source and evidence-backed treatment of historical rows remain open. Do not bypass these gates by using an invented ICU version.


## Diagnostic evidence added — 2026-11-05

A local comparison of the supplied `ISO_4217` XML (declared publication date 2026-09-17) with Node.js 22.16.0 `Intl` metadata found 13 numeric precision mismatches among 156 overlapping codes. Examples include AFN (XML 2, runtime 0), ALL (2, 0), IQD (3, 0), LBP (2, 0), SYP (2, 0), and YER (2, 0). The runtime list had 162 codes; the XML had 178 distinct non-empty codes. This is a Node diagnostic only; Bun and CI runtime behavior still require direct verification. The XML is not yet approved as an authoritative or redistributable project dependency.

The active code uses runtime precision in the reporting-conversion action, the conversion writer, and TAHAWY aggregation source-claim creation. Product creation is currently EGP-only and hardcodes two digits. Do not infer that all paths are currently exposed to the mismatches; trace the currency values actually reachable in each path. Until the registry source/scope and migration are approved, keep runtime behavior unchanged rather than making an unreviewed partial replacement. Existing financial rows must remain immutable.

## Confirmed writer/read-path additions — 2026-11-05

Verified implementation details:

- Product creation remains EGP-only and converts with `majorToMinorUnits(price, 2)`; no multi-currency product support is implied.
- TAHAWY aggregation claim creation derives source facts from the authenticated user's held reward and fulfilled order, resolves digits through runtime `Intl`, and stores digits without a registry version.
- Aggregation reporting groups only by currency and digits. A future registry version must become part of the context key, while old rows remain `legacy_unknown`.
- The conversion writer resolves source/target digits from runtime metadata at persistence time; retry identity has no registry release field.
- Pure FX/TAHAWY arithmetic accepts explicit digit counts and cannot independently establish their provenance.

These findings do not complete the writer inventory and do not authorize a registry seed or migration.
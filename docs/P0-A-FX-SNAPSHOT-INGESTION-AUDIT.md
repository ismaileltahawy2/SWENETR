# P0-A: FX snapshot ingestion and trust-boundary audit

**Checkpoint:** 2026-11-06  
**Status:** Application-level ingestion/approval path not identified; operational provenance remains an open dependency.

## Scope inspected

- `src/lib/commerce/fulfilled-order-reporting-conversion.ts`
- `src/lib/commerce/currency-conversion-writer.ts`
- `src/lib/commerce/fx-source-registry.ts`
- `src/lib/commerce/fx-trusted-conversion-evidence.ts`
- `src/lib/commerce/fx-conversion-evidence.ts`
- `src/lib/commerce/gold-reference-conversion.ts`
- `src/lib/commerce/tahawy-fx-conversion.ts`
- `src/lib/api/commerce.functions.ts` and `src/lib/api/example.functions.ts`
- `src/lib/bindings.server.ts`
- precision diagnostic scripts under `scripts/`
- migrations `0018`, `0019`, `0021`, and `0074`

## Findings

1. The fulfilled-order reporting service reads an existing `exchange_rate_snapshots` row by ID. The currency conversion writer also reads that table to validate a referenced snapshot. The writer inserts into `currency_conversions`, not into the rate-snapshot table.
2. The inspected application API contains no direct reference to `exchange_rate_snapshots` or `gold_reference_price_snapshots`, and no snapshot-creation handler was identified in the inspected API modules.
3. Migrations `0018` and `0019` define immutable exchange-rate and gold-reference snapshot tables. They retain a source label/reference and effective/captured timestamps. These fields do not authenticate a provider response, establish owner approval, or identify a precision-registry release.
4. Migration `0021` validates timestamp shape/order and same-currency identity rates. Migration `0074` checks that a TAHAWY aggregation FX reference matches source currency, source label, and effective timestamp. Neither migration proves provider authenticity or source approval.
5. `fx-source-registry.ts` and `fx-trusted-conversion-evidence.ts` implement pure allowlist/evidence predicates. In the inspected production API and service modules, no production caller or trusted server-configured allowlist wiring was identified. Their existence and unit tests do not establish an operational provider trust boundary.
6. The local Bun/Wrangler precision probe is diagnostic only. It does not ingest, approve, or authenticate financial FX snapshots and does not establish deployed Cloudflare runtime facts.

## Consequence and next dependency

The actual process that creates or imports exchange-rate and gold-reference rows remains unidentified. Before enabling non-EGP reporting again or designing a registry migration, identify the real operational writer (including any external job, manual admin workflow, or database import), its authentication and authorization controls, raw provider evidence/digest, approved-source registry, precision metadata source/release, and owner review/audit trail.

Do not infer trust from `rate_source` text or `source_reference` presence. Do not create seed snapshots, retrofit historical provenance, or add a guessed registry. Keep the temporary non-EGP reporting target restriction in force. EGP-target reporting remains enabled under the approved guard. Settlement, payout, wallet issuance, and TAHAWY/SWENETR activation remain independently disabled.

This is a bounded inspection of the named code, API, scripts, and migrations; it is not a claim that every external operational process or all repository paths have been inspected.


## Current scope correction — 2026-11-07

This audit was originally framed around operational provenance for financial FX conversions. The owner has since limited FX to future indicative customer-facing product-price display, and the legacy financial conversion writer is retired.

- The absence of a production snapshot ingestion path remains a valid finding: no trusted display quote provider, fetcher, approval workflow or display quote store was identified.
- Existing `exchange_rate_snapshots` and `gold_reference_price_snapshots` are legacy financial evidence structures. They are not approved storage for new product-display quotes and must not be reused as a shortcut.
- The requirements in this document concerning financial conversion/settlement trust remain historical control requirements for legacy records and any separately authorized financial use; they do not authorize new reporting/comparison FX.
- New product-display quotes require a separate provider-specific source approval, legal reuse clearance, authenticated server-side retrieval, provenance, freshness and fail-closed display read model. They must not write to `currency_conversions`, orders, commissions, reserves, wallets, TAHAWY, financial reports, settlement or payout.
- No ingestion, schema, provider integration or production display has been enabled by this clarification.


### Explicit supersession of the old reporting restriction

The earlier sentence instructing the project to keep only non-EGP-target reporting blocked while EGP-target reporting remained enabled is superseded. Under the current owner policy, **all new reporting and comparison FX writes are retired**, regardless of currency, at both application and SQL layers (migration 0158). Historical conversion rows remain immutable/read-only. Migration 0159 blocks FX evidence on new TAHAWY claims, and migration 0160 enforces EGP/two-digit precision on new TAHAWY claims. None of these changes creates a display quote ingestion path or approves a provider.

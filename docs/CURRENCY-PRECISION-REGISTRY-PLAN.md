# Currency Precision Registry — Draft Implementation Plan

**Status:** Proposal for review only — not accepted as a CORE requirement and not implemented.  
**Branch:** `fix/commission-reserve-terminal-states`  
**Updated:** 2026-10-27

## 1. Purpose

Replace implicit runtime-only currency precision assumptions with explicit, versioned evidence for financial records, while preserving current commerce behavior and every existing ledger, idempotency, immutability, conservation, and fail-closed settlement guard.

This plan addresses the gap documented by migration `0050_commerce_currency_code_shape.sql`: code-shape validation is not proof that a currency is supported or that its minor-unit precision is correct.

## 2. Constraints that must not change

- Merchant-listed price remains the customer's payable price; commission is computed separately from the immutable gross sale basis.
- Product creation remains EGP-only unless an explicit policy approves additional transaction currencies.
- Reporting FX remains reporting/comparison only. It must not create wallet credits, payouts, live-currency settlement, or payment obligations.
- SWENETR issuance/conversion/redemption and TAHAWY cash settlement remain disabled pending the required legal, accounting, reconciliation, security, and owner-activation gates.
- TAHAWY values remain distinct from live-currency minor-unit amounts and must not be reinterpreted or combined across currency contexts.
- Existing financial facts remain immutable; corrections use reviewed compensating records.
- No production publish or public access is part of this work.

## 3. Source options

1. **Initial supported-currency allowlist (lowest-cost/safest scope):** only explicitly reviewed currencies are enabled for a given use. Current product creation is EGP-only. Unsupported currencies fail closed.
2. **Unicode CLDR:** pinned releases and its Unicode-3.0 data license are attractive for display metadata. However, CLDR says formatting fraction digits may deviate from ISO minor units; do not use its values as an unqualified accounting authority.
3. **ISO 4217 List One from SIX:** closest direct source for ISO minor-unit information and currency status, but commercial redistribution of a bundled source file requires clarification of applicable terms/permission.

**No source has been approved.** Until the owner-approved scope and source/licensing path are resolved, do not vendor data or create a production registry seed.

## 4. Proposed data model — subject to full impact review

- An immutable registry-release record: internal release ID, source name, source version/date, retrieval timestamp, content hash, parser/version, and review/approval metadata.
- Immutable per-release currency rows: uppercase code, minor digits when applicable, classification (transaction currency vs fund/precious metal/other), supported-for-commerce flag, and any effective-date/status fields supported by the selected source.
- Financial root records that create or reinterpret a minor-unit amount should retain the exact registry release/precision provenance used. Candidate roots include product price, order commercial snapshot, FX/gold rate snapshots, currency conversion, and TAHAWY aggregation source context.
- Derived commission/referral/Association/Surplus ledgers should inherit or validate the originating order/allocation currency context rather than independently guessing digits.
- Do not duplicate a registry version into every table if a stable immutable parent/source record already provides a provable relationship. Establish lineage before choosing exact columns and foreign keys.

This is not a final schema. Table coverage, nullable legacy fields, SQLite trigger semantics, and compatibility with every current writer must be established before implementation.

## 5. Legacy records

- Never infer historical precision provenance from the currency code alone or assign today's registry release as if it were the historical source.
- Preserve existing amounts and facts. Represent legacy records without verifiable provenance explicitly as `legacy_unknown` (or an equivalent reviewed state) and keep them readable/auditable.
- New records must fail closed when their currency is unsupported or when the registry release and currency/digits do not match.
- Any remediation of legacy provenance must be evidence-backed, append-only/auditable, and must not rewrite historical financial facts.

## 6. Rollout gates

1. Complete the source/import/write/read/consumer inventory, including every currency-bearing table, server function, route, test fixture, and migration.
2. Approve source scope, licensing, effective-date semantics, rounding semantics, and current-vs-historical currency policy.
3. Define registry lookup API and immutable release contract; keep it pure and testable.
4. Add unit tests for EGP (2 digits), JPY-like zero-digit, KWD-like three-digit, four-digit precision if supported, funds/precious-metal codes, unsupported codes, missing version, and code/digits mismatch.
5. Add migration tests on a clean database and a populated pre-registry database. Assert old order totals, commission basis, ledger amounts, idempotency keys, and statuses remain unchanged; legacy rows receive explicit unknown provenance rather than fabricated versions.
6. Add tests for immutable registry releases, replay/idempotency, concurrency, source-owner linkage, reversals/compensation, and fail-closed reporting/settlement.
7. Run `bun run test`, `bun run check:adapted`, lint/build checks used by the repository, then verify CircleCI on the exact final commit.
8. Only after the above gates pass, propose the additive schema/runtime change for review. Do not deploy, merge, or enable new currency/settlement behavior without explicit authorization.

## 7. Current evidence

- Live product creation uses `majorToMinorUnits(price, 2)` and stores `EGP`.
- Reporting FX resolves precision through runtime `Intl`, computes integer target minor units, and persists a reporting-purpose conversion. The writer also resolves digits at persistence time.
- Currency conversion snapshots store source/target currency codes, digit counts, rounding rule and arithmetic-rule version, but no immutable precision-registry release.
- TAHAWY aggregation claims store source currency/digits and exact source amount linkage, but no precision-registry release.
- No direct production caller was found in the inspected commerce modules for `convertCurrencyViaGoldReference`, `convertTahawy`, or `convertTahawyExact`; their focused tests prove arithmetic contracts, not operational reachability.
- Existing migration guards for currency matching, financial immutability, exact integer bounds, ledger conservation, idempotency, and disabled settlement must be preserved.

## 8. Decision still required

The implementation must not silently choose between ISO accounting minor units and CLDR formatting digits, and must not bundle the SIX dataset before its reuse terms are resolved. If the business wants broad currency coverage before licensing is resolved, the safe alternative is a small explicitly supported registry with reviewed per-currency evidence and fail-closed behavior for all others.

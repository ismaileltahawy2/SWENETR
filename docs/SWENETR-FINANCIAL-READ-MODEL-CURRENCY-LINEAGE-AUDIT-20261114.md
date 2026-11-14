# Financial Read-Model and Budget Surplus Currency-Lineage Audit

Date: 2026-11-14
Branch: `docs/core-architecture-boundary-map-20261114`
Classification: static source/migration audit; documentation only.

## 1. Merchant dashboard aggregation defect boundary

`src/lib/commerce/merchant-dashboard-queries.ts` exposes `salesByCurrency` grouped by exactly `(currency, currency_minor_digits)`, summing fulfilled `orders.total_minor`. The query has no currency-definition release identity. The product and order read models also expose code and precision only.

This is not evidence of a current collision in persisted data: the release identity is not yet persisted by the current schema. It is a forward-compatibility defect if multiple approved releases for the same code and exponent are introduced. The query would merge distinct historical accounting contexts into one sales figure. The future read contract must group by the full tuple `(currency, currency_minor_digits, currency_definition_release_id)`, return explicit `verified` / `legacy_unknown` context, and keep legacy-unknown totals separate from verified totals.

The dashboard's order list uses `orders.*`; adding a release field to the schema may expose it automatically, but this does not satisfy the aggregate grouping contract or establish validation. Product and order display must not infer a release from the currently active registry.

## 2. Money primitive is not a production read path

`src/lib/commerce/money-amount.ts` defines strict verified, legacy-unknown and invalid contexts and a collision-safe grouping key that includes the release ID. Its module comment explicitly states it is not imported by production paths. Therefore its correct helper contract does not prove that dashboards, owner views, exports or financial summaries use it.

The architecture must distinguish:
- pure amount/context validation;
- source-specific query and authorization;
- aggregation/grouping;
- presentation/formatting.

A helper cannot supply missing database provenance or authorize access.

## 3. Budget Surplus ownership and lineage

`budget_surplus_entries` is created by migration 0063 with an allocation FK, bucket, positive minor-unit amount, currency and reason. Its insert guard checks only that the currency equals the referenced commission allocation currency. It is immutable and no-delete; correction is expected through reviewed compensating entries.

Migration 0104 expands referral-pool conservation to include Referral Tree rewards, Transaction Referral rewards, reserves and prior surplus. Migration 0121 rebuilds the table to allow a second referral remainder reason and restores its guards. These are allocation-level conservation controls, not a complete currency-definition provenance contract.

The future lineage should resolve the surplus entry through its immutable allocation/order ancestry or persist an explicit release ID with an enforced equality guard. Any chosen design must cover both referral and Association buckets, preserve per-allocation conservation, and include release identity in readback and compensation evidence. Do not add a mutable current-registry join.

`src/lib/commerce/budget-surplus-access.ts` is a fail-closed owner-only authorization predicate. Authorization remains independent from currency lineage and aggregation correctness. A visible owner-only view must satisfy both.

## 4. Read-model inventory and required contracts

| Consumer | Current checked-in evidence | Required future contract |
|---|---|---|
| Merchant dashboard sales-by-currency | Groups fulfilled orders by currency + digits | Full tuple grouping; legacy-unknown isolated |
| Merchant dashboard order/product rows | Selects persisted code + precision | Expose explicit provenance state; no current-release inference |
| Owner Budget Surplus access | Owner-only helper; ledger schema allocation-linked | Preserve owner auth; group by full allocation currency tuple |
| TAHAWY aggregation | Currency-context helper accepts release ID; production claim schema currently lacks it | Query exact source lineage; fail closed for missing release |
| Generic money primitive | Strict tuple helper exists but is not imported in production | Integrate only after persisted evidence and caller contracts exist |
| Retroactive commission report | Requires immutable verified release provenance to classify eligible rows | Keep legacy unknown unverifiable; never synthesize release identity |

## 5. Implementation order and invariants

1. Establish approved immutable release registry and product/order root provenance.
2. Propagate or prove enforced ancestry through allocation, all reward/reserve/surplus destinations and TAHAWY claim/reversal.
3. Update merchant and owner query contracts to group by the full tuple.
4. Add owner financial read-model authorization and context validation as separate gates.
5. Add tests with same code and precision but different release IDs, plus legacy rows missing release.
6. Verify exact source-family compensation and readback use the same tuple.

No read query should aggregate verified rows with legacy-unknown rows. No read query should combine two release IDs merely because currency code and exponent match. No current registry lookup may rewrite historical evidence.

## 6. Verification boundary

Inspected source: `merchant-dashboard-queries.ts`, `money-amount.ts`, `budget-surplus-access.ts`, `tahawy-aggregation.ts`, `retroactive-commission-readonly.ts`.
Inspected migrations: 0063, 0104 and 0121.
This was static inspection of checked-in files. No tests were run. No runtime, schema, migration, ledger or production state was changed. Production D1 applied-migration state remains unknown.

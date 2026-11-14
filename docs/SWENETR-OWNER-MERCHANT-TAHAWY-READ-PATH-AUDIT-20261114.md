# Owner, Merchant and TAHAWY Financial Read-Path Contract Audit

Date: 2026-11-14
Classification: static source audit; documentation only.

## 1. Server entry points and authorization

The merchant dashboard server function opens a `first-primary` D1 session, resolves the current session, requires role `merchant`, and only then calls `getMerchantDashboardReadModel(db, user.id)`. The read-model module constrains each merchant query by that authenticated merchant ID. The dashboard is therefore account-scoped at the current entry point; do not move authorization into client UI.

The owner Budget Surplus endpoint also uses a `first-primary` session and resolves the current actor. It checks `SWENETR_OWNER_USER_ID` through the fail-closed `canReadBudgetSurplus` helper before issuing any ledger queries. An unset owner binding or mismatched actor denies access. Keep this authorization gate independent from currency-context verification.

## 2. Owner Budget Surplus read model — concrete gap

The owner endpoint returns:
- up to 500 minor-unit `budget_surplus_entries`, joined to allocation and order;
- aggregate totals grouped by `(e.currency, e.bucket_key, o.currency_minor_digits)`;
- up to 500 exact-string `budget_surplus_tahawy_entries`;
- TAHAWY counts grouped by `(currency, component_key)`;
- project-share exception policy state and its latest 20 audit events.

The minor-unit totals currently omit currency-definition release identity. The detail rows also return currency and order precision only. The TAHAWY rows/counts are grouped by currency/component but do not include a source release identity in this endpoint's projection. This is a real read-contract limitation: the owner view can display individual persisted entries, but cannot prove that a cross-period or grouped total represents one immutable currency-definition release.

The endpoint currently returns separate `entries` and `totals` arrays and separate `tahawyEntries` and `tahawyCounts`; do not collapse TAHAWY strings into SQLite numeric SUM. Its source comment explicitly preserves exact decimal text because values may exceed SQLite integer range.

## 3. Account TAHAWY read path

`getMyTahawyAggregationLedgerStatus` resolves the authenticated actor on a first-primary session and queries only that actor's book entries. If any rows exist, it deliberately returns a fail-closed response because migration 0072 did not persist a trusted currency-definition release ID. It does not fabricate a release ID or show a misleading aggregate. An empty book may return an empty result safely.

The pure summarizer requires `(source_currency, source_minor_digits, source_currency_definition_release_id)`, but the current claim table/read query only carries code and precision. The separate claim readback helper also verifies exact row identity and amounts without a release ID. Therefore a future schema rollout must update the persisted claim, reversal, read query, exact readback and owner projection together; updating only the pure summarizer is insufficient.

## 4. TAHAWY and owner-ledger semantic boundaries

- TAHAWY arithmetic is exact integer/string arithmetic; never coerce it to SQLite REAL or JavaScript Number.
- A claim is a source-linked ledger choice, not issuance, cash transfer, payout or settlement.
- Referral Tree TAHAWY uses merchant-only ancestry and independent pool conservation; Association TAHAWY requires its paired minor-unit reward state and matching precision.
- Budget Surplus is owner-only. Public statistics are aggregate-only and must not expose owner ledger rows.
- Owner policy settings and audit events are policy metadata, not monetary balances.

## 5. Required read-model contract

Every monetary row exposed to any dashboard/report must carry one of:
1. `verified`: code, precision, immutable release ID and a verifiable source link;
2. `legacy_unknown`: preserve the row, but isolate it from verified aggregates;
3. `invalid/mismatch`: exclude from totals and surface an audit state.

Aggregation key for live-currency amounts is the full immutable tuple `(currency_code, currency_minor_digits, currency_definition_release_id)`, plus ledger/bucket dimension where applicable. TAHAWY display must preserve its source currency context and exact integer-string values; do not add TAHAWY across distinct source contexts without a separately approved valuation/aggregation rule.

## 6. Sequenced architecture work

1. Define the immutable release registry and source-artifact evidence.
2. Bind product/order snapshots to a release and preserve historical snapshots.
3. Propagate/prove release lineage through allocation, reward, reserve, surplus, TAHAWY claim and reversal rows.
4. Update merchant and owner detail DTOs, totals and exports to expose provenance state.
5. Add primary-readback checks for the full tuple; preserve owner/account authorization as a separate gate.
6. Test same-code/same-precision/different-release isolation, missing-release legacy rows, exact TAHAWY large integers, and owner denial.

No migration or runtime edit is authorized by this audit.

## 7. Verification boundary

Inspected `src/lib/api/commerce.functions.ts`, `src/lib/commerce/merchant-dashboard-queries.ts`, `budget-surplus-access.ts`, `tahawy-aggregation.ts` and `tahawy-aggregation-claim-readback.ts`.
Static source inspection only. No tests run; no runtime/schema/migration/ledger changes; production D1 applied state unknown.

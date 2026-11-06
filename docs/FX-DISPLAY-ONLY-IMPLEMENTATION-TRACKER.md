# FX Display-Only Implementation Tracker

**Date:** 2026-11-06  
**Owner policy:** See [FX-DISPLAY-ONLY-OWNER-DECISION.md](./FX-DISPLAY-ONLY-OWNER-DECISION.md).  
**Status:** Policy recorded; implementation not started.

## Initial caller audit

- The inspected application API defines one merchant-only server action, `createOrderReportingConversion`, in `src/lib/api/commerce.functions.ts`.
- That action derives the amount and currency from an owned fulfilled order, then calls `resolveFulfilledOrderReportingConversion`.
- The service reads an immutable exchange-rate snapshot, calculates a target amount using runtime currency precision, and persists a `purpose='reporting'` row through the currency-conversion writer.
- The service is explicitly reporting-only and does not settle, collect or pay funds.
- No references to `createOrderReportingConversion` or reporting-conversion state were found in the inspected `src/routes/index.tsx`, `src/routes/dashboard.tsx`, or `src/routes/developer.tsx`. This is a bounded inspection, not proof that no other consumer exists elsewhere in the repository or in an external integration.
- The writer also supports `comparison`; that purpose must not be conflated with the merchant fulfilled-order reporting action.

## Consequence of the owner decision

The fulfilled-order reporting conversion is outside the newly approved FX scope. Before removing or disabling it, complete a repository-wide caller and contract audit, including tests, generated route/server references, and any external integrations. Preserve existing immutable conversion rows and read-only historical access. Do not delete historical records or repurpose reporting rows as customer-facing display-rate data.

## Next implementation sequence

1. Complete repository-wide reference search for the reporting action and reporting-purpose conversion writer, including any non-UI consumer.
2. Identify whether the reporting action has an active consumer. If no consumer exists, document it as unused legacy capability before considering removal.
3. Add an explicit regression test proving that any retired reporting action cannot create new financial conversion rows while historical rows remain readable.
4. Design a separate display-only quote model/read path. It must not write to `currency_conversions`, change product/order/commission snapshots, or call settlement/commission writers.
5. Specify account display-currency preference, allowed currency coverage, source licensing, observation timestamp, maximum age, failure fallback, and presentation rounding.
6. Benchmark candidate sources for the actual customer display pairs. Frankfurter remains an evaluation candidate only; no provider is production-approved.

## Verification boundary

No runtime code, schema, financial data, historical conversion, order, commission, reserve, settlement, payout, provider credential, rate ingestion, or deployment was changed during this audit. CI evidence for the policy-document commit is recorded separately; it does not verify any unimplemented display feature.

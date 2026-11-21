# Currency Conversion Write Boundary

**Status:** A reusable persistence writer exists in `src/lib/commerce/currency-conversion-writer.ts`, and `createOrderReportingConversion` in `src/lib/api/commerce.functions.ts` now provides an authenticated merchant-owned, fulfilled-order reporting path. Real local D1/Worker handler integration remains open.

## Current verified boundary

- `src/lib/commerce/currency-conversion-idempotency.ts` validates an immutable rate snapshot, exact integer arithmetic, and exact retry payload equivalence.
- `migrations/0018_currency_conversion_snapshots.sql` through `migrations/0027_gold_timestamp_precision.sql` enforce schema-level snapshot pairing, immutable records, unique logical identities, version constraints, and gold-reference timestamp rules.
- `tests/currency-conversion-idempotency.test.ts` exercises the pure application guard.
- `tests/currency-conversion-idempotency-sqlite.test.ts` exercises the migrated SQLite schema in memory.
- `src/lib/commerce/currency-conversion-writer.ts` loads a trusted snapshot, validates integer arithmetic and storage bounds, checks caller-supplied minor-unit precision against runtime currency metadata, inserts an immutable record, and reconciles uniqueness conflicts by re-reading the winning row and allowing only an exact payload match. It intentionally excludes `settlement` purpose.
- `createOrderReportingConversion` authenticates the session, requires the merchant role, loads the order by both `orderId` and the authenticated `merchant_id`, requires `fulfilled` status, derives the source amount/currency from the database, loads the selected snapshot from storage, computes the target amount using `bigint` arithmetic and half-up rounding, then calls the reporting-only writer. The client cannot supply the amount, currencies, rate, or settlement purpose.
- `src/lib/commerce/currency-conversion-arithmetic.ts` provides integer-only target-minor-unit arithmetic with half-up rounding and signed 64-bit output bounds. Its tests cover different source/target precision, exact ties, invalid rate metadata, and overflow. `createOrderReportingConversion` now calls this shared helper after deriving the source amount and currency from the authenticated merchant's fulfilled order and validating the trusted rate snapshot. This removes the duplicate inline arithmetic path; real isolated D1/Worker handler integration tests remain open.
- `src/lib/commerce/currency-minor-units.ts` resolves precision from the runtime `Intl` currency registry and refuses to guess when the registry is unavailable or the code is unsupported. This is runtime-provided metadata, not a separately pinned ISO data package; runtime/ICU version consistency still needs explicit validation for deployment environments.
- `tests/currency-minor-units.test.ts` checks common zero-, two-, and three-decimal currencies and fail-closed invalid-code behavior. Writer tests also reject precision mismatches before inserting.

## Required writer contract

1. The writer accepts `reporting` or `comparison` only. A future authenticated caller must validate and authorize the business reference before invoking it. Do not expose `settlement` through this writer; settlement requires a separate approved workflow.
2. Load the referenced rate snapshot from the trusted database. Never accept the rate or snapshot currency pair as caller-authoritative values.
3. Build the full conversion payload from the frozen source amount, snapshot, currency precision, rounding rule, and version. Until a versioned ISO currency-definition release is active, permit only the initially reviewed USD↔EGP reporting pair; runtime `Intl` precision may be consulted only within that pair, whose ISO exponents are both 2. Reject all other pairs before persistence. After registry activation, resolve both sides from the exact purpose-scoped release, never from runtime `Intl`. Validate all monetary values against the storage integer range before binding them to D1; do not coerce arbitrary `bigint` values to JavaScript `number`.
4. Call `validateCurrencyConversionWrite` before attempting persistence. Invalid arithmetic, identity, version, or payload must fail closed.
5. Insert one immutable conversion row under the database uniqueness constraints. Treat uniqueness conflict as a signal to read the existing row by the full logical identity and compare every immutable payload field. Reuse only an exact match; return a conflict/review result for any mismatch. Do not update the original row, overwrite amounts, or silently switch snapshots.
6. Because the read-then-insert sequence alone is racy, the unique database constraint is the authority. On an insert conflict, re-read the winning row and apply the same exact-match rule. If the outcome cannot be confirmed, return an indeterminate/failure result rather than claim success.
7. Keep conversion recording separate from money movement. A `purpose='settlement'` record is not permission to release a reserve or pay a participant.
8. Keep audit evidence for creation/reuse/conflict and never log sensitive customer data or credentials.

## Required tests before calling this integrated

- Real handler tests against an isolated local D1/Worker runtime, not only pure functions or in-memory SQLite.
- First write succeeds; identical retry returns/references the same persisted row without a second row.
- Same logical identity with changed amount, currencies, precision, rounding rule, version, or snapshot is rejected and leaves the original row unchanged.
- Two concurrent identical requests create exactly one row and both resolve consistently.
- Two concurrent conflicting requests create at most one row; the loser returns conflict and cannot mutate the winner. A SQLite-backed regression test now exercises this race.
- Injected insert/read failures produce no false success; retries can safely reconcile an ambiguous write.
- Invalid/out-of-range integer amounts and malformed identities fail before persistence.
- No test path may access a remote/preview/production database.

## Acceptance boundary

The reusable persistence writer and SQLite-backed tests exist, and the authenticated server action now enforces merchant ownership and fulfilled-order scope in code. Application integration remains **open** until isolated D1/Worker handler tests cover authorization, arithmetic, retries, and failure behavior. CircleCI success confirms only the checks configured in that run; it does not prove real D1/Worker integration.


## Owner decision: TAHAWY aggregation book and conversion scope — 2026-10-26

- The existing conversion writer is reporting/comparison-only and explicitly excludes `settlement`; it is not proof that TAHAWY-to-local-currency payout or settlement is implemented.
- A future direct TAHAWY-to-live-local-currency path requires a separate authenticated and legally approved settlement workflow, explicit account-holder choice, trusted quote/rate snapshot, currency minor-unit metadata, atomic ledger entries, idempotency, failure/reversal handling, and reconciliation. It must never route through SWENETR.
- For TAHAWY selected for the deferred future SWENETR path, create a separate aggregation financial book recording exact TAHAWY units and the original source amount/currency. Do not use `budget_surplus_entries` or `budget_surplus_tahawy_entries` as that book; those tables serve their existing surplus/unearned-disposition purposes.
- Keep original-currency amount, TAHAWY units, planned future SWENETR units, and any actual direct TAHAWY settlement as distinct typed records. Do not infer a historical FX amount or treat the 100,000,000-TAHAWY planned denomination as an FX rate.
- Buying and selling SWENETR is prohibited. A conditional future threshold route to a live-currency wallet is allowed only under the latest owner decision below and remains disabled pending all approval gates. SWENETR cannot be converted back to TAHAWY after issuance. SWENETR mining/issuance and real-money settlement remain disabled pending legal/accounting/security review and explicit owner approval.
- Implementation status: documentation decision only; current reporting conversion code must not be described as live TAHAWY settlement.


## Owner decision: SWENETR accumulation threshold and no-buy/no-sell rule — 2026-10-26

- The owner explicitly permits a future option, once all legal, accounting, security, settlement and owner-approval gates pass, to route an account holder's accumulated balance at the threshold of **100 planned SWENETR units** (the current planning denomination is 100,000,000 TAHAWY per unit, so the threshold corresponds to 10,000,000,000 TAHAWY) to their live-currency wallet through a separately approved settlement workflow. This is a future conditional option, not an enabled feature or a promise of value, exchange rate, liquidity, or payout.
- The account holder must be offered a choice at the threshold: retain/continue the future SWENETR-path accumulation, or request the approved live-currency-wallet route. Do not automatically select or execute either route.
- **Buying and selling SWENETR are prohibited.** No order book, market trading, third-party purchase/sale, or purchase of SWENETR with live currency is permitted. The permitted future threshold route is not a general buy/sell market.
- Until legal/regulatory, accounting/tax, security, trusted-rate, authorization, atomic-ledger, idempotency, reversal and reconciliation gates plus explicit owner approval pass, keep SWENETR issuance/mining and all real-money settlement disabled. Do not imply that SWENETR is currently issued or has a market value.
- Keep completed live-currency amounts in the ordinary live-currency wallet and fractional/sub-minor-unit TAHAWY accumulation in its dedicated SWENETR-path aggregation book; never merge the books or route aggregation entries through Budget Surplus. A source entitlement must not be consumed twice.


## 2026-11-10 — selected snapshot provenance is not authenticated

The authenticated reporting handler accepts a client-selected `rateSnapshotId`, loads that immutable row, and verifies only that the row's source currency equals the authenticated merchant's fulfilled order currency. It derives the amount and currency from the owned order, but it does not join the selected snapshot to authenticated provider evidence or a versioned currency-definition release. Therefore, its current guarantees are ownership, fulfilled-order scope, pair compatibility, arithmetic, and immutable reporting persistence—not quote authenticity or provenance.

No production application writer for `exchange_rate_snapshots` or `gold_reference_price_snapshots` was found in the reviewed source tree. The CBE ingestion workflow is design-only. Keep snapshot rows provenance-unverified unless an independently authorized operational process establishes their origin. Do not extend this reporting action to settlement or treat a selected snapshot ID/free-text source label as a trusted rate. A future integration needs an atomic snapshot-plus-authenticated-evidence write and a handler-side evidence/release join before trusted valuation.


## 2026-11-21 — initial FX pair guard after ISO/CLDR comparison

The ISO 4217 / CLDR 49 crosswalk shows that CLDR display digits differ from ISO minor-unit exponents for 15 ordinary-currency candidates. The conversion writer therefore now rejects any source/target pair outside the initially reviewed USD↔EGP pair before resolving target digits or writing a conversion. This keeps the existing reporting path within the user's selected initial FX scope; it does not make USD or any other code a commerce transaction currency. The current order writer remains EGP-only.

A SQLite-backed writer regression test inserts a valid-shaped EGP→AFN rate snapshot and proves that the reporting writer rejects it without creating a conversion row. USD and EGP both have two ISO minor-unit digits in the pinned List One candidate, so the existing runtime precision helper remains bounded to that initial pair only. It is still not an authoritative general currency registry. Future pair expansion requires a purpose-approved immutable ISO release and exact source/target release IDs.

This guard does not authenticate the FX rate snapshot's provider provenance, create a live CBE ingestion path, add an FX UI consumer, or authorize settlement. Those gates remain separate and open.

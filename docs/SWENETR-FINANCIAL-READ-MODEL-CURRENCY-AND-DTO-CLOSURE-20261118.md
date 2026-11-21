# SWENETR — Financial Read-Model Currency and DTO Closure

**Date:** 2026-11-18  
**Status:** Static source and test-file inspection; no tests executed  
**Branch:** `docs/core-architecture-boundary-map-20261114`

## 1. Scope

Current-branch inspection of:
- `src/lib/api/commerce.functions.ts` — merchant dashboard, owner Budget Surplus, TAHAWY aggregation status.
- `src/lib/commerce/merchant-dashboard-queries.ts`
- `src/lib/commerce/tahawy-aggregation.ts`
- `src/lib/commerce/format-minor-currency.ts`
- `src/routes/dashboard.tsx`, `src/routes/developer.tsx`
- `tests/merchant-dashboard-queries.test.ts`, `tests/format-minor-currency.test.ts`, `tests/tahawy-aggregation-context-integrity.test.ts`
- Existing currency release and financial read-model lineage documents.

## 2. Current-source findings

### 2.1 Merchant dashboard — precision-aware presentation is already in place

- The dashboard's persisted sales totals, product prices and order totals use `formatMinorCurrency` with each record's stored `currency_minor_digits`.
- The local `money(minor, currency = "EGP")` helper in `dashboard.tsx` is used only by the local what-if calculator. Its inputs are major-unit EGP scenario values multiplied by 100 before formatting. It is not the persisted ledger/order formatter.
- Therefore, fixed-two-digit formatting is **not** a current defect for persisted dashboard records. Earlier audit wording suggesting otherwise is superseded by the corrective addendum in `CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md`.
- `merchant-dashboard-queries.ts` groups fulfilled sales by `(currency,currency_minor_digits)`. Product/order DTOs also carry these fields.
- The missing immutable `currency_definition_release_id` remains a genuine provenance and forward-compatibility gap: two releases with the same code and precision would collapse in the current aggregation.

### 2.2 Merchant dashboard — response DTO over-returns customer contact fields

- The query uses `SELECT orders.*` and its DTO includes `customer_name`, `customer_phone`, and `delivery_address`.
- The dashboard UI currently displays customer name, quantity and total only. It does not display phone or delivery address.
- The server endpoint returns the entire query result to the browser, so phone and delivery address are sent to the client despite having no visible use in this route.
- This is a data-minimization issue, not evidence of cross-merchant access: the order query is constrained by `orders.merchant_id=?` and joins the product with `products.owner_id=orders.merchant_id`.
- **Required next action:** search all callers/consumers of the dashboard DTO and confirm whether an explicitly authorized fulfillment workflow requires contact/address. Then split operational fulfillment detail from the general dashboard summary, or remove unused fields from the general DTO. Do not remove fields until all consumers are mapped.

### 2.3 Owner Budget Surplus — owner gate is present, release grouping is incomplete

- `getOwnerBudgetSurplusLedger` uses a first-primary session, resolves the current actor, and requires `canReadBudgetSurplus(actor.id, SWENETR_OWNER_USER_ID)`. Missing owner binding or non-owner identity fails closed.
- The ledger query follows each surplus entry through `commission_allocations` to its source `orders` row to retrieve `currency_minor_digits`.
- The totals query groups by `(currency,bucket_key,currency_minor_digits)`, not the complete immutable tuple including `currency_definition_release_id`.
- The UI formats each total using stored precision through `formatMinorCurrency`; unknown precision remains explicitly unformatted. The persisted-display formatter itself is not the defect.
- The release ID is absent from the current ledger schema/lineage, so the aggregation cannot distinguish different approved definition releases that happen to share code and exponent.
- The TAHAWY surplus detail is returned as exact decimal text; the UI does not coerce it to floating point. Its separate source currency currently has no release ID either.

### 2.4 TAHAWY account read — non-empty legacy books deliberately fail closed

- The account endpoint reads claim/reversal rows with `source_currency` and `source_minor_digits`.
- If any rows exist, it returns an explicit verification error instead of passing incomplete rows into the stricter context summarizer or synthesizing a release ID.
- Empty books may return an empty context list, with issuance, live-currency settlement and market trading all disabled.
- `summarizeTahawyAggregationByCurrencyContext` requires `source_currency_definition_release_id` and groups by the full tuple. That is correct pure-helper behavior; the persisted schema/query do not yet supply the required trusted field.
- This is a deliberate fail-closed state, not a successful populated TAHAWY balance read. The architecture gate is immutable release provenance plus reviewed historical-row treatment, before enabling non-empty summary output.

### 2.5 Test assets exist, execution is not established

- `tests/merchant-dashboard-queries.test.ts` has query-scope assertions and an in-memory SQLite fixture containing two merchants; the test expects merchant-only rows and currency/precision grouping.
- `tests/format-minor-currency.test.ts` checks EGP precision, JPY zero precision, and rejection of null/invalid precision.
- `tests/tahawy-aggregation-context-integrity.test.ts` exercises source ownership, precision equality and compensation constraints against migrations, but its fixtures do not contain a currency-definition release ID.
- The current work session did not run Bun, SQLite test execution, build, typecheck or lint. Test-file presence and source assertions are not passing evidence.

## 3. Corrected architecture priority

| Priority | Gap | Required closure |
|---|---|---|
| P0 | Release provenance across financial roots and descendants | Approve immutable registry design and legal/source evidence; add no runtime release until owner approval; propagate trusted release ID from product → order → allocation → rewards/reserves/surplus/TAHAWY/FX and exact readback. |
| P0 | TAHAWY populated ledger fail-closed state | Decide and document treatment of historical rows with no release ID; preserve fail-closed behavior until provenance can be proven; test same code+digits under distinct releases. |
| P0 | Dashboard unnecessary contact/address payload | Map all consumers; separate dashboard summary from fulfillment-only contact detail and define actor/purpose/lifecycle/retention access. |
| P0 | Owner Budget Surplus aggregation | Group by full immutable currency tuple and preserve unknown legacy contexts separately; retain owner-only authorization independently. |
| P1 | TAHAWY surplus currency lineage | Preserve exact TAHAWY integer text and bind source currency/release to allocation ancestry; never treat TAHAWY amount as live-currency minor units. |
| P1 | Test/runtime proof | Run relevant tests only in a supported toolchain/environment; capture exact commit and result. Do not claim pass before execution. |

## 4. Non-authorization

No source code, test, migration, schema, financial row, currency registry, production data, TAHAWY issuance, payout, settlement, AI dispatch, merge, deployment or public release was changed or authorized.


## Current control-branch reconciliation — 2026-11-21

This addendum supersedes the dated source findings above where current code and regression tests have since closed a gap. The original 2026-11-18 observations remain historical evidence of the earlier state.

### 1. Merchant dashboard DTO contact-field minimization — CLOSED in current source

- `MerchantDashboardOrder` now explicitly contains only order ID, product title, merchant ID, customer name, quantity, total, currency, stored minor digits, status and creation time.
- The query selects those explicit columns; it does not use `orders.*` and does not select `customer_phone` or `delivery_address`.
- The dashboard UI consumes the limited order DTO and displays customer name, quantity and formatted total. The authenticated endpoint still binds the query to the current merchant ID.
- `tests/merchant-dashboard-queries.test.ts` asserts the SQL excludes phone/address fields and its SQLite fixture asserts returned order objects do not contain either property.

The previous P0 finding that the general dashboard DTO sent customer phone/address to the browser is therefore closed for the current merchant dashboard read path. This does not assert that contact data is unavailable in separately authorized fulfillment workflows; those must remain distinct and purpose-limited.

### 2. Owner Budget Surplus exact totals — CLOSED for overflow-safe arithmetic; release grouping remains OPEN

- `getOwnerBudgetSurplusLedger` reads all source entries in pages of 500, converts each amount to decimal text in SQL, and passes the complete set to `aggregateBudgetSurplusMinorTotals`.
- The helper aggregates with BigInt and groups by currency, bucket and stored minor-unit precision. It returns an exact decimal `amount_minor_exact`; the numeric `amount_minor` is returned only when the total is a safe JavaScript integer, otherwise it is NULL.
- TAHAWY amounts remain exact decimal strings and are not summed as live-currency minor units.
- `tests/exact-minor-totals.test.ts` covers separate currency/bucket/precision groups, totals above `Number.MAX_SAFE_INTEGER`, and malformed values. `tests/owner-financial-read-model-contract.test.ts` asserts the endpoint uses the exact aggregation helper and not SQLite `SUM(e.amount_minor)`.

The remaining gap is not numeric overflow: neither the Budget Surplus source lineage nor the totals key currently carries `currency_definition_release_id`. Distinct approved releases with the same currency code and exponent would still be grouped together until the coordinated registry tuple is propagated through orders, allocations, surplus entries and read models.

### 3. Remaining current gates

- TAHAWY non-empty account reads continue to fail closed when persisted source/reversal rows lack a verified currency-definition release ID. Do not synthesize an ID or restore a populated balance summary before source lineage is complete.
- Product/order/allocation/descendant release tuple propagation remains open. Existing 0183/0184 precision snapshots prove a numeric exponent, not an immutable definition release.
- The merchant dashboard sales grouping remains `(currency,currency_minor_digits)`; it is correct for current EGP-only product writes but must become release-aware before multiple definition releases can be activated.
- The owner Budget Surplus owner-only authorization remains a separate guard and was not changed by the exact-total implementation.

### 4. Verification boundary

The exact-total/read-model implementation and tests are recorded in `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` under the 2026-11-21 Owner Budget Surplus reconciliation checkpoint. This addendum is a source/test reconciliation, not a new test run. No local Bun execution, hosted D1 rehearsal, production data change, currency activation, merge or deployment is claimed.

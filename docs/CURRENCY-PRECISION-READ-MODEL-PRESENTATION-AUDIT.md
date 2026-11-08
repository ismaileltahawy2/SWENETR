# Currency Precision — Financial Read-Model and Presentation Audit

Date: 2026-11-08  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Reviewed head: `303a3ebd9ce8bcc102de7984d6e8ccc014c84bfa`  
Status: static source trace; activation blockers only

## Executive finding

The current read-model and UI layer is not safe for currency expansion or multiple definition releases. Three distinct defects are present in executable source:

1. Merchant dashboard returns one `salesMinor` scalar by summing every fulfilled order without grouping by currency.
2. Merchant dashboard formats all minor amounts by dividing by 100 and caps precision at two digits.
3. Owner Budget Surplus presentation derives digits from runtime `Intl`, while its API projections and grouping keys omit immutable currency-definition release identity.

These are latent under the current EGP-only product-creation path, but they become incorrect as soon as more than one currency or multiple source-definition releases are admitted. They also demonstrate why adding a registry column only to source tables would be incomplete.

## Exact source evidence

### Merchant dashboard aggregate

File: `src/lib/api/commerce.functions.ts`, `getMerchantDashboard`.

The current stats query calculates:

`SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END) AS salesMinor`

It joins every order belonging to the merchant and has no `GROUP BY currency`, precision, or definition release. The API returns this scalar as `stats.salesMinor`.

Required future contract:
- Replace the scalar with grouped totals keyed by `(currency, currency_minor_digits, currency_definition_version)`.
- Do not add unlike minor-unit amounts, even when the currency code matches but the definition release differs.
- Use bounded exact integer aggregation and return an explicit per-context result shape.
- Keep any legacy compatibility scalar unavailable or explicitly scoped to one verified context; do not retain a misleading all-currency total.

### Merchant dashboard and product/order display

File: `src/routes/dashboard.tsx`.

The `money` helper currently:
- divides every amount by `100`;
- formats using `Intl.NumberFormat`;
- forces `maximumFractionDigits: 2`.

This ignores both stored historical precision and definition-release provenance. It affects merchant sales, product prices, and order totals shown on this route.

Required future contract:
- Format from the persisted verified exponent and definition release returned by the server.
- For legacy rows with unknown provenance, preserve the raw amount/currency and display the approved unverified warning; do not guess two digits.
- Never use current `Intl` metadata as historical financial authority.
- Product listing edits remain prospective only; old orders keep their own immutable tuple.

### Owner Budget Surplus read model

File: `src/lib/api/commerce.functions.ts`, `getOwnerBudgetSurplusLedger`.

Current minor-unit projection selects amount, currency and bucket only. Its totals query groups by `currency,bucket_key`, summing `amount_minor`. The TAHAWY projection correctly returns exact decimal text without SQLite numeric SUM, but its count grouping is only `currency,component_key`. None of these projections returns precision exponent or definition version.

Required future contract:
- Return the source tuple and provenance state on each minor-unit row and TAHAWY source-context row.
- Group minor-unit totals by `currency,currency_minor_digits,currency_definition_version,bucket_key`.
- Group TAHAWY counts by the same source tuple plus component.
- Keep TAHAWY values as exact decimal text/BigInt; never cast them to SQLite numeric or JavaScript Number.
- Preserve owner-only authorization and existing ledger identity/immutability constraints.

### Owner Budget Surplus UI

File: `src/routes/developer.tsx`.

The `formatMinor` helper calls `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` at display time and divides by `10 ** digits`. Table row identity is `currency + ':' + bucket_key`.

Required future contract:
- The server-provided verified tuple, not runtime `Intl`, controls formatting.
- Row identity must include currency, exponent, definition release, and bucket.
- If the API reports legacy-unverified provenance, show an explicit warning and avoid presenting a precision-dependent interpreted total.
- Keep TAHAWY amounts as text exactly as currently done.

## Activation and rollout constraints

- Current product creation remains EGP-only and uses a literal two-digit conversion. This audit does not authorize widening it.
- No UI-only fix can compensate for missing source-time precision on products, orders, allocations and descendants.
- Read-model changes must land only as part of the coordinated source-tuple migration, after the SIX artifact/legal/evidence and explicit owner activation gates are closed.
- Preserve current order immutability, commission/allocation snapshots, owner-only Budget Surplus access, and all ledger conservation rules.
- Legacy rows without reliable source-time evidence remain visible with an explicit warning and excluded from precision-dependent arithmetic.

## Verification boundary

Static inspection only, against the named branch head. No tests were run in this pass. No application code, migration, query, formatter, product currency support, financial record, claim, conversion, payout, reserve release, deployment, merge, or money movement changed.

The earlier CircleCI success for `303a3ebd9ce8bcc102de7984d6e8ccc014c84bfa` applies only to that exact prior commit; this new documentation commit requires its own exact-head CI check.


### Storefront price display cross-check — 2026-11-08

File: `src/routes/index.tsx`.

The public storefront's `money` helper also divides minor-unit values by 100 and caps `maximumFractionDigits` at 2. It is used for product listing and selected-product price display. This is a separate presentation path from the merchant dashboard, so a future formatter migration must cover both surfaces rather than fixing only the dashboard.

Required contract is identical: server-provided verified exponent and definition release control display; legacy unknown provenance is visibly marked and is not silently rendered using two digits. The current EGP-only product-creation restriction remains unchanged until the registry and coordinated migration are separately approved.

**Additional source check:** the inspected route files `index.tsx`, `dashboard.tsx`, and `developer.tsx` are the confirmed commerce money-formatting surfaces in this pass. This is not yet an exhaustive scan of every generated/export/reporting surface or non-route package.

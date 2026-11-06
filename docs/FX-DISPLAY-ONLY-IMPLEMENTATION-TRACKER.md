# FX Display-Only Implementation Tracker

**Date:** 2026-11-06  
**Owner policy:** See [FX-DISPLAY-ONLY-OWNER-DECISION.md](./FX-DISPLAY-ONLY-OWNER-DECISION.md).  
**Status:** Financial reporting FX endpoint disabled; customer-facing display FX not implemented.

## Initial caller audit

- The application API previously defined one merchant-only server action, `createOrderReportingConversion`, in `src/lib/api/commerce.functions.ts`.
- That action called `resolveFulfilledOrderReportingConversion`, which read an immutable exchange-rate snapshot, calculated a target amount using runtime currency precision, and persisted a `purpose='reporting'` row through the currency-conversion writer.
- No references to `createOrderReportingConversion` or reporting-conversion state were found in the inspected `src/routes/index.tsx`, `src/routes/dashboard.tsx`, or `src/routes/developer.tsx`. This is a bounded inspection, not proof that no other consumer exists elsewhere in the repository or in an external integration.
- The writer also supports `comparison`; that purpose is not conflated with the merchant fulfilled-order reporting action.

## Implemented under the owner decision

- The legacy `createOrderReportingConversion` server action is retained as a compatibility endpoint but now fails closed with a clear Arabic message. It no longer authenticates/loads an order, reads an FX snapshot, calls the reporting conversion service, or writes a conversion.
- Removed the reporting conversion service imports from the application API.
- Replaced the former tests that expected reporting writes with regression assertions that the endpoint rejects without an order lookup or financial conversion write.
- Code commit: `112a3700d953ad8637eab868bf5b2f458d8ae98b`.
- Exact-head CircleCI success for the test-bearing follow-up commit `7a67b64561f20409287b916cb18cb77652e0aa47`: https://app.circleci.com/workflow/e6be3455-3f7f-4704-9261-35115df8ac75/job/90f993d8-f79a-4e29-98f0-3d3e32085575.
- The internal `fulfilled-order-reporting-conversion.ts` helper and generic writer capability remain in the repository as dormant legacy code; the inspected application API no longer invokes them. Historical conversion rows are not deleted or rewritten.

## Remaining work

1. Complete a repository-wide reference search for the legacy action/service and check for external integrations before deleting dormant helper code or changing generic writer/schema support.
2. Design a separate display-only quote model/read path. It must not write to `currency_conversions`, change product/order/commission snapshots, or call settlement/commission writers.
3. Specify account display-currency preference, allowed currency coverage, source licensing, observation timestamp, maximum age, stale/missing fallback and presentation rounding.
4. Benchmark candidate sources for the actual customer display pairs. Frankfurter remains an evaluation candidate only; no provider is production-approved.

## Verification boundary

No schema, financial data, historical conversion, order, commission, reserve, settlement, payout, provider credential, rate ingestion or deployment was changed. No customer-facing FX display feature or product-price conversion has been implemented. No local Bun run is claimed; verification is the exact-head CircleCI result above.


## Multi-currency commerce dependency discovered — 2026-11-06

- The current `createProduct` API hardcodes newly created product currency to EGP and converts the entered price using two decimal digits.
- The current `placeOrder` API rejects a product when its currency is not EGP.
- Therefore, the repository does not yet support end-to-end foreign-currency product listing and ordering in the inspected core API. A display-only FX quote by itself cannot make foreign-currency products sellable.
- Before implementing foreign-currency product display end to end, the multi-currency commerce contract must explicitly settle product price currency, transaction/deal currency, customer checkout amount, immutable order currency snapshot, commission basis and payout currency, and the authoritative precision source. Do not silently reinterpret the existing EGP-only guards or the earlier local-place-of-sale currency policy.
- This is an identified architecture dependency, not an implementation authorization. No product/order currency guards or schemas were changed.


## 2026-11-06 — currency concepts and storefront audit

The owner-approved architecture is now captured in `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md`. It separates product/deal currency, customer display currency, and precision context. It preserves the existing place-of-sale transaction-currency rule while making the customer's selected/home currency a display-only target.

Additional source findings:

- `migrations/0002_commerce_core.sql` stores product `price_minor/currency` and order `unit_price_minor/total_minor/currency`; it does not store a precision-registry release.
- `migrations/0050_commerce_currency_code_shape.sql` validates uppercase three-letter shape only, not ISO assignment or precision authority.
- `src/routes/index.tsx` currently formats EGP using two digits and deliberately renders non-EGP minor units as raw values with an “unknown precision” warning. No customer display-currency preference or FX quote path was found in the inspected storefront.
- The order modal/commission preview currently supports EGP only. The server rejects non-EGP orders before stock reservation.
- Product creation hardcodes EGP and two digits. The order snapshot copies the product currency unchanged, which is a useful same-deal-currency invariant to preserve when expanding the supported registry.

**Architecture dependency:** the product/deal currency remains the legally applicable local currency of the place where the deal is concluded under the pre-existing policy. The customer's home/display currency can differ and must never be silently substituted as the deal currency. If the owner intends foreign-listed currency itself to become the transaction basis, that changes the earlier policy and requires a separate explicit decision.

No product/order currency guard, schema, FX source, rate ingestion, display UI, financial record, or historical snapshot was changed by this audit. The architecture document is design-only; provider licensing and the authoritative currency registry remain open gates.


## Database-level EGP-only commission guard — 2026-11-06

A deeper schema review confirmed that the non-EGP restriction is not only in the API. Migration `0153_buyer_paid_commission_order_snapshot.sql` requires EGP in both the new-order buyer-paid commission snapshot insert guard and the fulfillment guard. Migration `0154_commission_allocation_order_snapshot_guard.sql` separately enforces currency equality between order and allocation.

Any future non-EGP enablement therefore needs a new forward-only migration replacing the EGP-only predicate with approved currency-registry/precision validation, while retaining all current 2.5% buyer-paid commission checks, immutable snapshots and order/allocation currency equality. Do not modify 0153 in place, disable triggers, or bypass the database guard. This migration is not implemented or authorized for activation yet.


## Commission currency propagation review — 2026-11-06

Positive findings: the buyer-paid commission helper and gross-rate calculator operate on integer minor units without FX; fulfillment propagates `order.currency` into the commission allocation and child ledgers; inspected schema guards enforce currency equality across allocation, referral/Association rewards and TAHAWY component accruals. This supports the required “same deal currency end to end” design.

Limitations: currency-generic arithmetic is not equivalent to approved multi-currency support. The API still blocks non-EGP, migration 0153 still requires EGP in both insert and fulfillment guards, and source records lack approved precision-registry release provenance. Do not remove those guards until the registry and forward-only migration are ready and covered by populated-database tests.


### Merchant form and customer preference UI gaps

- The merchant dashboard product form contains a price input but no currency selector; the API hardcodes EGP.
- The storefront language/locale setting is not a currency preference. No customer display-currency preference field or selector was found in the inspected user schema/API.
- Both controls/data contracts are required before full foreign-currency product listing and customer-local indicative display can be delivered.

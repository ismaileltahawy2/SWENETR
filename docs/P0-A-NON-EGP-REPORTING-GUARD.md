# P0-A: Temporary non-EGP reporting target restriction

**Decision date:** 2026-11-06  
**Status:** Implemented; exact-head CircleCI verification passed.

## Approved scope

The project owner approved temporarily disabling new fulfilled-order reporting conversions when the selected exchange-rate snapshot's target currency is not EGP. The restriction remains until an authoritative, versioned currency-precision source and its provenance/licensing are approved.

## Implementation

- `resolveFulfilledOrderReportingConversion` rejects a non-EGP target after validating the rate snapshot and before checking for an existing retry row.
- `persistCurrencyConversion` independently rejects a non-EGP target for `purpose: reporting` before historical retry lookup.
- The separate `comparison` purpose is unchanged.
- Existing immutable conversion rows are neither rewritten nor deleted. The read-only `findExistingCurrencyConversionForRetry` helper remains available for historical inspection, but a reporting create/retry cannot return a non-EGP-target row as success.
- EGP-target reporting creation and exact retry remain enabled.

## Regression coverage

Added tests in `tests/currency-conversion-writer.test.ts` for:
- rejecting a non-EGP target at the orchestration boundary before historical retry reuse;
- rejecting a non-EGP target at the persistence boundary before historical retry reuse;
- retaining read-only access to a matching historical non-EGP-target row;
- confirming rejected requests do not add database rows.

Existing EGP-target create/retry tests remain in the same suite.

## Verification

Implementation commit: `72395cfcd67e312905e619946db65c96f7047190`  
CircleCI `ci/circleci: verify`: **success**  
Job: https://app.circleci.com/workflow/e7d38ea0-25a8-4675-a0a4-b80238e070d5/job/917c5df2-3bec-4bc8-a1e6-f59d731eaa94

No local Bun run is claimed.

## Explicitly unchanged

No migration, historical-row rewrite/deletion, product/order pricing, commission arithmetic, FX snapshot ingestion, settlement, payout, wallet balance, TAHAWY issuance, or deployment was performed. This is a temporary reporting-integrity restriction, not cancellation of multi-currency support.


## Superseding owner policy and implementation — 2026-11-07

The temporary non-EGP-target restriction described above has been superseded by the owner's later decision that FX is not used for financial or commission reporting at all.

Current controlling behavior:

- All new `reporting` writes are rejected by the application writer before database access, regardless of source or target currency.
- All new `comparison` writes are also rejected by the application writer before database access.
- Migration 0158 blocks direct SQL inserts for both legacy purposes.
- Historical conversion rows remain immutable and read-only.
- The old EGP-target reporting create/retry tests and non-EGP-target restriction are historical test coverage, not permission to create new reporting conversions.
- Customer-facing FX is a separate future feature: indicative product-price display only, using a separately approved source and isolated read model/cache. It cannot use this table or writer.

Accordingly, this document no longer describes a temporary restriction that can be lifted by approving a precision registry. Financial reporting FX is outside the current owner-approved scope. No provider, ingestion, display quote, or foreign-currency commerce activation is approved here.

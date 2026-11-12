# PDSE Monetary Read-Model — Implementation Authorization Packet

**Prepared:** 2026-11-12  
**Branch:** `docs/parallel-development-engine-20261110`  
**Status:** Slice A explicitly owner-authorized on 2026-11-12 and implemented; Slices B–E remain unauthorized (Slice D additionally design-blocked)  
**Approved baseline:** `PDSE-MONETARY-READ-MODEL@1.0.0` (semantic baseline only)

## 1. Why a separate authorization is required

The owner approved the monetary semantic baseline (D4), not runtime implementation. The source audit found unsafe JavaScript-number boundaries, hard-coded two-digit formatters, mixed-currency merchant KPI aggregation and SQLite SUM overflow exposure. These require coordinated source changes. This packet makes the smallest safe implementation sequence explicit without silently expanding the prior approval.

## 2. Recommended staged execution

### Slice A — pure exact-money primitives (recommended first)

**Files**
- Add `src/lib/commerce/money-amount.ts`.
- Add `tests/money-amount.test.ts`.
- Add no DB, API, route, CSS, migration, writer or policy changes.

**Scope**
- Validate canonical base-10 integer strings.
- Validate `verified`, `legacy_unknown` and `invalid` context discriminants.
- Scale integer strings to exact decimal digit strings using persisted precision; no Number/parseFloat.
- Provide a presentation-neutral exact decimal representation. Do not apply locale formatting in this slice.
- Validate complete verified grouping tuple and deterministic group key.
- Keep TAHAWY out of this live-currency helper.

**Acceptance**
- Tests for 0, 1, 2, 3 and 4 digits; very large positive values beyond JS safe integer; signed values only where enabled by explicit domain option; leading-zero/exponent/whitespace rejection; invalid precision; missing release ID; legacy partial context; invalid conflicting context; stable grouping key.
- No existing production path imports the helper yet.
- Existing suite and exact-head CircleCI must pass after code changes.

**Risk:** low, isolated pure code; no runtime behavior changes until a later slice imports it.

### Slice B — read-only product/order/candidate DTO projection

**Files**
- `src/lib/api/commerce.functions.ts` Product/Order read types.
- `listProducts`, `getMerchantDashboard` inventory/orders, `listStockoutReferralCandidates`.
- Focused API/read-model tests.

**Scope**
- Cast source minor-unit columns to TEXT before driver materialization.
- Project persisted precision as a separate source fact.
- Until registry release identity is persisted, classify rows as `legacy_unknown` for the complete tuple, preserving known partial precision/currency; do not synthesize release IDs.
- No order placement or product write changes.

**Acceptance**
- API outputs preserve exact strings above Number.MAX_SAFE_INTEGER.
- NULL precision and missing release identity remain legacy_unknown.
- Existing owner/merchant/public authorization and query filters remain unchanged.
- No order, commission or inventory state changes.

### Slice C — owner Budget Surplus detail read model

**Files**
- `src/lib/api/commerce.functions.ts` `getOwnerBudgetSurplusLedger`.
- `src/routes/developer.tsx`.
- Owner ledger tests and browser checks.

**Scope**
- Detail rows use exact text amounts and immutable parent-chain-derived provenance.
- Unknown/missing parent chain remains legacy_unknown; contradictions are invalid.
- Do not use SQLite SUM; totals remain withheld or explicitly unavailable until exact bounded aggregation is implemented and proven.
- Preserve owner-only access and all no-payout/no-settlement boundaries.

**Acceptance**
- Large values remain exact from SQL to rendered text.
- Historical EGP precision can be known only when migration 0184 and the full immutable parent chain prove it; release identity remains unknown until a registry exists.
- Invalid/missing parent context never formats as a major-unit amount.

### Slice D — merchant fulfilled-sales KPI

**Blocked design dependency**
- Current order status is mutable, so paged reads need a consistent snapshot.
- SQLite SUM can overflow; REAL is forbidden.
- Do not implement until the exact consistent-snapshot strategy is approved. Options to evaluate: a single bounded row projection with deterministic unavailable-on-cap behavior, or an atomic immutable rollup requiring a separately authorized writer/schema change.
- No mixed-currency scalar may remain in the final contract.

### Slice E — coordinated UI/UX integration

**Files**
- `src/routes/index.tsx`
- `src/routes/dashboard.tsx`
- `src/routes/developer.tsx`
- shared locale/style/test paths as identified during implementation

**Scope**
- One shared formatter uses the approved DTO and exact decimal string representation.
- Known values use persisted precision; unknown values show explicit unavailable/legacy precision state and do not fabricate major-unit prices.
- Apply in parallel to catalogue/checkout, merchant inventory/orders/stockout candidates, and owner ledger.
- Merchant scenario calculator remains a separate non-persisted simulation with explicit currency/precision.
- Add RTL/LTR, accessibility and responsive checks.

## 3. Cross-slice non-negotiable safeguards

- No changes to commission rates/distribution, order placement, fulfillment, referral, Association, reserves, Budget Surplus posting, settlement, payout, wallet, FX conversion, TAHAWY or historical financial records.
- No schema/migration/backfill, registry seed, currency release creation/activation or runtime release resolver.
- No new public data exposure; preserve authorization and owner-only ledger restrictions.
- No `Number`, `parseFloat`, SQLite `REAL`, SQLite `total()`, or unsafe `SUM(amount_minor)` for monetary values.
- No claim of hosted D1/browser verification from local SQLite or local Worker tests.
- No merge, deployment or public publication.

## 4. Authorization and execution record

On 2026-11-12, the owner explicitly approved the recommendation to begin **Slice A only**. The authorization covers only the two files listed in §2 and the acceptance criteria in that section. It does not authorize Slices B–E or any additional production-path integration.

Implementation created:
- `src/lib/commerce/money-amount.ts`
- `tests/money-amount.test.ts`

The helper is intentionally unused by production paths. No DB, API, route, CSS, migration, writer, financial-policy or persisted-data changes were made. No local test command was run. Hosted CI verification is tracked separately in `docs/EXECUTION-REGISTER.md`.

Slices B, C and E require separate review/authorization after Slice A verification. Slice D remains blocked until its consistent-snapshot and exact-aggregation design is resolved.


## 5. Slice B source-specific design notes — review only, not authorized

A read-only source reinspection on the current branch identified these exact projection boundaries in `src/lib/api/commerce.functions.ts`:

| Read path | Current query shape | Slice B design requirement |
|---|---|---|
| `listProducts` | Selects `price_minor,currency`; omits `currency_minor_digits`; `Product.price_minor` is typed as `number`. | Project `CAST(price_minor AS TEXT)` before driver materialization and include persisted precision. |
| `getMerchantDashboard` inventory | Selects `p.price_minor,p.currency`; omits `p.currency_minor_digits`. | Same exact amount/context projection as public catalogue; preserve existing merchant filter and 50-row order. |
| `getMerchantDashboard` order history | Uses `orders.*`; `Order.unit_price_minor` and `Order.total_minor` are typed as `number`; precision is nullable. | Replace broad wildcard with explicit columns and `CAST(unit_price_minor AS TEXT)` / `CAST(total_minor AS TEXT)`; retain order's persisted `currency_minor_digits` and existing merchant ownership join/filter. |
| `listStockoutReferralCandidates` | Selects `p.price_minor,p.currency,p.stock`; omits precision; return type uses numeric price. | Cast price to TEXT and project persisted `p.currency_minor_digits`; retain current verified canonical-product, stock, route-chain and merchant-eligibility guards unchanged. |

### Slice B DTO and provenance rules

- Introduce read-only DTO projection(s) that expose amount minor units as canonical decimal strings and carry a `MoneyAmountContext`; do not mutate the shared `Product` / `Order` writer contracts unless exact call-site analysis proves it safe.
- For these current source rows, a complete `verified` context cannot be emitted because no currency-definition release ID is persisted. Return `legacy_unknown` with explicit nullable `currency`, `minorDigits`, and `definitionReleaseId` fields; preserve valid currency and stored precision independently, with reason `legacy_missing_release` when precision is valid or `legacy_missing_precision_and_release` when both are absent.
- Malformed currency/precision or contradictory source evidence must be represented as `invalid`, not downgraded to ordinary legacy history.
- Do not infer precision from current `Intl`, current product metadata for historical orders, or a fabricated release ID.
- No aggregate totals, no owner Budget Surplus read path, no merchant fulfilled-sales KPI, no UI formatter changes, no DB/schema/writer changes in Slice B.
- Preserve all existing authorization, filters, row limits, ordering, and response access boundaries.

### Slice B focused acceptance matrix

1. Public product rows preserve exact minor-unit strings above `Number.MAX_SAFE_INTEGER` and retain their stored currency/precision.
2. Merchant inventory rows match the public projection semantics without changing ownership filtering.
3. Merchant order rows preserve both unit and total amounts as text, retain order-time precision, and never inherit a later product precision.
4. Stockout candidates retain their exact candidate product precision while all existing eligibility/route predicates remain unchanged.
5. Missing release identity yields `legacy_unknown`; NULL precision remains NULL and never defaults to 2.
6. Invalid source context fails closed; no unknown row is silently summed or presented as a verified major-unit amount.
7. Regression tests prove the same access denial, ordering, limits and route eligibility behavior as before.
8. Unit/SQLite/Worker/hosted-D1 evidence must be labeled by the layer actually executed; no local emulator result is represented as hosted-D1 verification.

**Gate:** Slice B remains a design-only candidate. It requires a separate explicit owner authorization after Slice A's CI result and source/test review. This section does not authorize any API code change.

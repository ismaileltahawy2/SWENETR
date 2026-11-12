# Monetary Read-Model Contract Draft — 2026-11-12

**Contract ID:** `PDSE-MONETARY-READ-MODEL` (proposed stable identity; no consumer-registry binding has been adopted)  
**Semantic baseline version:** `1.0.0` (owner-approved baseline; detailed implementation contract remains pending)  
**Status:** Owner-approved architecture/semantic contract baseline (2026-11-12); runtime DTO/API/UI implementation is not authorized or implemented.
**Branch:** `docs/parallel-development-engine-20261110`
**Source head reviewed:** `c798b5798aa318f3ba78728c20e3f1f0c141b1e4`
**Scope:** Read-only DTOs and display semantics for product prices, orders, merchant sales, Budget Surplus and TAHAWY summaries.
**Approval boundary:** Owner approved the shared monetary semantics on 2026-11-12. This freezes the design baseline only; no writer, commission, settlement, payout, migration, historical backfill, production data or currency policy is changed, and no runtime implementation is authorized.

## 1. Newly confirmed source findings

The prior gap audit covered three known surfaces. Further exact-head inspection confirms the public product catalogue is another consumer:

- `src/lib/api/commerce.functions.ts`, `listProducts`: the SQL projection selects `price_minor,currency` but omits the already optional `currency_minor_digits` field in the Product type.
- `src/routes/index.tsx`: its local Product type has no precision/provenance fields; `money()` divides by 100 and fixes two fraction digits.
- `src/routes/dashboard.tsx`: inventory prices use the same two-decimal formatter; order rows also omit the persisted `currency_minor_digits` argument.
- `src/lib/api/commerce.functions.ts`, `getMerchantDashboard`: one `salesMinor` scalar sums fulfilled orders across the merchant's products without grouping by currency or precision.
- `src/lib/api/commerce.functions.ts`, `getOwnerBudgetSurplusLedger`: minor-unit details and totals omit stored precision; totals group only by currency and bucket. TAHAWY counts group only by currency and component, while exact TAHAWY amount values are correctly returned as decimal text.
- `src/routes/developer.tsx`: `formatMinor` resolves scaling digits from the current runtime `Intl` data. Runtime metadata is not a valid substitute for the precision captured when a historical amount was written.

These are independent API-to-view projection gaps. They should be migrated as one shared contract, not patched with per-route assumptions.

## 2. Proposed canonical DTOs

This is a proposal for review, not an adopted API.

### 2.1 Monetary amount

```ts
type MoneyAmountProvenance =
  | {
      state: "verified";
      currency: string;
      minorDigits: number;
      definitionReleaseId: string;
    }
  | {
      state: "legacy_unknown";
      currency: string | null;
      minorDigits: number | null;
      definitionReleaseId: string | null;
      reason:
        | "legacy_missing_precision"
        | "legacy_missing_release"
        | "legacy_missing_precision_and_release";
    }
  | {
      state: "invalid";
      reason: string;
    };

type MoneyAmountDTO = {
  amountMinor: string; // canonical base-10 integer string; never lossy JSON Number
  provenance: MoneyAmountProvenance;
};
```

Rules:
- Preserve the amount as an exact base-10 integer string at API boundaries. Do not serialize an unsafe JS integer as a number.
- `minorDigits` is source-time persisted precision, validated as an integer in the currently supported storage range. It is never inferred from today's `Intl` metadata for historical records.
- `definitionReleaseId` remains nullable until a separately governed immutable currency-definition release registry is approved and actually populated. Null must not be represented as a known release.
- Legacy rows with missing precision are explicitly `unknown`; do not default to 2, 0, current ISO digits, or product metadata.
- The currency code can be retained as a label for unknown rows, but must not imply known scaling.

### 2.2 Grouped totals

```ts
type MoneyTotalDTO = {
  amountMinor: string;
  currency: string | null;
  minorDigits: number | null;
  definitionReleaseId: string | null;
  provenanceState: "known" | "unknown";
  sourceCount: number;
};
```

Rules:
- Aggregate only within an identical complete known context: currency + minorDigits + definitionReleaseId.
- Unknown-context amounts must remain in a separate unknown bucket; never merge them with known amounts.
- Do not aggregate unlike currencies, precision exponents, or release identities into one scalar.
- Preserve deterministic ordering and stable keys based on every grouping dimension.
- Define explicit handling for SQLite signed-64-bit SUM overflow before implementation. An overflow must fail closed; it must not wrap, coerce to REAL, or silently truncate.
- At the JS boundary, parse exact integers with BigInt only where supported by the server/runtime contract; serialize back to decimal strings. UI must not convert these strings to Number for arithmetic.

### 2.3 TAHAWY

TAHAWY values remain decimal integer strings in their own unit domain and must never be treated as minor currency units. A TAHAWY summary may be grouped by currency/component only if the business meaning requires it, but its source currency context and provenance must remain explicit. Do not use SQLite REAL or JS Number to sum TAHAWY strings. Any future exact aggregation must use a reviewed decimal/integer-text routine with overflow and canonical-string tests.

## 3. Shared formatter contract

Proposed shared formatter input is `MoneyAmountDTO`, not a bare amount/currency pair.

- For `known`, scale using the persisted `minorDigits`; use `Intl.NumberFormat` only for locale-specific symbol placement and separators after the exact decimal representation has been constructed safely.
- For `unknown`, render an explicit unavailable/legacy-precision label and the raw exact amount/currency context where useful. Never display a fabricated major-unit amount.
- The formatter must not round, clamp, or silently change precision.
- Large values must remain exact. If browser formatting cannot represent the exact value, use a string-based decimal rendering path and localize only the textual presentation.
- Product listing price, merchant inventory price, historical order total, merchant grouped sales, owner ledger details and exports must use the same contract.

## 4. API projection migration inventory

| Surface | Current source behavior | Required change |
|---|---|---|
| Public product catalogue | `listProducts` omits `currency_minor_digits`; public Product view divides by 100 | Project persisted precision and provenance; use `legacy_unknown` when release identity is absent; shared formatter |
| Merchant inventory | Product API type has optional precision but dashboard product query omits it | Include source precision; explicit `legacy_unknown` state where release identity is absent |
| Merchant order list | Order type includes nullable precision; row formatter ignores it | Project and consume immutable order-time precision; preserve `legacy_unknown` where release identity is absent |
| Merchant fulfilled-sales KPI | One scalar SUM across currencies | Return grouped MoneyTotalDTO records |
| Owner Budget Surplus details | Amount/currency only | Include precision and provenance state |
| Owner Budget Surplus totals | Group by currency and bucket only | Group by full `verified` context plus separate `legacy_unknown` bucket; exclude `invalid` rows |
| Owner TAHAWY detail/count | Exact amount strings retained; counts omit context | Preserve exact string domain and source context |
| Exports/reports | Not yet exhaustively traced | Search all export/report surfaces before claiming inventory complete |

## 5. Required test matrix before route migration

1. EGP (2 digits), JPY (0 digits), and KWD (3 digits) use persisted precision, not current runtime defaults.
2. A legacy row with NULL precision produces an unknown state and is never divided by 100.
3. A product precision update cannot change the rendering of an existing order snapshot.
4. Merchant totals partition EGP and USD; no mixed-currency scalar is emitted.
5. Same currency with different precision or release identity remains in separate groups.
6. Unknown-provenance amounts never join a known group.
7. Exact amount strings survive API serialization and UI rendering above `Number.MAX_SAFE_INTEGER`.
8. SQLite integer overflow is deterministic and read-safe; no REAL fallback.
9. TAHAWY strings remain exact; no `Number()`, `parseFloat()`, or SQLite numeric cast is used for aggregation.
10. Owner-only Budget Surplus authorization and all existing no-payout/no-settlement boundaries remain unchanged.
11. Public catalogue, merchant inventory, order history, owner ledger and export/report surfaces consume the same shared DTO/formatter.
12. Existing migrations and deployed historical rows are exercised through migrated-DB fixtures, not just fresh-schema tests.

## 6. Dependency-ordered implementation plan

- **MRM-0 — complete inventory:** inspect every API and UI consumer, including exports, reports, and tests; record exact paths and DTO boundaries.
- **MRM-1 — contract freeze:** review and approve the DTO, provenance states, exact serialization, grouping keys, overflow semantics, and unknown display.
- **MRM-2 — pure utilities:** implement exact decimal-string validation/scaling/formatting helpers with focused unit tests; no DB writes.
- **MRM-3 — read models:** update API projections and grouped aggregate queries, preserving authorization and read-only behavior.
- **MRM-4 — consumers:** migrate public catalogue, merchant dashboard, owner ledger and all identified exports to the shared formatter.
- **MRM-5 — regression:** migrated-DB, API and UI assertions; verify exact CI head SHA.
- **MRM-6 — release provenance:** only after a separately approved currency-definition release governance design; do not invent or seed release IDs in this workstream.


## 8. Existing test evidence and uncovered read-model gaps

A source-only test review found useful safeguards already present; these must be preserved and extended rather than duplicated:

- `tests/order-placement-idempotency.test.ts` validates the persisted order precision snapshot and rejects NULL, negative, fractional and out-of-range precision during replay assessment; zero digits is accepted.
- `tests/budget-surplus-ledger.test.ts` rejects fractional and unsafe minor-unit entries before persistence.
- `src/lib/commerce/tahawy-aggregation.ts` already uses BigInt for exact TAHAWY arithmetic and has a currency-context summarizer keyed by source currency, source precision and required release ID; `tests/tahawy-currency-context-reversals.test.ts` verifies context isolation.
- `tests/currency-minor-units.test.ts` tests runtime ISO precision discovery for USD/EGP/JPY/KWD. That is appropriate for creating a new source snapshot, but it does not justify resolving historical display precision from current runtime metadata.

Not established by these tests: catalogue/dashboard DTO propagation, historical unknown-provenance display, grouped merchant KPI behavior, owner Budget Surplus grouping by persisted precision/release, exact serialization for unsafe JSON integers, or SQLite aggregate overflow behavior. These remain read-model acceptance gaps, not claims that the existing financial writer protections are absent.


## 10. Extended consumer inventory — exact-head source review

The MRM-0 pass has now inspected all tracked TypeScript/TSX application files whose paths indicate API, route, dashboard, developer, report or export responsibilities. No dedicated report/export route or file was found in that source inventory; this is a bounded repository-path search, not proof that no future or external export surface exists.

Additional concrete consumers and API projection points:

- `getMerchantDashboard` product query selects `p.price_minor,p.currency` but not `p.currency_minor_digits`; the order query uses `orders.*`, which currently includes the persisted order precision field. The product projection must be corrected with the shared contract, not by inferring from currency.
- `getMerchantDashboard` computes `salesMinor` as one SUM of fulfilled `orders.total_minor` over all merchant products, and returns it as a single scalar. The existing `tests/merchant-dashboard-attribution.test.ts` verifies merchant attribution filtering but contains only one currency and therefore does not test currency/precision partitioning.
- `listStockoutReferralCandidates` projects `price_minor,currency,stock` only. `src/routes/dashboard.tsx` renders each candidate price through the same hard-coded 2-digit formatter. This is another merchant-facing product-price path.
- `listProducts` projects public product prices without `currency_minor_digits`; `src/routes/index.tsx` defines a separate Product type and formatter with the same hard-coded 2-digit scaling.
- `getOwnerBudgetSurplusLedger` selects raw amount details as SQLite numeric values and returns them typed as `number`; its grouped SUM is also typed as `number`. Precision is absent from both projections and grouping keys. The owner page consumes both via a runtime-`Intl` formatter.
- TAHAWY owner ledger detail amounts are correctly returned as exact decimal strings. However, the counts omit source precision/release context, and the current Budget Surplus TAHAWY table displays currency but does not display source precision/release context. Do not change the existing exact string arithmetic.
- Several unrelated SQL `SUM(amount_minor)` expressions in `commerce.functions.ts` are used inside fulfillment/commission integrity guards. They are not display read models and are outside this DTO migration; do not refactor those guards as part of MRM without a separate correctness review.

### MRM-0 inventory status

| Consumer | API / query | UI | Remaining evidence task |
|---|---|---|---|
| Public catalogue price | `listProducts` omits precision | `routes/index.tsx` assumes 2 digits | Add API + route assertions |
| Merchant inventory price | `getMerchantDashboard` product projection omits precision | `routes/dashboard.tsx` assumes 2 digits | Add DTO + route assertions |
| Merchant order history | `orders.*` includes persisted order precision | UI ignores it | Assert order snapshot reaches formatter unchanged |
| Merchant fulfilled-sales KPI | Mixed-context scalar SUM | KPI renders scalar | Replace with grouped totals after contract approval |
| Stockout receiver candidate price | Candidate projection omits precision | Dashboard assumes 2 digits | Add candidate DTO + route assertions |
| Owner Budget Surplus details | Precision/release omitted; numeric amount | Runtime-`Intl` formatter | Exact-string projection and unknown-state tests |
| Owner Budget Surplus totals | Group by currency + bucket only | Runtime-`Intl` formatter | Full-context grouping + overflow tests |
| Owner TAHAWY details/counts | Exact amount string retained; count context incomplete | Raw amount shown; currency shown | Add context metadata without converting amount string |
| Export/report files | No dedicated app source file found in bounded TS/TSX path scan | No dedicated export route found | Revisit if/when an export endpoint or connected reporting consumer is introduced |

The contract remains a draft. No route/API source implementation has been changed in this pass.


## 12. Migration-backed provenance refinement

Inspection of migrations `0183` and `0184` refines the earlier source review:

- `0184_product_order_currency_precision_snapshot.sql` adds nullable precision columns to products and orders, backfills EGP/2 only where the documented historical EGP writer contract supports it, and leaves other currencies NULL pending a reviewed currency-definition registry.
- The migration makes product precision immutable after snapshot, prevents currency changes after a known precision snapshot, and requires an order to inherit the exact known precision from its purchased product. Order precision is then immutable and its product/currency snapshot cannot be rewritten.
- `placeOrder` now reads `currency_minor_digits`, rejects missing/invalid precision, and includes it in the product stock/price CAS and order insert. The order therefore has a persisted precision snapshot for the supported creation path.
- `0183_tahawy_source_currency_precision_snapshot.sql` adds nullable source precision to Association and referral reward descendants. Existing rows remain NULL because creation-time runtime metadata was not persisted; the migration explicitly does not invent historical precision.

This means the source-time product/order precision foundation is already implemented for the supported EGP path. The remaining gap is predominantly read-model projection and display: public catalogue, merchant product list, stockout receiver candidates, order UI, merchant KPI and owner Budget Surplus do not consistently expose/consume that stored precision. The missing immutable currency-definition release identity remains a separate governance/provenance gap; do not conflate it with the already-persisted numeric precision.

The existing product/order migration behavior must be preserved. This workstream must not weaken the EGP-only insert guard, backfill non-EGP rows, assign release IDs, or change the order CAS/writer without a separate source-backed review.


## 14. Descendant ledger precision coverage — additional migration finding

The migration review of the ledger table definitions narrows the descendant coverage further:

- `0183` adds `source_minor_digits` to `association_pool_rewards`, `association_reward_tahawy` and `referral_tree_rewards`, with immutable source-time precision.
- The reviewed migration definitions for `budget_surplus_entries`, `budget_surplus_tahawy_entries` and `transaction_referral_rewards` do not add a corresponding source precision column. Their current table facts include amount and currency (TAHAWY amounts remain exact text), but this is not sufficient to reconstruct a historical source-time exponent if the parent linkage cannot be relied upon as a fully immutable source tuple.
- `commission_component_accruals` and `association_reward_tahawy` preserve TAHAWY amount strings and currency; the inspected DDL does not establish a currency-definition release ID for these records.
- Budget Surplus is allocation-linked and its insert guard verifies currency matches the allocation, but the detail read model currently selects only amount/currency. Do not assume allocation linkage alone proves a source-time precision/release tuple without inspecting the allocation schema, immutability guarantees and historical rows.

This is a separate descendant-provenance inventory gap. It is not permission to add columns or backfill. The next design task is to trace each descendant to its immutable parent allocation/order snapshot and decide whether direct tuple capture is required for independent auditability; preserve NULL/unknown wherever that chain cannot be proven.

## 15. Explicit non-authorization

This draft does not approve a currency registry, release identity scheme, currency additions, currency-definition changes, migration, historical backfill, commission rule changes, ledger writes, settlements, payouts, FX conversions, production writes, merge or deployment. Existing legacy behavior remains in place until the contract and implementation are reviewed and tested.


## 16. Immutable parent-chain precision trace — 2026-11-12

A focused migration trace establishes a potentially usable precision lineage for several descendant ledgers. This narrows, but does not eliminate, the earlier concern that every descendant without a direct precision column must remain unknown.

### 16.1 Proven chain controls

1. \`migrations/0008_commission_order_consistency.sql\` requires a new commission allocation to match an accepted order on exact \`order_id\`, \`gross_minor = orders.total_minor\` and \`currency\`.
2. \`migrations/0034_commission_allocation_financial_facts_immutable.sql\` makes allocation \`order_id\`, \`currency\` and financial facts immutable and prevents deletion. \`0035\` adds corresponding identity/created-at protection.
3. \`migrations/0030_allocated_order_attribution_immutable.sql\` and \`0062_order_snapshot_immutable.sql\` protect the allocated order's currency, product, amount and attribution facts.
4. \`migrations/0184_product_order_currency_precision_snapshot.sql\` adds order precision, requires it to match the exact purchased product precision, and prevents later precision/currency/product snapshot rewrites. The only NULL-to-known exception is a one-time fill from that same product snapshot.
5. \`migrations/0063_budget_surplus_unearned_commission.sql\` requires Budget Surplus currency to match its allocation and makes the entry immutable.
6. \`migrations/0064_fixed_commission_components_and_referral_ledgers.sql\` creates referral descendants with allocation/order identity and guards their currency against the allocation; their financial facts are immutable. \`0068\` establishes equivalent allocation/order/currency matching for component accruals and TAHAWY surplus descendants.

### 16.2 Read-model derivation rule

For a descendant row, precision may be classified as known from its parent order only when the read-model join proves the entire chain:

- Descendant \`allocation_id\` resolves to exactly one immutable allocation.
- Allocation \`order_id\` resolves to exactly one immutable order.
- The descendant's own \`order_id\`, when present, equals that allocation order.
- Descendant currency equals allocation currency, and allocation currency equals order currency.
- Order \`currency_minor_digits\` is non-NULL and passes the supported range validation.

If any check fails, the DTO must expose unknown provenance. A missing child precision column is not by itself a reason to discard a proven parent tuple, but the derivation must remain explicit and testable. Do not infer a release ID: none of these migrations establishes an immutable currency-definition release identity.

### 16.3 Descendant coverage implications

| Descendant | Parent evidence | Precision treatment |
|---|---|---|
| \`budget_surplus_entries\` | Allocation ID + currency match; allocation has immutable order ID; order precision is immutable | Derivable from order only after exact join and currency checks |
| \`transaction_referral_rewards\` | Allocation ID + order ID + currency match; immutable financial facts | Derivable from order only after order-ID equality and currency checks |
| \`commission_component_accruals\` | Allocation ID + order ID + currency match; amount matches immutable allocation TAHAWY snapshot | Derivable from order only after order-ID equality and currency checks |
| \`budget_surplus_tahawy_entries\` | Allocation ID + currency match; immutable entry; allocation links immutable order | Derivable from order only after exact join and currency checks |
| \`association_pool_rewards\` / \`referral_tree_rewards\` | Direct source precision field exists from migration 0183; allocation/order lineage also exists | Prefer direct non-NULL source snapshot; if NULL, parent derivation requires the same strict checks and must be distinguished as derived |
| \`association_reward_tahawy\` | Direct nullable source precision plus allocation/order lineage | Prefer direct non-NULL source snapshot; derived fallback only with strict parent checks |

### 16.4 Historical limits and next verification

Migration \`0184\` backfills only EGP/2 where the historical product writer contract is documented. Therefore an old descendant can potentially obtain a proven numeric precision through its immutable order chain when that exact order has the backfilled EGP snapshot and all equality checks pass. Non-EGP orders whose precision remains NULL stay unknown. This does not establish the missing currency-definition release ID.

Before implementing the derivation, add migrated-database tests covering: (a) matching EGP child/allocation/order chain, (b) NULL order precision, (c) child/allocation currency mismatch, (d) child order ID differing from allocation order, (e) missing parent row, and (f) direct child precision conflicting with parent precision. Conflicts must fail closed; do not silently prefer one value.

This is a source-backed design refinement only. No runtime query, schema, migration, backfill, or financial writer was changed.


## 17. Referral Tree precision persistence defect — correction submitted

A source-level review of the referral settlement writer found a concrete mismatch:

- buildExpectedSettlement already copies the immutable order's currency_minor_digits into each expected Referral Tree reward as source_minor_digits.
- The writer's readback comparison already includes source_minor_digits in the expected row key set.
- However, the fixed bulk-insert allowlist in src/lib/commerce/referral-settlement-sql.ts and the actual addBulk("referral_tree_rewards", ...) column list in src/lib/commerce/referral-settlement-writer.ts omitted that field. The insert therefore left the migration-0183 column NULL even though the expected record carried a known value. This mismatch could cause the settlement readback to fail closed whenever a vertical reward was included.

Correction submitted on this branch:
- Added source_minor_digits to the fixed SQL allowlist.
- Added source_minor_digits to the actual Referral Tree bulk-insert column order.
- Updated tests/referral-settlement-sql.test.ts to require the expanded column contract.
- Updated tests/referral-settlement-writer-sqlite.test.ts to assert that a new EGP Referral Tree reward persists source_minor_digits = 2.

The change only persists the precision already loaded from the immutable order and already present in the expected readback model. It does not change reward amounts, attribution, allocation, eligibility, status, payout, or settlement policy. The exact branch head containing this correction, 616c6311adaed2b9748855324128979d398af363, subsequently reported combined CircleCI status success. This is CI evidence for the commit, not a claim that the generated inventory artifact was independently downloaded or inspected.


## 18. Scope boundary after Referral Tree persistence fix

The successful correction is limited to `referral_tree_rewards.source_minor_digits` for newly written vertical rewards. It does not change the separate read-model requirements for `transaction_referral_rewards`, Budget Surplus descendants, TAHAWY descendants, path-contribution evidence, or historical NULL rows. Those still require strict immutable parent-chain derivation or an explicit unknown-provenance result. Do not treat the successful writer fix as completion of the full monetary read-model workstream.

## 19. Association precision writer reconciliation — 2026-11-12

A follow-up source review checked the two Association descendants added by migration 0183 and found that both current fulfillment writers already persist the order's immutable precision snapshot:

- The `association_pool_rewards` INSERT explicitly includes `source_minor_digits` and binds `order.currency_minor_digits` from the fulfilled order row.
- The `association_reward_tahawy` INSERT also explicitly includes `source_minor_digits` and binds the same validated `order.currency_minor_digits` value.
- Before these inserts, the fulfillment path rejects a missing, non-integer, negative, or out-of-range order precision. The values therefore originate from the already validated immutable order snapshot, not current runtime currency metadata.
- The association TAHAWY claim path reads the source precision and checks the paired minor-unit Association reward has the same precision before creating/replaying a claim.

This means the earlier Referral Tree omission was not duplicated in the two Association INSERT paths. No code change was made for Association. Historical rows remain subject to the migration's nullable/unknown rule; this review does not backfill them, prove a currency-definition release ID, or establish that all downstream read models consume the direct snapshot correctly. Existing source review is static; no new test was run for this reconciliation.

The current branch HEAD `0a5f577a31c92a7e36fd9b33c99a1ead2a1dc26e` reported combined CircleCI status `success` at the time of this review. This status applies to that exact commit only.

## 20. Descendant-ledger source precision and TAHAWY context readback — 2026-11-12

**Evidence checkpoint:** source inspected at `ad06c9a088e37f0b17e3ff40047a9d70bee67f2c`. This section records static source/migration evidence only; no runtime contract approval or code change.

### 20.1 Transaction-referral reward precision is derivable through its immutable parent chain

- `migrations/0064_fixed_commission_components_and_referral_ledgers.sql` defines `transaction_referral_rewards` with `allocation_id`, `order_id`, and `currency`; it has no direct `source_minor_digits` column.
- The same migration makes reward `allocation_id`, `order_id`, `currency`, and financial facts immutable and rejects deletion. Its insert guard requires reward currency to match the allocation.
- `migrations/0034_commission_allocation_financial_facts_immutable.sql` makes allocation `order_id` and `currency` immutable.
- `migrations/0030_allocated_order_attribution_immutable.sql` protects the allocated order's currency snapshot. `migrations/0184_product_order_currency_precision_snapshot.sql` adds the order's immutable `currency_minor_digits` snapshot.
- The settlement writer reads the exact fulfilled order through allocation ID and rejects missing/out-of-range precision before materializing transaction-referral rewards. The child row's exact order/allocation pair and currency can therefore support a known precision tuple only when the full join chain is revalidated. Do not add a redundant child precision field solely to make the read model easier.

### 20.2 Budget Surplus descendants

- `budget_surplus_entries` has `allocation_id` and `currency`, but no direct precision field. Migration 0063 enforces currency equality with the allocation and makes entries immutable/no-delete.
- `budget_surplus_tahawy_entries` likewise carries `allocation_id` and `currency`, not a direct precision field; migration 0068 enforces allocation currency and append-only immutability. Migration 0165 additionally blocks replacement writes.
- The allocation's immutable `order_id` and currency, joined to the order's persisted precision snapshot, are a candidate source chain for these rows. The read model must still fail closed on missing/mismatched parent, currency disagreement, or NULL order precision. No source-definition release ID is currently established by these descendants.

### 20.3 Commission component accruals

- Migration 0068 defines `commission_component_accruals` with both `allocation_id` and `order_id`, plus currency and exact TAHAWY text.
- Its insert trigger requires the exact allocation/order/currency/rule-version and component amount to match the immutable allocation snapshot. Financial identity is immutable and deletion is rejected; migration 0165 blocks replacement.
- The production fulfillment writer inserts all four component rows using the same allocation and order IDs. Source precision can be derived only through that exact order parent; the accrual table itself does not persist precision or currency-definition release identity.

### 20.4 Confirmed read-model contract mismatch — TAHAWY aggregation book

- `migrations/0072_tahawy_aggregation_book.sql` defines `source_currency` and `source_minor_digits`, but no `source_currency_definition_release_id`.
- `src/lib/commerce/tahawy-aggregation.ts` now requires a non-empty `source_currency_definition_release_id` for every `TahawyCurrencyContextEntry` and rejects missing values.
- `src/lib/api/commerce.functions.ts` lines 1230–1237 selects and types only `entry_kind`, `route_choice`, `amount_tahawy`, `source_currency`, and `source_minor_digits`; lines 1241–1245 passes those rows to the strict summarizer and converts any rejection into a fail-closed error response.
- The endpoint therefore cannot provide a valid context under the current strict helper contract: the query does not supply the required release identity, and the persisted table has no such field. This is a source-level contract mismatch, not a reason to invent a release ID or infer one from current runtime currency metadata.

**Disposition:** keep the shared monetary DTO and release-provenance policy as drafts. Before implementation, owner review must decide whether a nullable/unknown release context is valid for this ledger, whether a separate immutable source-definition identity is required, and how legacy rows are represented. Do not silently add a schema field, fabricate a release ID, or weaken strict context validation without that decision.

## 21. Referral reserve, settlement header and reclassification parent-chain validation — 2026-11-12

**Evidence checkpoint:** migration review at `a5212b5abf0529b1554d81ad373a22aa4b18a5c8`; no runtime changes.

- `commission_reserves` identity is bound to its allocation by migration 0033; its allocation and bucket cannot be reassigned. Reserve rows do not need a duplicated currency precision if the allocation → order chain is verified.
- Migration 0122 creates `commission_referral_settlements` with unique allocation, order and reserve IDs plus currency. Its source guard requires the settlement's order to equal the allocation's order, the reserve to belong to that allocation, the order to be fulfilled, and the allocation/settlement currencies to match.
- Migration 0122 also installs `trg_commission_referral_settlement_facts_immutable`: after insertion, the only permitted header update is the preparing → committed transition, while ID, allocation, order, reserve, idempotency key, currency, attribution snapshot and creation timestamp remain unchanged. Settlement headers cannot be deleted. Migration 0163 additionally blocks replacement inserts.
- `commission_reserve_reclassifications` carries settlement ID, allocation ID and currency. Its insert guard requires the exact preparing settlement/allocation/reserve relationship and currency match to the allocation; rows are immutable and append-only. Migration 0163 blocks replacement inserts.
- Migration 0130 constrains changes to referral reward amount/allocation/order/currency to the preparing settlement's exact reclassification; the destination rows are then protected by their immutable financial-fact guards.

**Conclusion:** for referral reserve reclassifications, the exact immutable chain is child reclassification → immutable settlement header → immutable allocation → immutable order precision snapshot. Precision is derivable when every join, currency equality and order precision check succeeds. Missing parents, mismatched IDs/currency, or NULL/invalid order precision must produce unknown/fail-closed provenance. No release identity is supplied by this chain.


## 20. TAHAWY aggregation book: deterministic release-context fail-closed path — 2026-11-12

A focused source-to-schema trace confirms a stronger operational consequence of the missing currency-definition release identity:

- `src/lib/commerce/tahawy-aggregation.ts` defines `TahawyCurrencyContextEntry.source_currency_definition_release_id` as a required, non-empty string and rejects entries without it before grouping.
- The account aggregation read in `src/lib/api/commerce.functions.ts` selects only `entry_kind,route_choice,amount_tahawy,source_currency,source_minor_digits` from `tahawy_aggregation_book_entries`; its declared row shape likewise contains no release identity. The caller passes those rows directly to the strict context summarizer and catches any validation error by returning `ok:false` with the ledger-verification failure message.
- `migrations/0072_tahawy_aggregation_book.sql` defines the append-only aggregation book with source currency and precision but no currency-definition release ID. Its reversal equality trigger also has no release field to compare.
- `migrations/0182_tahawy_referral_claim_exact_source_snapshot.sql` checks Referral Tree claim currency and precision against the held source, but cannot compare a release ID because neither side persists one. Association source claim matching must be assessed against its corresponding source guards; it does not repair the aggregation-book schema gap.

Therefore, for any non-empty ledger result, the current read path cannot satisfy the summarizer's required release field from the selected persisted facts and deterministically enters its fail-closed catch. This is a confirmed read-path availability defect, not merely a theoretical grouping collision. Empty ledgers may still return an empty context list.

**Disposition:** do not weaken the summarizer by making release identity optional and do not synthesize an ID from currency code/precision/current Intl data. The correct remedy depends on the separately approved immutable currency-definition release registry and a coordinated additive source/claim/reversal schema contract. Until that governance decision exists, retain fail-closed behavior and record the account read as unavailable for non-empty entries. Add a regression proving the current missing-context failure and, after registry approval, tests for exact claim/reversal release matching and same-code/same-precision cross-release isolation.

**Verification:** static source/schema trace only; no runtime test was run and no runtime code, migration, claim, ledger row or financial state was changed.


## 21. TAHAWY context tests are behind the required release-identity contract — 2026-11-12

A direct comparison of the pure helper and its focused test file found a second concrete consistency defect:

- `summarizeTahawyAggregationByCurrencyContext` requires every entry to carry a non-empty, trimmed `source_currency_definition_release_id`; validation occurs before grouping or net-balance evaluation.
- `tests/tahawy-currency-context-reversals.test.ts` supplies entries with only `source_currency` and `source_minor_digits`. All three test cases omit the required release ID, including the case intended to produce a successful summary.
- Consequently, these tests currently exercise the release-identity validation error rather than their stated cross-currency / cross-precision reversal assertions; the nominal success case cannot reach its expected summary. The existing test expectations are therefore stale relative to the helper's current type/runtime contract.
- The same file's intended assertions remain valuable and should be preserved. Once release identity is backed by an approved persisted source contract, fixtures should use explicit distinct release IDs and add a same-code/same-precision/different-release isolation case. Do not add arbitrary fake IDs merely to make the tests pass while production readers cannot resolve real IDs.

**Disposition:** test-contract mismatch confirmed by static source comparison. No test command was run in this review. Keep this as a P0A-3 acceptance blocker; repair fixtures and add release-isolation coverage only alongside the approved source schema/read-path implementation. This finding does not authorize relaxing the helper or creating synthetic release identities.

## 22. Aggregation claim/reversal persistence does not preserve definition release identity — 2026-11-12

The source-side trace confirms that the release-context gap spans the entire append-only book, not only its account reader:

- Migration `0072_tahawy_aggregation_book.sql` persists `source_currency` and `source_minor_digits`, but has no `source_currency_definition_release_id` column.
- Its `trg_tahawy_aggregation_reversal_matches_claim` compares account, route, source entitlement identity, TAHAWY amount, source minor amount, currency, precision, FX snapshot fields and policy version. It cannot compare definition release identity because the column is absent.
- The claim insertion path in `src/lib/api/commerce.functions.ts` reads source currency and precision from the held entitlement and inserts those fields into the book; it does not resolve or persist a definition release identity.
- The account read path likewise selects only currency and precision, while the pure summarizer requires currency, precision and release identity.
- Focused source-context integration fixtures apply the real 0072 and subsequent guard migrations, but their source schema and claim/reversal fixtures model the same currency-plus-precision contract; they do not test release-identity equality.

This establishes a complete missing-data chain: source entitlement -> aggregation claim -> compensating reversal -> account read -> context summarizer. A reader-only patch cannot repair it, and adding a nullable field without source-time resolution and exact reversal equality would leave the invariant incomplete.

**Required coordinated acceptance scope (not yet approved):** immutable currency-definition release registry; release identity captured on eligible source entitlements; aggregation-book claim/reversal column and exact-match trigger; writer/readback/replay comparisons; account read projection; helper fixtures and cross-release reversal tests; additive migration compatibility and historical NULL treatment. Existing historical rows must remain unknown unless a separately reviewed evidence bridge proves their original release.

**Safety boundary:** no schema or runtime change made. The release ID must not be inferred from currency code, precision, current ISO metadata or current date. The test-only IDs added to the pure helper unit fixtures are synthetic unit-test contexts only; they are not production identifiers or historical evidence.

## 23. Explicit fail-closed boundary for legacy TAHAWY aggregation reads — 2026-11-12

The account read model previously selected only `entry_kind`, `route_choice`, `amount_tahawy`, `source_currency`, and `source_minor_digits`, then passed those rows to a helper whose input contract also requires a trusted `source_currency_definition_release_id`. Migration 0072 has no such column. The TypeScript row declaration therefore overstated the available database evidence, while the helper correctly rejected non-empty rows at runtime.

The reader now makes the existing fail-closed behavior explicit: any non-empty legacy aggregation book returns the existing ledger-verification error before calling the release-aware summarizer. An empty book is passed as an empty array and remains a valid empty result. No release identity is cast, inferred, or synthesized.

This is a narrow read-path safety correction, not a release-registry implementation. It does not make non-empty TAHAWY aggregation readable and does not change claims, reversals, balances, payouts, or settlement. A coordinated additive registry/source/book migration remains blocked on the shared currency-release governance decision.


## 24. Database claim guards preserve numeric precision but not currency-definition release identity — 2026-11-12

A focused re-read of the claim and paired-source migrations refines the earlier end-to-end finding: the database already enforces stronger source matching than the release-provenance gap alone might suggest, but every relevant guard stops at currency code plus numeric precision.

- `0075_tahawy_aggregation_source_owner_guard.sql` binds a claim to a beneficiary-owned Referral Tree or Association TAHAWY entitlement and checks the TAHAWY amount and currency. The Referral Tree branch also checks the source minor amount when supplied.
- `0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql` requires the declared source family, exact beneficiary/account and `status='held'`; it is a state/ownership guard, not a currency-release resolver.
- `0181_tahawy_association_claim_locks_paired_projection.sql` binds an Association TAHAWY claim to its exact held minor-unit projection using allocation, order, merchant, currency, amount, and matching `source_minor_digits`. It also blocks the paired minor-unit projection from leaving held while the TAHAWY claim reserves it.
- `0182_tahawy_referral_claim_exact_source_snapshot.sql` checks Referral Tree beneficiary, held status, TAHAWY amount, exact minor amount, currency and `source_minor_digits`.
- `0183_tahawy_source_currency_precision_snapshot.sql` adds nullable precision snapshots to the Association and Referral source rows and makes those fields immutable. Historical rows remain NULL where creation-time precision was not captured.
- `0072_tahawy_aggregation_book.sql` makes claims/reversals append-only and compares all currently stored source context on compensation, including currency and precision, but no release identity can participate because the column does not exist.

**Refined conclusion:** the Referral Tree and Association claim paths have database-level exactness for the currently persisted source tuple; Association additionally proves its paired minor-unit projection. This does not establish a currency-definition release ID. Same-code/same-precision entitlements created under different releases remain indistinguishable at the source, claim, reversal and read layers. Do not describe the current guards as release-aware, and do not weaken their existing ownership, held-state, pairing, amount or immutability conditions.

**Test boundary:** `tests/tahawy-aggregation-book.test.ts` applies migrations in numeric order but explicitly skips `0160_fail_closed_referral_tree_terminal_transitions.sql` for its historical terminal-state fixtures. Its claim/reversal fixtures exercise the existing book schema and source tuple; they cannot exercise a release-ID equality predicate that the schema does not define. The focused integration test remains bounded to its selected migration chain and does not prove hosted D1 behavior. No test command was run in this review.

**Next acceptance additions after registry approval:** for both source families, assert claim rejection when the release identity differs from the immutable source; assert exact same-release compensation succeeds and changed-release compensation fails; preserve the Association paired-projection equality and reservation checks; retain NULL legacy rows as unknown and unclaimable where precision-dependent interpretation is required. These are design requirements only, not migration authorization.

**Disposition:** static migration/test-source reconciliation only. No code, schema, migration, claim, reversal, balance, payout or production data changed.


## 25. API claim replay and readback also omit release identity — 2026-11-12

A line-level review of `src/lib/api/commerce.functions.ts` confirms that the missing release identity is not limited to the table schema or initial INSERT:

- Lines 1278–1284 accept only source entitlement type/ID, route choice and idempotency key. No client release ID is accepted, which is correct: callers must not choose provenance.
- Lines 1319–1325 and 1352–1359 load the held source entitlement and, for Association, its paired minor-unit projection. The selected fields include currency and `source_minor_digits`, but no release identity.
- Lines 1362–1381 validate beneficiary, positive exact amount, currency syntax, fulfilled order, held status, Association paired status/precision, and a non-NULL precision in the allowed range. This is a fail-closed numeric-precision gate, not a release-resolution gate.
- Lines 1383–1392 insert the source amount, currency and precision into the aggregation book. No release ID is resolved from an immutable parent or stored.
- Lines 1299–1347 (idempotent replay), 1394–1435 (concurrent retry recovery), and 1440–1458 (post-insert readback) compare the existing claim to the same source fields, but cannot compare a release ID.
- Lines 1229–1245 in the account reader explicitly reject any non-empty book because the strict summarizer needs release identity that migration 0072 does not persist.

**Result:** the initial claim, duplicate replay, race recovery, primary readback, database reversal equality and account summary all currently share the same incomplete `(currency, minor_digits)` provenance boundary. The system correctly refuses client-supplied identity and refuses NULL precision, but it has no trusted server-side release resolver to replace that missing input. A complete future change must add release resolution from an approved immutable registry/source chain and carry the resolved ID through every write, retry comparison, readback, reversal predicate and account DTO in one coordinated rollout.

**Disposition:** static source inspection only; no code/test/schema change. No local test execution or hosted D1 verification is claimed.


## 26. Product-price → order → allocation → entitlement precision lineage — 2026-11-12

Static source review now covers the upstream path that feeds the TAHAWY source rows:

1. **Product creation (`src/lib/api/commerce.functions.ts`, lines 210–224):** the current merchant API accepts a numeric major-unit price, validates it using `majorToMinorUnits(price, 2)`, resolves `getCurrencyMinorDigits('EGP')`, and writes a product explicitly denominated in EGP with that precision. This is an EGP-only creation path, not a general currency registry. The runtime helper `src/lib/commerce/currency-minor-units.ts` obtains precision from the deployed ICU/Intl data; it does not return an immutable release ID or a reproducible registry artifact identity.
2. **Product snapshot (`migrations/0184_product_order_currency_precision_snapshot.sql`):** adds nullable precision to products and orders, backfills EGP rows to 2 only where the historical writer contract supports it, leaves other currencies NULL, and enforces supported EGP insert precision plus immutability. The migration explicitly reserves other-currency precision for a reviewed registry; no release identity is stored.
3. **Order creation (`src/lib/api/commerce.functions.ts`, lines 326–347 and 355–424):** the handler reads the exact product precision, rejects NULL/out-of-range precision, includes precision in the stock compare-and-decrement predicate, and inserts the same value into the order. Idempotent replay reads the persisted order precision. Migration 0184 independently requires the order currency/precision to match the exact product and makes the snapshot immutable.
4. **Commission allocation (`migrations/0008_commission_order_consistency.sql`; `0034_commission_allocation_financial_facts_immutable.sql`):** allocation insertion is bound to an accepted order with matching gross amount and currency; allocation financial facts and order linkage are immutable. The allocation schema does not capture `currency_minor_digits` or a currency-definition release ID. The exact order remains the recoverable precision parent, but allocation-only descendants cannot establish precision without joining that parent.
5. **Order attribution and descendants (`migrations/0030_allocated_order_attribution_immutable.sql`; `0062_order_snapshot_immutable.sql`; `0064_fixed_commission_components_and_referral_ledgers.sql`; `0183_tahawy_source_currency_precision_snapshot.sql`):** the order commercial snapshot is protected; Referral Tree and Association TAHAWY source rows have precision snapshots added by 0183. Referral Tree/Association claim guards then compare their currently persisted source fields. The added source precision is not a registry release identity.

**Confirmed lineage boundary:** the current supported EGP path can preserve numeric precision `2` from product through order and, where the relevant writer copies it, into TAHAWY source entitlements. The immutable order is the best available precision parent for commission descendants. However, neither product nor order records the approved currency-definition release; allocation has neither precision nor release identity; and the TAHAWY claim/book/reversal chain has no release identity. Therefore the chain cannot distinguish two definitions for the same currency code and precision.

**No unsafe bridge:** do not backfill a release ID from `EGP`, `2`, the current ICU/Intl runtime, a timestamp, or an allocation ID. Historical EGP/2 precision recovery under migration 0184 is not proof of a historical registry release. Keep numeric precision known where its existing source contract proves it, while keeping release provenance unknown.

**Next P0A-3 evidence target:** trace every allocation descendant and any other writer that derives from `commission_allocations` without directly carrying precision, distinguishing (a) exact join to immutable order, (b) source precision captured at write, and (c) no safe precision parent. Do not add a migration or alter money behavior before the registry/release contract is approved.

**Disposition:** static source/migration review only. No runtime code, migration, historical data, commission, wallet, payout or production write changed; no test execution or hosted D1 proof is claimed.


## 27. Allocation-descendant precision parent classification — 2026-11-12

To avoid treating every descendant without a direct precision column as equally unsafe, the current schema was classified by its immutable parent chain:

| Descendant family | Stored linkage / guard | Precision classification |
|---|---|---|
| `commission_component_accruals` (`0068_exact_tahawy_component_accrual_ledger.sql`) | Stores `allocation_id`, `order_id`, `currency`, component and exact TAHAWY amount; insert trigger requires exact allocation/order/currency/rule/component amount. | No direct precision field. Exact allocation→order join can recover the immutable order precision where present; release ID remains absent. |
| `budget_surplus_tahawy_entries` (`0068_exact_tahawy_component_accrual_ledger.sql`, hardened by `0165_tahawy_component_and_surplus_no_replace.sql`) | Stores allocation, currency, component, exact TAHAWY amount, reason and idempotency; currency must match allocation; immutable/no-replace. | No direct precision field. Allocation→order is the only possible parent bridge; this proves no release ID and does not make TAHAWY amount itself a minor-unit value. |
| `budget_surplus_entries` (`0063_budget_surplus_unearned_commission.sql`) | Stores allocation, currency, integer minor amount and bucket; currency must match allocation; amount is bounded by conservation guards. | No direct precision field. Must resolve through exact allocation→order; never group using currency alone. |
| `transaction_referral_rewards` (`0064_fixed_commission_components_and_referral_ledgers.sql`) | Stores allocation/order/currency and immutable amount; currency must match allocation. | No direct precision field. Exact order parent is available; release ID absent. |
| `referral_tree_rewards` (`0064_fixed_commission_components_and_referral_ledgers.sql`, `0071_referral_tree_reward_tahawy.sql`, `0183_tahawy_source_currency_precision_snapshot.sql`) | Stores allocation/order/currency; later adds immutable nullable `source_minor_digits`; TAHAWY amount is exact text. | Direct precision is known only where source-time field is non-NULL and valid. Historical NULL remains unknown; release ID absent. |
| `association_pool_rewards` / `association_reward_tahawy` (`0183_tahawy_source_currency_precision_snapshot.sql`) | Both source rows receive immutable nullable `source_minor_digits`; Association TAHAWY row also has exact allocation/order and paired minor projection checks. | Direct precision is known only where captured and valid; paired projection must agree. Historical NULL remains unknown; release ID absent. |
| `referral_tree_reward_path_contributions` (`0148_referral_tree_path_contributions.sql`, `0161_referral_tree_path_contributions_no_replace.sql`) | Stores allocation/order/aggregate reward/currency, path and immutable contribution amount; source guard joins the exact reward, allocation, order and settlement. | No direct precision field. Exact aggregate reward→allocation→order parent is available; release ID absent. |

**Important separation:** `commission_component_accruals` and `budget_surplus_tahawy_entries` contain TAHAWY unit strings, not source minor-unit amounts. They must retain TAHAWY's own exact-integer domain and must not be fed into a live-currency formatter merely because a currency code is present. For any minor-unit descendant, the shared read model must use exact immutable order precision through the validated parent chain, or classify the row unknown when that chain fails.

**No new writer defect established in this slice:** the listed descendants are not automatically missing precision if an exact immutable order parent exists. Their read models still need to join and validate that parent; the absence of a direct precision column alone is not grounds for a migration. The unresolved common release identity remains absent throughout the parent chain.

**Disposition:** schema/trigger source review only. No schema or runtime changes; no backfill, financial mutation, payout, or hosted D1 validation.


## 28. FX conversion source/target release provenance — 2026-11-12

Review of `src/lib/commerce/currency-conversion-writer.ts` and migrations `0018`, `0021`, `0022`, `0023`, and `0073` confirms a second release-provenance boundary beyond the TAHAWY claim chain:

- The writer restricts persisted reporting/comparison conversions to a fulfilled order source. It verifies exact source amount, currency and `source_minor_digits` against the immutable order snapshot.
- The referenced exchange-rate snapshot is immutable and binds the source/target currency pair, scaled rate, rate source/reference and effective/captured timestamps.
- The writer resolves target precision at conversion time through `getCurrencyMinorDigits(requested.targetCurrency)`, which uses runtime Intl/ICU metadata. It explicitly documents that source precision comes from the immutable order while target precision remains runtime-derived until a versioned registry exists.
- `currency_conversions` persists source/target currency and precision, rounding rule, conversion rule version and the FX snapshot ID. It does not persist source or target currency-definition release IDs.
- Database triggers enforce rate-pair equality, timestamp validity, immutable FX/conversion records, duplicate identity rejection, identity-rate behavior for same-currency conversions, and the supported conversion arithmetic version. None of those guards pins either currency's definition release.

**Classification:** source-side numeric precision has an immutable order parent; target-side numeric precision is captured as a number at conversion time but has no immutable definition-release parent. The FX rate snapshot identifies the rate, not the ISO/currency-definition release. A future registry-aware conversion contract must carry both source and target release IDs, resolve them server-side, validate them against the exact order and FX snapshot, and include them in idempotency/readback identity. Do not retrofit IDs from the conversion timestamp, runtime Intl version, or FX snapshot ID.

**Purpose boundary:** the current writer permits `reporting` and `comparison`; settlement is explicitly rejected. The migration's table-level purpose enum includes `settlement`, but this writer does not authorize it. No settlement behavior is inferred or enabled by this finding.

**Disposition:** static writer/schema review only; no FX conversion, source/target precision, rounding, settlement, migration or financial data changed. No hosted D1 verification is claimed.


## 29. Existing precision/FX tests versus release-provenance acceptance — 2026-11-12

Current test-source inspection distinguishes covered invariants from missing release-aware cases:

- `tests/currency-minor-units.test.ts` verifies runtime Intl precision for EGP/USD/JPY/KWD and malformed/unsupported codes. It does not pin a registry artifact, release ID, parser version or licensing-reviewed source record.
- `tests/order-placement-idempotency.test.ts` verifies that replay requires a valid persisted order precision (including zero digits) and rejects NULL, negative, fractional and out-of-range precision. It does not prove migration 0184 against a complete populated D1 database or release-ID propagation.
- `tests/currency-conversion-writer.test.ts` uses an in-memory SQLite database with the repository migration set and verifies exact source amount/currency/precision against a fulfilled order, target precision mismatch rejection, immutable idempotent reuse, concurrent exact retries and conflicting payload rejection. It does not test source/target release-ID mismatch because neither schema nor writer stores those IDs.
- `tests/currency-conversion.test.ts` covers integer conversion, differing exponents, rounding modes, same-currency identity and safe-integer boundaries. It is arithmetic-unit coverage, not currency-definition governance or registry lineage.
- `tests/tahawy-aggregation-book.test.ts` exercises claim/reversal/source reservation and exact source tuple constraints against its local SQLite migration harness, but explicitly skips migration `0160_fail_closed_referral_tree_terminal_transitions.sql`. The schema has no currency-definition release ID, so it cannot establish release-aware claims or reversals.

**Required release-aware regression matrix after owner approval:**

1. Product create: registry release resolved server-side; exact currency row belongs to that release; product stores immutable release ID and precision; unsupported, inactive or mismatched release is rejected.
2. Order create/replay: order inherits the exact product release and precision; caller cannot override either; replay compares both; product edit/new release does not rewrite historical order.
3. Allocation and descendants: allocation/commission writer joins exact order and captures or validates the same release; every minor-unit child either stores the inherited release or has a rigorously enforced immutable parent bridge; TAHAWY-domain strings remain separate from minor-unit formatting.
4. Association and Referral Tree claims: source release matches order/allocation; Association paired minor projection has the same release and precision; NULL legacy precision/release is rejected for new claims.
5. Aggregation book/reversal: claim stores the resolved source release; idempotent replay, race recovery and post-write readback compare it; reversal must match the exact claim release; same currency+precision but different release cannot net.
6. FX conversion: source release matches the order; target release is resolved from the approved registry; both IDs are persisted and compared on retry/readback alongside the rate snapshot; release changes cannot rewrite historical conversion.
7. Read models: known totals group by currency+minorDigits+release ID; unknown provenance remains a separate unknown bucket; no Intl fallback or unsafe Number/SQLite REAL coercion.
8. Migration validation: empty and populated SQLite/D1 databases, historical EGP/2 precision without release provenance, historical non-EGP NULL precision, immutability, reversals, concurrency and rollback are tested independently; hosted D1 evidence remains a separate gate.

**Disposition:** test-source inventory and acceptance criteria only. No test command was run; this section does not claim passing tests or authorize registry/schema/runtime changes.


## Owner-approved provenance and aggregation clarification — 2026-11-12

The owner approved this document's shared monetary semantics as the architecture/contract baseline on 2026-11-12. This addendum resolves the representation details needed to avoid interpreting a partial tuple as fully verified.

### Canonical API provenance states

- `verified`: the complete tuple is present and validated: non-empty currency, valid persisted `minorDigits`, and non-empty immutable `definitionReleaseId`.
- `legacy_unknown`: historical/source provenance is incomplete because precision or release identity cannot be proven. Preserve any independently proven partial fields (for example, a known stored `minorDigits`) and the currency label, but include a reason such as `legacy_missing_precision`, `legacy_missing_release`, or `invalid_source_context`. Do not invent missing fields or describe the tuple as verified.
- `invalid`: malformed or contradictory source context encountered during validation. Fail closed; do not reinterpret it as legacy data or silently repair it.

The canonical persisted/API legacy state is `legacy_unknown`, not `legacy_unverified`. The earlier illustrative `known` state with a nullable release ID is superseded: a record missing release identity is not fully verified. This is a semantic clarification, not a deployed enum or DTO.

### Aggregation boundary

1. Verified minor-unit amounts may aggregate only when the complete tuple `(currency, minorDigits, definitionReleaseId)` and the applicable ledger bucket/component are identical.
2. `legacy_unknown` records must never join a verified total. Unknown rows may be shown with exact raw amount and available partial context.
3. Do not sum multiple unknown rows into one monetary total unless an independently validated immutable parent/source relationship proves that their complete monetary contexts are homogeneous. Without that proof, preserve them as separate rows and expose a non-monetary count/status summary only.
4. `invalid` rows are excluded from arithmetic and surfaced as a deterministic integrity error/status.
5. TAHAWY remains a separate exact string/BigInt domain; it is not a minor-unit grouping bucket.

### Consequence for API and UI design

The future DTO must represent provenance state and reason explicitly, with a nullable release ID only when the state is `legacy_unknown`; a `verified` DTO must require a non-null release ID. A partial precision snapshot may be retained for audit/display context, but it cannot authorize precision-dependent arithmetic, claim, conversion or settlement.

This clarification is part of the approved semantic baseline. It does not authorize implementation. The detailed DTO schema, exact aggregate SQL strategy and formatter algorithm must be prepared and reviewed before a separate implementation authorization is requested.


## Verification-layer reconciliation — 2026-11-12

The repository test/CI source was reviewed against the approved semantic contract. The authoritative execution-layer inventory is recorded in `PDSE-P0A-IMPLEMENTATION-READINESS-20261110.md` §8. The monetary contract's own acceptance boundary is:

- Unit and focused writer tests can prove pure formatting/arithmetic and selected API/ledger persistence only for the fixtures they execute.
- Migrated SQLite tests do not prove hosted D1 behavior.
- `bun run test:d1:local` uses Wrangler's local emulator and a dummy local-only database ID; it is not a remote database check.
- `bun run test:http-rpc-security` exercises the built Worker through local RPC and local D1; it is not hosted Worker/D1 proof or browser UI verification.
- CircleCI's exact-head success is required after implementation, but does not replace hosted D1 or browser/accessibility evidence.
- The inspected workflows do not currently establish browser-level monetary rendering, responsive/RTL, visual-regression or end-to-end journey coverage.

No new monetary tests were implemented or run as part of this source reconciliation. The contract's acceptance matrix remains prospective until a separate implementation authorization.


## 31. Source-reconciled DTO and exact-integer boundary — 2026-11-12

This section supersedes the earlier illustrative TypeScript union in §2.1 wherever it conflicts. The canonical provenance rules are the owner-approved clarification above; this section makes their wire representation explicit.

### 31.1 Canonical wire shape

```ts
type VerifiedMoneyContext = {
  state: "verified";
  currency: string;                 // canonical uppercase code
  minorDigits: number;              // persisted source-time value; current DB range 0..4
  definitionReleaseId: string;      // required, non-empty immutable release identity
};

type LegacyUnknownMoneyContext = {
  state: "legacy_unknown";
  currency: string | null;          // retain only if independently present/valid
  minorDigits: number | null;       // retain a valid persisted partial value; never infer
  definitionReleaseId: string | null;
  reason:
    | "legacy_missing_precision"
    | "legacy_missing_release"
    | "legacy_missing_precision_and_release"
    | "invalid_source_context";
};

type InvalidMoneyContext = {
  state: "invalid";
  reason:
    | "malformed_amount"
    | "invalid_currency"
    | "invalid_precision"
    | "conflicting_parent_context"
    | "missing_or_ambiguous_parent"
    | "unsupported_source_context";
};

type MoneyAmountDTO = {
  amountMinor: string;              // canonical base-10 integer string
  context: VerifiedMoneyContext | LegacyUnknownMoneyContext | InvalidMoneyContext;
};

type MoneyTotalDTO = {
  context: VerifiedMoneyContext;    // totals are emitted only for complete verified groups
  amountMinor: string;              // exact base-10 sum
  sourceCount: number;               // bounded/safe count, never a monetary value
  bucket: string;                    // domain grouping dimension, e.g. ledger component
};

type UnknownMoneySummaryDTO = {
  state: "legacy_unknown";
  rowCount: number;
  reasonCounts: Record<string, number>;
  // Deliberately no amountMinor: unlike unknown rows are not safely summable.
};
```

Normative rules:
- `verified` requires all three context fields: currency, integer precision in the currently supported persisted range, and non-empty release ID. No nullable release ID in this state.
- `legacy_unknown` is the sole canonical legacy persisted/API state. Preserve valid partial source facts, but missing fields remain null and reason metadata explains exactly what is missing.
- `invalid` is not a legacy state. Contradictory, malformed or unresolvable context fails closed and must not be silently downgraded to `legacy_unknown`.
- The amount string must be canonical decimal integer syntax. No exponent notation, separators, whitespace, leading plus, or leading zeroes except the value `0`. Signed values are permitted only where the source domain permits compensating/negative entries; domain constraints still govern each endpoint.
- The current database precision constraint is 0..4. This is a current SWENETR storage capability, not a statement that ISO 4217 can never define a currency with another exponent.
- Currency label alone never proves precision, release identity or arithmetic compatibility.

### 31.2 Exact row projection

Every amount-bearing read projection must cast SQLite integer amounts to text before the Worker/JavaScript driver boundary. This applies to at least:
- `products.price_minor`;
- `orders.unit_price_minor` and `orders.total_minor`;
- `budget_surplus_entries.amount_minor`;
- any amount-bearing descendant returned by an API, report or export.

The current owner ledger selects `amount_minor` as a JavaScript `number`, and the merchant/order models similarly type several minor-unit fields as `number`. Those boundaries can lose integer precision before UI formatting even begins. Applying `BigInt` after an unsafe number has already been materialized cannot recover the original value. The SQL projection must use `CAST(column AS TEXT)`, validate canonical integer syntax, and only then parse to `BigInt` for exact server-side arithmetic.

### 31.3 Grouping and unknown handling

- A verified group key is the complete tuple `(currency, minorDigits, definitionReleaseId, bucket)`. All dimensions must match exactly.
- Do not collapse release IDs merely because currency and precision match.
- Legacy-unknown rows remain individually inspectable with their partial context. The API may return a count and reason breakdown, but must not emit a summed monetary total for mixed/unknown contexts.
- Invalid rows are excluded from arithmetic and cause an explicit integrity status; they must not be silently hidden as ordinary unknown history.
- TAHAWY remains a separate decimal-integer-string domain and is not grouped or added to live-currency minor-unit totals.

### 31.4 SQLite aggregate safety

The current owner Budget Surplus query uses `SUM(amount_minor)` and returns a JavaScript number. SQLite integer SUM can overflow signed 64-bit range; casting the result after SUM does not prevent the overflow, and `total()` would introduce floating-point arithmetic. Neither is acceptable.

For append-only immutable ledgers such as `budget_surplus_entries`, a candidate exact read strategy is: establish a stable high-water row identifier, page immutable rows up to that boundary, cast each amount to text, validate, and accumulate with `BigInt`; abort the entire total deterministically if a row is invalid, a page is incomplete, or a configured resource bound is exceeded. This is a design candidate, not yet proven against the production D1 API limits and query consistency guarantees.

For mutable-state aggregates such as fulfilled-order KPIs, multi-page scans require a separately proven consistent-snapshot strategy because order status can change while pages are read. Until such a strategy is demonstrated, do not replace the current scalar with a superficially grouped SQL `SUM`. Candidate future approaches (transactionally consistent snapshot, exact server-side bounded row scan, or a separately authorized immutable rollup maintained atomically with fulfillment) require comparative design and explicit authorization. A cap/overflow/unavailable state is preferable to a fabricated or lossy total.

### 31.5 Current source findings added to the acceptance baseline

- `getOwnerBudgetSurplusLedger` currently selects `amount_minor` as `number`, uses SQL `SUM(amount_minor)`, and groups only by currency/bucket. Detail list is limited to 500 while totals cover the full ledger.
- The owner UI formats with current `Intl` digits and divides a JavaScript number; it has no precision/provenance display.
- `budget_surplus_entries` is append-only and immutable by migration 0063, which makes a high-water scan a candidate for this ledger only; it does not solve mutable order KPI snapshots.
- The merchant KPI currently sums fulfilled order totals across products into one scalar. It needs both context partitioning and an exact, consistent aggregation strategy.
- The existing TAHAWY detail path correctly retains exact text amounts, but the TAHAWY count projection omits source precision/release context. The aggregation-book release-identity read mismatch remains separately fail-closed as documented above.

No source code, SQL query, migration, test, API or UI was changed by this specification update.


## 32. File-level implementation blueprint and exclusions — 2026-11-12

This is the implementation blueprint for a later separately authorized slice. It is not permission to modify these files now.

### 32.1 API/read-model slice

| File / area | Planned responsibility | Acceptance evidence |
|---|---|---|
| `src/lib/commerce/money-amount.ts` (new candidate) | Canonical decimal-integer validation, context validation, exact scaling and serialization helpers; no DB dependency | Unit tests for canonical syntax, 0..4 digits, signed-domain rules, huge values, malformed input |
| `src/lib/api/commerce.functions.ts` — `listProducts` | Return price as exact text plus source precision/provenance | API projection test for known and NULL precision |
| Same — `getMerchantDashboard` | Inventory and order rows use exact text DTOs; stats become context-grouped totals only after safe snapshot strategy | Mixed currency/precision fixtures; snapshot/race/overflow behavior |
| Same — `listStockoutReferralCandidates` | Candidate price uses the shared product MoneyAmountDTO | Candidate projection and legacy-unknown tests |
| Same — `getOwnerBudgetSurplusLedger` | Owner-only details return exact text and parent-derived context; totals do not use unsafe SQLite SUM | Owner authorization, exact >safe integer, unknown-parent, overflow/resource-bound tests |
| Existing TAHAWY reader and `src/lib/commerce/tahawy-aggregation.ts` | Preserve exact TAHAWY text and fail-closed release identity; include provenance in summaries only after trusted schema exists | No numeric casts; release-context mismatch, legacy-book fail-closed and replay tests |

### 32.2 UI/formatter slice

| File | Planned responsibility |
|---|---|
| `src/routes/index.tsx` | Remove route-local two-digit assumptions for catalogue and checkout product prices; consume shared DTO |
| `src/routes/dashboard.tsx` | Shared formatter for inventory, orders and stockout candidates; render grouped KPI records and explicit unavailable/unknown states |
| `src/routes/developer.tsx` | Render owner ledger exact amounts, currency precision/release context, unknown/invalid status and tuple-aware totals; remove current-Intl scaling of historical amounts |
| Shared styles/locales | Accessible unknown/integrity labels; RTL/LTR and responsive tables; preserve owner-only privacy boundaries |

The merchant scenario calculator in `src/routes/dashboard.tsx` is a separate, non-persisted simulation path using user-entered scenario values. It must not be mistaken for a transaction or ledger amount. Its currency/precision must be explicit in the scenario model; do not silently feed simulated values into persisted MoneyAmountDTOs.

### 32.3 Tests to add or extend

- New pure money amount/context/formatter tests.
- Extend `tests/order-placement-idempotency.test.ts` only for read DTO/source snapshot expectations; do not change order writer semantics under this read-model slice.
- Extend `tests/merchant-dashboard-attribution.test.ts` with cross-currency/precision and exact-value cases once the aggregate strategy is approved.
- Add catalogue and stockout candidate API projection tests.
- Add owner Budget Surplus read-model tests covering SQL text casts, parent-chain provenance, append-only high-water reads, invalid rows, resource bounds and exact BigInt totals.
- Add browser-level tests for catalogue, merchant and owner money displays, including RTL/LTR, accessibility and values above `Number.MAX_SAFE_INTEGER`.
- Keep migrated SQLite and local D1 tests distinct from hosted D1. Hosted D1 requires an isolated non-production database and separate authorization.

### 32.4 Explicit exclusions

This read-model implementation slice must not change:
- order placement, product pricing or currency write policy;
- commission calculation/allocation, referral distribution, Association, reserves, Budget Surplus posting, settlement or payout;
- FX rate acquisition or conversion behavior;
- TAHAWY issuance, conversion, transfer or claim semantics;
- historical data backfills, currency registry migrations, release seeding or activation;
- owner policy mutation, access control, public publication, merge or deployment.

### 32.5 Remaining design gates before requesting implementation authorization

1. Complete the exact per-surface DTO schema and stable contract version.
2. Resolve safe consistent aggregation for mutable fulfilled-order KPI and exact resource bounds for append-only ledger totals.
3. Define parent-chain provenance resolver contract and behavior when the parent chain is missing, ambiguous or inconsistent.
4. Define the browser formatter implementation for exact decimal strings without converting to Number; verify locale separators/symbols do not introduce precision loss.
5. Produce migrated-DB and hosted-D1 test fixtures and prove they exercise actual production migration order.
6. Reconcile the candidate FIN/BE/API/UI consumer assignments with the registry's expressible dependency semantics, then request separate owner review of any consumer-map changes.

No code, tests, migrations or runtime behavior changed in this blueprint.

## 6. Exact-head projection reconciliation — 2026-11-12

The current branch source was rechecked against the proposed read inventory:

- `listProducts` selects `price_minor,currency` but omits `currency_minor_digits`; the public product DTO/view also lacks provenance and uses a fixed two-digit formatter.
- `getMerchantDashboard` inventory selects `p.price_minor,p.currency` but omits persisted product precision. The order-history query uses `orders.*`, so the database precision column is included by the wildcard, but the client-side `Order` type and view must still be checked for exact nullability and use; this is not evidence that the API contract is complete.
- The same dashboard query calculates `salesMinor` with one `SUM(orders.total_minor)` across all fulfilled orders for the merchant. It is not currency/precision/release partitioned and must not be exposed as one monetary total under the shared contract.
- `listStockoutReferralCandidates` selects `p.price_minor,p.currency,p.stock` and its result type omits `currency_minor_digits`; this surface must be included in the coordinated projection slice, preserving its existing candidate eligibility, chain and ordering predicates.
- The current source has no release ID on these root rows. A row with valid persisted currency/precision but no release ID is `legacy_unknown`, not `verified`; retain the proven fields and set the missing release field to null with reason `legacy_missing_release`. Do not infer a release from current metadata.
- The invalid state is distinct from `legacy_unknown`. Malformed/conflicting source context must be rejected or represented as `invalid`; `invalid_source_context` is not a legacy-unknown reason.

This section is source reconciliation/design evidence only. It does not authorize API, UI, writer, schema, migration, or financial behavior changes.

## 7. Exact-head UI consumer reconciliation — 2026-11-12

A targeted source review of the three primary route consumers confirms:

- `src/routes/index.tsx`: the public `Product` type has no precision/provenance fields. Its `money()` helper divides every amount by 100 and fixes maximum fraction digits at 2. Product price rendering uses this helper.
- `src/routes/dashboard.tsx`: the merchant `money()` helper has the same fixed `minor / 100` behavior. It is used for the fulfilled-sales KPI, inventory prices, and order totals. The KPI currently receives the unpartitioned API `salesMinor` scalar.
- `src/routes/developer.tsx`: `formatMinor()` derives scaling digits from the current runtime `Intl` currency metadata and divides a numeric amount by that scale. Budget Surplus totals/details currently lack persisted precision and release provenance in their API payloads.
- The merchant order-history SQL wildcard includes persisted `currency_minor_digits`, but this does not resolve the UI defect: the current formatter ignores it and the local `Order` type's optionality is not a substitute for an explicit shared DTO.

Therefore, the coordinated read-model implementation inventory must include the public catalogue, merchant inventory, merchant order history, merchant grouped KPI, owner Budget Surplus totals/details, and stockout referral candidates. These consumers must migrate together to the shared formatter/DTO; no per-view default-two workaround is acceptable.

This is a source inventory only. No UI, API, styling, schema, writer, migration or financial behavior was changed.

## 8. Persisted precision and exact-boundary reconciliation — 2026-11-12

Reviewed `migrations/0184_product_order_currency_precision_snapshot.sql` and the complete current API monetary projection inventory.

- The migration adds `currency_minor_digits` to products and orders, backfills EGP precision as 2 under the historical EGP-only writer contract, and leaves unsupported/non-EGP precision unknown. It enforces product precision immutability and order precision matching/snapshot immutability.
- The migration does **not** persist a currency-definition release identifier. Therefore, existing product/order rows cannot be `verified` under the shared provenance contract solely because `currency_minor_digits` is present. They remain `legacy_unknown` with retained currency/precision and `legacy_missing_release`, until a separately governed release registry exists.
- The current TypeScript `Product` and `Order` API types still represent monetary integer columns as `number`; optional precision fields do not make the amount boundary exact. Read projections need explicit `CAST(... AS TEXT)` and corresponding string DTOs where the SQLite/D1 boundary might otherwise expose numeric values.
- Order placement and fulfillment logic currently reads and computes on numeric safe-integer values under existing database guards. The read-model slice must not casually alter those writer/transaction paths. Keep exact read DTO projection separate from financial write semantics and prove compatibility at the boundary.
- The owner Budget Surplus reader currently returns numeric `amount_minor` values and SQL `SUM(amount_minor)` grouped by currency and bucket only; no persisted precision/release dimensions are projected. Its TAHAWY entries are already returned as exact strings, while their count grouping is not a monetary amount aggregation. The new read contract must preserve the exact TAHAWY string domain and not retrofit currency minor-unit arithmetic onto TAHAWY.
- API order placement replay payloads currently return numeric `totalMinor` without precision metadata in some success branches. This is a separate write/replay response contract concern and must not be silently folded into the read-only migration slice; it requires its own idempotency/replay compatibility review before any change.

The read-model design must therefore separate (a) exact textual read projections, (b) immutable source-time precision, (c) absent release provenance, and (d) existing numeric writer/replay contracts. No runtime behavior is authorized by this reconciliation.

## 9. Owner Budget Surplus aggregation and display audit — 2026-11-12

- `getOwnerBudgetSurplusLedger` returns up to 500 detail rows with `amount_minor` typed as a JavaScript number. Its totals query uses SQLite `SUM(amount_minor)`, grouped only by `currency,bucket_key`; neither precision nor currency-definition release provenance participates in the grouping.
- Existing ledger guards reject fractional and individually unsafe minor-unit entries. This does not prove that the sum of multiple individually safe entries remains within SQLite's signed-integer range or JavaScript's safe-integer range. Aggregate overflow must fail closed; do not assume entry-level constraints make `SUM` safe.
- Detail rows and totals must use exact textual amount transport and context-aware partitioning. A totals implementation must detect overflow and refuse to emit a rounded/coerced number. Until the currency context is verified, totals must remain partitioned as legacy-unknown by the facts actually available; never merge them with verified groups.
- The owner UI currently formats `amount_minor` by deriving precision from the current runtime `Intl` registry and dividing a number by `10 ** digits`. This is not a historical precision source and is not acceptable for immutable ledger display.
- The existing Budget Surplus tests prove rejection of unsafe individual entries, duplicate/immutable entry behavior, allocation caps, and reserve interaction. They do not currently prove aggregate-overflow behavior, multi-precision partitioning, or exact text projection from the owner read endpoint.
- TAHAWY remains a separate text-integer ledger. Its current exact-string projection is directionally correct; do not route it through live-currency precision formatting or SQLite `SUM`.

No runtime changes were made. Any future owner-ledger read migration requires explicit authorization and dedicated aggregate-overflow/partition tests.

## 10. Merchant dashboard aggregation and replay response — 2026-11-12

- `getMerchantDashboard` computes `salesMinor` with one `SUM(orders.total_minor)` for all fulfilled orders owned by a merchant, without grouping by currency, precision, or definition release. This is not a valid monetary total when orders can have different currency contexts. It is also subject to aggregate overflow even if each order amount is individually within the safe-integer range.
- The public product list projection omits `currency_minor_digits`; the merchant product projection also omits it. The merchant order projection uses `orders.*` (so the persisted precision column is present in SQL), but the DTO still treats amounts as numbers and the UI formatter ignores the snapshot.
- The order placement success/replay response paths return `totalMinor` and currency without `currency_minor_digits` or definition provenance. This is an API response-contract gap, but changing it intersects idempotency replay compatibility and remains outside the read-only migration authorization.
- A merchant sales KPI must become context-partitioned totals (or explicitly non-monetary counts) rather than a single scalar. It must never sum different currencies or precision/release contexts together.

No runtime changes were made.

## 11. Commission allocation arithmetic boundary review — 2026-11-12

Reviewed `src/lib/commerce/commission-allocation.ts` and its current arithmetic boundaries.

- The allocation helpers reject negative, fractional, and non-safe-integer input amounts through `Number.isSafeInteger` before converting the accepted input to `BigInt` for rate multiplication and weighted apportionment.
- Weighted allocation converts quotient/remainder values back to `number` only after division by the bounded percentage denominator. The resulting share amounts are bounded by the already validated commission amount. The conservation invariant checks that the three legacy allocation components equal the commission amount.
- Association distribution deduplicates and sorts eligible merchant IDs, uses integer floor division, and computes the undistributed remainder from the pool. Since each reward is non-negative and their mathematical sum cannot exceed the validated pool, the distribution sum remains bounded by the safe pool amount.
- This review found no immediate arithmetic defect in these helper-level boundaries for their current safe-integer input contract. It does **not** establish that SQLite aggregate reads, API numeric transport, historical precision, or currency-context grouping are safe; those remain separate open findings.
- No commission rules, allocation code, writer path, or financial data were changed.

## 12. Referral distribution arithmetic and ancestry-boundary review — 2026-11-12

Reviewed `referral-distribution.ts`, `referral-settlement-plan.ts`, and the ancestry resolver/validator.

- Referral pool inputs are checked as non-negative safe integers before apportionment. Tree weighting and numerator/remainder arithmetic use `BigInt`; integer shares are converted to `number` only after division. The sum of shares is bounded by the validated pool and checked against the conservation invariant.
- Equal transaction-referral distribution uses floor division; its distributed amount cannot exceed the validated pool, and the remainder is explicit.
- TAHAWY tree distribution remains a separate `bigint` path with an exact conservation invariant.
- The canonical ancestry validator enforces `MAX_VERIFIED_REFERRAL_ANCESTRY_DEPTH = 32`. However, the exported distribution helper and settlement-plan builder accept caller-supplied ancestry arrays without independently enforcing that same maximum. Current server resolution is expected to supply verified, bounded paths, but this is an implicit trust boundary. A future implementation slice should either validate the 32-node cap at the settlement-plan boundary or encode a validated ancestry type so unbounded arrays cannot reach the exponential-weight helper.
- No evidence in this review establishes a money arithmetic overflow defect in the bounded referral paths. SQL aggregate and read-model risks documented elsewhere remain open.
- No runtime code, referral eligibility, commission percentages, ledgers, or payout behavior changed.

## 13. Referral ancestry depth compatibility — confirmed cross-module mismatch — 2026-11-12

A deeper source trace refined the earlier ancestry-boundary note:

- The production ancestry loader `loadVerifiedReferralAncestry` independently caps a chain at 64 edges and explicitly accepts an exactly 64-edge chain after reading the terminal root cursor.
- The referral settlement path-contribution builder rejects any `depthFromRoot > 52`.
- The settlement planner's geometric weighting helper can calculate the 53rd–64th levels using `BigInt`, and the loader can return those paths as verified. The path-contribution builder then rejects depth indices 53–63. Therefore an ancestry accepted by the loader and planner can fail later during settlement path materialization. This is a liveness/consistency defect at the module boundary, not evidence of an incorrect payout; the path builder fails closed.
- The 32-edge cap in the separate legacy `referral-ancestry.ts` resolver is not the production loader's active bound; the production loader imports `referral-ancestry-resolver.ts` and uses its own 64-edge cap. Earlier documentation implying a single shared 32-edge cap is superseded by this exact trace.
- Existing loader tests cover exactly 64 and reject 65; path-contribution tests cover malformed depth but do not establish compatibility at the loader's 64-edge boundary.
- Required resolution before expanding this route: choose one canonical maximum and enforce it consistently in loader, planner, snapshot validation, and path-contribution materialization, with integration tests at max and max+1. Do not simply raise the path builder limit without reviewing the numeric `weight_numerator` persistence/SQL schema and downstream consumers.
- No runtime code, eligibility, payout, or ledger behavior changed.

### 13.1 Persisted schema confirms the 52-edge settlement ceiling

Further inspection of migration `0148_referral_tree_path_contributions.sql` confirms that the 52-level materialization ceiling is deliberate and persisted:

- `depth_from_root` is constrained to 0–52.
- `weight_numerator` is constrained to 1–4,503,599,627,370,496 and must equal `1 << depth_from_root`.
- The TypeScript materializer mirrors the same depth and safe-integer weight ceiling.
- The production ancestry loader's 64-edge acceptance therefore exceeds both the TypeScript materializer and database schema's accepted range. A 53–64-edge chain can pass attribution resolution and snapshot construction but cannot be persisted as path-contribution evidence.
- The safe architectural correction is to align the production loader and snapshot boundary to the existing 53-node maximum (depth index 0–52), unless a separately approved schema evolution is justified. Raising the database ceiling is not a harmless code-only change and is not authorized here.
- The next implementation authorization should include boundary tests for 52 accepted edges and 53 rejected edges at loader, snapshot, materializer, and SQLite migration/trigger layers.

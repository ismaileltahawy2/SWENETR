# Foreign-Currency Product Price Display — Architecture Contract

**Date:** 2026-11-06  
**Status:** Owner-approved purpose boundary; architecture documented; production source and runtime implementation not approved.  
**Related decisions:** `FX-DISPLAY-ONLY-OWNER-DECISION.md`, `FX-DISPLAY-ONLY-IMPLEMENTATION-TRACKER.md`.

## 1. Owner-approved purpose

FX is required only to show a customer an indicative equivalent of a product/deal price in the customer's selected home/display currency when that currency differs from the deal currency.

FX is not required for commission calculation, commission reporting, financial reporting, reserve accounting, wallet accounting, settlement or payout. Commission and every entitlement remain in the deal currency. Financial totals remain partitioned by currency; unlike currencies must never be summed.

## 2. Three distinct currency concepts

The implementation must not overload one currency field for three separate concepts:

1. **Product/deal currency** — the currency in which the merchant's canonical listed price is stored and the deal is denominated. The existing approved pricing policy says the authoritative transaction currency is the legally applicable local currency for the country/place where the deal is concluded. Preserve that rule unless the owner changes it explicitly.
2. **Customer display currency** — the customer's chosen/home currency used only for the secondary indicative display. It is not a transaction, collection, settlement or payout currency. It may differ from the deal currency.
3. **Precision context** — the approved minor-unit digits and provenance for the original financial amount, separately from presentation rounding for the converted display equivalent.

The converted display equivalent must never overwrite the merchant's original amount/currency or become the order amount. The order's currency snapshot remains the product/deal currency. The commission basis, 2.5% commission, 50/20/20/10 allocation, reserves, ledgers and payout obligations all remain in that same deal currency.

## 3. Current repository facts (verified source inspection)

- `products` stores `price_minor` and `currency`; `orders` stores `unit_price_minor`, `total_minor` and `currency` (migration `0002_commerce_core.sql`).
- Product creation in `src/lib/api/commerce.functions.ts` currently accepts a decimal `price`, validates/converts it with two digits, and hardcodes `currency='EGP'`.
- `placeOrder` currently rejects every product whose currency is not EGP before stock reservation. The rejection is an application guard, not a schema-level restriction.
- The order insert snapshots the product currency into `orders.currency`; the product stock update also checks the same currency and price to protect against a stale listing.
- Migration `0050_commerce_currency_code_shape.sql` checks only three uppercase letters. It does not prove that a code is an assigned ISO 4217 currency or that its precision is authoritative.
- `src/lib/commerce/currency-minor-units.ts` resolves runtime digits from JavaScript `Intl`/ICU. It is not a pinned, approved financial registry.
- The public storefront's `money()` currently formats EGP from two digits and renders non-EGP as raw minor units with an explicit “precision unknown” label. There is no customer display-currency preference or indicative FX display path in the inspected storefront.
- The order modal and commission preview currently allow calculation only for EGP. This is consistent with the server-side EGP-only guard.
- Commission allocation code is separate from FX. The active owner-approved commission policy is 2.5% of eligible gross sale value with 50% project / 20% registration referral tree / 20% merchant transaction referral / 10% Association. The buyer bears the commission separately; it is not embedded in the merchant-listed price.

This is a repository-source inspection at the branch head recorded with this document. It does not prove the absence of external integrations or operational writers.

## 4. Display behavior contract

- Display the canonical merchant/deal amount and currency as the primary price.
- When an explicitly configured customer display currency differs, show a secondary value such as “approximately [amount] [currency]”.
- Label the secondary amount as indicative/approximate; never label it as the amount payable.
- Preserve the quote's source identifier, base/quote pair, rate, observed/effective timestamp, retrieval timestamp, and freshness classification in the display read model.
- A stale, missing, unsupported or unlicensed quote means show the original price only. Do not silently reuse a stale rate, infer a 1:1 rate, or fabricate an equivalent.
- Use a customer-selected display-currency preference (or a verified, explicitly stored customer-country preference mapped to a currency). Do not use IP, device language or UI locale as a settlement-currency decision.
- Presentation rounding is separate from transaction arithmetic and must never be fed into an order, commission, reserve, wallet, or payout writer.
- Do not write a display quote into `currency_conversions` or any financial ledger. Do not mutate product/order snapshots when the quote refreshes.

## 5. FX source boundary

Frankfurter v2 remains a zero-cost evaluation candidate for indicative display rates only; it is not approved for production. The observed USD/EGP sample discrepancy against the CBE official midpoint is a reason to evaluate source suitability, not to assume blended rates are accurate enough. CBE series and SIX currency metadata remain subject to their own access/reuse/licensing checks. No API key, paid plan, ingestion job, provider contract, or production source is approved by this document.

The rate source and currency-precision registry are separate authorities:
- An FX provider supplies an observed exchange rate and its timestamps/source evidence.
- A currency metadata authority supplies code validity and minor-unit precision.
Neither substitutes for the other.

## 6. Financial and historical invariants

- Deal currency is fixed at order creation and copied from the canonical product/deal price under the existing place-of-sale currency rule.
- The commission calculation and all four commission components use that exact currency and gross eligible amount.
- Financial reports group by currency; no FX-normalized commission or synthetic cross-currency total is created.
- Historical orders, commission allocations, accruals and conversion rows remain immutable. No retroactive rewrite or automatic cash movement.
- The existing fulfilled-order financial reporting FX endpoint remains disabled. Historical conversion rows remain readable; they are not repurposed as product display quotes.

## 7. Implementation sequence and gates

1. Complete and approve the versioned currency-code/minor-unit registry and licensing/reuse basis for the currencies actually supported. Do not seed a production registry from unlicensed or unverified data.
2. Extend product creation to accept only currencies present in the approved active registry, and persist original currency, minor digits and registry release as immutable product-price context. Keep EGP behavior backward compatible.
3. Extend order creation to snapshot the product/deal currency, original unit and gross amounts, minor digits, registry release, and commission policy/rate versions. Preserve idempotency, stock reservation, stockout routing, and order/commission currency equality.
4. Implement customer display-currency preference and a separate display-only quote/read path. It must not use financial conversion writes.
5. Define source licensing, pair coverage, rate freshness/max age, refresh cadence, stale/missing fallback, source timestamp display, and presentation rounding before enabling live quotes.
6. Add tests for currency registry allow/deny, precision mismatch, safe integer bounds, exact product/order currency snapshot, stale quote fallback, customer preference changes, quote refresh without financial writes, and commission/ledger currency invariants.
7. Verify populated-database migrations and exact-head CircleCI. No production deployment or provider ingestion without separate approval.

## 8. Explicitly unresolved owner decision

The existing policy fixes the deal currency to the legally applicable local currency at the place where the deal is concluded, while the new display policy refers to the customer's home/display currency. Those currencies can differ. The architecture above keeps them separate and preserves the existing place-of-sale rule. If the owner intends the merchant to list a product in a foreign currency and have that foreign amount itself become the deal basis, that would change the existing transaction-currency policy and must be decided explicitly before implementation. Do not silently reinterpret “customer's country currency” as the deal currency.

## 9. Non-actions

No product/order currency guard, schema, financial record, historical snapshot, commission rule, settlement, payout, FX provider, rate ingestion, display quote, or deployment is changed by this architecture document.


## 10. Additional database-level EGP-only guard confirmed — 2026-11-06

A deeper commission-snapshot migration audit found a second, independent barrier beyond the application `placeOrder` check: migration `0153_buyer_paid_commission_order_snapshot.sql` has both an order-insert guard and a fulfillment guard that require `NEW.currency IS NOT 'EGP'` to be false (i.e. require EGP). The guard validates the current buyer-paid 250bp commission snapshot and will reject non-EGP orders even if an application check is removed. Migration `0154_commission_allocation_order_snapshot_guard.sql` also enforces order/allocation currency equality.

Therefore, future non-EGP deal support requires a coordinated, forward-only database migration that replaces the EGP-specific constraints with approved registry/version/precision checks while preserving the 2.5% buyer-paid snapshot invariants, immutable order facts, order/allocation currency equality, and historical legacy rows. Never edit migration 0153 in place or bypass its triggers. Add clean-schema and populated-database tests for both the old EGP path and newly approved non-EGP paths before activation.


## 11. Commission path currency propagation audit — 2026-11-06

The inspected commission calculation and ledger code is largely currency-parametric once it receives a valid deal amount in integer minor units:

- `calculateBuyerPaidCommissionOrderPrice` and `calculateCommissionMinor` calculate from integer gross minor units and do not perform FX conversion.
- The fulfillment writer copies `order.currency` into `commission_allocations`, component accruals, Association rewards and surplus records.
- The inspected schema guards require child referral/Association/component currency to match the parent allocation, and migration `0154` requires allocation currency to match the order.
- TAHAWY accruals preserve the currency context; the helper's fixed TAHAWY-per-minor-unit factor is not an FX conversion and does not authorize combining different currencies.

This is a useful foundation, not proof of end-to-end non-EGP readiness. The order writer still rejects non-EGP, migration `0153` hardcodes EGP in insert and fulfillment guards, and product/order/commission source snapshots do not yet carry an approved precision-registry release. These are the controlling blockers. No commission arithmetic or ledger writer was changed.


## 12. Merchant UI and customer preference audit — 2026-11-06

The merchant dashboard product form submits a numeric `price` only; it has no currency selector. The server action then converts with two digits and persists EGP. The public language selector/locale is presentation language only and is not a customer display-currency preference. The inspected initial `users` table contains identity/contact/role fields only, and no display-currency preference field was found in the inspected migrations/API. Consequently, both merchant-side product currency selection and customer-side display-currency preference are missing UI/data contracts; neither can be solved by adding an FX display component alone.

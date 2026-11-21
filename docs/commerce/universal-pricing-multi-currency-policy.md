# SWENETR Universal Pricing and Multi-Currency Commission Policy

> **Current controlling FX boundary (2026-11-07):** the owner-approved current scope is indicative product-price display only. FX must not be used for commissions, reports, reserves, wallets, settlement, or payout. Customer display currency must be explicitly selected; it is not inferred from country, IP, address, locale, or device language. No display quote source is production-approved. Default future method is a rights-cleared direct provider-published pair only; no blended, inverse, pivot, gold bridge, or derived cross-rate is enabled by default. Historical sections below describing reporting/comparison conversions, gold fallbacks, or cross-rate hierarchies are not current implementation authority. Foreign-currency commerce remains separately gated and EGP-only in current code.



Status: approved product rule; implementation requirements for the commerce and financial architecture.

## 1. Merchant-listed price and commission are separate (owner decision, 2026-10-25)

The customer-facing product price must be the exact price recorded by the merchant. SWENETR must not automatically add its 1% commission to the listed price or show that commission as a checkout markup. Record the merchant-listed unit price and the customer payable total as separate order facts even when they are numerically equal.

Calculate SWENETR's 1% commission separately from the eligible gross sale value, in integer minor units, and record it through the isolated commission-allocation ledger. This pricing decision changes the customer-facing amount, not the approved commission rate, the 50/40/10 allocation, the commission ledger, or the order's immutable financial snapshots. Historical orders retain their recorded price and commission basis; do not rewrite them to match the current rule.

If a product is displayed or sold through an external marketplace, that marketplace's own commission, fees, display rules, and checkout policy remain separate and must not be silently conflated with SWENETR's commission.

## 2. Transaction price is local to the place of sale

Every completed deal has one authoritative transaction currency: the legally applicable local currency for the country/place where the deal is concluded. This rule applies across all product categories and regardless of the product's country of manufacture, seller's country, buyer's country, or the country where a merchant account was created.

The transaction records must preserve the original amount and currency. Do not silently rewrite the agreed price into a different currency.

## 3. Commission is calculated from the original transaction amount

SWENETR's current commission rule is 1% of gross eligible sales value. Calculate the commission first in the transaction currency using integer minor units and the existing rounding rule. The order, allocation, and commission record must agree on the original currency and gross amount.

A foreign-currency order is not invalid merely because it is not EGP. The integrity guard must reject a currency mismatch between the accepted order and its allocation, not reject every non-EGP currency.

## 4. Conversion priority and immutable evidence

For reporting, comparison, or a separately authorized settlement representation, use this priority:

1. A verified direct exchange-rate quote for the source/target pair, applicable to the required effective time.
2. **Fine-gold reference fallback** when no usable verified direct quote is available and documented gold reference prices exist for both currencies at the same effective instant.
3. A verified cross-rate calculated from documented FX quotes, where the path and every quote are retained, when neither a usable direct quote nor a valid gold reference is available.
4. If none of the above is available or verifiable, mark conversion unavailable and require review. Never invent a rate, assume 1:1, or silently use a stale quote.

The gold fallback values both currencies against the same gram of fine gold, then derives the ratio. Each snapshot records currency, minor-unit precision, gold purity, price per gram, source/reference, effective timestamp, and capture timestamp. The conversion records the two exact snapshot IDs, original and converted amount, purpose, rounding rule, and rule version.

The gold reference is a **valuation bridge**, not an instruction to buy, sell, transfer, or settle in physical gold. Gold prices may include local premiums, taxes, restrictions, and market differences; therefore this fallback must be clearly labeled and must not be represented as an official fiat FX quote. For financial settlement, it may be used only if the applicable legal/compliance and settlement policy explicitly permits it; otherwise it is for comparison/reporting and the transaction must be held for review.

## 5. Conversion is separate from the transaction and commission

When a commission, balance, report, comparison, or settlement must be represented in another currency, persist an immutable conversion snapshot. Never change the original order amount/currency or the original-currency commission. A later quote creates a new conversion record, never an edit to an old one.

Never compare raw numeric amounts in different currencies as though they were the same unit. Convert both values to a common comparison currency and display the currency, method (direct, gold-reference, or cross-rate), source snapshots, and effective timestamp.

## 6. Examples

- A phone sold in the United States for USD: record the deal in USD and calculate the 1% commission in USD. If Egyptian reporting requires EGP, use a verified USD/EGP quote; if unavailable, try same-time documented fine-gold reference prices, then an auditable cross-rate.
- A car sold in Egypt for EGP: record the deal in EGP and calculate the commission in EGP. If Saudi reporting requires SAR, use a verified EGP/SAR quote first; if unavailable, use the documented gold reference, then an auditable cross-rate.

## 7. Required invariants

1. The customer payable amount equals the merchant-listed price multiplied by quantity; SWENETR commission is calculated separately and is not automatically added to checkout.
2. Exactly one transaction currency is authoritative per deal.
3. The accepted order and its commission allocation must have identical commission-basis amount and currency.
4. Commission arithmetic and conversion arithmetic use integer minor units and deterministic integer/rational math; no binary floating-point money arithmetic.
5. FX conversion never changes the original transaction facts or commission basis.
6. Cross-currency conversions retain source, timestamp, direction, rounding method, and exact immutable snapshot IDs.
7. Gold fallback requires two positive, documented fine-gold reference prices with matching effective timestamps and known minor-unit precision.
8. Gold fallback must be labeled as such and must not silently be treated as a fiat FX quote or physical-gold settlement instruction.
9. Missing or unverifiable reference data never becomes a zero rate or an implicit 1:1 rate.
10. Reports label each amount with its currency; consolidated totals state the reporting currency and rate-selection policy.

## 8. Implementation sequence

- Keep order/commission currency-consistency checks; they protect the integrity of a single deal.
- Ensure accepted orders support validated ISO 4217 currency codes rather than a hard-coded EGP-only assumption.
- Maintain immutable direct/cross FX snapshots and source metadata.
- Maintain immutable gold reference price snapshots and conversions as the second-priority valuation bridge, after a direct FX quote and before a cross-rate.
- Enforce conversion arithmetic in deterministic integer helpers and test direction, rounding, overflow, missing/stale rates, snapshot mismatch, and multi-step/cross-rate conversion.
- Do not enable any settlement path until its legal, compliance, source freshness, and authorization requirements are explicit and tested.

This policy does not authorize changing the approved 1% commission rate or the existing 50/40/10 commission split; it defines how transaction currencies and foreign-currency representations are handled.


## Owner-approved superseding amendments — 2026-11-06

The following amendments supersede conflicting earlier statements in this document. The original sections are retained as historical design context and must not be used as the current implementation authority where they conflict with these amendments or the controlling documents listed below.

### Current commission rule — launch-only activation (2026-11-21 clarification)

- The owner-approved rate for future qualifying transactions is **2.5% (250 basis points)** of eligible gross sale value, replacing the former 1% rate.
- The component split is **50% project / 20% registration referral tree / 20% merchant transaction referral / 10% Association**, applied to the 2.5% total. This rate-only correction preserves the existing implementation and versioned snapshots; the separate referral-pool conflict in `docs/SWENETR-OWNER-POLICY-RECONCILIATION-ADDENDUM-20261117.md` remains open and is not resolved or reallocated here.
- This is a policy/configuration replacement only. SWENETR is not launched; no qualifying sales/completed transactions have occurred and no commission has been collected. No historical restatement, correction entry, receivable, reserve, buyer price difference, project charge, or backdated entitlement is due or authorized.
- The buyer-pays-separate-commission choice is dormant until explicit launch. Before launch, do not add a commission to checkout or merchant-listed price, charge the buyer, or create any commission-related financial entry. After launch, the buyer-pays rule may be applied through the already-approved order snapshot architecture.
- Controlling implementation/policy references: `docs/MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md`, `docs/COMMISSION-ENTITLEMENT-CORE.md`, and `docs/BUYER-PAID-COMMISSION-ORDER-SNAPSHOT-CONTRACT.md`.

### FX is display-only

- FX is used only to show the customer an indicative equivalent of the product/deal price in the customer's selected/home display currency.
- FX is not used for commission calculation, commission or financial reporting, reserve accounting, wallet accounting, settlement or payout. Commission and every entitlement remain in the underlying deal currency; reports keep totals separated by currency.
- The original product/deal amount and currency remain canonical. The converted equivalent is approximate, secondary, non-binding and cannot change checkout amount, order currency, commission basis or any financial ledger.
- The existing transaction-currency rule in section 2 remains: the authoritative deal currency is the legally applicable local currency for the country/place where the deal is concluded. Customer display currency is a separate presentation preference and must not be silently substituted for deal currency.
- The former direct → gold → cross-rate hierarchy in section 4 was written for reporting/comparison/settlement representations. It is not an active financial reporting requirement under the owner's new FX scope. Any future product-display source hierarchy must be separately evaluated and approved for display accuracy and licensing; no source is currently production-approved.
- The legacy fulfilled-order reporting FX endpoint is disabled. Historical conversion rows remain immutable and are not reused as product-display quotes.

The detailed current boundary and implementation sequence are in `docs/FX-DISPLAY-ONLY-OWNER-DECISION.md`, `docs/FOREIGN-CURRENCY-PRODUCT-DISPLAY-ARCHITECTURE.md`, and `docs/FX-DISPLAY-ONLY-IMPLEMENTATION-TRACKER.md`. The current code remains EGP-only for product creation and order placement until the currency registry and multi-currency contract gates are completed.

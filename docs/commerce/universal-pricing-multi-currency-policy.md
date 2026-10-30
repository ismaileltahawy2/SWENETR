# SWENETR Universal Pricing and Multi-Currency Commission Policy

Status: approved product rule; implementation requirements for the commerce and financial architecture.

## 1. Merchant-listed price and commission are separate (owner decision, 2026-10-25; party-fee update 2026-10-30)

The customer-facing product price must be the exact price recorded by the merchant. SWENETR must not silently fold its commission into the merchant-listed product price. The buyer-side commission is a separate disclosed checkout line; record the merchant-listed unit price, product subtotal, buyer fee, and expected payable total as separate facts.

Calculate SWENETR's commission separately from eligible gross sale value using the current party-paid rates in Section 3. The standard-sale internal allocation is 50/20/20/10 and applies once to the combined fee pool. Historical orders retain their recorded price and commission basis; do not rewrite them to match the current rule.

If a product is displayed or sold through an external marketplace, that marketplace's own commission, fees, display rules, and checkout policy remain separate and must not be silently conflated with SWENETR's commission.

## 2. Transaction price is local to the place of sale

Every completed deal has one authoritative transaction currency: the legally applicable local currency for the country/place where the deal is concluded. This rule applies across all product categories and regardless of the product's country of manufacture, seller's country, buyer's country, or the country where a merchant account was created.

The transaction records must preserve the original amount and currency. Do not silently rewrite the agreed price into a different currency.

## 3. Commission is calculated from the original transaction amount

Current owner-approved rates (2026-10-30): standard completed sale = 2.5% total (1.25% buyer + 1.25% seller); completed auction = 10% total (5% buyer + 5% seller), replacing rather than stacking with the standard fee. Calculate the single total fee in the transaction currency using integer minor units, round it once using half-up rounding, then split equally with any indivisible minor unit assigned to the buyer. Buyer fee + seller fee must equal the single total commission. The order and allocation must agree on the original currency and gross amount. Auction internal allocation is separately gated and not inferred from the standard-sale split.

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

- A phone sold in the United States for USD: record the deal in USD and calculate the 2.5% standard-sale commission in USD, split 1.25% to each party. If Egyptian reporting requires EGP, use a verified USD/EGP quote; if unavailable, try same-time documented fine-gold reference prices, then an auditable cross-rate.
- A car sold in Egypt for EGP: record the deal in EGP and calculate the 2.5% standard-sale commission in EGP, split 1.25% to each party. If Saudi reporting requires SAR, use a verified EGP/SAR quote first; if unavailable, use the documented gold reference, then an auditable cross-rate.

## 7. Required invariants

1. The merchant-listed product subtotal equals listed unit price multiplied by quantity; the buyer-side commission is shown as a separate fee line and the seller-side fee is separately recorded.
2. Exactly one transaction currency is authoritative per deal.
3. The accepted order and its commission allocation must have identical commission-basis amount and currency.
4. Commission arithmetic and conversion arithmetic use integer minor units and deterministic integer/rational math; no binary floating-point money arithmetic.
5. FX conversion never changes the original transaction facts or commission basis.
6. Cross-currency conversions retain source, timestamp, direction, rounding method, and exact immutable snapshot IDs.
7. Gold fallback requires two positive, documented fine-gold reference prices with matching effective timestamps and known minor-unit precision.
8. Gold fallback must be labeled as such and must not silently be treated as a fiat FX quote or physical-gold settlement instruction.
9. Missing or unverifiable reference data never becomes a zero rate or an implicit 1:1 rate.
10. Reports label each amount with its currency; consolidated totals state the reporting currency and rate-selection policy.
11. Standard-sale buyer fee + seller fee equals one 2.5% commission pool; auction buyer fee + seller fee equals one 10% pool and never stacks with standard commission.

## 8. Implementation sequence

- Keep order/commission currency-consistency checks; they protect the integrity of a single deal.
- Ensure accepted orders support validated ISO 4217 currency codes rather than a hard-coded EGP-only assumption.
- Maintain immutable direct/cross FX snapshots and source metadata.
- Maintain immutable gold reference price snapshots and conversions as the second-priority valuation bridge, after a direct FX quote and before a cross-rate.
- Enforce conversion arithmetic in deterministic integer helpers and test direction, rounding, overflow, missing/stale rates, snapshot mismatch, and multi-step/cross-rate conversion.
- Do not enable any settlement path until its legal, compliance, source freshness, and authorization requirements are explicit and tested.

The 2026-10-30 party-fee decision supersedes the historical 1% rate and 50/40/10 split for new policy-versioned standard sales. The standard internal allocation remains 50/20/20/10. The current runtime/schema still implements legacy 1% until the v2 migration is complete; no live collection or settlement is enabled. This document defines how transaction currencies and foreign-currency representations are handled.

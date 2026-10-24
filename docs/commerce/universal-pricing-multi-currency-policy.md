# SWENETR Universal Pricing and Multi-Currency Commission Policy

Status: approved product rule; implementation requirements for the commerce and financial architecture.

## 1. Transaction price is local to the place of sale

Every completed deal has one authoritative transaction currency: the legally applicable local currency for the country/place where the deal is concluded. This rule applies across all product categories and regardless of the product's country of manufacture, seller's country, buyer's country, or the country where a merchant account was created.

The transaction records must preserve the original amount and currency. Do not silently rewrite the agreed price into a different currency.

## 2. Commission is calculated from the original transaction amount

SWENETR's current commission rule is 1% of gross eligible sales value. Calculate the commission first in the transaction currency using integer minor units and the existing rounding rule. The order, allocation, and commission record must agree on the original currency and gross amount.

A foreign-currency order is not invalid merely because it is not EGP. The integrity guard must reject a currency mismatch between the accepted order and its allocation, not reject every non-EGP currency.

## 3. Conversion is a separate, auditable operation

When a commission, balance, report, comparison, or settlement must be represented in another currency, convert using a documented official/reference exchange-rate source applicable to the relevant currencies and timestamp. Persist an immutable conversion snapshot with at least:

- source currency and target currency;
- original amount and converted amount, each in integer minor units;
- quoted rate and its direction (target major units per one source major unit);
- rate source/provider and source reference, where available;
- rate timestamp/effective date and the time the system captured it;
- conversion/rounding rule and version.

Never compare raw numeric amounts in different currencies as though they were the same unit. Convert both values to a common comparison currency using rate snapshots appropriate to the comparison and display the currency and timestamp.

If an official rate is unavailable, stale, ambiguous, or cannot be verified, fail closed for financial settlement and mark the conversion unavailable for review. Do not invent a rate or silently fall back to an arbitrary market quote. A later rate change must not mutate a previously recorded transaction or historical conversion snapshot; a new conversion is a new record.

## 4. Examples

- A phone sold in the United States for USD: record the deal in USD and calculate the 1% commission in USD. If Egyptian reporting or settlement requires EGP, convert that commission using a documented USD/EGP rate snapshot.
- A car sold in Egypt for EGP: record the deal in EGP and calculate the commission in EGP. If Saudi reporting or settlement requires SAR, convert it using a documented EGP/SAR (or auditable cross-rate) snapshot.

## 5. Required invariants

1. Exactly one transaction currency is authoritative per deal.
2. The accepted order and its commission allocation must have identical gross amount and currency.
3. Commission arithmetic is performed in integer minor units; no binary floating-point money arithmetic.
4. FX conversion is distinct from commission calculation and does not change the original transaction facts.
5. Cross-currency comparisons and settlements must retain the rate source, rate timestamp, conversion direction, and rounding method.
6. Missing or unverifiable FX data must never be treated as a zero rate or an implicit 1:1 rate.
7. Reports must label each amount with its currency; consolidated totals must state the reporting currency and rate policy.

## 6. Implementation sequence

- Keep order/commission currency-consistency checks; they protect the integrity of a single deal.
- Ensure accepted orders support validated ISO 4217 currency codes rather than a hard-coded EGP-only assumption.
- Add an exchange-rate provider interface with source metadata and immutable rate snapshots.
- Add deterministic integer/rational conversion helpers and tests for direction, rounding, overflow, missing rates, stale rates, and multi-step/cross-rate conversion.
- Add settlement/reporting flows only after their rate-source, effective-time, and rounding rules are explicit and tested.

This policy does not authorize changing the approved 1% commission rate or the existing 50/40/10 commission split; it defines how transaction currencies and foreign-currency representations are handled.

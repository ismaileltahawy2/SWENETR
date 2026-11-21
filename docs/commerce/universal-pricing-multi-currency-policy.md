> **Owner clarification — 2026-11-21 (controls over this dated audit/design):** No sales or completed transactions have occurred. The only active commission policy is **2.5% (250bp) of eligible gross sale value**, applied prospectively from SWENETR public launch beginning with the first transaction, with the existing **50/20/20/10** allocation. No retroactive 1.5% difference, historical buyer receivable, project liability, ledger correction, reserve adjustment, or collection is required or authorized. Any 1% / 100bp / 50-40-10 content below is historical policy, schema-migration compatibility, or synthetic test evidence only; it is not an active procedure and must not be used for new transactions.

# SWENETR Universal Pricing, Commission and Currency Policy

**Status:** Current owner-approved policy baseline; supersedes the earlier 1% / 50-40-10 wording in this document.  
**Policy checkpoint:** 2026-11-11  
**Implementation status:** The new commission accrual calculation is 2.5% with 50/20/20/10 allocation. The owner confirms no sales have occurred; the rate applies from public launch beginning with the first transaction. Retroactive reconciliation is not applicable. Buyer-fee collection remains a separate future checkout/payment workflow and is not enabled by this policy.

## 1. Merchant-listed price and buyer-paid commission are separate

The merchant-listed product price is the merchant's exact entered price. SWENETR must not silently fold its commission into that listed price or disguise the fee as a merchant price change.

The buyer bears SWENETR's commission as a separately disclosed fee. The buyer-facing order/checkout must distinguish:
- merchant-listed subtotal (unit price × quantity);
- SWENETR commission, calculated separately from the eligible gross sale value;
- the combined amount due from the buyer, only when a legally approved collection workflow is enabled.

The commission must be visible as a separate line item and attributable to SWENETR. Do not alter the merchant's listed unit price to collect it. External marketplace fees, commissions and checkout policies remain separate and must not be conflated with SWENETR's commission.

**Current implementation boundary:** the present request-only order flow records the merchant-listed subtotal and commission basis, but it does not collect the commission or complete payment. Its `payableTotalMinor` currently equals the listed subtotal. Do not represent buyer-fee collection as implemented or enabled until the dedicated payment/checkout workflow, legal review, reconciliation and CI gates are complete.

## 2. Current commission rate and effective scope

SWENETR commission is **2.5% (250 basis points) of gross eligible sale value**, not profit. Calculate it from the original transaction amount in integer minor units using deterministic rounding. The gross basis is the merchant-listed sale subtotal recorded for the order; the commission is not a percentage of merchant profit.

The 2.5% policy supersedes all former 1% calculations, approvals, defaults and active procedures. It applies prospectively from public launch beginning with the first transaction; no historical sales exist to correct.

Historical source facts must remain auditable and immutable. Do not overwrite an original order, allocation, payout, reserve or reward row to simulate retroactivity. The historical retroactive proposal below is superseded and is not an active implementation requirement. through an owner-approved, idempotent reconciliation/compensating-entry workflow that:
- identifies eligible historical transactions and their original gross basis/currency;
- calculates the 2.5% target and explicit delta against amounts already accrued/settled/reversed;
- reconciles the delta across the applicable component ledgers without double counting;
- preserves the original 1% allocation and its evidence as a historical fact;
- records adjustment reason, source snapshot, actor, approval, idempotency key, timestamp and reversal linkage;
- distinguishes settled, held, cancelled, refunded, disputed and reversed transactions.

**Implementation gap:** migration 0151 and its tests currently preserve historical 1% rate snapshots and enforce 2.5% only for new allocations. The retroactive adjustment workflow is not implemented. This is a known gap, not a completed policy migration. No historical financial write or recalculation is authorized by this document alone.

## 3. Commission distribution

The total commission is distributed as follows:

| Component | Share of commission | Basis |
|---|---:|---|
| SWENETR project | 50% | Project share |
| Vertical referral tree | 20% | Verified merchant registration ancestry |
| Horizontal transaction referral | 20% | Verified referring merchants in the transaction route |
| Association | 10% | Eligible merchants matching the exact verified canonical product |

The two referral components are independent. The vertical tree is merchant-only; customer accounts do not earn referral rewards. The horizontal transaction referral is tied to the actual transaction route, not referral-code ancestry. The final executing/receiving merchant is not paid a horizontal referral reward for executing the transaction.

If only one referral path is eligible, that path may receive the entire 40% referral pool, subject to its own approved allocation and evidence rules. If neither path has an eligible claimant, the unearned amount is routed to SWENETR under the applicable Budget Surplus rules. No referral amount may be counted twice.

The Association pool is distributed equally among eligible merchants for the exact same verified canonical product and specifications, excluding the seller. Eligibility requires at least three fulfilled sales of that exact canonical product by the receiving merchant. Stockout alone does not create Association entitlement. Exact pool conservation, indivisible remainder and surplus treatment must be explicit in the ledger.

The component split is versioned and immutable for each allocation. New accruals use `commission-split-v2-50-20-20-10`; the former 50/40/10 split is historical compatibility only and must not be used for new allocations.

## 4. Transaction currency and immutable commercial snapshots

Each completed transaction has one authoritative transaction currency: the legally applicable local currency for the place where the deal is concluded, subject to the platform's approved operating scope. Preserve the original transaction amount and currency. Do not silently rewrite the agreed price into another currency.

The order records its merchant-listed unit price, quantity, subtotal, commission basis and currency. The commission allocation must match the order's original gross basis and currency. Later product price/currency changes apply only to new orders; they must not rewrite existing orders or their descendants.

Every order/allocation must retain its exact original sale basis and source evidence. Product price changes must not rewrite existing order snapshots. No retroactive commission delta is in scope because no sales have occurred.

## 5. Foreign-currency display conversion

FX conversion is for displaying a foreign-currency product's indicative value in the buyer's home currency. It is not part of commission calculation, commission allocation or commission reporting.

- Commission reports remain in the transaction's original currency. Do not convert commission reports using FX rates.
- The initial free/government source for USD↔EGP display conversion is the Central Bank of Egypt public data, subject to source freshness and verifiability.
- Additional reliable free sources may be evaluated later, but no source is silently substituted. Every displayed conversion must identify its source, pair, direction, effective/captured time, rate snapshot and rounding method.
- If no usable verified rate exists, show the original currency and mark the home-currency display as unavailable; never invent a rate, assume 1:1 or silently use stale data.
- Display conversion is indicative and does not change the transaction currency, listed price, commission basis, wallet balance or amount legally owed.

The previous fine-gold valuation fallback is not an approved active conversion path under this current policy. Do not use gold reference prices as a substitute for the approved USD↔EGP display source without a separate explicit owner decision and legal/accounting review.

## 6. Immutable conversion evidence and disabled settlement conversion

A foreign-currency display conversion must use an immutable FX snapshot and deterministic integer/rational arithmetic. Persist the source and target currencies, source/target amounts, their minor-unit digits, rate snapshot ID, effective/captured timestamps, rounding rule and conversion-rule version.

A later rate creates a new conversion record; it never edits an existing snapshot or conversion. Do not compare raw numeric amounts in different currencies as if they shared a unit.

Conversion recording is not money movement. A conversion row with a settlement purpose is not permission to release, transfer, pay or settle funds. Settlement conversion remains blocked until its separate legal, compliance, accounting, authorization and reconciliation workflow is explicitly approved and tested.

## 7. Required invariants

1. Merchant-listed unit price is never silently changed to include SWENETR commission.
2. Buyer-paid commission is separately disclosed and charged only through an approved, enabled collection workflow.
3. Commission rate is 2.5% of gross eligible sale value, not profit.
4. New commission allocation uses 50/20/20/10 and exact minor-unit arithmetic.
5. The 2.5% rate applies from launch; no compensating entries or retrospective collection are required or authorized.
6. Vertical referral is merchant ancestry only; customer referral entitlements are excluded.
7. Horizontal referral is based on verified transaction-route sources; terminal executor is excluded.
8. Association eligibility requires three fulfilled sales of the exact verified canonical product and excludes the seller.
9. Each transaction has one original currency and gross basis; commission allocation must match both.
10. Product edits affect new orders only. Historical orders and descendants preserve their own snapshots.
11. FX is for foreign-product display only; commission reports remain in transaction currency.
12. Unknown, stale or unverifiable FX data never becomes a guessed amount or implicit 1:1 rate.
13. No settlement, payout or wallet movement is enabled merely because a calculation or conversion record exists.

## 8. Implementation sequence and release gates

1. Reconcile all stale 1% / 50-40-10 policy references, defaults, helpers, tests, UI copy and active consumers. Preserve clearly marked historical evidence where required, but prevent old rules from being selected for new transactions.
2. Do not build a retroactive 2.5% delta/reconciliation workflow unless the owner later changes the confirmed no-sales fact.
3. Complete the buyer-paid fee checkout/payment workflow, disclosure, payment-provider controls, idempotency, refunds, chargebacks, reconciliation and legal review before collecting commission.
4. Keep the current EGP-only product/order path bounded until the currency-definition provenance registry and product-to-order precision snapshot contract are approved and implemented.
5. Complete the USD↔EGP display-rate source/freshness policy and immutable conversion read model; do not enable settlement conversion.
6. Preserve existing order, allocation, reserve, referral, Association, Budget Surplus, TAHAWY, idempotency and terminal-state safeguards.
7. Require evidence-backed tests and successful CI for the exact branch head before implementation or release gates are changed.

This document states current owner-approved commercial policy and implementation gaps. It does not itself authorize historical ledger writes, buyer-fee collection, payout, settlement conversion, currency expansion, deployment or public release.


**Database compatibility clarification:** migration `0151` retains its original 100bp/v1 column defaults because migration history is immutable. This is not an active 1% policy or an allowed new-allocation path: migration `0171` strictly rejects every new allocation unless it explicitly carries 250bp, `commission-rate-v2-250bp`, and `commission-split-v2-50-20-20-10`. The local D1 smoke harness asserts the exact admission trigger and predicates. Do not rewrite historical migrations or weaken the strict admission guard merely to remove an inert legacy default.

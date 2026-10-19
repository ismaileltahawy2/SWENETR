# SWENETR Commission Accounting and Monthly Settlement Policy

**Owner decision recorded:** 2026-10-19  
**Status:** Approved commercial direction; accounting implementation and real-money payouts are NOT live.  
**Jurisdiction baseline:** Egypt-first; obtain qualified legal, tax/accounting, and payment-provider review before activation.

## 1. Superseding commission policy

**Arithmetic clarification:** On EGP 1,000, 0.60% is EGP 6.00 (600 piastres), and 0.40% is EGP 4.00 (400 piastres). The illustrative 60-piastre / 40-piastre split in the request would total EGP 1.00 and corresponds to 0.06% / 0.04%, not 0.60% / 0.40%. The documented rate percentages and EGP 6 / EGP 4 values are used as the internally consistent interpretation; confirm this before any payout implementation.


This policy supersedes all earlier percentage splits and level schedules wherever they conflict.

For each qualifying transaction, using the qualifying transaction value still to be contractually defined:

- **Total commission/fee ceiling:** 1.00% of qualifying transaction value.
- **SWENETR project allocation:** 0.60% of qualifying transaction value.
- **All eligible referral-user allocations combined:** 0.40% of qualifying transaction value.
- The project and referral allocations are components of the same 1% ceiling; no additional referral fee may be added on top.
- Referral tree size and number of generations have no arbitrary product-imposed numerical cap. A longer tree does not increase the 0.40% aggregate referral pool for a transaction.
- Rewards must derive from genuine qualifying commerce, not registration, recruitment, joining fees, or a promise of income.
- No live commission calculation, payable balance, or transfer is implied by this policy document.

### Owner-provided example

For a qualifying EGP 1,000 transaction:

| Allocation | Rate | Amount |
|---|---:|---:|
| Total cap | 1.00% | EGP 10.00 |
| SWENETR | 0.60% | EGP 6.00 |
| All referral users combined | 0.40% | EGP 4.00 |

The intended referral-generation relationship is geometric: each earlier generation receives 50% of the next generation's allocation, and each later generation receives twice the previous generation's allocation. The owner supplied a three-generation illustration of 20 piastres, 10 piastres, and 5 piastres. Those figures sum to 35 piastres, not the 40-piastre referral pool. This is a material arithmetic inconsistency, not something implementation may silently resolve.

**Blocking rule before coding the final allocation algorithm:** owner must decide how to reconcile the 40-piastre total with the illustrative 20/10/5 three-generation amounts. Possible mathematical interpretations differ (e.g., normalize a finite chain to the full pool, or use a geometric sequence whose finite prefix leaves a residual). Do not choose one without approval. Until resolved, tests must assert the 1% cap and the 0.60%/0.40% split, while exact per-generation payouts remain blocked.

## 2. Monetary arithmetic and rounding

- Store money in integer minor units (piastres for EGP); never use binary floating-point arithmetic for ledger amounts.
- Calculate the qualifying transaction base from a versioned policy that explicitly defines VAT/tax, shipping, discounts, coupons, cash-on-delivery fees, currency conversion, and partial refunds.
- Round each payable generation allocation **down to the nearest piastre**, as requested.
- Record every rounding residual explicitly. Do not silently credit it to a user, the project, or an unapproved account.
- The sum of the project allocation, all referral credits, and any unallocated residual must reconcile to the applicable fee ceiling; actual charged amounts and actual credits must never exceed 1% of the qualifying base.
- The final generation formula, finite-chain normalization, residual treatment, and eligibility when a generation has no eligible user are acceptance gates requiring owner approval.

## 3. Accounting agent and individual user ledger

The planned SWENETR Accounting Agent must calculate each user independently from eligible, finalized transaction events. It is not a substitute for the underlying deterministic ledger or professional accounting review.

Required behavior:

1. Consume an immutable, uniquely identified qualifying-sale event.
2. Verify payment/settlement status, fulfillment and return-window rules, referral attribution, generation eligibility, and fraud controls.
3. Compute the project fee and the approved referral-generation allocations using integer arithmetic.
4. Write idempotent ledger entries keyed to transaction, beneficiary, allocation rule version, generation, and event type; duplicate events must not create duplicate earnings.
5. Keep gross transaction value, merchant proceeds, project fee, referral expense, tax, refunds, chargebacks, adjustments, and net settlement as distinct values.
6. Show each user only their own ledger, eligible/pending/available/reversed amounts, statement period, transaction reference, calculation explanation, and payout status. Referrers must not see invitees' private account or sales details.
7. Keep append-only earning, reversal, correction, approval, and payout records. Corrections use reversing/new entries rather than editing historical entries in place.
8. Reconcile totals across orders, project fees, referral liabilities, merchant settlements, provider payout reports, and bank/payment-provider statements.
9. Use a separate payout execution integration with idempotency keys and provider references; never let an AI agent independently initiate an unapproved transfer.
10. Expose exceptions for human review: missing attribution, ambiguous generation, rounding residual, refund after payout, duplicate provider result, negative balance, or any cap breach.

## 4. Monthly closing and payout cadence

- Accounting period: each **calendar month**, ending on the final calendar day of that month (28/29 February, 30-day months, or 31-day months). This matches the intended 30/31-day cycle without assuming every month has the same length.
- At period close, freeze a reproducible statement snapshot, process eligible reversals/returns, reconcile merchant settlement and payment-provider records, and produce a per-user statement.
- Payout eligibility and the exact number of business days allowed for reconciliation, dispute holds, and electronic transfer completion must be published in the relevant agreement before launch. Do not promise a fixed payout date until the payment provider's actual settlement timing and holidays are confirmed.
- A transaction not yet finalized at close stays pending and moves to a later period under the published eligibility rule; do not pay it early merely to fit the calendar.
- Refunds, cancellations and chargebacks must reverse or adjust the original fee/reward entries according to the versioned policy. If a reward was already paid, record a recoverable adjustment only where contract and law permit; do not create silent deductions.
- Provide a payout receipt/status and a clear dispute/appeal channel.
- Actual payout cadence remains blocked until legal/tax review, licensed payment-provider confirmation where required, and owner-approved reconciliation/hold rules.

## 5. Required safeguards

- No recruitment-only or registration-only earnings and no guaranteed-income claims.
- Prevent self-referral, circular attribution, duplicate claims, order manipulation, fabricated transactions, referral hijacking, and duplicate payouts.
- Unlimited legitimate referral volume must not be converted into a hidden arbitrary cap on referrals; risk controls should target abuse signals and allow appeal.
- Use least-privilege access, auditable manual adjustments, maker/checker approval for sensitive financial corrections, and a kill switch for payout processing.
- Version the commission policy and retain the exact policy version used for every calculation.
- The displayed user-facing Terms, Merchant Agreement, and Referral Rewards Rules must describe the active 1.00% cap, 0.60% project share, 0.40% aggregate referral pool, eligibility, rounding, reversals, monthly close, and payout timing consistently.
- Do not enable internal stored-value balances, custody, payment initiation, or real-money rewards before qualified Egyptian legal/tax review and a licensed provider's confirmation of the permissible flow.

## 6. Acceptance tests / release gates

1. A qualifying EGP 1,000 sale has a total ceiling of EGP 10.00; project allocation target is EGP 6.00 and aggregate referral pool ceiling is EGP 4.00.
2. Total project fees plus all referral allocations cannot exceed 1.00% for any transaction, including deep or unlimited-generation trees.
3. A tree with no eligible referrer produces no referral reward; it never reallocates the pool in an undocumented way.
4. Exact per-generation values cannot be marked approved until the 20/10/5 versus 40-piastre inconsistency is resolved by the owner.
5. Each generation's payout is rounded down to the nearest piastre; residuals are explicit, reproducible, and never silently over-allocated.
6. Duplicate sale events, retries, and provider callbacks cannot duplicate ledger credits or payouts.
7. Full/partial refunds, cancellation, chargebacks, and reversals recalculate liability without exceeding the cap.
8. The Accounting Agent can regenerate each user's statement from ledger events and the exact policy version.
9. Period close follows the actual calendar month; pending transactions remain pending under the published eligibility rule.
10. Provider payout reconciliation identifies missing, duplicate, failed, and mismatched transfers.
11. Users cannot access another user's private ledger or referral invitees' sales records.
12. No real payout is available while legal, tax, provider, terms/consent, or unresolved-allocation release gates are open.

## 7. Implementation status

This is an approved architecture and product requirement, not a claim that the current MVP implements it. Current known application schema has order/referral metadata but no complete referral attribution engine, immutable commission ledger, or payout engine. Implementation must be staged behind tests and a reconciled schema plan; no production database writes, migrations, payout activation, deployment, or secrets changes are authorized by this document.


## Owner confirmation — 2026-10-19

The owner confirms that the 60/40-piastre wording was an unintended typo; the authoritative intended rates are 0.60% and 0.40% respectively. For EGP 1,000 this is EGP 6.00 (600 piastres) for SWENETR and EGP 4.00 (400 piastres) for the aggregate referral pool. Do not treat the piastre wording as a rate change.


## Owner-approved generation formula — 2026-10-19

The owner confirms the textual direction: **each later eligible referral generation receives twice the allocation of the immediately preceding generation**. For each transaction, let `N` be the number of eligible referral generations on that transaction's finite attribution chain. Assign generation weights `1, 2, 4, ..., 2^(N-1)` from the direct referrer outward, and normalize those weights against the 400-piastre pool per EGP 1,000 qualifying value (equivalently, 0.40% of the qualifying base). Each generation's monetary allocation is the integer-piastre floor of its normalized share. Use exact integer/rational arithmetic (BigInt or equivalent), not floating point. Any residual caused by rounding down remains explicitly unallocated and must not be silently reassigned.

For a qualifying EGP 1,000 transaction with three eligible generations, the weights are 1:2:4, giving unrounded amounts 400/7, 800/7, and 1,600/7 piastres. Round down: direct referrer 57 piastres, second generation 114 piastres, third generation 228 piastres; total paid = 399 piastres and 1 piastre remains as a recorded rounding residual. This replaces the earlier illustrative 20/10/5 split.

The referral network may have unlimited depth overall, but any individual transaction has a finite eligible ancestor chain. Normalize the pool over the actual eligible generations for that transaction; missing/ineligible generations are not fabricated or paid. If `N=0`, no referral reward is allocated. Deep-chain calculations must avoid integer overflow and be tested with very deep synthetic chains. The aggregate referral amount can never exceed 0.40% of the qualifying base and the overall fee can never exceed 1.00%.

This resolves the previously open generation-ratio direction and three-generation example. Qualifying transaction base, eligibility, reversals, monthly settlement and legal/tax/payment release gates remain as documented.
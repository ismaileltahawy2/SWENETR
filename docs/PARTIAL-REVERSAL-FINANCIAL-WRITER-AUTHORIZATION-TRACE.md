# Partial Reversal — Current Financial Writer and Authorization Trace

Date: 2026-11-08  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Reviewed code head: `ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e`  
Status: static call-site trace; no production behavior changed

## Writer boundaries confirmed

### 1. Fulfillment allocation and TAHAWY component accruals

File: `src/lib/api/commerce.functions.ts`

The fulfillment handler constructs four `commission_component_accruals` rows (project, referral_tree, transaction_referral, Association), each initially `held`, with amount/currency/rule version and allocation-scoped idempotency key. It inserts these statements into the fulfillment batch before the order fulfillment transition.

The same fulfillment batch creates the Association minor-unit `association_pool_rewards` rows and the paired `association_reward_tahawy` rows, with exact allocation/order/merchant/product identity and eligibility checks. Association TAHAWY remainder is recorded separately in the TAHAWY Budget Surplus ledger. Thus Association's minor-unit and TAHAWY records originate in the same fulfillment workflow but are distinct persisted projections and must remain paired during any future compensation.

The referral share remains in the referral reserve pending later attribution settlement. The fulfillment batch does not create beneficiary-level Referral Tree or Transaction Referral rewards.

### 2. Referral Tree and Transaction Referral settlement

File: `src/lib/commerce/referral-settlement-writer.ts`

`settleHeldReferralReserve` requires an authenticated actor with role `merchant`, validates the allocation, derives all financial and attribution facts server-side, and uses a deterministic allocation-scoped idempotency key. The writer materializes both `referral_tree_rewards` and `transaction_referral_rewards`, their path/route-role evidence, reserve reclassifications, Budget Surplus destinations, and settlement audit evidence in its atomic batch. It then reads back the exact expected destination and conservation facts.

This is a multi-row settlement contract. A reversal of only the aggregate reward row would leave path contributions, route-role evidence, reserve reclassification/destination facts, and audit linkage inconsistent. The existing settlement writer's actor check is merchant-role plus exact order ownership; that does not automatically define the actor policy for a future source-reversal workflow.

### 3. TAHAWY aggregation claim choice

File: `src/lib/api/commerce.functions.ts`, handler `recordMyTahawyAggregationChoice`

The handler authenticates the account holder, loads the source row server-side, checks that the source beneficiary is the actor, the order is fulfilled, and the source is held. It derives source minor digits using runtime `getCurrencyMinorDigits(source.currency)`, then records a claim with source amount/currency/digits. It does not credit a wallet, issue SWENETR, or settle cash.

The source query for Referral Tree reads `amount_minor` and `currency` from the reward and beneficiary from `beneficiary_user_id`. The Association query joins the exact pool row by order/allocation/merchant/currency and derives the minor amount from that paired projection. Neither query can retrieve source-time minor digits or an immutable currency-definition release because those source rows do not persist them. Consequently, the handler's runtime-derived exponent is not historical source provenance.

## Authorization conclusions

- Referral settlement's authenticated merchant-role/order-owner gate is established in application code. The settlement audit linkage in migration 0143 binds the event to the settlement transition, but it is not an independent database proof of merchant role or source ownership.
- TAHAWY claim choice is account-holder/beneficiary authorized, a different actor contract from merchant referral settlement.
- No existing actor contract should be copied blindly into partial reversal. The future policy must explicitly define who may request/authorize a reversal, who may be the source owner/beneficiary, and which system/admin actions are permitted. Database writes must not rely on a caller-supplied actor ID.
- This trace does not establish a repository-wide inventory of every possible writer outside the inspected files.

## Reversal design consequences

1. Commission component accruals are dependent accounting projections created with fulfillment; they must be reconciled with the authoritative underlying component/source rather than reversed independently.
2. Association must be treated as a paired minor-unit + TAHAWY source. Migration 0157 remains the hard stop until an atomic paired writer and paired readback exist.
3. Referral Tree and Transaction Referral are created by the later settlement writer. Transaction Referral additionally depends on route participant evidence; Referral Tree depends on path-contribution evidence. They cannot share a generic one-row reversal path.
4. The TAHAWY claim ledger is a separate account-holder choice ledger, not the underlying reward ledger and not a payment ledger. Its legacy full-reversal bridge does not itself reverse the underlying commission source.
5. The current partial-compensation bridge test is only an in-memory SQL prototype. No production partial-reversal writer, API, actor policy, currency release provenance, or hosted D1 proof exists.

## Evidence links

- [Fulfillment and Association writers](https://github.com/ismaileltahawy2/SWENETR/blob/ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e/src/lib/api/commerce.functions.ts)
- [Referral settlement writer](https://github.com/ismaileltahawy2/SWENETR/blob/ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e/src/lib/commerce/referral-settlement-writer.ts)
- [TAHAWY aggregation claim handler](https://github.com/ismaileltahawy2/SWENETR/blob/ec7f3a24682fc9fdb6ebe058b26ebb894db05a0e/src/lib/api/commerce.functions.ts)
- [Legacy bridge prototype review](./TAHAWY-PARTIAL-COMPENSATION-LEGACY-BRIDGE-REVIEW.md)

## Non-actions

Static source review only. No code, migration, schema, endpoint, writer, or financial state was changed. No claim, settlement, payout, reserve release, registry activation, deployment, merge, or money movement occurred.


## Database-side claim guards cross-check

- Migration 0075 binds a TAHAWY claim to a source entitlement with the same beneficiary/account, TAHAWY amount and currency; for Referral Tree it also checks the source minor amount when supplied.
- Migration 0077 blocks new claims against terminal Referral Tree or Association sources.
- Migration 0152 strengthens the claim guard to require the exact declared source family, exact beneficiary and a source status of `held`.
- Migration 0076 binds Association TAHAWY rewards to a fulfilled order and the allocation's Association TAHAWY pool; the aggregation-choice handler additionally joins the exact Association minor-unit pool row by order/allocation/merchant/currency.
- These guards improve source identity and eligibility, but none supplies source-time currency minor digits or an immutable currency-definition release. The claim's exponent is still computed by runtime Intl in the application handler. The database also does not infer merchant role or authenticated session identity from `account_user_id`; those remain application-boundary facts.

# SWENETR — Financial Source-of-Truth & Ledger-Family Architecture

**Document ID:** SWN-ARCH-CORE-005  
**Version:** 0.1.0  
**Date:** 2026-11-13  
**Status:** Financial architecture baseline / owner review required before implementation contract freeze  
**Parent:** SWN-ARCH-CORE-001, SWN-ARCH-CORE-002 and SWN-ARCH-CORE-003

## 1. Purpose

This architecture defines how SWENETR represents monetary facts without confusing commercial price, commission entitlement, held reserve, accounting liability, TAHAWY units, Association rewards, Budget Surplus, FX reference values and settlement.

The governing rule is: **one source fact, one explicit accounting family, one immutable ancestry path.** No generic wallet or dashboard total may combine incompatible currencies, policies, reward families or lifecycle states.

This is an architecture model, not authorization to create financial writes, activate collection, release reserves, settle beneficiaries or move money.

## 2. Financial architecture boundaries

| Context | Owns | Consumes | Must not do |
|---|---|---|---|
| Pricing & Currency Provenance | Currency definition release, precision tuple, product/order price snapshots, FX quote provenance | Trusted currency source artifacts and approved pricing facts | Calculate commission or mutate historical orders |
| Commission Policy | Rate, basis, split, applicability, auction policy and effective version | Immutable eligible order snapshot | Change merchant-listed price or settle money |
| Registration Attribution | Verified referral ancestry and vertical contribution evidence | Account/referral graph and eligible order | Infer sale-route contribution |
| Transaction Attribution | Merchant-only horizontal route contribution, participants and next-hop evidence | Immutable order and route chain | Infer ancestry from registration code or create a customer referral reward |
| Commission Allocation | Exact commission basis and component allocation for an eligible order | Order snapshot, policy version, attribution evidence | Post payout or silently reallocate historical amounts |
| Reserve & Liability | Held reserve components and source-family lifecycle | Allocation and source reward facts | Treat held as payable or combine unrelated families |
| Financial Ledgers | Append-only source-family entries, conservation, reversals and reconciliation | Authorized allocation/reserve/claim commands | Rewrite source earning or resolve missing context from current metadata |
| Association | Exact-product cohort, eligibility, paired rewards and unallocated disposition | Canonical product identity and confirmed completed-sale evidence | Use fuzzy matching or include the executing seller as beneficiary |
| TAHAWY | Non-cash unit sources, aggregation book and claim evidence | Explicit source entries and source currency context | Become a live-currency wallet or imply redemption/payout |
| Budget Surplus | Separate project-level surplus ledger and owner-only review | Explicitly routed undistributed/unclaimed amounts under approved rules | Mix with TAHAWY or beneficiary wallets |
| FX / Gold Reference | Immutable external reference quotes for approved display/reporting use | Authenticated provider evidence and source/target currency definitions | Change commission accounting or historical order values |
| Settlement Gateway | Future provider instructions, beneficiary validation and settlement reconciliation | Fully eligible, authorized and legally supported liabilities | Operate until separately approved and tested |
| Independent Finance Assurance | Reconciliation, source lineage, audit and anomaly cases | All financial families | Self-approve the posting being reviewed |

## 3. Approved commercial policy constraints

The current policy to preserve is:
- Commission rate: **2.5% (250 basis points)** of eligible gross sale value, not profit.
- Commission is calculated separately from the merchant-listed price; the buyer bears the commission under the approved checkout policy. Do not silently increase the merchant's displayed price.
- Allocation split: 50% project share, 20% registration-referral tree, 20% transaction/sale referral, 10% Merchant Association.
- Registration ancestry and transaction-route attribution are independent 20% families.
- Auction commission, when applicable, replaces the base sale commission; it is not an extra stacked charge.
- Historical 1% and historical allocation versions remain immutable. New policy versions do not recalculate old orders.
- Policy rate version and split version are independent dimensions and both must be pinned to the allocation.

These rules define the commercial calculation only. They do not authorize collection, reserve release, beneficiary payment or production activation.

## 4. Source-of-truth chain

The intended lineage is:

**Currency definition release → product price snapshot → immutable order snapshot → commission policy snapshot + attribution evidence → commission allocation → source-family reserve/liability → source-family ledger entries → role-scoped read model → separately authorized settlement instruction.**

Each arrow must be an explicit, evidence-backed relationship. A child record cannot reconstruct a missing parent fact by reading today's product, currency table, referral tree or policy.

### Required immutable monetary tuple

Every amount-bearing source record must preserve the fields required by its source family:
- Amount in exact integer minor units or canonical integer-string TAHAWY units.
- Currency code and immutable currency-definition release identity.
- Minor-digit precision and the authoritative source artifact/release reference.
- Rate/basis/split policy versions where commission is involved.
- Source order/allocation/reward identity and source-family identity.
- Effective/occurred timestamp and source event identity.
- FX quote identity, source/target tuple and timestamp only when an explicitly approved conversion is part of that record.

Numeric precision alone is not a currency definition version. Matching exponents do not prove matching currency/rounding definitions. Unknown historical provenance stays explicitly unknown and is not guessed.

## 5. Separate financial families

### A. Project share
The project share is a distinct entitlement family, outside TAHAWY/SWENETR-holder restrictions. Owner/developer disposition controls are a separate policy and accounting path. This exception does not alter commission calculation, authorize a transfer, or make a payout operational.

### B. Registration-referral tree
This family is based only on verified registration ancestry. The approved vertical weighting increases from root toward the account nearest the executing account (1:2:4 by depth in the stated chain); the executing account does not receive its own executor share. It is not a merchant-to-merchant horizontal route.

### C. Transaction-referral route
This family is merchant-only. It records transaction contribution along the order's verified route. Customers do not earn horizontal referral commission for product links or suggestions. The executing merchant is excluded from the referrer set. Route and reward participant records are separate from registration-code ancestry. The approved stockout route limits and eligibility rules remain source-specific.

### D. Merchant Association
The Association pool is 10% of the commission allocation. Eligibility is tied to exact canonical product identity and the required confirmed completed-sale threshold; the executing seller is excluded. Association rewards are not generated from stockout routing. Equal-share rounding, paired minor-unit/TAHAWY projections, zero-minor disposition and held-liability semantics must be explicit. Unallocated/undistributed amounts follow the approved Budget Surplus rules, not an invented default.

### E. Reserve and source-family ledgers
Reserve is a holding/reclassification state, not a beneficiary payment. Commission reserve, registration referral, transaction referral, Association, TAHAWY, Budget Surplus and future settlement each preserve their own source family and lifecycle. A combined operational reserve may exist only if its component attribution and conservation remain exact and a single atomic transition prevents double counting.

### F. TAHAWY
TAHAWY is a separate non-cash unit ledger. It is not directly spendable, not a live-currency wallet, and cannot be bought/sold or converted to/from live currency. Any unit threshold or aggregation rule is not itself a redemption promise. Each source entry preserves original amount/currency/precision context and its source lineage. Future issuance/mining or legal redemption remains deferred.

### G. FX and gold reference
FX conversion is for approved foreign-product display in the user's home currency and related reference use. FX is not required in commission reports and must not mutate the transaction currency or commission ledger. Quote source, timestamp, source/target release IDs and precision must be immutable. Gold/reference values are separate from sale consideration unless a future owner-approved policy explicitly says otherwise.

### H. Settlement
No live payout, bank transfer, refund settlement, escrow release or beneficiary money movement is authorized by the existence of an allocation, reserve, ledger entry, claim, API function or UI surface. Settlement requires legal, tax, provider, security, reconciliation and explicit owner gates.

## 6. Accounting invariants

1. Every allocation conserves the exact commission amount across its approved components, including deterministic minor-unit remainder treatment.
2. Gross order value, commission revenue, merchant proceeds, shipping, taxes, refunds and operating costs are separate measures.
3. A held reserve is not an earned/claimable/paid balance.
4. No source entry is consumed twice. Source-scoped idempotency compares the complete canonical payload.
5. Reversals and compensation are new append-only facts linked to the exact original source; originals are not edited or deleted.
6. Reversal caps are enforced in the source family's exact unit and currency/precision context.
7. Association and TAHAWY claims preserve paired source/liability semantics and exact source ownership.
8. Budget Surplus remains separate from all beneficiary and TAHAWY ledgers.
9. FX reporting never changes historical transaction currency, order value, commission basis or ledger amount.
10. Old orders and descendants retain their original price, currency, precision, policy and attribution snapshots.
11. Read models never combine different currencies or source families into an unlabeled total.
12. Every financial write has server-side authorization, transaction preconditions, idempotency, authoritative readback and independent evidence.

## 7. Current source-confirmed gaps

- Product/order migrations currently preserve numeric precision snapshots; a fully authoritative currency-definition release identity is not yet proven through all descendants.
- Commission allocation rows persist currency and monetary components but lack an explicit precision/release tuple in the inspected writer path.
- Selected Association and Referral Tree reward rows copy numeric source precision; that is not full definition-release provenance.
- Transaction-referral reward materialization does not yet prove an explicit precision/release tuple at the reward row.
- Some ownership boundaries among currency provenance, transaction attribution, ledger families, TAHAWY/Association and FX ingestion remain unresolved and must not be assigned by inference.
- Existing helper/schema/CI evidence is not production settlement acceptance.

## 8. Ordered architecture work

1. Freeze source-family catalog and canonical monetary tuple.
2. Resolve currency-definition source authority, licensing/integrity, release identity and effective-time semantics.
3. Map every amount-bearing writer and descendant to its source family and immutable ancestry.
4. Define the complete commission allocation and component conservation contract.
5. Define separate registration and transaction attribution contracts, including participant roles and eligibility.
6. Define reserve-to-ledger reclassification without double counting.
7. Define Association paired reward, zero-minor and Budget Surplus disposition.
8. Define TAHAWY aggregation and claim/compensation boundaries.
9. Define reversal and reconciliation contracts per source family.
10. Define reporting read models and FX display-only boundary.
11. Only after owner review and exact source/test reconciliation, prepare implementation contracts. No migration or financial writer is authorized by this sequence alone.

## 9. Open decisions / evidence gates

- Final ownership for currency definition registry, referral attribution, financial ledger, TAHAWY/Association and FX ingestion.
- Authoritative currency source artifact, integrity and licensing review, release/effective-time rules.
- Exact precision/release propagation to allocation, reserve, all reward descendants, reversal and compensation.
- Exact reserve component lifecycle and atomic reserve-to-beneficiary/surplus reclassification.
- Complete source-family lifecycle and payout/legal gate.
- Association paired reward and remainder/zero-minor accounting contract.
- TAHAWY claim/partial-compensation bridge while preserving historical full-reversal guards.
- Owner-share disposition path and independent approval controls.
- FX provider authentication, quote provenance, source/target release identity and reporting-only UI.
- Country-specific legal, tax, consumer and payment obligations.

**No schema migration, financial writer change, reserve release, payout, live-money movement, production activation, deployment or publication is authorized by this architecture document.**


## 12. Retroactive 2.5% policy and historical adjustment boundary

The owner-approved 2.5% gross-sale commission applies retroactively to eligible historical transactions as well as new eligible transactions. This policy applicability does not authorize in-place recalculation or rewriting of original orders, allocations, reserves, rewards, payouts or ledger entries. Historical target differences must be determined through a complete, allocation-scoped read-only scan with source evidence. Any eventual correction must use separately linked, idempotent append-only adjustment entries after funding/liability, payer responsibility, attribution, source-family eligibility and immutable currency-definition provenance are resolved. The current source contains read-only historical analysis only; no historical adjustment writer, buyer debit, beneficiary clawback, reserve release or payout is authorized by this architecture.

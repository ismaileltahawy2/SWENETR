> **HISTORICAL / DEFERRED WALLET DESIGN — POLICY AUTHORITY MOVED (2026-11-27).** This document contains superseded SWENETR denomination and conversion proposals. TAHAWY remains a source-currency-bound precision/accounting unit; no TAHAWY-to-SWENETR or live-currency conversion is active. Current rules are in [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). Preserve historical sections only as provenance.

> **Current FX boundary (2026-11-07):** this wallet specification does not authorize FX valuation, conversion, or cross-currency aggregation. Historical references to FX-backed valuation, valid/stale FX handling, source-currency conversion, or FX-aware fees remain deferred design context only. The current owner policy permits FX solely for a separately approved indicative customer-facing product-price equivalent, outside TAHAWY, SWENETR wallets, commission/reward ledgers, backing assets, and every money movement. No FX provider, quote ingestion, financial conversion, SWENETR issuance, redemption, or cash settlement is active. Keep all source balances partitioned by original currency; do not synthesize cross-currency wallet totals.

# TAHAWY / SWENETR Independent Account Wallet — Core Specification

**Owner-approved:** 2026-10-26  
**Status:** Approved policy; implementation and release readiness pending code/schema audit.

> **Policy precedence (2026-10-27):** The final “Owner clarification — superseding denomination and redemption wording” section below controls over conflicting earlier draft language. The fixed TAHAWY-to-SWENETR ratio in this document is superseded; no issuance, SWENETR conversion, or live-currency settlement is enabled. The 100-SWENETR choice is future-only and cannot be evaluated operationally until the denomination is reconciled.

## 1. Denominations

- **TAHAWY (طحاوي):** internal precision units, represented as exact non-negative integer counts.
- **SWENETR (سوينتر):** future digital currency concept. The earlier statement below that fixed its denomination at 100,000,000 TAHAWY per unit is **superseded** by the 2026-10-27 owner clarification; the canonical denomination remains unresolved.
- **Underlying transaction currency:** the actual currency context associated with an earning or transaction. Store its ISO currency code and authoritative minor-unit metadata where relevant. Do not assume every currency has the same minor-unit scale.
- TAHAWY is not an independent fiat currency and must not have a standalone FX rate. Values with unlike currency contexts cannot be added without an explicit, versioned conversion.
- SWENETR is not equal to any live currency, including its smallest unit. No live-currency conversion or redemption route is currently enabled. A future threshold-level request may be considered only under the latest owner clarification and after denomination, legal/accounting, security, and reconciliation gates pass; do not promise a market price or backing.

## 2. Account isolation

Each account owns a separate wallet. All reads and writes derive account ownership from the authenticated server-side identity. Client-supplied account IDs are not authority. No wallet balance may be pooled with another account or with Budget Surplus. Monetary facts are append-only; corrections use reviewed compensating entries.

## 3. Provisional TAHAWY aggregation arithmetic — non-issuing only

For an eligible TAHAWY balance T:

- Historical planning expression only: wholeBlocks = floor(T / 100000000); remainder = T % 100000000.
- The 100,000,000 ratio is not an approved SWENETR denomination. Do not credit SWENETR, create an entitlement, or present wholeBlocks as a live balance; retain source TAHAWY records unchanged.
- Conversion must be atomic, concurrency-safe, idempotent, and traceable to its source accruals and calculation version.
- Never round up, discard remainder, double-credit on retry, or automatically convert the resulting SWENETR balance to fiat.

## 4. Future account-holder options — disabled pending denomination reconciliation

**Not implemented; no active wallet UI choices are authorized.** The owner permits considering a future choice only at 100 SWENETR units after the denomination is explicitly reconciled and versioned. At that future point, the user may choose to continue/retain SWENETR or request a live-currency-wallet transfer through a separately approved legal, accounting, security, and owner-authorized workflow. No threshold is currently operationally calculable. Keep all issuance, conversion, redemption, and settlement paths disabled.

## 5. Ledger and security requirements

Every entry records wallet/account ID, denomination, integer amount, underlying currency context where applicable, source transaction/accrual, rule/calculation version, idempotency key, state, timestamps, and immutable audit evidence. A conversion must use balanced debit/credit or equivalent double-entry accounting, reserve funds atomically, and support safe release on failure/expiry. Enforce account isolation and invariant checks at the server/database boundary.

## 6. Implementation sequence — roadmap only, not activation authorization

1. Inventory current TAHAWY arithmetic, all migrations and reward/commission tables, currency metadata, and any wallet schema.
2. Define typed denomination and currency metadata contracts.
3. Add a new additive wallet schema migration only after confirming migration ordering and existing constraints.
4. Do not implement a TAHAWY-to-SWENETR conversion until the canonical SWENETR denomination is explicitly reconciled, versioned, and approved.
5. Keep the current API fail-closed; any future owner-account-only balance API and holder choice requires a separate approved design.
6. After approval, add unit and populated-D1 integration tests for the approved denomination, threshold boundaries, concurrency, idempotency, cross-account access, failures, reversals, and reconciliation.
7. Keep real-money redemption/payout disabled until legal, accounting, security, and reconciliation gates are met.

## 7. Historical planning criteria — not valid where they assume a fixed SWENETR denomination

- 99,999,999 TAHAWY produces 0 SWENETR and retains 99,999,999 TAHAWY.
- **Superseded; not a valid acceptance criterion:** no fixed TAHAWY-to-SWENETR conversion ratio is approved.
- 250,000,001 TAHAWY produces 2 SWENETR and retains 50,000,001 TAHAWY.
- Replaying the same conversion request never credits another SWENETR unit.
- Concurrent conversion attempts cannot spend or convert the same TAHAWY balance twice.
- An account cannot read or modify another account's wallet.
- A missing, expired, or unapproved FX quote does not debit or change the balance.
- No automated behavior converts a user's SWENETR to local/deal currency without explicit confirmation.


## Corrected conversion invariant — owner decision 2026-10-26

Historical proposal (not executable): the only currently implemented behavior is record-only TAHAWY aggregation with issuance and settlement disabled. Future routing requires the final owner clarification and all activation gates below.
1. **Historical planning proposal only (superseded):** the prior draft mapped each complete block of 100,000,000 TAHAWY to one SWENETR unit. Do not treat this ratio as a canonical denomination, entitlement, balance, or executable conversion.
2. Convert eligible TAHAWY directly into the account holder's configured local/home currency using an approved, visible, confirmed exchange quote and atomic accounting.

Disabled / not authorized for live execution:
- Any direct SWENETR-to-live-currency conversion or redemption before denomination reconciliation and separate settlement approval.
- SWENETR -> TAHAWY.
- Automatic conversion of TAHAWY or SWENETR without an explicit, approved workflow.
- Treating SWENETR as 1:1 with fiat or inventing a conversion/redemption rate.
- Buying, selling, or market trading SWENETR under all circumstances.

The direct TAHAWY-to-live-currency path is distinct from SWENETR. The earlier absolute prohibition on any future SWENETR-to-live-currency route is **superseded** by the 2026-10-27 owner clarification: a future threshold-level request may be considered only through a separately approved legal/accounting workflow. No conversion or settlement is enabled now.



## Future SWENETR mining specification — owner-approved direction, activation deferred

### Product intent
SWENETR is intended to become a future digital currency mined/issued against eligible TAHAWY accrued from completed transactions, sales commissions, and qualifying project referrals. This is a roadmap intention, not an active mining system or a representation that SWENETR currently has market value, liquidity, backing, or legal tender status.

### Denomination status — unresolved
- No canonical TAHAWY-to-SWENETR ratio is approved. The earlier 100,000,000-TAHAWY-per-SWENETR proposal is historical only and must not produce units, entitlements, or operational threshold decisions.
- If a denomination is approved in the future, preserve TAHAWY remainder exactly and base eligibility on finalized, auditable source events; canceled, returned, reversed, fraudulent, duplicate, or merely placed transactions do not qualify.
- No issuance/mining or conversion is enabled.

### Wallet and prohibited conversions
- Maintain isolated per-account wallet/ledger records.
- Buying, selling, and market trading SWENETR are prohibited. Any future threshold-level transfer request is only a conditional, separately approved workflow; it is not a market exchange and is not enabled now.
- Do not enable SWENETR minting/mining, trading, redemption, or imply availability before the legal activation gate is passed.
- Keep transaction/commission/referral accrual accounting distinct from any future mining/issuance records so the same TAHAWY cannot be counted twice.

### Deferred activation gates
Before implementation or activation, obtain a legally suitable structure/method and qualified review of jurisdictional regulation, consumer disclosures, accounting/tax treatment, security, governance and supply rules, plus explicit owner approval. Until all gates are satisfied, the mining/issuance module stays inactive.

### Implementation sequence
1. Implement/test robust source-entitlement ledgers and reversal/idempotency rules.
2. Keep the wallet schema extensible and per-account isolated; do not activate a minting process.
3. After legal method review, produce a separate approved technical design for supply, issuance authorization, audit and abuse prevention.
4. Add unit/integration/security/accounting tests and obtain explicit activation approval before enabling issuance.



## Owner decision: valuation record in separate Budget Surplus line — 2026-10-26

- SWENETR is a future digital-currency/mining concept; its canonical denomination remains unresolved. The earlier 100,000,000-TAHAWY-per-SWENETR rule is superseded and cannot be activated merely by passing a legal gate.
- Any future direct TAHAWY-to-live-currency path is distinct from SWENETR and requires its own approved workflow. Neither route is enabled by this document.
- Buying or selling SWENETR is prohibited. A future conditional threshold route to a live-currency wallet is allowed only as defined in the latest owner decision below; SWENETR is not equal to any live currency or its smallest unit.
- Create a separate, owner-only Budget Surplus line to record the live-currency valuation associated with aggregated amounts, represented/accounted for in TAHAWY units under a distinct, versioned, auditable formula. The formula is not yet specified and must be approved before implementation. This is project-side accounting, not a customer wallet and not automatically a backing/reserve for SWENETR.
- Mining/issuance and real-money movement remain inactive until a lawful method, legal/accounting/tax treatment, security controls, reconciliation and explicit owner approval are in place.


## Owner decision: independent TAHAWY aggregation financial book — 2026-10-26

This decision supersedes the previous proposal to place the valuation of TAHAWY aggregated toward SWENETR in Budget Surplus.

### Required record
For each eligible TAHAWY aggregation explicitly selected by the account holder for the future SWENETR path, the dedicated financial book must retain:
- exact TAHAWY units selected/aggregated and any remainder left in TAHAWY;
- immutable source event/entitlement IDs, account ownership reference, timestamps, idempotency key, eligibility/status, and reversal/compensation references;
- original source amount and original currency code (not a guessed current equivalent);
- where applicable, the source FX quote ID/version, rate timestamp/source, quote context, and currency minor-unit metadata;
- planned SWENETR units only as a non-live, deferred calculation/reference until lawful activation is approved.

### Separation rules
- This book is not Budget Surplus and must never be merged into the owner-only surplus ledger.
- It is not a customer wallet and does not itself grant extra spendable balance or establish cash custody, market value, collateral, backing, or a right to redeem.
- Keep the TAHAWY entitlement ledger, aggregation book, any future SWENETR issuance ledger, direct TAHAWY-to-local-currency settlement ledger, and Budget Surplus distinct and reconcilable.
- The same source entitlement cannot be aggregated twice, paid out twice, or simultaneously consumed by the future SWENETR path and direct TAHAWY-to-live-currency path.
- Preserve the original currency amount exactly with its currency code. Any derived valuation must identify its rule/version and evidence; never overwrite the original amount with a converted estimate.

### Activation and test gates
The book can be documented/designed independently, but no SWENETR mining/issuance is activated until lawful structure and legal/accounting/tax/security review plus explicit owner approval. Tests must cover exact amounts, currency codes/minor units, duplicate requests, concurrency, reversals, cross-account authorization, missing FX metadata, reconciliation, and proof that Budget Surplus is not mutated by aggregation-book entries.


## Owner decision: SWENETR accumulation threshold and no-buy/no-sell rule — 2026-10-26

- The owner explicitly permits considering a future choice at the threshold of **100 SWENETR units**, once its denomination is reconciled and all legal, accounting, security, settlement and owner-approval gates pass. The earlier numeric mapping to 10,000,000,000 TAHAWY is superseded and must not be used as the threshold calculation. Any future live-currency wallet route remains a disabled conditional option, not a promise of value, exchange rate, liquidity, or payout.
- The account holder must be offered a choice at the threshold: retain/continue the future SWENETR-path accumulation, or request the approved live-currency-wallet route. Do not automatically select or execute either route.
- **Buying and selling SWENETR are prohibited.** No order book, market trading, third-party purchase/sale, or purchase of SWENETR with live currency is permitted. The permitted future threshold route is not a general buy/sell market.
- Until legal/regulatory, accounting/tax, security, trusted-rate, authorization, atomic-ledger, idempotency, reversal and reconciliation gates plus explicit owner approval pass, keep SWENETR issuance/mining and all real-money settlement disabled. Do not imply that SWENETR is currently issued or has a market value.
- Keep completed live-currency amounts in the ordinary live-currency wallet and fractional/sub-minor-unit TAHAWY accumulation in its dedicated SWENETR-path aggregation book; never merge the books or route aggregation entries through Budget Surplus. A source entitlement must not be consumed twice.

## Owner clarification — 2026-10-27: superseding denomination and redemption wording

This section is the active policy when earlier sections of this document conflict with it. Keep older wording as history, not as authorization to implement.

- TAHAWY's scale is 100,000,000 TAHAWY per smallest conventional unit of its associated live currency. Preserve source currency and precision; this is not a universal cross-currency value.
- Do **not** infer that the same 100,000,000 TAHAWY represents one SWENETR unit. The future SWENETR denomination/mapping remains unresolved until explicitly reconciled and versioned. Any calculation that assumes this ratio is planning-only and must not be treated as an account balance, issuance, or entitlement.
- The holder's future 100-SWENETR choice threshold may offer continue accumulating/holding SWENETR or request a transfer to the live-currency wallet through a separately approved legal and accounting workflow. This is not permission to buy, sell, trade, or purchase SWENETR.
- No SWENETR-to-live-currency, live-currency-to-SWENETR, SWENETR-to-TAHAWY, redemption, or cash settlement path is authorized by this document. Do not enable any such path before an explicit reconciled policy and all required legal, accounting, authorization, idempotency, reversal, and reconciliation gates.
- Keep issuance/mining and live-currency settlement disabled. Preserve existing ledger facts; do not reinterpret historical amounts or silently rewrite balances.
- Required implementation gate: reconcile the typed denomination contract across `tahawy-units.ts`, `tahawy-aggregation.ts`, wallet/aggregation migrations, server handlers, tests, and all canonical docs. Add boundary, currency-context, idempotency, concurrency, reversal, and Worker/D1 integration evidence before considering activation.

**Status: policy clarification recorded; code/schema audit and CI acceptance remain open.**



## Owner-approved currency partitioning, wallet separation and valuation gates — 2026-10-27

Implementation order is governed by docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md.

1. Every TAHAWY balance is scoped to the source transaction currency and that currency's minor-unit precision. USD-origin TAHAWY, EUR-origin TAHAWY, SAR-origin TAHAWY, etc. remain separate partitions. A combined count such as 500 TAHAWY from multiple currencies must never be presented as one denomination or used as one conversion base.
2. The user's two destinations are separate: (a) the ordinary live-currency wallet receives the value in the original transaction currency when the user chooses that route; (b) the separate SWENETR wallet receives SWENETR ledger units only through a future approved route. Each claim must consume its source entitlement once, atomically and idempotently, with immutable audit and compensation records.
3. A SWENETR-route conversion must be reconciled against a dedicated restricted backing/future-conversion subledger, partitioned by source currency. It must not be mixed with ordinary Budget Surplus, the project's 50% commission share, or Association/referral remainders.
4. Developer/owner view must show the backing amount by original currency and preserve the FX source, rate, effective timestamp and valuation context. The user-facing aggregate may be shown in USD only after approved FX valuation of every source-currency amount. Never sum raw nominal amounts across currencies.
5. Operational SWENETR valuation is blocked until the FX source/fallback, timestamps and staleness policy, valuation cadence, eligible backing assets, fees/liabilities/held/reversed amounts, outstanding-unit denominator, precision/rounding, custody, reconciliation and user disclosure are specified and tested.
6. This decision does not approve a TAHAWY-to-SWENETR ratio, issuance, mining, redemption, cash-out, settlement, or live-currency conversion. Buying/selling SWENETR with ordinary currencies and trading remain prohibited until a separate legal/accounting/security gate and direct owner authorization.
7. Required evidence includes mixed-currency partitions; original-currency wallet route; isolated SWENETR wallet route; no double consumption; retry/concurrency/reversal compensation; backing reconciliation; valid/stale FX handling; owner-only currency breakdown; USD aggregate accuracy; and disabled operational endpoints before approval.


## Owner-approved SWENETR conversion fee — 2026-10-27

- When an account holder eventually chooses the approved TAHAWY-to-SWENETR route, charge a **2.5% conversion fee** on the gross SWENETR conversion value attributable to the selected source entitlement. The user bears this fee; it is deducted from the user's conversion result and recorded as **additional project income**. It does not alter the fixed 50% / 20% / 20% / 10% commission split.
- Calculate the fee from the approved valuation of the underlying source-currency assets, retaining each source currency, amount, precision, FX source/rate/version and effective timestamp. Never aggregate unlike nominal currencies or invent an FX rate. If the conversion spans multiple source currencies, calculate and record the fee per currency partition before any approved common-currency reporting.
- Post the fee to a dedicated, auditable **SWENETR conversion-fee income ledger/account**, separate from the project's 50% commission entitlement, ordinary Budget Surplus, Association/referral balances, and restricted SWENETR backing assets. The accounting design must explicitly reconcile gross conversion value = user net conversion value + fee value in the approved accounting denomination, subject to documented precision/rounding rules.
- Each fee entry must link to the user-approved conversion request, source entitlement claim, fee-rate/policy version, source currency partition, valuation evidence, calculation precision, idempotency key, and any reversal/compensation. Retries cannot charge twice; failed/cancelled conversions cannot leave a fee recognized without the corresponding valid conversion event. Corrections use linked compensating entries, never silent edits.
- **Activation remains blocked.** The canonical SWENETR denomination and valuation framework are unresolved, so this 2.5% policy must be documented but not operationally calculated, debited, credited, or displayed as an actual charge until denomination, FX/valuation, fee accounting, legal disclosure, precision/rounding, reconciliation, security, and explicit owner activation gates are approved and tested. No buying/selling or market trading is authorized.

## Owner decision: horizontal referral TAHAWY joins the same aggregation book — 2026-11-08

The owner approved that TAHAWY earned through horizontal merchant-to-merchant transaction referrals is recorded in the same account-scoped, append-only TAHAWY aggregation book used for vertical registration-referral and Association reward claims.

For V3, the source identity is the immutable `commission_referral_v3_settlement_lines.id`. A claim must preserve the exact beneficiary, TAHAWY amount, corresponding minor-unit amount, original currency/precision, source line identity, and idempotency key. The source line must be a `reward` disposition in a committed V3 settlement for a fulfilled order, and the associated referral reserve must remain `reserved` / `held_for_review`. Both vertical and horizontal V3 referral subpaths are eligible; budget-surplus and held/unverified lines are not.

This decision does not make a claim payable, release a reserve, or authorize SWENETR issuance, mining, conversion, redemption, or live-currency settlement. The current EGP/two-minor-digit restriction remains. All cross-currency support and all financial movement remain disabled pending their separate policy and release gates.

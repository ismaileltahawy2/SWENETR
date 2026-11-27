> **DATED TAHAWY SOURCE-TO-UI INVENTORY — POLICY AUTHORITY MOVED (2026-11-27).** This inventory contains V3 settlement-line and older wallet/denomination references. Current TAHAWY precision, payer and independent V4 destination rules are governed by [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). Historical V3 aggregation compatibility must not authorize new V3 cross-transfer settlement.

> **Current controlling correction (2026-11-07):** TAHAWY aggregation is not an FX-aware valuation or display subsystem. New claims are EGP-only/two-digit and reject FX evidence under migrations 0159/0160. Historical FX-bearing claims remain immutable; exact compensating reversals are preserved. The older “FX-aware read model” gap and FX freshness requirements below are historical design notes and do not authorize new FX-bearing TAHAWY claims or a financial FX read model. Future product-price display FX must remain outside TAHAWY, source claims, wallets, rewards, commissions, and all financial records. No TAHAWY FX conversion, issuance, wallet movement, or payout is active.

# TAHAWY source-to-UI inventory

**Audit date:** 2026-11-06  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Source inspection completed for the listed paths; full runtime/API integration remains unverified. This document records current repository evidence, not authorization to activate conversion, issuance, settlement, or payout.

## 1. Arithmetic and denomination contracts

| Layer | Current source | Observed contract | Boundary |
|---|---|---|---|
| TAHAWY unit | `src/lib/commerce/tahawy-units.ts` | Exact `bigint`; 100,000,000 TAHAWY per smallest currency minor unit; `tahawy-subunit-v1` | Currency identity must travel with the amount; unlike currency contexts cannot be added |
| Commission TAHAWY | `src/lib/commerce/commission-tahawy.ts` | 2.5% exact gross commission; shared buyer/seller 1.25% payer split; 50% project / 10% Association / 20% horizontal / 20% vertical destination plan; arbitrary-precision remainder conservation | Calculation helper only; no wallet credit |
| Aggregation planning | `src/lib/commerce/tahawy-aggregation.ts` | Keeps source-currency/precision contexts separate; any 100,000,000 TAHAWY factor represents one smallest live-currency unit, not one SWENETR unit | SWENETR issuance/valuation remains deferred and is not inferred from this precision factor; do not treat planned units as spendable balance |
| Wallet policy | `docs/TAHAWY-SWENETR-WALLET-CORE.md` | Live-currency wallet remains separate from TAHAWY precision display/aggregation; no buying/selling or active SWENETR issuance/cash settlement | 100,000,000 TAHAWY equals one smallest live-currency unit; it does not define a SWENETR conversion threshold. SWENETR issuance/valuation remains deferred |

## 2. Persisted source and destination ledgers

| Table / migration | Stored facts | Status and controls |
|---|---|---|
| `commission_component_accruals` — migration 0068 | Four component rows per allocation: project, referral tree, transaction referral, Association; exact TAHAWY decimal text, currency, rule version, allocation/order IDs, idempotency key | Fulfillment writes held accruals; insert must match immutable allocation snapshot; immutable facts and no-delete guard |
| `association_reward_tahawy` — migration 0069 | Merchant, matched product, exact TAHAWY, currency, rule version, eligibility snapshot | Requires verified same-product Association eligibility; held by default; payout insert/update blocked |
| `budget_surplus_tahawy_entries` — migration 0068 | Exact TAHAWY-precision Budget Surplus destination amount, allocation, component, currency, reason, idempotency key | Historical/current schema-specific destination projection; immutable/no-delete and owner-restricted. It is not a parallel TAHAWY commission ledger or an account wallet |
| `tahawy_aggregation_book_entries` — migration 0072 and guards 0074–0080, 0116–0119 | Account owner, claim/reversal, route choice, source entitlement identity, exact TAHAWY, original source amount/currency/minor digits, optional FX evidence, policy version and idempotency | Append-only; one claim per source entitlement; claim must match beneficiary, amount, currency and fulfilled order; source must be held; claimed source cannot also progress to payable; reversal must exactly compensate the claim |
| Future SWENETR wallet / issuance ledger | No dedicated persisted wallet balance or issuance ledger was identified in the migration inventory | Not implemented; denomination unresolved; issuance prohibited |
| Direct live-currency settlement ledger for aggregation | No complete account-holder settlement writer was identified in this audit | Not implemented; no cash transfer or settlement is authorized |

## 3. Server API path

File: `src/lib/api/commerce.functions.ts`.

- Fulfillment calculates the four exact commission TAHAWY components and writes four `commission_component_accruals` rows as `held` in the atomic order-fulfillment batch.
- Association rewards and fractional Association TAHAWY remainder are represented through their destination-specific records; the owner Budget Surplus reader returns exact TAHAWY strings without SQLite numeric aggregation. These are destination projections in the financial model, not evidence of a second TAHAWY commission ledger.
- `getMyTahawyAggregationLedgerStatus` is authenticated and account-scoped. It groups the aggregation book by source currency and minor digits, rejects rows with unhandled FX provenance, marks planned SWENETR arithmetic as planning-only, and hardcodes `choiceThresholdReached: false`, `issuanceEnabled: false`, `liveCurrencySettlementEnabled: false`, and `marketTradingEnabled: false`.
- `recordMyTahawyAggregationChoice` derives source ownership and financial facts server-side, accepts only held entitlements attached to fulfilled orders, and records an append-only claim. It explicitly rejects `direct_live_currency`; it does not issue SWENETR or transfer cash.
- The current write handler only accepts EGP and sets `sourceMinorDigits = 2`. This is fail-closed behavior, not multi-currency support. It must not be generalized until an approved immutable currency-definition registry version and precision are available.
- The aggregation schema now also supports `referral_v3_settlement_line` as a source type. Claims are allowed only for immutable V3 `reward` lines linked to a committed V3 settlement, a fulfilled order, the exact beneficiary/amount/currency, and a still-reserved referral reserve. This covers V3 vertical and horizontal referral reward lines; it does not expose legacy `transaction_referral_rewards` or all commission component accruals as aggregation sources. Project and Association component accruals remain outside this source set unless separately approved.

## 4. UI and read-model inventory

- `src/routes/dashboard.tsx` contains no TAHAWY aggregation or wallet consumer in the inspected source.
- `src/routes/developer.tsx` exposes owner-only Budget Surplus reporting, including a separate exact-text view of `budget_surplus_tahawy_entries`. It is not an account wallet and must not be repurposed as one.
- No user-facing call site for `getMyTahawyAggregationLedgerStatus` or `recordMyTahawyAggregationChoice` was identified in the inspected route files. The API functions are not evidence of a working wallet UI.
- No separate SWENETR wallet UI or account balance read model was identified.

## 5. Gaps, ordered by dependency

1. **P0-A — typed currency provenance:** replace the EGP/2-digit write restriction only after the authoritative currency precision registry is approved, available in the Worker runtime, and tested. Preserve source currency and precision on every entry; do not combine unlike contexts.
2. **P0-A — source entitlement coverage:** V3 vertical and horizontal referral reward lines are now eligible through the `referral_v3_settlement_line` source type. Legacy transaction-referral reward rows and project/Association component accruals remain excluded; do not infer eligibility for them without a separate owner-approved mapping.
3. **P0-A — FX provenance quarantine:** current status reader fails closed when historical FX provenance exists. Preserve those historical rows and reversals; do not add FX valuation to TAHAWY or commission reporting. Any future indicative product-price display quote is a separate read-only presentation contract.
4. **P0-B — mutually exclusive choice:** a source claim is unique and held, but the account-level direct-live-currency choice is explicitly rejected and no threshold-level decision record or settlement writer exists. Design a separate account-level decision/claim contract before any cash route.
5. **P0-C — restricted backing / future SWENETR ledger:** absent. Do not add issuance, valuation, backing, redemption, conversion fee, or cash movement until denomination, FX, legal/accounting, and explicit owner activation gates are resolved.
6. **P3 — user UI:** no wallet screen is connected. Build only after source, currency, claim and read-model contracts are complete; display TAHAWY as exact subunit precision, never as spendable currency or a SWENETR balance.

## 6. Required regression evidence before advancing

- Mixed source currencies and differing minor-digit contexts remain separate.
- Unknown or changed precision metadata fails closed without altering existing entries.
- Source ownership, exact amount/currency, fulfilled-order status, held status, and source type are verified.
- Concurrent claims, same-key replay, conflicting-key replay, duplicate source claims, reversal, and source reversal compensation are atomic and idempotent.
- A source cannot be claimed into aggregation and simultaneously released through reward settlement.
- FX-bearing entries cannot be silently omitted from balances; stale/missing/mismatched FX evidence fails closed.
- Aggregation never writes Budget Surplus, never changes live-currency wallets, never issues SWENETR, and never pays out.
- Cross-account reads/writes are rejected; the future UI is account-scoped and cannot trust client-supplied owner IDs.

## 7. Evidence boundary

This inventory is based on repository source, migration, and test inspection. Existing unit/schema tests and successful CI do not establish production D1 behavior, live wallet availability, legal readiness, cash settlement, or issuance. No production data was changed, no deployment occurred, and no money moved during this audit.

## 8. Owner decision and implementation update — 2026-11-08

The owner approved that TAHAWY arising from horizontal merchant referrals enters the same account-scoped TAHAWY aggregation book as vertical registration-referral TAHAWY. Each claim retains its exact V3 settlement-line source ID, recipient, source mechanism/subpath, TAHAWY amount, minor-unit amount, original currency and precision, and idempotency key.

Implemented:
- Migration 0171 extends the existing append-only aggregation book with `referral_v3_settlement_line`, preserving historical rows and the original claim/reversal constraints.
- SQL guards require a committed V3 settlement, a fulfilled order, a reward disposition, exact beneficiary and both accounting-unit amounts, EGP/two-digit source precision, and the still-held referral reserve.
- The account API derives all source facts server-side; it does not trust client-supplied owner, currency, amount, or status.
- An owner-only preparation endpoint persists the V3 settlement/evidence plan while leaving the referral reserve held. It does not release funds, post rewards, issue SWENETR, or move live currency.
- Local Worker RPC regression covers owner preparation, beneficiary claim, idempotent replay, cross-account denial, and unchanged held reserve/component accruals.

The existing EGP/two-minor-digit gate remains in force. No cross-currency aggregation, FX, cash settlement, SWENETR issuance, or payout is enabled. This is local Worker/D1-emulator evidence; hosted D1 and production deployment state remain separate gates.


### V3 TAHAWY reserve-conservation guard — 2026-11-08

A second SQL-boundary check was added after the initial V3 source integration: a `referral_v3_settlement_line` claim now also requires the still-reserved referral reserve amount to equal the sum of the immutable vertical and horizontal source pools. This closes the direct-SQL/API-bypass gap; API-side checks alone are not the financial integrity boundary. Migration `0172_tahawy_v3_aggregation_reserve_conservation.sql` adds the guard, and `tests/tahawy-aggregation-v3-source.test.ts` proves that an underfunded reserve (499 against source pools totaling 500) is rejected without creating a claim. CircleCI `ci/circleci: verify` passed on exact test commit `db99f58cc510f1875caf8de307eb518c81d8be5e` (migration commit `185fae5575e8ead40fbc34286000e4e70b25d8ee` also passed).

The reserve remains held; this is a claim-integrity check, not reserve release or payout. Hosted D1 concurrency/transaction isolation and deployed Worker configuration remain unverified.


### V3 aggregation source-reserve lock — 2026-11-08

After a V3 reward line is claimed, migration `0173_tahawy_v3_aggregation_reserve_lock.sql` locks the associated referral reserve against status release, amount changes, bucket/reason changes, allocation reassignment, and deletion. The regression verifies all four attempted mutations fail and the exact held reserve remains unchanged. Exact CircleCI passed on `d401016e6c5b9fc1ac95ea04ac246188e38c4f09`. This lock is a ledger-consistency guard only; it does not create a settlement, payout, issuance, or cash path.


## 9. Cashless V3 TAHAWY-only referral source — implementation update (2026-11-08)

The earlier source inventory above predates the cashless V3 source addition. Migration 0180 adds `referral_v3_tahawy_only_settlement_line` to the same account-scoped aggregation book. Its source facts are read server-side from the dedicated TAHAWY-only settlement line → committed settlement → held TAHAWY header/source line chain. The source claim stores `source_amount_minor='0'`, preserves the source currency (currently EGP only, two minor digits), and carries no FX snapshot.

Cashless V3 fulfillment now supports positive TAHAWY pools when both minor-unit pools are zero, with no cash reserve. Owner preparation creates immutable beneficiary lines; only the exact beneficiary can claim a reward line into the aggregation book. Replays are idempotent, cross-account claims fail, and exact reversal compensation remains required. The claim is an accounting choice only: no live-wallet credit, SWENETR issuance, FX conversion, reserve release, or payout is enabled.

The local Worker RPC test uses a one-minor-unit sale with zero rounded cash commission and positive exact TAHAWY to exercise fulfillment, settlement, beneficiary claim, replay, and cross-account rejection. CircleCI passed on `fb096b73704ea2eb346263faa832f2025f18b8f5`. The EGP/two-digit source precision gate and absence of a user-facing wallet UI remain unchanged; hosted D1 and production behavior are not established.


## 10. Canonical TAHAWY policy reconciliation — 2026-11-27

This inventory is a dated source map and does not define denomination or wallet policy. The current rule is 100,000,000 TAHAWY = one smallest unit of the original live currency. TAHAWY is not independently spendable, is not a parallel commission ledger, and must never be combined across unlike currency/precision/definition contexts. Commission and destination amounts use exact TAHAWY precision in the canonical financial journal; Budget Surplus remains a distinct destination. Any separate account-scoped aggregation/claim records are versioned source-entitlement claims and do not redefine TAHAWY as a currency or authorize SWENETR issuance/conversion. The earlier 100,000,000-per-planned-SWENETR wording is superseded.

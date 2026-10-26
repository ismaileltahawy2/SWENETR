# TAHAWY / SWENETR Independent Account Wallet — Core Specification

**Owner-approved:** 2026-10-26  
**Status:** Approved policy; implementation and release readiness pending code/schema audit.

## 1. Denominations

- **TAHAWY (طحاوي):** internal precision units, represented as exact non-negative integer counts.
- **SWENETR (سوينتر):** internal subcurrency denomination created at the rate of exactly 100,000,000 TAHAWY units for one SWENETR unit.
- **Underlying transaction currency:** the actual currency context associated with an earning or transaction. Store its ISO currency code and authoritative minor-unit metadata where relevant. Do not assume every currency has the same minor-unit scale.
- TAHAWY is not an independent fiat currency and must not have a standalone FX rate. Values with unlike currency contexts cannot be added without an explicit, versioned conversion.
- SWENETR must not be assumed to equal one unit of any national currency. Its redemption/valuation terms require explicit rules and legal/accounting review.

## 2. Account isolation

Each account owns a separate wallet. All reads and writes derive account ownership from the authenticated server-side identity. Client-supplied account IDs are not authority. No wallet balance may be pooled with another account or with Budget Surplus. Monetary facts are append-only; corrections use reviewed compensating entries.

## 3. TAHAWY-to-SWENETR conversion

For an eligible TAHAWY balance T:

- wholeBlocks = floor(T / 100000000)
- remainder = T % 100000000
- Credit exactly wholeBlocks SWENETR units and retain remainder TAHAWY units.
- Conversion must be atomic, concurrency-safe, idempotent, and traceable to its source accruals and calculation version.
- Never round up, discard remainder, double-credit on retry, or automatically convert the resulting SWENETR balance to fiat.

## 4. Account-holder options

The wallet UI offers the account holder an explicit choice for SWENETR balance:

1. Keep SWENETR in the independent wallet.
2. Request conversion to configured local/home currency.
3. Request conversion to a selected qualifying transaction's currency.

Keeping SWENETR is the non-destructive default. Currency conversion requires a visible quote, source/target currencies, FX source and version, quote time/expiry, fees if applicable, resulting amount, and explicit confirmation. If any required rate, rule, destination, or legal eligibility is missing or ambiguous, fail closed and leave the balance unchanged.

## 5. Ledger and security requirements

Every entry records wallet/account ID, denomination, integer amount, underlying currency context where applicable, source transaction/accrual, rule/calculation version, idempotency key, state, timestamps, and immutable audit evidence. A conversion must use balanced debit/credit or equivalent double-entry accounting, reserve funds atomically, and support safe release on failure/expiry. Enforce account isolation and invariant checks at the server/database boundary.

## 6. Implementation sequence

1. Inventory current TAHAWY arithmetic, all migrations and reward/commission tables, currency metadata, and any wallet schema.
2. Define typed denomination and currency metadata contracts.
3. Add a new additive wallet schema migration only after confirming migration ordering and existing constraints.
4. Implement atomic TAHAWY block conversion and exact remainder preservation.
5. Implement owner-account-only balance APIs and the three explicit holder choices.
6. Add unit and D1 integration tests for threshold boundaries, large values, concurrency, idempotency, cross-account access, missing/stale FX quotes, failed conversions, reversals, and reconciliation.
7. Keep real-money redemption/payout disabled until legal, accounting, security, and reconciliation gates are met.

## 7. Acceptance criteria

- 99,999,999 TAHAWY produces 0 SWENETR and retains 99,999,999 TAHAWY.
- 100,000,000 TAHAWY produces exactly 1 SWENETR and 0 TAHAWY remainder.
- 250,000,001 TAHAWY produces 2 SWENETR and retains 50,000,001 TAHAWY.
- Replaying the same conversion request never credits another SWENETR unit.
- Concurrent conversion attempts cannot spend or convert the same TAHAWY balance twice.
- An account cannot read or modify another account's wallet.
- A missing, expired, or unapproved FX quote does not debit or change the balance.
- No automated behavior converts a user's SWENETR to local/deal currency without explicit confirmation.


## Corrected conversion invariant — owner decision 2026-10-26

Allowed from TAHAWY (explicit account-holder choice):
1. Convert each complete block of 100,000,000 eligible TAHAWY units into one SWENETR unit, preserving any TAHAWY remainder; then retain SWENETR in the independent wallet.
2. Convert eligible TAHAWY directly into the account holder's configured local/home currency using an approved, visible, confirmed exchange quote and atomic accounting.

Forbidden, permanently:
- SWENETR -> local/home currency, SWENETR -> transaction currency, SWENETR -> any other currency.
- SWENETR -> TAHAWY.
- Automatic conversion of TAHAWY into either destination without the account holder's explicit choice.
- Treating SWENETR as 1:1 with fiat or inventing a conversion/redemption rate.

The local-currency path converts TAHAWY directly; it must never convert through SWENETR. This correction supersedes any earlier language suggesting that a SWENETR balance can be redeemed or converted.


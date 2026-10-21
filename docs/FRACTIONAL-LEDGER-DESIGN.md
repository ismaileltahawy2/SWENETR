# SWENETR — Fractional Commission Ledger Design

**Status:** TECHNICAL DESIGN / OWNER CONFIRMATION REQUIRED  
**Prepared:** 2026-10-21  
**Scope:** Proposed sub-piastre accounting precision and beneficiary balance carry-forward. This document does not authorize production settlement, a schema migration, or payouts.

## 1. Current baseline

The existing commission and reward implementation records integer minor currency units (for EGP, piastres). The existing rule remains the active implementation until a separately reviewed, owner-approved migration changes it. Existing financial rows must never be reinterpreted using a new scale.

The owner has proposed using 1,000 internal units per piastre (100,000 units per EGP), accumulating each beneficiary's fractional entitlement over time and carrying balances forward until payout eligibility. The proposal is recorded here for design work; it is not yet marked as an approved financial rule.

## 2. Proposed representation

- Currency amounts in the new precision-aware ledger are non-negative or signed **integer internal units**, never JavaScript floating-point amounts.
- Proposed EGP scale: 1 piastre = 1,000 internal units; 1 EGP = 100,000 internal units.
- Every ledger amount must be interpretable with an explicit currency and scale/rule version. Do not silently mix \`amount_minor\` and \`amount_units\`.
- Keep the original order gross/price snapshot and legacy minor-unit facts intact. Any conversion into the new scale must be explicit, deterministic, and lossless for old whole-piastre values.
- Use \`BigInt\` for intermediate products and division, and range-check before persisting to D1 integer columns.

## 3. Commission and dual attribution

- The 1% commission and 50% project / 40% referral / 10% Merchant Association split remain the current approved commercial policy.
- Under the separately documented dual-attribution rule, when both mechanisms qualify for the same transaction, split the **40% referral bucket** equally: 20% of the platform commission to the generation-tree mechanism and 20% to the original merchant's reroute/referral mechanism.
- With the proposed 1,000-unit-per-piastre scale, half-piastre allocations can be represented exactly. This removes the need to assign an odd piastre to one mechanism solely because of minor-unit rounding.
- Eligibility must be verified independently for each mechanism. If only one qualifies, do not apply the dual split by assumption; use an explicitly approved single-mechanism policy or hold the disputed amount pending a decision.
- Preserve conservation: project share + generation-tree share + merchant-reroute share + Association rewards + held amounts + confirmed surplus must reconcile exactly to the platform commission, using the same currency and scale.
- The arithmetic helper alone is not sufficient. Fulfillment must persist distinct attribution facts and ledger entries atomically, with unique idempotency keys and audit evidence.

## 4. Beneficiary balances and monthly processing

Proposed lifecycle, subject to owner confirmation and legal/payment review:

1. Record each earned amount against the individual beneficiary, mechanism, order, rule version, currency and scale.
2. Keep unresolved identity, attribution, refund, fraud or dispute cases in a held state; do not treat them as unearned or as surplus.
3. At monthly close, calculate each beneficiary's available balance independently, including prior carry-forward balances.
4. If the owner confirms a 1 EGP internal minimum threshold, mark a balance eligible for payout only when it meets that threshold and all identity, legal, tax, reversal, reconciliation and payment-provider gates pass.
5. Carry a below-threshold balance forward under the same beneficiary. Never pool unrelated people's fractional balances or round one person's amount into another person's entitlement.
6. Payout is a later, separately authorized operation. This design does not initiate or authorize real payments.

The 1 EGP threshold is only a proposed product rule; payment-provider limits, fees and applicable law may require a different operational minimum.

## 5. Budget surplus boundary

- A beneficiary's small but valid earned balance remains that beneficiary's liability/entitlement and is not budget surplus.
- A balance with unresolved entitlement remains held for review.
- Only an amount confirmed not to be owed to any party may enter the budget-surplus ledger, with source, reason, currency, scale/rule version, event reference and audit trail.
- The current legacy reason \`fractional_minor_unit_remainder\` may remain valid for historical allocations. Do not rewrite historical surplus entries. New precision-aware transactions should not use this reason merely because an amount is smaller than one piastre if the new scale can represent it.

## 6. Migration and compatibility requirements

Before coding a production schema migration:

- Add new tables/columns through an additive migration; do not alter the meaning of existing \`*_minor\` columns or historical rows.
- Define a precision-aware ledger with beneficiary ID, mechanism, order/allocation reference, integer \`amount_units\`, currency, units-per-major/scale version, status, idempotency key, timestamps and reversal/compensation linkage.
- Add uniqueness constraints for transaction/mechanism/beneficiary/rule combinations and append-only accounting facts. Lifecycle changes should use audited events or explicit compensating entries.
- Decide how the new ledger links to existing commission allocations, reserves, Association rewards and budget-surplus entries; all links must preserve exact reconciliation.
- Version commission, attribution, precision and payout policies independently where needed.
- Test SQLite/D1 behavior, integer bounds, concurrent fulfillment, retries, reversals, monthly close reruns and payout idempotency in an isolated database before considering any production migration.
- Reconcile legacy and new records without double-crediting any entitlement. Do not backfill fractional amounts by guesswork.

## 7. Required acceptance tests

1. 1 piastre converts to exactly 1,000 internal units; 1 EGP converts to exactly 100,000 units.
2. A 101-piastre referral bucket can split into 50.5 piastres per mechanism when both mechanisms qualify, with no residual piastre assigned arbitrarily.
3. If either mechanism is ineligible or unresolved, the dual-attribution path fails closed.
4. Every transaction reconciles exactly across project, referral mechanisms, Association, beneficiary balances, holds and confirmed surplus.
5. Monthly close is repeatable and idempotent; rerunning it does not duplicate balances or payouts.
6. Beneficiary A's fractional balance cannot be merged into beneficiary B's balance.
7. Below-threshold valid balances carry forward and never enter surplus merely for being small.
8. Unknown entitlement stays held; only confirmed unowed amounts flow to surplus.
9. Refunds, cancellations and chargebacks produce exact, idempotent compensating entries.
10. Legacy \`amount_minor\` records retain their historical scale and interpretation.
11. Large-value arithmetic stays within checked integer bounds; no float arithmetic is used.
12. No payout occurs until the separate identity, policy, reconciliation and authorization gates pass.

## 8. Implementation gate

Do not wire this design into fulfillment or change database scale until the owner explicitly confirms the proposed precision rule and carry-forward policy. After confirmation, implement the additive schema and pure integer helpers first, then integrate the two attribution ledgers in a separate reviewed change. Keep the PR draft/open and do not deploy or pay.

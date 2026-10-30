# Commission Party-Fee v2 — Forward Migration Design

**Status:** Design/audit artifact only. No schema migration or runtime switch is authorized by this document.
**Baseline:** branch `feat/commission-party-fees-20261030`, based on the referral-settlement work branch.

## Why a rate-only patch is unsafe

The current 1% assumption is enforced in multiple layers:

1. `migrations/0005_merchant_association_pool.sql` creates `commission_allocations` with a table CHECK:
   `commission_minor = CAST((gross_minor + 50) / 100 AS INTEGER)`.
   This enforces the legacy 1% rounded fee even if application code changes.
2. `src/lib/commerce/commission-allocation.ts` defines `COMMISSION_RATE_BASIS_POINTS = 100` and uses the v1 50/40/10 helper; the v2 helper only changes the internal 50/20/20/10 split.
3. `src/lib/commerce/commission-tahawy.ts` defines `COMMISSION_RATE_BASIS_POINTS_TAHAWY = 1_000_000n`, which is exactly 1% at 100,000,000 TAHAWY per minor currency unit.
4. `src/lib/api/commerce.functions.ts` creates the commission allocation on fulfillment using the 1% helper and separately computes TAHAWY from gross sale basis.
5. `migrations/0006_fulfillment_ledger_invariant.sql` requires a commission allocation for a fulfilled order.
6. `migrations/0061_commission_basis_matches_merchant_sale_total.sql` fixes the commission basis to the merchant-listed sale total. This remains correct and should not be weakened.

## Existing dependent ledgers and constraints

The allocation row is a parent identity for multiple immutable ledgers and guards. The audit identified at least:

- `association_pool_rewards`
- `commission_reserves`
- `budget_surplus_entries`
- `referral_tree_rewards`
- `transaction_referral_rewards`
- `commission_component_accruals`
- `budget_surplus_tahawy_entries`
- `association_reward_tahawy`
- `commission_referral_settlements`
- `commission_reserve_reclassifications`

Their constraints include currency/identity consistency, per-component pool caps, conservation, immutable attribution, idempotency, terminal-state rules, reserve reclassification requirements, and fail-closed settlement. Replacing only the commission allocation insert would strand these references or bypass accounting invariants.

## Preferred migration direction to evaluate

Do not edit the historical `0005` migration or rewrite existing 1% rows.

Evaluate a forward-only, versioned v2 parent ledger (for example `commission_allocations_v2`) rather than attempting an unsafe in-place edit of the old table CHECK. It must snapshot, in integer minor units:

- order ID, gross sale basis, currency, transaction type, and idempotency key;
- policy version and exact total rate (250 bps standard or 1,000 bps auction);
- buyer rate/fee (125 bps standard or 500 bps auction);
- seller rate/fee (125 bps standard or 500 bps auction);
- one combined commission total that equals buyer fee + seller fee;
- standard-sale internal allocation (50/20/20/10) exactly once across the combined pool;
- auction internal allocation only after a separate owner-approved mapping exists;
- rounding rule and immutable timestamps/status facts.

A v2 parent needs versioned child ledgers for each existing downstream relationship. Do not silently point old v1 children at the new parent or change the meaning of their `allocation_id`. Preserve the v1 parent and all historical child rows untouched.

## Required order and fulfillment contract changes

1. Snapshot transaction type and commission policy version on order creation so a retry cannot switch standard/auction fee policy.
2. Store the buyer and seller fee quote as immutable order facts before any payment integration is enabled.
3. Keep the buyer fee separate from the merchant-listed product price in checkout/UI.
4. Record the seller fee as a liability/deduction fact; do not pretend it has been collected or withheld while payout/payment integrations are disabled.
5. At confirmed fulfillment, create exactly one v2 commission event and its v2 internal allocation/child-ledger facts atomically with the fulfillment transition.
6. Update the fulfillment guard to require the correct v1 or v2 allocation based on the order's immutable policy version.
7. Ensure cancellation, non-fulfillment, partial fulfillment, dispute, refund, and replay paths do not create duplicate or payable fees.
8. Keep all actual collection, settlement, and payout fail-closed.

## Required test gates

- Migration bootstrap from an empty database and from a populated v1 fixture with all dependent ledger rows.
- Foreign-key check after migration; verify every old allocation and dependent row is byte-for-byte/field-for-field unchanged.
- Exact 2.5% standard and 10% auction calculations; buyer/seller halves; total conservation; deterministic one-minor-unit remainder.
- No stacking of standard and auction commission.
- Policy version and transaction type remain immutable across retries.
- Fulfillment, cancellation, refund/reversal, idempotency, and concurrent retry contracts.
- V2 internal 50/20/20/10 conservation and all Association/referral/reserve/surplus caps.
- TAHAWY conversion at 2.5% standard and 10% auction with no float arithmetic, plus source-currency isolation.
- UI/adaptation checks and exact-commit CircleCI verification.
- D1-specific concurrency remains a separate gate; SQLite tests do not prove live D1 concurrency.

## Auction implementation inventory

- The current repository has no auction route, bid model, auction order state machine, or auction fulfillment handler in the inspected `src/routes` and `src/lib/api/commerce.functions.ts` paths. The auction rate calculator is therefore a policy-ready pure helper only; no auction fee can be generated by the current commerce flow.
- A future auction feature must identify the authoritative winning bid, winner/seller identities, reserve/close/cancel rules, anti-sniping or extension behavior if any, and successful completion event before the 10% fee can be attached to an order. Do not infer these auction mechanics from the standard-sale order flow.

## Explicitly out of scope until separately approved

- Auction internal allocation to project/referrals/Association.
- Live payment collection, seller withholding, disbursement, wallet credit, or payout.
- Production D1 migration, deployment, public release, or changing historical financial facts.

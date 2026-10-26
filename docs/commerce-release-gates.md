# Commerce release gates — separate commission model

## Accepted pricing rule (2026-10-25)

- Product listings show the merchant's listed unit price unchanged.
- SWENETR commission is calculated once from the full merchant-listed order subtotal (`unit_price_minor × quantity`) and rounded to the smallest currency unit. Any per-unit commission shown on product cards is indicative only, not the accounting source of truth.
- Customer total for a SWENETR-direct order is `unit_price_minor × quantity + swenetr_commission_total_minor + external_platform_fee_total_minor`.
- External-platform fees are recorded only when the platform policy actually applies and the amount, platform ID, and policy version are known.
- The commission allocation is 50% SWENETR / 40% referral share / 10% Merchant Association Pool. Shares are split from the saved commission snapshot, never recalculated as 1% of the customer total.

## Migration sequence and integrity

- `0014_order_price_uplift_snapshot.sql` adds historical base-price snapshots without changing historical order totals.
- `0015_order_separate_commission.sql` adds an indicative per-unit commission, the exact order-level commission snapshot, and optional platform-fee snapshots; SQL triggers validate the rate, arithmetic, policy metadata, and total.
- `0016_commission_basis_integrity.sql` records and validates `commission_basis_minor` separately from `gross_minor` (the customer total), and locks commission snapshots after allocation.
- The original 1%-of-`gross_minor` table check was removed from the draft `0005_merchant_association_pool.sql` because it would double-count a commission already included in the customer total. The draft integration now validates the allocation against the saved order commission snapshot.
- PR #24's `0005_product_owner_history_guard.sql` duplicates the equivalent trigger already in `0013_product_owner_immutable_after_orders.sql`; do not add a second migration under the colliding number.
- These are draft-branch migrations. Do not apply them to any live database until the complete migration ledger is reconciled and the full integration branch is reviewed.

## Parallel-branch migration reconciliation (merge blocker)

The migration history is currently divergent and must not be combined by copying files wholesale:

- `main` currently has `0001`–`0004`.
- This draft branch adds `0005`–`0016` for the merchant association, fulfillment guards, product-owner history, order snapshots, and separate commission.
- PR #24 independently proposes `0005_product_owner_history_guard.sql`, which duplicates the intent of this branch's `0013_product_owner_immutable_after_orders.sql`.
- PR #15 is based on `feat/merchant-association-pool` and has a different `0005`–`0021` history, including beneficiary/referral ledgers and reversals.

All these branches have unique numeric prefixes internally, but their histories are not mutually compatible as-is. Choose a canonical migration ledger, preserve each approved invariant, assign unique migration numbers and dependencies deliberately, and run a full clean-upgrade test before any merge. Never apply this draft sequence to a live database.

## Required verification

- [x] Pure pricing helper tests cover 1% rounding, zero prices, safe-integer bounds, and order-subtotal rounding (including small-unit multi-quantity orders).
- [x] Migration tests preserve historical totals, reject invalid commission/platform-fee snapshots, and assert unique numeric prefixes across the branch's migration files.
- [x] Ledger SQLite tests verify 50/40/10 conservation and reject commission calculated from the customer total.
- [x] API rejects fulfillment for legacy orders without a saved commission-rate snapshot.
- [x] CircleCI passed on commit `ec0bcc01c01ccd50a75d084312b46ec44c811bd9` (lint, typecheck, automated tests, local-only D1 migration smoke test, Cloudflare Worker build, and app build). Recheck after subsequent commits.
- [ ] Reconcile the full migration ledger and test the complete chain against Cloudflare D1 staging before any deployment decision.
- [ ] Review refunds, chargebacks, multi-currency conversions, and payout/settlement controls separately; settlement remains disabled.

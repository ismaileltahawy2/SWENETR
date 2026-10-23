# SWENETR commerce release gates

Status: draft engineering checklist. No production deployment is authorized by this document.

## Pull-request dependency map

- PR #24 branch `fix/product-owner-history-guard-minimal` adds `migrations/0005_product_owner_history_guard.sql` and the product-owner-history trigger test. The migration file was verified on that branch (blob `7e3fc02f7508b3bb95fb3c1d86d1b5733269e766`); PR #24 is based on `main`.
- PR #25 adds stale product snapshot guards to `placeOrder` and is also based on `main`; its changed-file list does not include migration 0005.
- PR #30 branch `feat/integrate-project-price-uplift` adds `migrations/0006_order_price_uplift_snapshot.sql` and pricing changes on top of PR #25's branch. The 0006 migration was verified on that branch (blob `25abfb9f20ffe6add50469d8175acd308839c227`).

**Required before PR #30 can be considered merge-ready:** reconcile the independent PR #24 migration 0005 into the eventual integration branch, ensure migration numbering and application order are valid, and inspect the combined diff for conflicts. Do not assume PR #25 already contains migration 0005. Do not merge PR #30 directly to `main` without preserving the stale-snapshot guards and applying all required migrations in order.

## Required validation before release

1. Run `bun run test`, `bun run typecheck`, and `bun run build` in an authorized environment.
2. Apply all migrations in sequence to a clean test database and to a copy of a representative existing schema; verify the new columns and owner-history trigger coexist.
3. Before enabling pricing, audit existing `products.price_minor` and `orders.unit_price_minor` values for integer/non-negative/safe-range assumptions; verify the backfill handles zero-priced historical orders and does not change any existing `unit_price_minor` or `total_minor`.
4. Verify historical orders retain their previous customer totals and base snapshots without retroactive repricing.
5. Verify product listing, order checkout, merchant dashboard, and order details all calculate the same 1% uplift from the merchant-entered base price.
6. The in-memory SQLite regression file now covers last-unit stock claims, repeated cancellation, stale price/owner snapshots, inactive/deleted products, depleted stock, post-fulfillment cancellation, and skipping the pending-to-accepted transition. These tests mirror SQL guards; they do not execute the production server function and do not prove concurrent D1 behavior. Run them, then exercise last-stock attempts, cancellation idempotency, and state transitions against Cloudflare D1/Worker or a faithful integration harness.
7. Verify external-channel sync does not compound the uplift and communicates the final listed price transparently. Channel sync is not implemented by the current pricing PR.
8. Keep referral entry and commission creation disabled until referral-code ownership/validity checks and a durable commission ledger are implemented.
9. Obtain appropriate accounting/legal review of minor-unit rounding and required price disclosures before production use.

## Current limitations

- Project tests/build and live D1/Worker integration have not been run from this environment; the newly expanded SQLite tests are committed but unexecuted.
- No workflow runs were returned for the latest tested commits.
- This checklist does not authorize merge, deployment, schema changes to production, billing changes, or modifications to secrets/DNS.

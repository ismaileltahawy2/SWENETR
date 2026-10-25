# SWENETR commerce release gates

Status: draft engineering checklist. No production deployment is authorized by this document.

## Pull-request dependency map

- PR #24 branch `fix/product-owner-history-guard-minimal` adds `migrations/0005_product_owner_history_guard.sql` and the product-owner-history trigger test. The migration file was verified on that branch (blob `7e3fc02f7508b3bb95fb3c1d86d1b5733269e766`); PR #24 is based on `main`.
- PR #25 adds stale product snapshot guards to `placeOrder` and is also based on `main`; its changed-file list does not include migration 0005.
- PR #30 branch `feat/integrate-project-price-uplift` adds `migrations/0014_order_price_uplift_snapshot.sql` and pricing changes on top of PR #25's branch. The 0006 migration was verified on that branch (blob `25abfb9f20ffe6add50469d8175acd308839c227`).
- PR #21 branch `fix/commission-order-ledger-consistency` contains `0005_merchant_association_pool.sql`, `0006_fulfillment_ledger_invariant.sql`, and `0007_remove_manual_design_seed_products.sql`. These are independent from PR #24's owner-history migration and PR #30's pricing migration; same-number files do not mean equivalent migrations.

**Migration-number collision — integration blocker:** the current independent branches reuse migration numbers:
- `0005_product_owner_history_guard.sql` (PR #24) conflicts by sequence number with `0005_merchant_association_pool.sql` (PR #21).
- `0014_order_price_uplift_snapshot.sql` (PR #30) conflicts by sequence number with `0006_fulfillment_ledger_invariant.sql` (PR #21).

Before any integration, establish one canonical migration sequence and renumber/reconcile the files so every migration executes exactly once in dependency order. Preserve already-applied migration history: do not silently rename a migration that may already be recorded in a database's migration ledger. The association pool migration must precede the fulfillment invariant and seed cleanup; the owner-history trigger requires the commerce tables; the pricing snapshot migration requires the orders table. Re-run all migrations from a clean schema and test an existing-schema upgrade.

Do not merge PR #30 directly to `main`; retain PR #25's stale-snapshot guards and reconcile PR #24 and PR #21 before deciding the final migration sequence.

## Verification snapshot — 2026-10-25 01:27 UTC

Statuses are commit-specific; a previous green run does not certify a later commit.

- PR #21 / `fix/commission-order-ledger-consistency`: `e1a0b32c20766097bcbd997d65ece20ec66cc90c` — CircleCI success. This revision adds a regression test showing that an included uplift of 1,500 piastres is allocated as 1,500, while wrongly calculating 1% from the 151,500-piastre customer total would produce 1,515.
- `fix/fulfillment-ledger-invariant`: `dbb6a2d46edd1e70098432b5e2cd7a0bddedc872` — CircleCI success.
- PR #24 / `fix/product-owner-history-guard-minimal`: latest head `09ed4342abb4254806151ec492368c0b1a97bdf1` — CircleCI failure persists after adding a comment-only migration guard and correcting its SQL comment-stripping regex. The exact failing step/log is still unavailable through the current status endpoint, so do not assume the guard was the only failure.
- PR #30 / `feat/integrate-project-price-uplift`: source/test commit `bcd4f4c321d883578b3a174a5dd5af7edacf282f` passed CircleCI (workflow: https://app.circleci.com/workflow/7959436c-98b8-4b43-b9d9-92b2ef403d22/job/de12625c-1614-425d-a00a-f803bfc99af2). It added `tests/order-price-uplift-migration.test.ts`, which executes migration 0006 against SQLite fixtures and verifies that existing nonzero and zero-priced orders retain `unit_price_minor`/`total_minor` while base-price snapshots are backfilled without inventing a historical uplift. The intermediate documentation-only commit `6d47fd36ee79f5f292fe1af52588b4fcb0fd86f6` had CircleCI failure (pipeline #696); its exact failing step/log remains unavailable. Follow-up documentation commit `843f024a33235d532bce79550f9e77bb33cf316e` passed CircleCI (workflow: https://app.circleci.com/workflow/bfbd808c-c788-442f-b30c-93563de92788/job/6e21b2bb-d291-46f7-a25e-7d52f2b524a6). This clears the current verification status but does not identify the earlier failure's cause. The financial-basis conflict with PR #21 remains unresolved.
- PR #30 is based on PR #25's `fix/order-placement-snapshot-guard-minimal` branch, not directly on `main`. Keep the dependency explicit when planning integration.

No merge has been performed. Do not infer a passing build from the earlier successful pricing-branch commit; each new commit requires fresh CircleCI verification.

## Canonical migration sequence proposal (not yet applied)

The ledger branch currently contains the following additive sequence after the shared base migrations 0001–0004:

1. `0005_merchant_association_pool.sql` — association membership, canonical product identity, commission allocations/reserves and reward structures.
2. `0006_fulfillment_ledger_invariant.sql` — requires `commission_allocations` from 0005.
3. `0007_remove_manual_design_seed_products.sql` — the inspected predicate deletes only the three explicitly named seed product IDs (`seed-product-phone`, `seed-product-home`, `seed-product-office`) and only when no order or association reward references the product. Keep the order-history protection; verify those IDs against the actual seed inventory before applying.
4. `0008_commission_order_consistency.sql` — requires `commission_allocations`.
5. `0009_order_snapshot_integrity.sql` — requires association migration's `canonical_product_id` order column and commission ledger.
6. `0010_order_state_machine.sql`.
7. `0011_order_merchant_product_consistency.sql`.
8. `0012_allocated_order_cannot_be_cancelled.sql`.
9. `0013_product_owner_immutable_after_orders.sql`.

Two branch-level adjustments are required before a unified integration branch can be considered:

- PR #24's `0005_product_owner_history_guard.sql` installs the same trigger name, condition and abort message as PR #21's `0013_product_owner_immutable_after_orders.sql`. If the ledger sequence is adopted, retain one canonical migration (prefer the existing 0013 ledger migration) and do not ship both copies. This is a semantic duplicate, not merely a numbering collision.
- PR #30's `0014_order_price_uplift_snapshot.sql` must not overwrite the ledger branch's 0006. In a unified sequence based on the ledger branch, place the pricing snapshot after 0013 as a new `0014_order_price_uplift_snapshot.sql`, then update tests/docs that reference its path. Keep the current PR #30 migration unchanged while its branch remains based on PR #25; do not rename an already-applied migration. The canonical rename belongs only in a coordinated integration branch after checking migration ledgers.

This is a proposed ordering, not an authorization to apply schema changes. Before finalizing it, inspect 0007's cleanup predicate and verify whether any database has recorded any of the colliding migration names or numbers. If migrations are tracked by filename, preserve recorded identifiers and use a compatibility migration strategy rather than renaming applied files.

## Financial-basis conflict requiring an explicit accounting decision

The pricing branch now adds a 1% uplift to the merchant-entered base price (for example, 500.00 becomes 505.00). The ledger branch's association migration defines a separate `commission_minor = round(gross_minor / 100)` rule, and its consistency trigger requires `gross_minor = orders.total_minor`. Once the order total includes the uplift, these rules calculate another 1% from the customer-facing total rather than allocating exactly the already-included uplift.

Concrete regression example: a merchant base price of 50,000 piastres (500.00 EGP) produces a single included uplift of 500 piastres and a customer total of 50,500 piastres (505.00 EGP). Applying the ledger's current 1% rule to that customer total yields 505 piastres, not the intended 500 piastres. The five-piastre excess is a second charge on the already-included uplift. The acceptance test must assert `commission_minor = project_uplift_unit_minor * quantity` for this pricing model (with a documented rounding policy for unit vs order totals), and must also assert that the allocation's 50/40/10 shares sum exactly to that one uplift. Do not solve this by silently changing historical orders or only changing the displayed price.

Do not connect the pricing snapshot to commission allocation until the canonical ledger explicitly distinguishes:
- merchant base amount (the commission/uplift calculation basis),
- customer-facing total (the order's payable/listed amount),
- the single included 1% project amount, and
- allocation of that same amount into 50% SWENETR / 40% referral / 10% association, without adding a second 1% charge.

Add database constraints and regression tests that prove the allocation sums exactly to the included uplift, while preserving the customer total and historical orders. This is an accounting invariant, not a rounding-only detail; no financial settlement should be enabled until it is resolved and reviewed.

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
- The pricing branch initially had no `.circleci/config.yml`; CircleCI explicitly reported `No configuration was found in your project` (pipeline #685). Restored the verification configuration from the known working fulfillment branch in commit `a90a6d68`. Commit `bcd4f4c321d883578b3a174a5dd5af7edacf282f` passed, but the latest documentation-only head `6d47fd36ee79f5f292fe1af52588b4fcb0fd86f6` failed CircleCI. The failure's exact step/log remains unavailable; do not infer its cause or carry the earlier success forward.
- This checklist does not authorize merge, deployment, schema changes to production, billing changes, or modifications to secrets/DNS.

## Pricing policy change — 2026-10-25

The active product-price rule is now: the merchant's listed price remains unchanged and visible as the product price; SWENETR's 1% commission is calculated from that merchant price and shown as a separate line item. The customer total for a SWENETR-direct order is the merchant price multiplied by quantity plus the separately calculated SWENETR commission multiplied by quantity. Never calculate the commission from the already-totalled amount.

External marketplace/platform fees are not SWENETR commission and must not be invented or universally applied by SWENETR. Show or collect them only when the specific external platform's policy actually applies; identify them as that platform's own fee, separately from the merchant's product price and SWENETR commission.

The current pricing helper and UI now reflect the separate-line model. **Database integration is not yet release-ready:** before considering this complete, reconcile order snapshot columns and any database triggers/checks that assume `total_minor = unit_price_minor * quantity`. The order record must preserve the merchant unit price, SWENETR commission amount/rate, external-platform fee only when actually known/applicable, and final payable total as separate auditable values. Add migration and SQLite regression tests without rewriting migrations that may already have been applied. Verify cancellation/refund/commission-ledger calculations against the new total model.

Latest confirmed CircleCI success before this documentation update: commit `6d4374a55be6963883de9ad0bdb6727eeb16a771` at https://app.circleci.com/workflow/bcb71914-ab50-4d83-8feb-01bd78f62a09/job/4fb187e3-674b-4d1c-bc3d-75b834573926. Recheck CI for the current head after documentation changes.

## Order amount integrity and migration numbering

The pricing schema is reserved as `0014_order_price_uplift_snapshot.sql` followed by `0015_order_separate_commission.sql` on this draft branch, avoiding the known parallel-branch collisions at `0005` and `0006`. This does not resolve the separate PR #21 / PR #24 `0005` collision; reconcile the complete migration ledger before any integration or application of migrations.

Migration `0015` adds explicit per-unit SWENETR commission, its rate, and optional external-platform fee metadata. Insert/update triggers require a fee-bearing order's `total_minor` to equal `unit_price_minor × quantity + swenetr_commission_unit_minor × quantity + external_platform_fee_total_minor`. Historical rows with defaulted new fee fields are preserved and are not retroactively repriced. External-platform fees remain zero unless the applicable platform policy supplies a known amount.

SQLite logic validation on 2026-10-25 confirmed a valid example (50,000 minor-unit merchant price × 3 + 500 commission per unit × 3 = 151,500 total) is accepted, while a one-minor-unit mismatch is rejected on both insert and update. This isolated SQLite check is supplementary; CircleCI remains the authoritative repository test/build result.

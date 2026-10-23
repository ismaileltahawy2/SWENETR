# SWENETR Commission Ledger Design — 2026-10-23

Status: proposed engineering design; not implemented, not production-verified.

## Approved business rule: platform uplift added to merchant base price

SWENETR's pricing rule is a **1% project uplift added on top of the merchant's entered base price**, not a deduction from the merchant's proceeds and not an extra fee silently taken from the customer at checkout.

- The merchant enters and retains their own base price.
- SWENETR computes a separately recorded 1% project amount from that base price.
- The displayed SWENETR/channel price is base price + project uplift.
- Example: merchant base price EGP 500.00; SWENETR amount EGP 5.00; displayed price EGP 505.00.
- The product page/checkout should disclose the base price and project uplift clearly, with the final price visible before purchase. Do not describe the uplift as a tax or government fee.
- Apply this pricing rule consistently on the SWENETR store, app, and supported connected sales channels. Integrations must pass a stable base price and project uplift/price breakdown, so syncing a product does not add 1% repeatedly. Recompute from the merchant's base price, never from a previously uplifted channel price.
- Keep a snapshot of base price, applied rate, uplift amount, final displayed price, and currency for each order. Do not retroactively rewrite past orders when the merchant changes a price or the project rate changes.
- This rule is intended to avoid reducing the merchant's entered base price. Tax, shipping, platform terms, external channel restrictions, and legally required price disclosures still need separate validation before launch.

Important arithmetic distinction: this policy defines uplift as 1% of the merchant's base price. Therefore, on a final displayed price of EGP 505, the uplift is EGP 5 (1% of EGP 500), not 1% of EGP 505. Do not implement a second calculation using the final displayed amount.

## Required accounting record

Create one commission/uplift record per order, protected by a unique constraint on `order_id`. The record should capture at least:

- stable record ID and unique order ID;
- merchant ID and currency copied from the order at creation time;
- merchant base amount in integer minor units;
- applied rate in basis points (100 basis points = 1%);
- uplift amount in integer minor units, calculated once from the captured base amount and rate;
- final displayed/order amount in integer minor units;
- lifecycle status (`pending`, `eligible`, `cancelled`, and eventually `settled` only when settlement is actually supported);
- creation and last-transition timestamps;
- explicit transition/audit events with actor, old state, new state, reason and timestamp.

Never use floating-point currency. Do not recalculate historical uplift from the current product price, current seller, or current rate. Store the base-price snapshot, applied rate, uplift and final amount with the order's record.

## Lifecycle

1. Order accepted by the database: reserve stock and create the order plus its pending uplift record in one atomic operation.
2. Order fulfilled by the merchant: mark the uplift eligible exactly once and append an audit event.
3. Order cancelled before fulfillment: mark the uplift cancelled and restore stock exactly once in the same atomic operation.
4. Repeated requests, stale states, wrong merchant IDs, and concurrent requests must not duplicate a record or its audit event.
5. Settlement is a separate future capability. Never mark an amount settled without a recorded settlement reference and reconciliation evidence.

## Amount arithmetic

Use integer minor units throughout. With a rate stored in basis points, the unrounded numerator is `base_minor * rate_bps` and the denominator is 10,000. The final rounding rule must be explicitly approved and tested before implementation (recommended: round half up for non-negative amounts: `floor((base_minor * rate_bps + 5000) / 10000)`). Record the exact uplift amount on the record so future rate changes cannot rewrite history. Define a rounding policy for fractional piastres before implementation.

Example: base price EGP 500.00 = 50,000 piastres; 100 bps produces 500 piastres = EGP 5.00; final displayed price is EGP 505.00.

## Suggested data model

- `commission_ledger` (or `project_uplift_ledger`): one row per order, unique `order_id`, immutable base/uplift/final-price snapshot columns, lifecycle status, timestamps.
- `commission_events` (or `project_uplift_events`): append-only state transition log, unique event ID, order/ledger ID, previous status, next status, actor ID (nullable for system actions), reason, timestamp.
- Use foreign keys where supported by the configured D1 schema. Add indexes for merchant/status/date reporting.

The event log is the audit history; the ledger row is the current summary. A unique order constraint is mandatory for idempotency.

## Migration and branch sequencing warning

The default branch currently has migrations 0001–0004. PR #24 separately proposes migration 0005 for product ownership history. Do not create a competing migration numbered 0005 on another branch and merge it blindly. The ledger migration must be numbered after the ownership-guard migration is reconciled, and the migration runner's ordering behavior must be verified.

## Verification gates

- Unit tests for exact uplift arithmetic, rounding boundaries, currency snapshots, no-referral orders, and unique-order enforcement.
- SQLite migration tests against the complete ordered migration set.
- D1/Worker integration tests for concurrent order placement, fulfillment, cancellation, retries, and rollback behavior.
- Reconciliation check: sum of eligible project-uplift records by currency and period, with no duplicate order IDs.
- UI/dashboard must distinguish merchant base sales, project uplift, cancelled uplift, and settled uplift; do not label eligible amounts as collected revenue.
- Channel sync tests must prove repeated synchronization never compounds the uplift (e.g. base 500 always yields displayed 505, not 510.05).

## Not yet included

This proposal does not implement payment collection, payouts, tax reporting, refunds after fulfillment, dispute adjustments, or settlement. These require explicit accounting and legal decisions. No production behavior should change until the implementation passes the gates above.

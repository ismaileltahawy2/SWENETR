# SWENETR Commission Ledger Design — 2026-10-23

Status: proposed engineering design; not implemented, not production-verified.

## Business rule

SWENETR's approved base model is a 1% platform commission on the gross value of a sale completed through the SWENETR merchant system. It is not a percentage of merchant profit and is not conditional on a referral code.

## Required accounting record

Create one commission record per order, protected by a unique constraint on `order_id`. The record should capture at least:

- stable record ID and unique order ID;
- merchant ID and currency copied from the order at creation time;
- gross order amount in integer minor units;
- rate in basis points (100 basis points = 1%);
- commission amount in integer minor units, calculated once from the captured gross amount and rate;
- lifecycle status (`pending`, `eligible`, `cancelled`, and eventually `settled` only when settlement is actually supported);
- creation and last-transition timestamps;
- explicit transition/audit events with actor, old state, new state, reason and timestamp.

Never use floating-point currency. Do not recalculate historical commission from the current product price, current seller, or current rate. Store the applied rate and monetary snapshot with the order's commission record.

## Lifecycle

1. Order accepted by the database: reserve stock and create the order plus its pending commission record in one atomic operation.
2. Order fulfilled by the merchant: mark the commission eligible exactly once and append an audit event.
3. Order cancelled before fulfillment: mark the commission cancelled and restore stock exactly once in the same atomic operation.
4. Repeated requests, stale states, wrong merchant IDs, and concurrent requests must not duplicate a commission or its audit event.
5. Settlement is a separate future capability. Never mark an amount settled without a recorded settlement reference and reconciliation evidence.

## Amount arithmetic

Use integer minor units throughout. With a rate stored in basis points, the unrounded numerator is `gross_minor * rate_bps` and the denominator is 10,000. The final rounding rule must be explicitly approved and tested before implementation (recommended: round half up for non-negative amounts: `floor((gross_minor * rate_bps + 5000) / 10000)`). Record the exact amount on the commission row so future rate changes cannot rewrite history.

Example: gross sale EGP 100.00 = 10,000 piastres; 100 bps produces 100 piastres = EGP 1.00.

## Suggested data model

- `commission_ledger`: one row per order, unique `order_id`, immutable amount/snapshot columns, lifecycle status, timestamps.
- `commission_events`: append-only state transition log, unique event ID, order/ledger ID, previous status, next status, actor ID (nullable for system actions), reason, timestamp.
- Use foreign keys where supported by the configured D1 schema. Add indexes for merchant/status/date reporting.

The event log is the audit history; the ledger row is the current summary. A unique order constraint is mandatory for idempotency.

## Migration and branch sequencing warning

The default branch currently has migrations 0001–0004. PR #24 separately proposes migration 0005 for product ownership history. Do not create a competing migration numbered 0005 on another branch and merge it blindly. The ledger migration must be numbered after the ownership-guard migration is reconciled, and the migration runner's ordering behavior must be verified.

## Verification gates

- Unit tests for exact arithmetic, rounding boundaries, currency snapshots, no-referral orders, and unique-order enforcement.
- SQLite migration tests against the complete ordered migration set.
- D1/Worker integration tests for concurrent order placement, fulfillment, cancellation, retries, and rollback behavior.
- Reconciliation check: sum of eligible commission records by currency and period, with no duplicate order IDs.
- UI/dashboard must distinguish gross sales, eligible commission, cancelled commission, and settled commission; do not label eligible amounts as collected revenue.

## Not yet included

This proposal does not implement payment collection, payouts, tax reporting, refunds after fulfillment, dispute adjustments, or settlement. These require explicit accounting and legal decisions. No production behavior should change until the implementation passes the gates above.

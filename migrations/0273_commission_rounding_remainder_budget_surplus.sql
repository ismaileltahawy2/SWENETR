-- Owner-approved 2026-11-25 rule:
-- Split the commission into equal whole minor units for buyer and seller.
-- Any indivisible one-minor-unit remainder is recorded in its own owner-only,
-- held Budget Surplus ledger line when the commission allocation is created.
-- Existing order snapshots remain unchanged and may still use the prior split.

ALTER TABLE orders ADD COLUMN commission_rounding_surplus_minor INTEGER;

DROP TRIGGER IF EXISTS trg_orders_shared_commission_requires_even_minor_units;
DROP TRIGGER IF EXISTS trg_fulfilled_orders_shared_commission_requires_even_minor_units;
DROP TRIGGER IF EXISTS trg_orders_buyer_commission_snapshot_insert_guard;
DROP TRIGGER IF EXISTS trg_orders_fulfillment_requires_buyer_commission_snapshot;
DROP TRIGGER IF EXISTS trg_commission_allocation_matches_buyer_paid_order_snapshot;

CREATE TRIGGER trg_orders_buyer_commission_snapshot_insert_guard
BEFORE INSERT ON orders
WHEN
  (NEW.commission_snapshot_required=0 AND (
    NEW.commission_policy_version IS NOT NULL
    OR NEW.commission_transaction_kind IS NOT NULL
    OR NEW.commission_rate_rule_version IS NOT NULL
    OR NEW.commission_rate_basis_points IS NOT NULL
    OR NEW.commission_payer_rule_version IS NOT NULL
    OR NEW.commission_payer IS NOT NULL
    OR NEW.commission_split_rule_version IS NOT NULL
    OR NEW.commission_total_minor IS NOT NULL
    OR NEW.buyer_commission_minor IS NOT NULL
    OR NEW.seller_commission_minor IS NOT NULL
    OR NEW.commission_rounding_surplus_minor IS NOT NULL
    OR NEW.buyer_payable_total_minor IS NOT NULL
    OR NEW.seller_net_minor IS NOT NULL
  ))
  OR
  (NEW.commission_snapshot_required=1 AND (
    NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-buyer-seller'
    OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
    OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
    OR NEW.commission_rate_basis_points IS NOT 250
    OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-buyer-seller-half'
    OR NEW.commission_payer IS NOT 'buyer_and_seller'
    OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
    OR NEW.currency IS NOT 'EGP'
    OR typeof(NEW.commission_basis_minor)<>'integer'
    OR NEW.commission_basis_minor<=0
    OR NEW.commission_basis_minor>9007199254740991
    OR NEW.commission_basis_minor IS NOT NEW.total_minor
    OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
    OR NEW.buyer_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
    OR NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
    OR NEW.commission_rounding_surplus_minor IS NOT NEW.commission_total_minor%2
    OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
    OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
  ))
BEGIN
  SELECT RAISE(ABORT, 'new ordinary orders require an equal whole-minor-unit payer split and separately recorded rounding remainder');
END;

CREATE TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND (
  NEW.commission_snapshot_required IS NOT 1
  OR NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-buyer-seller'
  OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
  OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
  OR NEW.commission_rate_basis_points IS NOT 250
  OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-buyer-seller-half'
  OR NEW.commission_payer IS NOT 'buyer_and_seller'
  OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
  OR NEW.currency IS NOT 'EGP'
  OR typeof(NEW.unit_price_minor)<>'integer'
  OR NEW.unit_price_minor<=0
  OR typeof(NEW.quantity)<>'integer'
  OR NEW.quantity NOT BETWEEN 1 AND 100
  OR typeof(NEW.total_minor)<>'integer'
  OR NEW.total_minor IS NOT NEW.unit_price_minor*NEW.quantity
  OR NEW.commission_basis_minor IS NOT NEW.total_minor
  OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
  OR NOT (
    (
      NEW.commission_rounding_surplus_minor IS NEW.commission_total_minor%2
      AND NEW.buyer_commission_minor IS CAST(NEW.commission_total_minor/2 AS INTEGER)
      AND NEW.seller_commission_minor IS CAST(NEW.commission_total_minor/2 AS INTEGER)
    )
    OR
    (
      NEW.commission_rounding_surplus_minor IS NULL
      AND NEW.buyer_commission_minor IS CAST((NEW.commission_total_minor+1)/2 AS INTEGER)
      AND NEW.seller_commission_minor IS NEW.commission_total_minor-NEW.buyer_commission_minor
    )
  )
  OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
  OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
)
BEGIN
  SELECT RAISE(ABORT, 'fulfillment requires a valid immutable payer split and rounding disposition');
END;

CREATE TRIGGER trg_commission_allocation_matches_buyer_paid_order_snapshot
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
)
AND NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.status='accepted'
    AND o.commission_snapshot_required=1
    AND o.commission_policy_version='commission-policy-v5-ordinary-250bp-buyer-seller'
    AND o.commission_transaction_kind='ordinary_sale'
    AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
    AND o.commission_rate_basis_points=250
    AND o.commission_payer_rule_version='commission-payer-v2-buyer-seller-half'
    AND o.commission_payer='buyer_and_seller'
    AND o.commission_split_rule_version=NEW.rule_version
    AND o.total_minor=NEW.gross_minor
    AND o.commission_basis_minor=NEW.gross_minor
    AND o.currency=NEW.currency
    AND o.commission_total_minor=NEW.commission_minor
    AND (
      (
        o.commission_rounding_surplus_minor=o.commission_total_minor%2
        AND o.buyer_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)
        AND o.seller_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)
      )
      OR
      (
        o.commission_rounding_surplus_minor IS NULL
        AND o.buyer_commission_minor=CAST((o.commission_total_minor+1)/2 AS INTEGER)
        AND o.seller_commission_minor=o.commission_total_minor-o.buyer_commission_minor
      )
    )
    AND o.buyer_payable_total_minor=o.total_minor+o.buyer_commission_minor
    AND o.seller_net_minor=o.total_minor-o.seller_commission_minor
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match the immutable buyer-seller order snapshot');
END;

-- A physically separate Budget Surplus book: never mixed with project, referral,
-- Association, TAHAWY, or either payer's commission amount.
CREATE TABLE budget_surplus_commission_rounding_entries (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor)='integer' AND amount_minor=1),
  currency TEXT NOT NULL CHECK (currency='EGP'),
  reason TEXT NOT NULL CHECK (reason='indivisible_commission_minor_unit'),
  owner_review_status TEXT NOT NULL DEFAULT 'held_for_owner_review'
    CHECK (owner_review_status='held_for_owner_review'),
  visibility_scope TEXT NOT NULL DEFAULT 'owner_developer_only'
    CHECK (visibility_scope='owner_developer_only'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TRIGGER trg_orders_commission_rounding_surplus_immutable
BEFORE UPDATE OF commission_rounding_surplus_minor ON orders
BEGIN
  SELECT RAISE(ABORT, 'order commission rounding surplus snapshot is immutable');
END;

CREATE INDEX idx_budget_surplus_commission_rounding_order
  ON budget_surplus_commission_rounding_entries(order_id, created_at);

CREATE TRIGGER trg_budget_surplus_commission_rounding_matches_order
BEFORE INSERT ON budget_surplus_commission_rounding_entries
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  WHERE a.id=NEW.allocation_id
    AND o.id=NEW.order_id
    AND a.currency=NEW.currency
    AND o.commission_snapshot_required=1
    AND o.commission_rounding_surplus_minor=NEW.amount_minor
    AND o.commission_total_minor=o.buyer_commission_minor+o.seller_commission_minor+NEW.amount_minor
)
BEGIN
  SELECT RAISE(ABORT, 'commission rounding surplus must match the exact immutable order and allocation remainder');
END;

CREATE TRIGGER trg_budget_surplus_commission_rounding_immutable
BEFORE UPDATE ON budget_surplus_commission_rounding_entries
BEGIN
  SELECT RAISE(ABORT, 'commission rounding surplus entries are immutable');
END;

CREATE TRIGGER trg_budget_surplus_commission_rounding_no_delete
BEFORE DELETE ON budget_surplus_commission_rounding_entries
BEGIN
  SELECT RAISE(ABORT, 'commission rounding surplus entries cannot be deleted; use reviewed compensating entries');
END;

CREATE TRIGGER trg_commission_allocation_record_rounding_surplus
AFTER INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.commission_snapshot_required=1
    AND o.commission_rounding_surplus_minor=1
)
BEGIN
  INSERT INTO budget_surplus_commission_rounding_entries (
    id, allocation_id, order_id, amount_minor, currency, reason,
    owner_review_status, visibility_scope, idempotency_key
  )
  SELECT
    'commission-rounding-surplus:' || NEW.id,
    NEW.id,
    o.id,
    o.commission_rounding_surplus_minor,
    o.currency,
    'indivisible_commission_minor_unit',
    'held_for_owner_review',
    'owner_developer_only',
    'commission-rounding-surplus:' || NEW.id
  FROM orders o
  WHERE o.id=NEW.order_id
    AND o.commission_snapshot_required=1
    AND o.commission_rounding_surplus_minor=1;
END;

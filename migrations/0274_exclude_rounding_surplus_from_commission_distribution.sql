-- The payer-side indivisible minor unit is a fifth, isolated destination.
-- The four 50/20/20/10 commission components therefore distribute only the
-- remaining whole minor units. The allocation header keeps the full commission
-- total; rounding_surplus_minor records the amount carved out of those components.

ALTER TABLE commission_allocations
  ADD COLUMN rounding_surplus_minor INTEGER NOT NULL DEFAULT 0
  CHECK (typeof(rounding_surplus_minor)='integer' AND rounding_surplus_minor IN (0,1));

CREATE TRIGGER trg_commission_allocations_rounding_surplus_exact_safe
BEFORE INSERT ON commission_allocations
WHEN typeof(NEW.rounding_surplus_minor)<>'integer'
  OR NEW.rounding_surplus_minor NOT IN (0,1)
  OR NEW.rounding_surplus_minor>NEW.commission_minor
BEGIN
  SELECT RAISE(ABORT, 'commission allocation rounding surplus must be zero or one valid minor unit');
END;

CREATE TRIGGER trg_commission_allocation_rounding_requires_order_snapshot
BEFORE INSERT ON commission_allocations
WHEN NEW.rounding_surplus_minor>0
  AND NOT EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id=NEW.order_id
      AND o.commission_snapshot_required=1
      AND o.commission_total_minor=NEW.commission_minor
      AND o.commission_rounding_surplus_minor=NEW.rounding_surplus_minor
      AND o.commission_total_minor=o.buyer_commission_minor+o.seller_commission_minor+NEW.rounding_surplus_minor
  )
BEGIN
  SELECT RAISE(ABORT, 'rounding surplus requires its exact immutable buyer-seller order snapshot');
END;

DROP TRIGGER IF EXISTS trg_commission_allocation_split_rule;
CREATE TRIGGER trg_commission_allocation_split_rule
BEFORE INSERT ON commission_allocations
WHEN
  NEW.rounding_surplus_minor NOT IN (0,1)
  OR (
    NEW.rule_version = 'commission-split-v1-50-40-10'
    AND (
      NEW.rounding_surplus_minor<>0
      OR NEW.project_share_minor <>
        CAST(NEW.commission_minor * 50 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (1, 3, 5) THEN 1 ELSE 0 END
      OR NEW.referral_share_minor <>
        CAST(NEW.commission_minor * 40 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (2, 4, 7, 9) THEN 1 ELSE 0 END
      OR NEW.association_pool_minor <>
        CAST(NEW.commission_minor * 10 / 100 AS INTEGER)
        + CASE WHEN NEW.commission_minor % 10 IN (6, 7, 8, 9) THEN 1 ELSE 0 END
    )
  )
  OR (
    NEW.rule_version = 'commission-split-v2-50-20-20-10'
    AND NOT EXISTS (
    WITH distributable AS (
      SELECT NEW.commission_minor - NEW.rounding_surplus_minor AS amount
    ),
    weights(component_order, weight) AS (
      VALUES (0, 50), (1, 20), (2, 20), (3, 10)
    ),
    parts AS (
      SELECT
        weights.component_order,
        weights.weight,
        CAST(distributable.amount * weights.weight / 100 AS INTEGER) AS base_amount,
        (distributable.amount * weights.weight) % 100 AS remainder,
        distributable.amount AS distributable_amount
      FROM weights CROSS JOIN distributable
    ),
    ranked AS (
      SELECT
        component_order,
        base_amount,
        ROW_NUMBER() OVER (ORDER BY remainder DESC, component_order ASC) AS remainder_rank,
        distributable_amount - SUM(base_amount) OVER () AS remainder_units
      FROM parts
    ),
    expected AS (
      SELECT
        MAX(CASE WHEN component_order = 0 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS project_share,
        MAX(CASE WHEN component_order = 1 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS tree_share,
        MAX(CASE WHEN component_order = 2 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS transaction_share,
        MAX(CASE WHEN component_order = 3 THEN base_amount + CASE WHEN remainder_rank <= remainder_units THEN 1 ELSE 0 END END) AS association_share
      FROM ranked
    )
    SELECT 1 FROM expected
    WHERE NEW.project_share_minor = expected.project_share
      AND NEW.referral_tree_share_minor = expected.tree_share
      AND NEW.transaction_referral_share_minor = expected.transaction_share
      AND NEW.referral_share_minor = expected.tree_share + expected.transaction_share
      AND NEW.association_pool_minor = expected.association_share
    )
  )
  OR NEW.rule_version NOT IN ('commission-split-v1-50-40-10','commission-split-v2-50-20-20-10')
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must distribute only the post-rounding 50/20/20/10 pool');
END;

DROP TRIGGER IF EXISTS trg_commission_allocation_matches_buyer_paid_order_snapshot;
CREATE TRIGGER trg_commission_allocation_matches_buyer_paid_order_snapshot
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
)
AND NOT EXISTS (
  SELECT 1
  FROM orders o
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
        o.commission_rounding_surplus_minor=NEW.rounding_surplus_minor
        AND o.buyer_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)
        AND o.seller_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)
      )
      OR
      (
        o.commission_rounding_surplus_minor IS NULL
        AND NEW.rounding_surplus_minor=0
        AND o.buyer_commission_minor=CAST((o.commission_total_minor+1)/2 AS INTEGER)
        AND o.seller_commission_minor=o.commission_total_minor-o.buyer_commission_minor
      )
    )
    AND o.buyer_payable_total_minor=o.total_minor+o.buyer_commission_minor
    AND o.seller_net_minor=o.total_minor-o.seller_commission_minor
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match the immutable equal-payer order snapshot and its rounding remainder');
END;

CREATE TRIGGER trg_commission_allocation_rounding_surplus_immutable
BEFORE UPDATE OF rounding_surplus_minor ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission allocation rounding surplus is immutable');
END;

DROP TRIGGER IF EXISTS trg_commission_allocation_record_rounding_surplus;
CREATE TRIGGER trg_commission_allocation_record_rounding_surplus
AFTER INSERT ON commission_allocations
WHEN NEW.rounding_surplus_minor=1
BEGIN
  INSERT INTO budget_surplus_commission_rounding_entries (
    id, allocation_id, order_id, amount_minor, currency, reason,
    owner_review_status, visibility_scope, idempotency_key
  )
  SELECT
    'commission-rounding-surplus:' || NEW.id,
    NEW.id,
    o.id,
    NEW.rounding_surplus_minor,
    o.currency,
    'indivisible_commission_minor_unit',
    'held_for_owner_review',
    'owner_developer_only',
    'commission-rounding-surplus:' || NEW.id
  FROM orders o
  WHERE o.id=NEW.order_id
    AND o.commission_snapshot_required=1
    AND o.commission_total_minor=NEW.commission_minor
    AND o.commission_rounding_surplus_minor=NEW.rounding_surplus_minor
    AND o.commission_total_minor=o.buyer_commission_minor+o.seller_commission_minor+NEW.rounding_surplus_minor;
END;

-- A rounding surplus entry must reconcile to the allocation's carved-out unit,
-- not merely to the order snapshot.
DROP TRIGGER IF EXISTS trg_budget_surplus_commission_rounding_matches_order;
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
    AND a.rounding_surplus_minor=NEW.amount_minor
    AND o.commission_rounding_surplus_minor=NEW.amount_minor
    AND a.commission_minor=o.commission_total_minor
    AND o.commission_total_minor=o.buyer_commission_minor+o.seller_commission_minor+NEW.amount_minor
)
BEGIN
  SELECT RAISE(ABORT, 'rounding surplus entry must match the exact carved-out allocation and order amount');
END;

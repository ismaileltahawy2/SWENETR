-- Forward-only correction: whole-minor payer values are non-allocating projections.
-- The exact equal 1.25% payer liabilities remain the TAHAWY snapshots and ledger
-- entries. For new v5 snapshots, both minor projections are floored equally; any
-- indivisible minor projection remainder is not assigned to either payer.
-- Existing immutable v5 rows using the former ceil/floor projection are not rewritten.
-- Historical v4 buyer-pays-full snapshots retain their original interpretation.
-- Replace the earlier v5 insert and fulfillment guards as well. 0289 still
-- required ceil/floor and exact payer-projection conservation, which conflicts
-- with the approved non-allocating floor/floor projection for odd totals.
DROP TRIGGER IF EXISTS trg_orders_buyer_commission_snapshot_insert_guard;
CREATE TRIGGER trg_orders_buyer_commission_snapshot_insert_guard
BEFORE INSERT ON orders
WHEN (NEW.commission_snapshot_required=0 AND (
 NEW.commission_policy_version IS NOT NULL OR NEW.commission_transaction_kind IS NOT NULL
 OR NEW.commission_rate_rule_version IS NOT NULL OR NEW.commission_rate_basis_points IS NOT NULL
 OR NEW.commission_payer_rule_version IS NOT NULL OR NEW.commission_payer IS NOT NULL
 OR NEW.commission_split_rule_version IS NOT NULL OR NEW.commission_total_minor IS NOT NULL
 OR NEW.buyer_commission_minor IS NOT NULL OR NEW.seller_commission_minor IS NOT NULL
 OR NEW.buyer_payable_total_minor IS NOT NULL OR NEW.seller_net_minor IS NOT NULL))
OR (NEW.commission_snapshot_required=1 AND (
 NEW.commission_policy_version NOT IN ('commission-policy-v4-ordinary-250bp-buyer-pays','commission-policy-v5-ordinary-250bp-shared-payers')
 OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
 OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
 OR NEW.commission_rate_basis_points IS NOT 250
 OR typeof(NEW.commission_basis_minor)<>'integer' OR NEW.commission_basis_minor<=0
 OR NEW.commission_basis_minor>9007199254740991 OR NEW.commission_basis_minor IS NOT NEW.total_minor
 OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
 OR NEW.currency IS NULL OR length(NEW.currency)<>3 OR NEW.currency GLOB '*[^A-Z]*'
 OR NOT (
  (NEW.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
   AND NEW.commission_payer_rule_version='commission-payer-v1-buyer-full-fee' AND NEW.commission_payer='buyer'
   AND NEW.buyer_commission_minor=NEW.commission_total_minor AND NEW.seller_commission_minor=0
   AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.commission_total_minor AND NEW.seller_net_minor=NEW.total_minor)
  OR
  (NEW.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'
   AND NEW.commission_payer_rule_version='commission-payer-v2-shared-125bp' AND NEW.commission_payer='shared'
   AND NEW.buyer_commission_minor=CAST(NEW.commission_total_minor/2 AS INTEGER)
   AND NEW.seller_commission_minor=CAST(NEW.commission_total_minor/2 AS INTEGER)
   AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.buyer_commission_minor
   AND NEW.seller_net_minor=NEW.total_minor-NEW.seller_commission_minor))))
BEGIN SELECT RAISE(ABORT,'new orders require complete immutable commission snapshot'); END;

DROP TRIGGER IF EXISTS trg_commission_allocation_matches_buyer_paid_order_snapshot;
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
    AND o.commission_policy_version IN (
      'commission-policy-v4-ordinary-250bp-buyer-pays',
      'commission-policy-v5-ordinary-250bp-shared-payers'
    )
    AND o.commission_transaction_kind='ordinary_sale'
    AND o.commission_rate_rule_version='commission-rate-v2-250bp'
    AND o.commission_rate_rule_version=NEW.commission_rate_rule_version
    AND o.commission_rate_basis_points=250
    AND o.commission_split_rule_version='commission-split-v2-50-20-20-10'
    AND o.commission_split_rule_version=NEW.rule_version
    AND o.total_minor=NEW.gross_minor
    AND o.commission_basis_minor=NEW.gross_minor
    AND o.currency=NEW.currency
    AND o.commission_total_minor=NEW.commission_minor
    AND (
      (o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        AND o.commission_payer_rule_version='commission-payer-v1-buyer-full-fee'
        AND o.commission_payer='buyer'
        AND o.buyer_commission_minor=o.commission_total_minor
        AND o.seller_commission_minor=0
        AND o.buyer_payable_total_minor=o.total_minor+o.commission_total_minor
        AND o.seller_net_minor=o.total_minor)
      OR
      (o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'
        AND o.commission_payer_rule_version='commission-payer-v2-shared-125bp'
        AND o.commission_payer='shared'
        AND o.buyer_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)
        AND o.seller_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)
        AND o.buyer_payable_total_minor=o.total_minor+o.buyer_commission_minor
        AND o.seller_net_minor=o.total_minor-o.seller_commission_minor)
    )
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match the immutable commission payer snapshot');
END;

DROP TRIGGER IF EXISTS trg_orders_fulfillment_requires_buyer_commission_snapshot;
CREATE TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled' AND (
 NEW.commission_snapshot_required IS NOT 1
 OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
 OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
 OR NEW.commission_rate_basis_points IS NOT 250
 OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
 OR typeof(NEW.unit_price_minor)<>'integer' OR NEW.unit_price_minor<=0
 OR typeof(NEW.quantity)<>'integer' OR NEW.quantity NOT BETWEEN 1 AND 100
 OR typeof(NEW.total_minor)<>'integer' OR NEW.total_minor IS NOT NEW.unit_price_minor*NEW.quantity
 OR NEW.commission_basis_minor IS NOT NEW.total_minor
 OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
 OR NOT (
  (NEW.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
   AND NEW.commission_payer_rule_version='commission-payer-v1-buyer-full-fee'
   AND NEW.commission_payer='buyer' AND NEW.buyer_commission_minor=NEW.commission_total_minor
   AND NEW.seller_commission_minor=0 AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.commission_total_minor
   AND NEW.seller_net_minor=NEW.total_minor)
  OR
  (NEW.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers'
   AND NEW.commission_payer_rule_version='commission-payer-v2-shared-125bp'
   AND NEW.commission_payer='shared'
   AND NEW.buyer_commission_minor=CAST(NEW.commission_total_minor/2 AS INTEGER)
   AND NEW.seller_commission_minor=CAST(NEW.commission_total_minor/2 AS INTEGER)
   AND NEW.buyer_payable_total_minor=NEW.total_minor+NEW.buyer_commission_minor
   AND NEW.seller_net_minor=NEW.total_minor-NEW.seller_commission_minor)
 )
)
BEGIN SELECT RAISE(ABORT,'fulfillment requires a complete immutable commission payer snapshot'); END;

DROP TRIGGER IF EXISTS trg_orders_idempotent_insert_requires_shared_snapshot;
CREATE TRIGGER trg_orders_idempotent_insert_requires_shared_snapshot
BEFORE INSERT ON orders
WHEN NEW.idempotency_key IS NOT NULL AND (
  (
    NEW.commission_snapshot_required IS 0 AND (
      NEW.commission_basis_minor IS NOT 0
      OR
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
      OR NEW.buyer_payable_total_minor IS NOT NULL
      OR NEW.seller_net_minor IS NOT NULL
    )
  )
  OR NEW.commission_snapshot_required IS NOT 0 AND NEW.commission_snapshot_required IS NOT 1
  OR (
    NEW.commission_snapshot_required IS 1 AND (
      NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-shared-payers'
      OR NEW.commission_transaction_kind IS NOT 'ordinary_sale'
      OR NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
      OR NEW.commission_rate_basis_points IS NOT 250
      OR NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-shared-125bp'
      OR NEW.commission_payer IS NOT 'shared'
      OR NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
      OR typeof(NEW.commission_basis_minor)<>'integer'
      OR NEW.commission_basis_minor<=0
      OR NEW.commission_basis_minor>9007199254740991
      OR NEW.commission_basis_minor IS NOT NEW.total_minor
      OR NEW.commission_total_minor IS NOT CAST((NEW.commission_basis_minor*250+5000)/10000 AS INTEGER)
      OR NEW.buyer_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
      OR NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
      OR NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
      OR NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
      OR NEW.currency IS NULL OR length(NEW.currency)<>3 OR NEW.currency GLOB '*[^A-Z]*'
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'new idempotent orders must be snapshotless while commission launch is OFF or carry a complete exact shared-payer snapshot while ON');
END;

DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation_guard_03;
CREATE TRIGGER trg_orders_validate_commission_snapshot_activation_guard_03
BEFORE UPDATE ON orders
WHEN OLD.commission_snapshot_required=0
 AND NEW.commission_snapshot_required=1
 AND (
   OLD.seller_commission_tahawy IS NOT NULL
   OR    OLD.budget_surplus_remainder_tahawy IS NOT NULL
   OR    OLD.commission_payer_tahawy_snapshot_json IS NOT NULL
   OR    OLD.commission_payer_tahawy_snapshot_sha256 IS NOT NULL
   OR    NEW.commission_basis_minor IS NOT NEW.total_minor
   OR    NEW.commission_policy_version IS NOT 'commission-policy-v5-ordinary-250bp-shared-payers'
   OR    NEW.commission_transaction_kind IS NOT 'ordinary_sale'
   OR    NEW.commission_rate_rule_version IS NOT 'commission-rate-v2-250bp'
   OR    NEW.commission_rate_basis_points IS NOT 250
   OR    NEW.commission_payer_rule_version IS NOT 'commission-payer-v2-shared-125bp'
   OR    NEW.commission_payer IS NOT 'shared'
   OR    NEW.commission_split_rule_version IS NOT 'commission-split-v2-50-20-20-10'
   OR    NEW.commission_total_minor IS NOT CAST((NEW.total_minor*250+5000)/10000 AS INTEGER)
   OR    NEW.buyer_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
   OR    NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)
   OR       NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.buyer_commission_minor
   OR    NEW.seller_net_minor IS NOT NEW.total_minor-NEW.seller_commission_minor
   OR    NEW.referral_tree_rule_version IS NOT 'registration-tree-v1-child-double-parent'
   OR    NEW.referral_distribution_policy_version IS NOT 'referral-distribution-v2-dual-vertical-independent-channels'
   OR    NEW.commission_destination_policy_version IS NOT 'commission-destination-v2-project50-association10-horizontal20-vertical20'
   OR    NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-v3-equal-125bp-tahawy'
   OR    NEW.commission_total_tahawy IS NULL
   OR    NEW.buyer_commission_tahawy IS NULL
   OR    NEW.seller_commission_tahawy IS NULL
 )
BEGIN
 SELECT RAISE(ABORT,'existing order activation must preserve its commercial snapshot and attach a complete exact v5/TAHAWY commission snapshot');
END;

DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_commission_math_required_guard_01;
CREATE TRIGGER trg_order_quantity_adjustment_commission_math_required_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((o.commission_snapshot_required=1
      AND NEW.adjustment_cancelled_commission_minor=CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)-NEW.remaining_commission_minor
      AND NEW.adjustment_cancelled_buyer_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN NEW.adjustment_cancelled_commission_minor ELSE CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER) END
      AND NEW.adjustment_cancelled_seller_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0 ELSE CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER) END
      AND NEW.remaining_commission_minor=CAST((NEW.remaining_gross_minor*250+5000)/10000 AS INTEGER)),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_commission_math_required_guard_02;
CREATE TRIGGER trg_order_quantity_adjustment_commission_math_required_guard_02
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((NEW.remaining_buyer_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN NEW.remaining_commission_minor
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
      AND NEW.remaining_seller_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN 0
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
      AND NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor
      AND NEW.cancelled_buyer_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN NEW.cancelled_commission_minor ELSE CAST(NEW.cancelled_commission_minor/2 AS INTEGER) END
      AND NEW.cancelled_seller_commission_minor=CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0 ELSE CAST(NEW.cancelled_commission_minor/2 AS INTEGER) END),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

-- Reassert that new v5 partial-cancellation minor projections are independently
-- floored from their own totals. Exact payer conservation is enforced by 0297/0299.

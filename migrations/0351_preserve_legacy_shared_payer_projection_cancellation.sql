-- Preserve immutable historical v5 ceil/floor currency-minor projections
-- when partially cancelling orders created before migration 0349. New v5
-- snapshots are floor/floor and keep their indivisible remainder unassigned.
-- Exact payer liabilities remain authoritative in TAHAWY for V3 snapshots.
DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_commission_math_required_guard_01;
CREATE TRIGGER trg_order_quantity_adjustment_commission_math_required_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((o.commission_snapshot_required=1
      AND NEW.adjustment_cancelled_commission_minor=CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)-NEW.remaining_commission_minor
      AND NEW.adjustment_cancelled_buyer_commission_minor=CASE
        WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN NEW.adjustment_cancelled_commission_minor
        WHEN (o.commission_total_minor%2=1 AND o.buyer_commission_minor=CAST((o.commission_total_minor+1)/2 AS INTEGER) AND o.seller_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)) THEN CAST((CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)+1)/2 AS INTEGER)-NEW.remaining_buyer_commission_minor
        ELSE CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER) END
      AND NEW.adjustment_cancelled_seller_commission_minor=CASE
        WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0
        WHEN (o.commission_total_minor%2=1 AND o.buyer_commission_minor=CAST((o.commission_total_minor+1)/2 AS INTEGER) AND o.seller_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)) THEN CAST(CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)/2 AS INTEGER)-NEW.remaining_seller_commission_minor
        ELSE CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER) END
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
      WHEN (o.commission_total_minor%2=1 AND o.buyer_commission_minor=CAST((o.commission_total_minor+1)/2 AS INTEGER) AND o.seller_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)) THEN CAST((NEW.remaining_commission_minor+1)/2 AS INTEGER)
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
      AND NEW.remaining_seller_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN 0
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
      AND NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor
      AND NEW.cancelled_buyer_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN NEW.cancelled_commission_minor
      WHEN (o.commission_total_minor%2=1 AND o.buyer_commission_minor=CAST((o.commission_total_minor+1)/2 AS INTEGER) AND o.seller_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)) THEN o.buyer_commission_minor-NEW.remaining_buyer_commission_minor
      ELSE CAST(NEW.cancelled_commission_minor/2 AS INTEGER) END
      AND NEW.cancelled_seller_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0
      WHEN (o.commission_total_minor%2=1 AND o.buyer_commission_minor=CAST((o.commission_total_minor+1)/2 AS INTEGER) AND o.seller_commission_minor=CAST(o.commission_total_minor/2 AS INTEGER)) THEN o.seller_commission_minor-NEW.remaining_seller_commission_minor
      ELSE CAST(NEW.cancelled_commission_minor/2 AS INTEGER) END),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

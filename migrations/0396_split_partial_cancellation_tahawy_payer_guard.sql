-- 0396: split the partial-cancellation TAHAWY payer guard into bounded
-- predicates. The original 0353 trigger exceeded SQLite's expression-tree
-- depth during D1 migration replay. Each trigger below enforces one invariant;
-- together they preserve the original fail-closed contract.

DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_exact_tahawy_payer_guard;
DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_exact_tahawy_required_fields;
DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_exact_tahawy_canonical_group_1;
DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_exact_tahawy_canonical_group_2;
DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_exact_tahawy_canonical_group_3;
DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_exact_tahawy_sequence_guard;
DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_payer_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.commission_payer_tahawy_rule_version IS NOT NULL
    AND (
      o.commission_payer_tahawy_rule_version<>'commission-payer-v3-equal-125bp-tahawy'
      OR NEW.payer_rule_version IS NOT o.commission_payer_tahawy_rule_version
      OR NEW.original_payer_commission_total_tahawy IS NOT o.commission_total_tahawy
      OR NEW.original_payer_buyer_commission_tahawy IS NOT o.buyer_commission_tahawy
      OR NEW.original_payer_seller_commission_tahawy IS NOT o.seller_commission_tahawy
      OR NEW.original_payer_buyer_commission_tahawy IS NOT NEW.original_payer_seller_commission_tahawy
      OR NEW.previous_remaining_payer_buyer_commission_tahawy IS NOT NEW.previous_remaining_payer_seller_commission_tahawy
      OR NEW.remaining_payer_buyer_commission_tahawy IS NOT NEW.remaining_payer_seller_commission_tahawy
      OR NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NOT NEW.adjustment_cancelled_payer_seller_commission_tahawy
      OR NEW.cancelled_payer_buyer_commission_tahawy IS NOT NEW.cancelled_payer_seller_commission_tahawy
    )
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation must preserve exact append-only TAHAWY payer amounts for v3 orders');
END;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_required_fields
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
    AND (
      NEW.payer_rule_version IS NULL
      OR NEW.original_payer_commission_total_tahawy IS NULL
      OR NEW.original_payer_buyer_commission_tahawy IS NULL
      OR NEW.original_payer_seller_commission_tahawy IS NULL
      OR NEW.previous_remaining_payer_commission_total_tahawy IS NULL
      OR NEW.previous_remaining_payer_buyer_commission_tahawy IS NULL
      OR NEW.previous_remaining_payer_seller_commission_tahawy IS NULL
      OR NEW.remaining_payer_commission_total_tahawy IS NULL
      OR NEW.remaining_payer_buyer_commission_tahawy IS NULL
      OR NEW.remaining_payer_seller_commission_tahawy IS NULL
      OR NEW.adjustment_cancelled_payer_commission_total_tahawy IS NULL
      OR NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NULL
      OR NEW.adjustment_cancelled_payer_seller_commission_tahawy IS NULL
      OR NEW.cancelled_payer_commission_total_tahawy IS NULL
      OR NEW.cancelled_payer_buyer_commission_tahawy IS NULL
      OR NEW.cancelled_payer_seller_commission_tahawy IS NULL
    )
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires every exact TAHAWY payer snapshot field');
END;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_canonical_group_1
BEFORE INSERT ON order_quantity_adjustments
WHEN NEW.payer_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   length(NEW.original_payer_commission_total_tahawy)=0
   OR NEW.original_payer_commission_total_tahawy GLOB '*[^0-9]*'
   OR (NEW.original_payer_commission_total_tahawy<>'0' AND substr(NEW.original_payer_commission_total_tahawy,1,1)='0')
   OR length(NEW.original_payer_buyer_commission_tahawy)=0
   OR NEW.original_payer_buyer_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.original_payer_buyer_commission_tahawy<>'0' AND substr(NEW.original_payer_buyer_commission_tahawy,1,1)='0')
   OR length(NEW.original_payer_seller_commission_tahawy)=0
   OR NEW.original_payer_seller_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.original_payer_seller_commission_tahawy<>'0' AND substr(NEW.original_payer_seller_commission_tahawy,1,1)='0')
   OR length(NEW.previous_remaining_payer_commission_total_tahawy)=0
   OR NEW.previous_remaining_payer_commission_total_tahawy GLOB '*[^0-9]*'
   OR (NEW.previous_remaining_payer_commission_total_tahawy<>'0' AND substr(NEW.previous_remaining_payer_commission_total_tahawy,1,1)='0')
   OR length(NEW.previous_remaining_payer_buyer_commission_tahawy)=0
   OR NEW.previous_remaining_payer_buyer_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.previous_remaining_payer_buyer_commission_tahawy<>'0' AND substr(NEW.previous_remaining_payer_buyer_commission_tahawy,1,1)='0')
 )
BEGIN
  SELECT RAISE(ABORT,'partial cancellation TAHAWY payer amounts must be canonical non-negative integers');
END;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_canonical_group_2
BEFORE INSERT ON order_quantity_adjustments
WHEN NEW.payer_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   length(NEW.previous_remaining_payer_seller_commission_tahawy)=0
   OR NEW.previous_remaining_payer_seller_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.previous_remaining_payer_seller_commission_tahawy<>'0' AND substr(NEW.previous_remaining_payer_seller_commission_tahawy,1,1)='0')
   OR length(NEW.remaining_payer_commission_total_tahawy)=0
   OR NEW.remaining_payer_commission_total_tahawy GLOB '*[^0-9]*'
   OR (NEW.remaining_payer_commission_total_tahawy<>'0' AND substr(NEW.remaining_payer_commission_total_tahawy,1,1)='0')
   OR length(NEW.remaining_payer_buyer_commission_tahawy)=0
   OR NEW.remaining_payer_buyer_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.remaining_payer_buyer_commission_tahawy<>'0' AND substr(NEW.remaining_payer_buyer_commission_tahawy,1,1)='0')
   OR length(NEW.remaining_payer_seller_commission_tahawy)=0
   OR NEW.remaining_payer_seller_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.remaining_payer_seller_commission_tahawy<>'0' AND substr(NEW.remaining_payer_seller_commission_tahawy,1,1)='0')
   OR length(NEW.adjustment_cancelled_payer_commission_total_tahawy)=0
   OR NEW.adjustment_cancelled_payer_commission_total_tahawy GLOB '*[^0-9]*'
   OR (NEW.adjustment_cancelled_payer_commission_total_tahawy<>'0' AND substr(NEW.adjustment_cancelled_payer_commission_total_tahawy,1,1)='0')
 )
BEGIN
  SELECT RAISE(ABORT,'partial cancellation TAHAWY payer amounts must be canonical non-negative integers');
END;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_canonical_group_3
BEFORE INSERT ON order_quantity_adjustments
WHEN NEW.payer_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   length(NEW.adjustment_cancelled_payer_buyer_commission_tahawy)=0
   OR NEW.adjustment_cancelled_payer_buyer_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.adjustment_cancelled_payer_buyer_commission_tahawy<>'0' AND substr(NEW.adjustment_cancelled_payer_buyer_commission_tahawy,1,1)='0')
   OR length(NEW.adjustment_cancelled_payer_seller_commission_tahawy)=0
   OR NEW.adjustment_cancelled_payer_seller_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.adjustment_cancelled_payer_seller_commission_tahawy<>'0' AND substr(NEW.adjustment_cancelled_payer_seller_commission_tahawy,1,1)='0')
   OR length(NEW.cancelled_payer_commission_total_tahawy)=0
   OR NEW.cancelled_payer_commission_total_tahawy GLOB '*[^0-9]*'
   OR (NEW.cancelled_payer_commission_total_tahawy<>'0' AND substr(NEW.cancelled_payer_commission_total_tahawy,1,1)='0')
   OR length(NEW.cancelled_payer_buyer_commission_tahawy)=0
   OR NEW.cancelled_payer_buyer_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.cancelled_payer_buyer_commission_tahawy<>'0' AND substr(NEW.cancelled_payer_buyer_commission_tahawy,1,1)='0')
   OR length(NEW.cancelled_payer_seller_commission_tahawy)=0
   OR NEW.cancelled_payer_seller_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.cancelled_payer_seller_commission_tahawy<>'0' AND substr(NEW.cancelled_payer_seller_commission_tahawy,1,1)='0')
 )
BEGIN
  SELECT RAISE(ABORT,'partial cancellation TAHAWY payer amounts must be canonical non-negative integers');
END;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_sequence_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
    AND NOT (
      (NEW.sequence_number=1
        AND NEW.previous_remaining_payer_commission_total_tahawy IS o.commission_total_tahawy
        AND NEW.previous_remaining_payer_buyer_commission_tahawy IS o.buyer_commission_tahawy
        AND NEW.previous_remaining_payer_seller_commission_tahawy IS o.seller_commission_tahawy)
      OR
      (NEW.sequence_number>1 AND EXISTS (
        SELECT 1 FROM order_quantity_adjustments previous
        WHERE previous.order_id=o.id
          AND previous.sequence_number=NEW.sequence_number-1
          AND previous.payer_rule_version=NEW.payer_rule_version
          AND previous.remaining_payer_commission_total_tahawy IS NEW.previous_remaining_payer_commission_total_tahawy
          AND previous.remaining_payer_buyer_commission_tahawy IS NEW.previous_remaining_payer_buyer_commission_tahawy
          AND previous.remaining_payer_seller_commission_tahawy IS NEW.previous_remaining_payer_seller_commission_tahawy
      ))
    )
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation TAHAWY payer snapshot must continue the exact order sequence');
END;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.commission_payer_tahawy_rule_version IS NULL
    AND (
      NEW.payer_rule_version IS NOT NULL
      OR NEW.original_payer_commission_total_tahawy IS NOT NULL
      OR NEW.original_payer_buyer_commission_tahawy IS NOT NULL
      OR NEW.original_payer_seller_commission_tahawy IS NOT NULL
      OR NEW.previous_remaining_payer_commission_total_tahawy IS NOT NULL
      OR NEW.previous_remaining_payer_buyer_commission_tahawy IS NOT NULL
      OR NEW.previous_remaining_payer_seller_commission_tahawy IS NOT NULL
      OR NEW.remaining_payer_commission_total_tahawy IS NOT NULL
      OR NEW.remaining_payer_buyer_commission_tahawy IS NOT NULL
      OR NEW.remaining_payer_seller_commission_tahawy IS NOT NULL
      OR NEW.adjustment_cancelled_payer_commission_total_tahawy IS NOT NULL
      OR NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NOT NULL
      OR NEW.adjustment_cancelled_payer_seller_commission_tahawy IS NOT NULL
      OR NEW.cancelled_payer_commission_total_tahawy IS NOT NULL
      OR NEW.cancelled_payer_buyer_commission_tahawy IS NOT NULL
      OR NEW.cancelled_payer_seller_commission_tahawy IS NOT NULL
    )
)
BEGIN
  SELECT RAISE(ABORT,'legacy orders cannot acquire a TAHAWY payer snapshot during partial cancellation');
END;

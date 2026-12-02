-- Forward-only exact TAHAWY partial-cancellation evidence.
-- Existing adjustment rows remain unchanged; only new v3 payer-snapshot orders
-- must append exact original/previous/remaining/cancelled payer amounts.
ALTER TABLE order_quantity_adjustments ADD COLUMN payer_rule_version TEXT
  CHECK (payer_rule_version IS NULL OR payer_rule_version='commission-payer-v3-equal-125bp-tahawy');
ALTER TABLE order_quantity_adjustments ADD COLUMN original_payer_commission_total_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN original_payer_buyer_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN original_payer_seller_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN previous_remaining_payer_commission_total_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN previous_remaining_payer_buyer_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN previous_remaining_payer_seller_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN remaining_payer_commission_total_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN remaining_payer_buyer_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN remaining_payer_seller_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN adjustment_cancelled_payer_commission_total_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN adjustment_cancelled_payer_buyer_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN adjustment_cancelled_payer_seller_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN cancelled_payer_commission_total_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN cancelled_payer_buyer_commission_tahawy TEXT;
ALTER TABLE order_quantity_adjustments ADD COLUMN cancelled_payer_seller_commission_tahawy TEXT;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_payer_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN (
  EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.commission_payer_tahawy_rule_version IS NOT NULL)
  AND NOT EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id=NEW.order_id
      AND o.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
      AND NEW.payer_rule_version IS o.commission_payer_tahawy_rule_version
      AND NEW.original_payer_commission_total_tahawy IS o.commission_total_tahawy
      AND NEW.original_payer_buyer_commission_tahawy IS o.buyer_commission_tahawy
      AND NEW.original_payer_seller_commission_tahawy IS o.seller_commission_tahawy
      AND NEW.original_payer_buyer_commission_tahawy IS NEW.original_payer_seller_commission_tahawy
      AND NEW.previous_remaining_payer_buyer_commission_tahawy IS NEW.previous_remaining_payer_seller_commission_tahawy
      AND NEW.remaining_payer_buyer_commission_tahawy IS NEW.remaining_payer_seller_commission_tahawy
      AND NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NEW.adjustment_cancelled_payer_seller_commission_tahawy
      AND NEW.cancelled_payer_buyer_commission_tahawy IS NEW.cancelled_payer_seller_commission_tahawy
      AND NEW.payer_rule_version IS NOT NULL
      AND NEW.original_payer_commission_total_tahawy IS NOT NULL
      AND NEW.original_payer_buyer_commission_tahawy IS NOT NULL
      AND NEW.original_payer_seller_commission_tahawy IS NOT NULL
      AND NEW.previous_remaining_payer_commission_total_tahawy IS NOT NULL
      AND NEW.previous_remaining_payer_buyer_commission_tahawy IS NOT NULL
      AND NEW.previous_remaining_payer_seller_commission_tahawy IS NOT NULL
      AND NEW.remaining_payer_commission_total_tahawy IS NOT NULL
      AND NEW.remaining_payer_buyer_commission_tahawy IS NOT NULL
      AND NEW.remaining_payer_seller_commission_tahawy IS NOT NULL
      AND NEW.adjustment_cancelled_payer_commission_total_tahawy IS NOT NULL
      AND NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NOT NULL
      AND NEW.adjustment_cancelled_payer_seller_commission_tahawy IS NOT NULL
      AND NEW.cancelled_payer_commission_total_tahawy IS NOT NULL
      AND NEW.cancelled_payer_buyer_commission_tahawy IS NOT NULL
      AND NEW.cancelled_payer_seller_commission_tahawy IS NOT NULL
      AND length(NEW.original_payer_commission_total_tahawy)>0
      AND NEW.original_payer_commission_total_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.original_payer_commission_total_tahawy='0' OR substr(NEW.original_payer_commission_total_tahawy,1,1)<>'0')
      AND length(NEW.original_payer_buyer_commission_tahawy)>0
      AND NEW.original_payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.original_payer_buyer_commission_tahawy='0' OR substr(NEW.original_payer_buyer_commission_tahawy,1,1)<>'0')
      AND length(NEW.original_payer_seller_commission_tahawy)>0
      AND NEW.original_payer_seller_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.original_payer_seller_commission_tahawy='0' OR substr(NEW.original_payer_seller_commission_tahawy,1,1)<>'0')
      AND length(NEW.previous_remaining_payer_commission_total_tahawy)>0
      AND NEW.previous_remaining_payer_commission_total_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.previous_remaining_payer_commission_total_tahawy='0' OR substr(NEW.previous_remaining_payer_commission_total_tahawy,1,1)<>'0')
      AND length(NEW.previous_remaining_payer_buyer_commission_tahawy)>0
      AND NEW.previous_remaining_payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.previous_remaining_payer_buyer_commission_tahawy='0' OR substr(NEW.previous_remaining_payer_buyer_commission_tahawy,1,1)<>'0')
      AND length(NEW.previous_remaining_payer_seller_commission_tahawy)>0
      AND NEW.previous_remaining_payer_seller_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.previous_remaining_payer_seller_commission_tahawy='0' OR substr(NEW.previous_remaining_payer_seller_commission_tahawy,1,1)<>'0')
      AND length(NEW.remaining_payer_commission_total_tahawy)>0
      AND NEW.remaining_payer_commission_total_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.remaining_payer_commission_total_tahawy='0' OR substr(NEW.remaining_payer_commission_total_tahawy,1,1)<>'0')
      AND length(NEW.remaining_payer_buyer_commission_tahawy)>0
      AND NEW.remaining_payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.remaining_payer_buyer_commission_tahawy='0' OR substr(NEW.remaining_payer_buyer_commission_tahawy,1,1)<>'0')
      AND length(NEW.remaining_payer_seller_commission_tahawy)>0
      AND NEW.remaining_payer_seller_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.remaining_payer_seller_commission_tahawy='0' OR substr(NEW.remaining_payer_seller_commission_tahawy,1,1)<>'0')
      AND length(NEW.adjustment_cancelled_payer_commission_total_tahawy)>0
      AND NEW.adjustment_cancelled_payer_commission_total_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.adjustment_cancelled_payer_commission_total_tahawy='0' OR substr(NEW.adjustment_cancelled_payer_commission_total_tahawy,1,1)<>'0')
      AND length(NEW.adjustment_cancelled_payer_buyer_commission_tahawy)>0
      AND NEW.adjustment_cancelled_payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.adjustment_cancelled_payer_buyer_commission_tahawy='0' OR substr(NEW.adjustment_cancelled_payer_buyer_commission_tahawy,1,1)<>'0')
      AND length(NEW.adjustment_cancelled_payer_seller_commission_tahawy)>0
      AND NEW.adjustment_cancelled_payer_seller_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.adjustment_cancelled_payer_seller_commission_tahawy='0' OR substr(NEW.adjustment_cancelled_payer_seller_commission_tahawy,1,1)<>'0')
      AND length(NEW.cancelled_payer_commission_total_tahawy)>0
      AND NEW.cancelled_payer_commission_total_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.cancelled_payer_commission_total_tahawy='0' OR substr(NEW.cancelled_payer_commission_total_tahawy,1,1)<>'0')
      AND length(NEW.cancelled_payer_buyer_commission_tahawy)>0
      AND NEW.cancelled_payer_buyer_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.cancelled_payer_buyer_commission_tahawy='0' OR substr(NEW.cancelled_payer_buyer_commission_tahawy,1,1)<>'0')
      AND length(NEW.cancelled_payer_seller_commission_tahawy)>0
      AND NEW.cancelled_payer_seller_commission_tahawy NOT GLOB '*[^0-9]*'
      AND (NEW.cancelled_payer_seller_commission_tahawy='0' OR substr(NEW.cancelled_payer_seller_commission_tahawy,1,1)<>'0')
      AND (
        (NEW.sequence_number=1
          AND NEW.previous_remaining_payer_commission_total_tahawy IS o.commission_total_tahawy
          AND NEW.previous_remaining_payer_buyer_commission_tahawy IS o.buyer_commission_tahawy
          AND NEW.previous_remaining_payer_seller_commission_tahawy IS o.seller_commission_tahawy)
        OR
        (NEW.sequence_number>1 AND EXISTS (
          SELECT 1 FROM order_quantity_adjustments previous
          WHERE previous.order_id=o.id AND previous.sequence_number=NEW.sequence_number-1
            AND previous.payer_rule_version=NEW.payer_rule_version
            AND previous.remaining_payer_commission_total_tahawy IS NEW.previous_remaining_payer_commission_total_tahawy
            AND previous.remaining_payer_buyer_commission_tahawy IS NEW.previous_remaining_payer_buyer_commission_tahawy
            AND previous.remaining_payer_seller_commission_tahawy IS NEW.previous_remaining_payer_seller_commission_tahawy
        ))
      )
  )
)
OR (
  EXISTS (SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND o.commission_payer_tahawy_rule_version IS NULL)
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
  SELECT RAISE(ABORT,'partial cancellation must preserve exact append-only TAHAWY payer amounts for v3 orders');
END;

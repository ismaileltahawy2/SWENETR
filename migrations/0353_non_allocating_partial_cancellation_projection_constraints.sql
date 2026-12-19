-- Rebuild append-only partial-cancellation evidence to support non-allocating
-- floor/floor minor-unit projections without weakening exact TAHAWY conservation.
-- Historical v4 and pre-TAHAWY v5 projections remain valid and immutable.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE order_quantity_adjustments_rebuild (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  sequence_number INTEGER NOT NULL CHECK(typeof(sequence_number)='integer' AND sequence_number>=1),
  product_id TEXT NOT NULL REFERENCES products(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  customer_user_id TEXT REFERENCES users(id),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  actor_role TEXT NOT NULL CHECK(actor_role IN ('customer','merchant')),
  requested_quantity INTEGER NOT NULL CHECK(typeof(requested_quantity)='integer' AND requested_quantity BETWEEN 1 AND 99),
  accepted_quantity INTEGER NOT NULL CHECK(typeof(accepted_quantity)='integer' AND accepted_quantity BETWEEN 1 AND 99),
  remaining_quantity INTEGER NOT NULL CHECK(typeof(remaining_quantity)='integer' AND remaining_quantity BETWEEN 1 AND 99),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key)) BETWEEN 8 AND 160),
  original_quantity INTEGER NOT NULL CHECK(typeof(original_quantity)='integer' AND original_quantity BETWEEN 2 AND 100),
  original_gross_minor INTEGER NOT NULL CHECK(typeof(original_gross_minor)='integer' AND original_gross_minor>0),
  original_commission_minor INTEGER NOT NULL CHECK(typeof(original_commission_minor)='integer' AND original_commission_minor>=0),
  original_buyer_commission_minor INTEGER NOT NULL CHECK(typeof(original_buyer_commission_minor)='integer' AND original_buyer_commission_minor>=0),
  original_seller_commission_minor INTEGER NOT NULL CHECK(typeof(original_seller_commission_minor)='integer' AND original_seller_commission_minor>=0),
  remaining_gross_minor INTEGER NOT NULL CHECK(typeof(remaining_gross_minor)='integer' AND remaining_gross_minor>0),
  remaining_commission_minor INTEGER NOT NULL CHECK(typeof(remaining_commission_minor)='integer' AND remaining_commission_minor>=0),
  remaining_buyer_commission_minor INTEGER NOT NULL CHECK(typeof(remaining_buyer_commission_minor)='integer' AND remaining_buyer_commission_minor>=0),
  remaining_seller_commission_minor INTEGER NOT NULL CHECK(typeof(remaining_seller_commission_minor)='integer' AND remaining_seller_commission_minor>=0),
  adjustment_cancelled_gross_minor INTEGER NOT NULL CHECK(typeof(adjustment_cancelled_gross_minor)='integer' AND adjustment_cancelled_gross_minor>=0),
  adjustment_cancelled_commission_minor INTEGER NOT NULL CHECK(typeof(adjustment_cancelled_commission_minor)='integer' AND adjustment_cancelled_commission_minor>=0),
  adjustment_cancelled_buyer_commission_minor INTEGER NOT NULL CHECK(typeof(adjustment_cancelled_buyer_commission_minor)='integer' AND adjustment_cancelled_buyer_commission_minor>=0),
  adjustment_cancelled_seller_commission_minor INTEGER NOT NULL CHECK(typeof(adjustment_cancelled_seller_commission_minor)='integer' AND adjustment_cancelled_seller_commission_minor>=0),
  cancelled_gross_minor INTEGER NOT NULL CHECK(typeof(cancelled_gross_minor)='integer' AND cancelled_gross_minor>=0),
  cancelled_commission_minor INTEGER NOT NULL CHECK(typeof(cancelled_commission_minor)='integer' AND cancelled_commission_minor>=0),
  cancelled_buyer_commission_minor INTEGER NOT NULL CHECK(typeof(cancelled_buyer_commission_minor)='integer' AND cancelled_buyer_commission_minor>=0),
  cancelled_seller_commission_minor INTEGER NOT NULL CHECK(typeof(cancelled_seller_commission_minor)='integer' AND cancelled_seller_commission_minor>=0),
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
  currency_minor_unit_precision INTEGER NOT NULL CHECK(currency_minor_unit_precision BETWEEN 0 AND 4),
  currency_definition_version_id TEXT NOT NULL,
  original_snapshot_sha256 TEXT NOT NULL CHECK(length(original_snapshot_sha256)=64 AND original_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  adjustment_snapshot_sha256 TEXT NOT NULL CHECK(length(adjustment_snapshot_sha256)=64 AND adjustment_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  payer_rule_version TEXT,
  original_payer_commission_total_tahawy TEXT,
  original_payer_buyer_commission_tahawy TEXT,
  original_payer_seller_commission_tahawy TEXT,
  previous_remaining_payer_commission_total_tahawy TEXT,
  previous_remaining_payer_buyer_commission_tahawy TEXT,
  previous_remaining_payer_seller_commission_tahawy TEXT,
  remaining_payer_commission_total_tahawy TEXT,
  remaining_payer_buyer_commission_tahawy TEXT,
  remaining_payer_seller_commission_tahawy TEXT,
  adjustment_cancelled_payer_commission_total_tahawy TEXT,
  adjustment_cancelled_payer_buyer_commission_tahawy TEXT,
  adjustment_cancelled_payer_seller_commission_tahawy TEXT,
  cancelled_payer_commission_total_tahawy TEXT,
  cancelled_payer_buyer_commission_tahawy TEXT,
  cancelled_payer_seller_commission_tahawy TEXT,
  UNIQUE(order_id,sequence_number),
  CHECK(requested_quantity=accepted_quantity),
  -- Minor-unit payer fields are projections, not the exact financial authority.
  -- Current v5 floor/floor snapshots may leave one minor unit unassigned.
  CHECK(original_commission_minor-original_buyer_commission_minor-original_seller_commission_minor BETWEEN 0 AND 1),
  CHECK(remaining_commission_minor-remaining_buyer_commission_minor-remaining_seller_commission_minor BETWEEN 0 AND 1),
  CHECK(cancelled_commission_minor-cancelled_buyer_commission_minor-cancelled_seller_commission_minor BETWEEN 0 AND 1),
  CHECK(remaining_gross_minor+cancelled_gross_minor=original_gross_minor),
  CHECK(remaining_commission_minor+cancelled_commission_minor=original_commission_minor),
  CHECK(original_buyer_commission_minor-remaining_buyer_commission_minor-cancelled_buyer_commission_minor BETWEEN 0 AND 1),
  CHECK(original_seller_commission_minor-remaining_seller_commission_minor-cancelled_seller_commission_minor BETWEEN 0 AND 1),
  CHECK(adjustment_cancelled_commission_minor-adjustment_cancelled_buyer_commission_minor-adjustment_cancelled_seller_commission_minor BETWEEN 0 AND 1)
);

INSERT INTO order_quantity_adjustments_rebuild (
  id,
  order_id,
  sequence_number,
  product_id,
  merchant_id,
  customer_user_id,
  actor_user_id,
  actor_role,
  requested_quantity,
  accepted_quantity,
  remaining_quantity,
  reason,
  idempotency_key,
  original_quantity,
  original_gross_minor,
  original_commission_minor,
  original_buyer_commission_minor,
  original_seller_commission_minor,
  remaining_gross_minor,
  remaining_commission_minor,
  remaining_buyer_commission_minor,
  remaining_seller_commission_minor,
  adjustment_cancelled_gross_minor,
  adjustment_cancelled_commission_minor,
  adjustment_cancelled_buyer_commission_minor,
  adjustment_cancelled_seller_commission_minor,
  cancelled_gross_minor,
  cancelled_commission_minor,
  cancelled_buyer_commission_minor,
  cancelled_seller_commission_minor,
  currency,
  currency_minor_unit_precision,
  currency_definition_version_id,
  original_snapshot_sha256,
  adjustment_snapshot_sha256,
  created_at,
  payer_rule_version,
  original_payer_commission_total_tahawy,
  original_payer_buyer_commission_tahawy,
  original_payer_seller_commission_tahawy,
  previous_remaining_payer_commission_total_tahawy,
  previous_remaining_payer_buyer_commission_tahawy,
  previous_remaining_payer_seller_commission_tahawy,
  remaining_payer_commission_total_tahawy,
  remaining_payer_buyer_commission_tahawy,
  remaining_payer_seller_commission_tahawy,
  adjustment_cancelled_payer_commission_total_tahawy,
  adjustment_cancelled_payer_buyer_commission_tahawy,
  adjustment_cancelled_payer_seller_commission_tahawy,
  cancelled_payer_commission_total_tahawy,
  cancelled_payer_buyer_commission_tahawy,
  cancelled_payer_seller_commission_tahawy
)
SELECT
  id,
  order_id,
  sequence_number,
  product_id,
  merchant_id,
  customer_user_id,
  actor_user_id,
  actor_role,
  requested_quantity,
  accepted_quantity,
  remaining_quantity,
  reason,
  idempotency_key,
  original_quantity,
  original_gross_minor,
  original_commission_minor,
  original_buyer_commission_minor,
  original_seller_commission_minor,
  remaining_gross_minor,
  remaining_commission_minor,
  remaining_buyer_commission_minor,
  remaining_seller_commission_minor,
  adjustment_cancelled_gross_minor,
  adjustment_cancelled_commission_minor,
  adjustment_cancelled_buyer_commission_minor,
  adjustment_cancelled_seller_commission_minor,
  cancelled_gross_minor,
  cancelled_commission_minor,
  cancelled_buyer_commission_minor,
  cancelled_seller_commission_minor,
  currency,
  currency_minor_unit_precision,
  currency_definition_version_id,
  original_snapshot_sha256,
  adjustment_snapshot_sha256,
  created_at,
  payer_rule_version,
  original_payer_commission_total_tahawy,
  original_payer_buyer_commission_tahawy,
  original_payer_seller_commission_tahawy,
  previous_remaining_payer_commission_total_tahawy,
  previous_remaining_payer_buyer_commission_tahawy,
  previous_remaining_payer_seller_commission_tahawy,
  remaining_payer_commission_total_tahawy,
  remaining_payer_buyer_commission_tahawy,
  remaining_payer_seller_commission_tahawy,
  adjustment_cancelled_payer_commission_total_tahawy,
  adjustment_cancelled_payer_buyer_commission_tahawy,
  adjustment_cancelled_payer_seller_commission_tahawy,
  cancelled_payer_commission_total_tahawy,
  cancelled_payer_buyer_commission_tahawy,
  cancelled_payer_seller_commission_tahawy
FROM order_quantity_adjustments;

-- Preserve child foreign keys (notably order_events.quantity_adjustment_id)
-- at the canonical table name while replacing the parent table.
PRAGMA legacy_alter_table = ON;
DROP TABLE order_quantity_adjustments;
ALTER TABLE order_quantity_adjustments_rebuild RENAME TO order_quantity_adjustments;
PRAGMA legacy_alter_table = OFF;

CREATE INDEX idx_order_quantity_adjustments_order_created ON order_quantity_adjustments(order_id,created_at,id);
CREATE INDEX idx_order_quantity_adjustments_actor_created ON order_quantity_adjustments(actor_user_id,created_at);

PRAGMA foreign_key_check;
PRAGMA defer_foreign_keys = OFF;

-- Dropping the old table removes its attached triggers. Reinstall every
-- append-only, identity, quantity, snapshot, projection, and exact-TAHAWY guard.
CREATE TRIGGER trg_order_quantity_adjustment_no_update
BEFORE UPDATE ON order_quantity_adjustments
BEGIN SELECT RAISE(ABORT,'order quantity adjustments are append-only'); END;

CREATE TRIGGER trg_order_quantity_adjustment_no_delete
BEFORE DELETE ON order_quantity_adjustments
BEGIN SELECT RAISE(ABORT,'order quantity adjustments are append-only'); END;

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

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_conservation
BEFORE INSERT ON order_quantity_adjustments
WHEN NEW.payer_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   NEW.previous_remaining_payer_buyer_commission_tahawy IS NOT (
      WITH RECURSIVE input(a,b) AS (VALUES(NEW.remaining_payer_buyer_commission_tahawy,NEW.adjustment_cancelled_payer_buyer_commission_tahawy)),
      digits(pos,carry,output) AS (
        SELECT max(length(a),length(b)),0,'' FROM input
        UNION ALL
        SELECT pos-1,
          CAST((CASE WHEN pos<=max(length(a),length(b))-length(a) THEN 0 ELSE CAST(substr(a,pos-(max(length(a),length(b))-length(a)),1) AS INTEGER) END
            + CASE WHEN pos<=max(length(a),length(b))-length(b) THEN 0 ELSE CAST(substr(b,pos-(max(length(a),length(b))-length(b)),1) AS INTEGER) END
            + carry)/10 AS INTEGER),
          CAST((CASE WHEN pos<=max(length(a),length(b))-length(a) THEN 0 ELSE CAST(substr(a,pos-(max(length(a),length(b))-length(a)),1) AS INTEGER) END
            + CASE WHEN pos<=max(length(a),length(b))-length(b) THEN 0 ELSE CAST(substr(b,pos-(max(length(a),length(b))-length(b)),1) AS INTEGER) END
            + carry)%10 AS TEXT)||output
        FROM digits,input WHERE pos>0
      ),
      result(value) AS (
        SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output
          ELSE COALESCE(NULLIF(ltrim(output,'0'),''),'0') END
        FROM digits WHERE pos=0
      )
      SELECT value FROM result
    )
   OR NEW.original_payer_buyer_commission_tahawy IS NOT (
      WITH RECURSIVE input(a,b) AS (VALUES(NEW.remaining_payer_buyer_commission_tahawy,NEW.cancelled_payer_buyer_commission_tahawy)),
      digits(pos,carry,output) AS (
        SELECT max(length(a),length(b)),0,'' FROM input
        UNION ALL
        SELECT pos-1,
          CAST((CASE WHEN pos<=max(length(a),length(b))-length(a) THEN 0 ELSE CAST(substr(a,pos-(max(length(a),length(b))-length(a)),1) AS INTEGER) END
            + CASE WHEN pos<=max(length(a),length(b))-length(b) THEN 0 ELSE CAST(substr(b,pos-(max(length(a),length(b))-length(b)),1) AS INTEGER) END
            + carry)/10 AS INTEGER),
          CAST((CASE WHEN pos<=max(length(a),length(b))-length(a) THEN 0 ELSE CAST(substr(a,pos-(max(length(a),length(b))-length(a)),1) AS INTEGER) END
            + CASE WHEN pos<=max(length(a),length(b))-length(b) THEN 0 ELSE CAST(substr(b,pos-(max(length(a),length(b))-length(b)),1) AS INTEGER) END
            + carry)%10 AS TEXT)||output
        FROM digits,input WHERE pos>0
      ),
      result(value) AS (
        SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output
          ELSE COALESCE(NULLIF(ltrim(output,'0'),''),'0') END
        FROM digits WHERE pos=0
      )
      SELECT value FROM result
    )
   OR NEW.cancelled_payer_buyer_commission_tahawy IS NOT (
      WITH RECURSIVE input(a,b) AS (VALUES(COALESCE((SELECT prior.cancelled_payer_buyer_commission_tahawy FROM order_quantity_adjustments prior WHERE prior.order_id=NEW.order_id AND prior.sequence_number=NEW.sequence_number-1 AND prior.payer_rule_version=NEW.payer_rule_version),'0'),NEW.adjustment_cancelled_payer_buyer_commission_tahawy)),
      digits(pos,carry,output) AS (
        SELECT max(length(a),length(b)),0,'' FROM input
        UNION ALL
        SELECT pos-1,
          CAST((CASE WHEN pos<=max(length(a),length(b))-length(a) THEN 0 ELSE CAST(substr(a,pos-(max(length(a),length(b))-length(a)),1) AS INTEGER) END
            + CASE WHEN pos<=max(length(a),length(b))-length(b) THEN 0 ELSE CAST(substr(b,pos-(max(length(a),length(b))-length(b)),1) AS INTEGER) END
            + carry)/10 AS INTEGER),
          CAST((CASE WHEN pos<=max(length(a),length(b))-length(a) THEN 0 ELSE CAST(substr(a,pos-(max(length(a),length(b))-length(a)),1) AS INTEGER) END
            + CASE WHEN pos<=max(length(a),length(b))-length(b) THEN 0 ELSE CAST(substr(b,pos-(max(length(a),length(b))-length(b)),1) AS INTEGER) END
            + carry)%10 AS TEXT)||output
        FROM digits,input WHERE pos>0
      ),
      result(value) AS (
        SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output
          ELSE COALESCE(NULLIF(ltrim(output,'0'),''),'0') END
        FROM digits WHERE pos=0
      )
      SELECT value FROM result
    )
 )
BEGIN
  SELECT RAISE(ABORT,'partial cancellation TAHAWY payer balances do not conserve across the adjustment sequence');
END;

CREATE TRIGGER trg_order_quantity_adjustment_parent_identity_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  JOIN products p ON p.id=o.product_id AND p.owner_id=o.merchant_id
  JOIN users actor ON actor.id=NEW.actor_user_id
  WHERE o.id=NEW.order_id
    AND o.product_id=NEW.product_id
    AND o.merchant_id=NEW.merchant_id
    AND o.customer_user_id IS NEW.customer_user_id
    AND o.status IN ('pending','accepted')
    AND NEW.currency=o.currency
    AND NEW.currency_minor_unit_precision=o.currency_minor_unit_precision
    AND NEW.currency_definition_version_id=o.currency_definition_version_id
    AND ((NEW.actor_role='customer' AND actor.role='customer' AND o.customer_user_id=NEW.actor_user_id)
      OR (NEW.actor_role='merchant' AND actor.role='merchant' AND o.merchant_id=NEW.actor_user_id))
    AND NOT EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.order_id=o.id)
    AND NOT EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id)
    AND o.commission_snapshot_required IN (0,1)
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_sequence_quantity_guard
BEFORE INSERT ON order_quantity_adjustments
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND NEW.sequence_number=COALESCE((SELECT MAX(a.sequence_number)+1 FROM order_quantity_adjustments a WHERE a.order_id=o.id),1)
    AND NEW.original_quantity=o.quantity
    AND o.total_minor=o.unit_price_minor*o.quantity
    AND (
      NOT EXISTS(SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL)
      OR EXISTS(SELECT 1 FROM stockout_route_order_intents i
        JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
        WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='order_pending')
    )
    AND NEW.accepted_quantity=NEW.requested_quantity
    AND NEW.remaining_quantity=o.quantity
      - COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)
      - NEW.accepted_quantity
    AND NEW.remaining_quantity>0
    AND NEW.accepted_quantity<=o.quantity
      - COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)-1
    AND NEW.remaining_gross_minor=o.unit_price_minor*NEW.remaining_quantity
    AND NEW.adjustment_cancelled_gross_minor=o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))-NEW.remaining_gross_minor
    AND NEW.cancelled_gross_minor=o.total_minor-NEW.remaining_gross_minor
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_snapshot_required_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((o.commission_snapshot_required=1
      AND NEW.original_gross_minor=o.commission_basis_minor
      AND NEW.original_commission_minor=o.commission_total_minor
      AND NEW.original_buyer_commission_minor=o.buyer_commission_minor
      AND NEW.original_seller_commission_minor=o.seller_commission_minor),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.commission_snapshot_required=0
      AND (
          (o.commission_basis_minor IS NULL
            AND o.referral_tree_rule_version IS NULL
            AND o.referral_distribution_policy_version IS NULL)
          OR
          (o.commission_basis_minor IS 0
            AND o.referral_tree_rule_version IS 'registration-tree-v1-child-double-parent'
            AND o.referral_distribution_policy_version IS 'referral-distribution-v1-customer-tree-channel-fallback')
        )
      AND o.commission_destination_policy_version IS NULL
      AND o.commission_policy_version IS NULL
      AND o.commission_transaction_kind IS NULL
      AND o.commission_rate_rule_version IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_02
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.commission_rate_basis_points IS NULL
      AND o.commission_payer_rule_version IS NULL
      AND o.commission_payer IS NULL
      AND o.commission_split_rule_version IS NULL
      AND o.commission_total_minor IS NULL
      AND o.buyer_commission_minor IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_03
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.seller_commission_minor IS NULL
      AND o.buyer_payable_total_minor IS NULL
      AND o.seller_net_minor IS NULL
      AND o.commission_payer_tahawy_rule_version IS NULL
      AND o.commission_total_tahawy IS NULL
      AND o.buyer_commission_tahawy IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_04
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.seller_commission_tahawy IS NULL
      AND o.budget_surplus_remainder_tahawy IS NULL
      AND o.commission_payer_tahawy_snapshot_json IS NULL
      AND o.commission_payer_tahawy_snapshot_sha256 IS NULL
      AND NEW.original_gross_minor=o.total_minor
      AND NEW.original_commission_minor=0),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_05
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((NEW.original_buyer_commission_minor=0
      AND NEW.original_seller_commission_minor=0
      AND NEW.payer_rule_version IS NULL
      AND NEW.original_payer_commission_total_tahawy IS NULL
      AND NEW.original_payer_buyer_commission_tahawy IS NULL
      AND NEW.original_payer_seller_commission_tahawy IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_06
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((NEW.previous_remaining_payer_commission_total_tahawy IS NULL
      AND NEW.previous_remaining_payer_buyer_commission_tahawy IS NULL
      AND NEW.previous_remaining_payer_seller_commission_tahawy IS NULL
      AND NEW.remaining_payer_commission_total_tahawy IS NULL
      AND NEW.remaining_payer_buyer_commission_tahawy IS NULL
      AND NEW.remaining_payer_seller_commission_tahawy IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_snapshotless_state_guard_07
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((NEW.adjustment_cancelled_payer_commission_total_tahawy IS NULL
      AND NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NULL
      AND NEW.adjustment_cancelled_payer_seller_commission_tahawy IS NULL
      AND NEW.cancelled_payer_commission_total_tahawy IS NULL
      AND NEW.cancelled_payer_buyer_commission_tahawy IS NULL
      AND NEW.cancelled_payer_seller_commission_tahawy IS NULL),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_math_required_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((o.commission_snapshot_required=1
      AND NEW.adjustment_cancelled_commission_minor=CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)-NEW.remaining_commission_minor
      AND NEW.adjustment_cancelled_buyer_commission_minor=CASE
        WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN NEW.adjustment_cancelled_commission_minor
        WHEN (o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL) THEN CAST((CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)+1)/2 AS INTEGER)-NEW.remaining_buyer_commission_minor
        ELSE CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER) END
      AND NEW.adjustment_cancelled_seller_commission_minor=CASE
        WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0
        WHEN (o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL) THEN CAST(CAST((o.unit_price_minor*(o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0))*250+5000)/10000 AS INTEGER)/2 AS INTEGER)-NEW.remaining_seller_commission_minor
        ELSE CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER) END
      AND NEW.remaining_commission_minor=CAST((NEW.remaining_gross_minor*250+5000)/10000 AS INTEGER)),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_math_required_guard_02
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=1
    AND COALESCE((NEW.remaining_buyer_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN NEW.remaining_commission_minor
      WHEN (o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL) THEN CAST((NEW.remaining_commission_minor+1)/2 AS INTEGER)
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
      AND NEW.remaining_seller_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
        THEN 0
      ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END
      AND NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor
      AND NEW.cancelled_buyer_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN NEW.cancelled_commission_minor
      WHEN (o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL) THEN o.buyer_commission_minor-NEW.remaining_buyer_commission_minor
      ELSE CAST(NEW.cancelled_commission_minor/2 AS INTEGER) END
      AND NEW.cancelled_seller_commission_minor=CASE
      WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0
      WHEN (o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL) THEN o.seller_commission_minor-NEW.remaining_seller_commission_minor
      ELSE CAST(NEW.cancelled_commission_minor/2 AS INTEGER) END),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_math_zero_guard_01
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((o.commission_snapshot_required=0
      AND NEW.adjustment_cancelled_commission_minor=0
      AND NEW.adjustment_cancelled_buyer_commission_minor=0
      AND NEW.adjustment_cancelled_seller_commission_minor=0
      AND NEW.remaining_commission_minor=0),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_commission_math_zero_guard_02
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id AND o.commission_snapshot_required=0
    AND COALESCE((NEW.remaining_buyer_commission_minor=0
      AND NEW.remaining_seller_commission_minor=0
      AND NEW.cancelled_commission_minor=0
      AND NEW.cancelled_buyer_commission_minor=0
      AND NEW.cancelled_seller_commission_minor=0),0)=0
)
BEGIN
  SELECT RAISE(ABORT,'partial cancellation requires an owned pending/accepted order, exact remaining snapshot, and no posted or vaulted commission');
END;

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_gross_arithmetic
BEFORE INSERT ON order_quantity_adjustments
WHEN NEW.payer_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   typeof(NEW.remaining_gross_minor)<>'integer'
   OR NEW.remaining_gross_minor<=0
   OR NEW.remaining_payer_buyer_commission_tahawy IS NOT (
     WITH RECURSIVE
     input(value) AS (VALUES(CAST(NEW.remaining_gross_minor AS TEXT))),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output
         ELSE COALESCE(NULLIF(ltrim(output,'0'),''),'0') END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
   OR typeof(NEW.adjustment_cancelled_gross_minor)<>'integer'
   OR NEW.adjustment_cancelled_gross_minor<=0
   OR NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NOT (
     WITH RECURSIVE
     input(value) AS (VALUES(CAST(NEW.adjustment_cancelled_gross_minor AS TEXT))),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output
         ELSE COALESCE(NULLIF(ltrim(output,'0'),''),'0') END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
 )
BEGIN
 SELECT RAISE(ABORT,'partial cancellation TAHAWY payer shares must equal exact 1.25% of remaining and cancelled gross');
END;

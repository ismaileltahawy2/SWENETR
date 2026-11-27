-- Forward-only exact decimal conservation for sequential partial-cancellation payer snapshots.
-- 0297 links each row to its original order and prior remaining snapshot; 0298
-- verifies each total is twice the equal payer share. This migration additionally
-- proves previous = remaining + this delta, original = remaining + cumulative,
-- and cumulative = prior cumulative + this delta without INTEGER/REAL coercion.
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

-- Restore the exact TAHAWY partial-cancellation arithmetic guard lost when
-- migration 0353 rebuilt order_quantity_adjustments. The payer snapshot,
-- conservation and gross-binding guards remain independent and append-only.
-- This guard ensures every stored total is exactly twice its equal payer share.

CREATE TRIGGER trg_order_quantity_adjustment_exact_tahawy_arithmetic
BEFORE INSERT ON order_quantity_adjustments
WHEN NEW.payer_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   NEW.original_payer_buyer_commission_tahawy IS NOT NEW.original_payer_seller_commission_tahawy
   OR NEW.previous_remaining_payer_buyer_commission_tahawy IS NOT NEW.previous_remaining_payer_seller_commission_tahawy
   OR NEW.remaining_payer_buyer_commission_tahawy IS NOT NEW.remaining_payer_seller_commission_tahawy
   OR NEW.adjustment_cancelled_payer_buyer_commission_tahawy IS NOT NEW.adjustment_cancelled_payer_seller_commission_tahawy
   OR NEW.cancelled_payer_buyer_commission_tahawy IS NOT NEW.cancelled_payer_seller_commission_tahawy
   OR NEW.original_payer_commission_total_tahawy IS NOT (
     WITH RECURSIVE input(value) AS (VALUES(NEW.original_payer_buyer_commission_tahawy)),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END FROM digits WHERE pos=0)
     SELECT value FROM result
   )
   OR NEW.previous_remaining_payer_commission_total_tahawy IS NOT (
     WITH RECURSIVE input(value) AS (VALUES(NEW.previous_remaining_payer_buyer_commission_tahawy)),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END FROM digits WHERE pos=0)
     SELECT value FROM result
   )
   OR NEW.remaining_payer_commission_total_tahawy IS NOT (
     WITH RECURSIVE input(value) AS (VALUES(NEW.remaining_payer_buyer_commission_tahawy)),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END FROM digits WHERE pos=0)
     SELECT value FROM result
   )
   OR NEW.adjustment_cancelled_payer_commission_total_tahawy IS NOT (
     WITH RECURSIVE input(value) AS (VALUES(NEW.adjustment_cancelled_payer_buyer_commission_tahawy)),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END FROM digits WHERE pos=0)
     SELECT value FROM result
   )
   OR NEW.cancelled_payer_commission_total_tahawy IS NOT (
     WITH RECURSIVE input(value) AS (VALUES(NEW.cancelled_payer_buyer_commission_tahawy)),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END FROM digits WHERE pos=0)
     SELECT value FROM result
   )
 )
BEGIN
 SELECT RAISE(ABORT,'partial cancellation TAHAWY payer totals do not equal both payer shares');
END;

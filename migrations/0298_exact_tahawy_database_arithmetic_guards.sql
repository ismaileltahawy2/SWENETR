-- Forward-only database arithmetic guards for exact TAHAWY payer snapshots.
-- All TAHAWY values remain canonical decimal TEXT. No CAST to INTEGER/REAL is used
-- for monetary values, avoiding 64-bit and floating-point precision loss.
--
-- The 1.25% payer share is exactly gross minor units * 1,250,000 TAHAWY.
-- The total is exactly twice either payer share. Existing historical rows are
-- untouched; these guards apply only to new v3 snapshots and append-only deltas.

CREATE TRIGGER trg_orders_exact_tahawy_payer_arithmetic
BEFORE INSERT ON orders
WHEN NEW.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   NEW.commission_basis_minor IS NULL
   OR NEW.commission_basis_minor<0
   OR NEW.buyer_commission_tahawy IS NOT NEW.seller_commission_tahawy
   OR NEW.budget_surplus_remainder_tahawy IS NOT '0'
   OR NEW.buyer_commission_tahawy IS NOT (
     WITH RECURSIVE
     input(value) AS (VALUES(CAST(NEW.commission_basis_minor AS TEXT))),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
   OR NEW.commission_total_tahawy IS NOT (
     WITH RECURSIVE
     input(value) AS (VALUES(NEW.buyer_commission_tahawy)),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
 )
BEGIN
 SELECT RAISE(ABORT,'exact TAHAWY payer amounts do not match 1.25% gross shares');
END;

CREATE TRIGGER trg_commission_pending_vault_exact_tahawy_arithmetic
BEFORE INSERT ON commission_pending_vault
WHEN NEW.payer_commission_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   NEW.gross_minor IS NULL
   OR NEW.effective_payer_buyer_commission_tahawy IS NOT (
     WITH RECURSIVE
     input(value) AS (VALUES(CAST(NEW.gross_minor AS TEXT))),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*1250000+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
   OR NEW.effective_payer_buyer_commission_tahawy IS NOT NEW.effective_payer_seller_commission_tahawy
   OR NEW.effective_payer_budget_surplus_remainder_tahawy IS NOT '0'
   OR NEW.effective_payer_commission_total_tahawy IS NOT (
     WITH RECURSIVE
     input(value) AS (VALUES(NEW.effective_payer_buyer_commission_tahawy)),
     digits(pos,carry,output) AS (
       SELECT length(value),0,'' FROM input
       UNION ALL
       SELECT pos-1,
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)/10 AS INTEGER),
         CAST((CAST(substr(value,pos,1) AS INTEGER)*2+carry)%10 AS TEXT)||output
       FROM digits,input WHERE pos>0
     ),
     result(value) AS (
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output ELSE output END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
 )
BEGIN
 SELECT RAISE(ABORT,'pending vault effective TAHAWY payer amounts are not exactly conserved');
END;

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

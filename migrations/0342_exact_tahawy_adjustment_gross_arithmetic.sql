-- Forward-only exact TAHAWY gross binding for partial-cancellation payer deltas.
-- Migrations 0297-0299 already bind each adjustment to the immutable order/prior
-- remaining snapshot, prove equal payer shares, and conserve sequential totals.
-- This guard closes the remaining gap: each new remaining and incremental-cancelled
-- buyer share must equal 1.25% of its exact gross in TAHAWY units.
-- All monetary multiplication is decimal TEXT; no INTEGER/REAL TAHAWY conversion.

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

-- Forward-only exact TAHAWY gross arithmetic for one-way commission-gate activation.
-- Migration 0298 checks new INSERTs; legacy gate-OFF orders are activated by UPDATE.
-- Migration 0339 validates the activation snapshot envelope and equality, but the
-- INSERT-only arithmetic trigger does not run for that UPDATE. This guard binds
-- the activation payer shares and total to the preserved original gross.
-- TAHAWY values are multiplied as decimal TEXT without INTEGER/REAL monetary casts.

CREATE TRIGGER trg_orders_exact_tahawy_activation_gross_arithmetic
BEFORE UPDATE ON orders
WHEN OLD.commission_snapshot_required=0
 AND NEW.commission_snapshot_required=1
 AND NEW.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy'
 AND (
   typeof(NEW.commission_basis_minor)<>'integer'
   OR NEW.commission_basis_minor<=0
   OR NEW.commission_basis_minor IS NOT NEW.total_minor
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
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output
         ELSE COALESCE(NULLIF(ltrim(output,'0'),''),'0') END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
   OR NEW.seller_commission_tahawy IS NOT NEW.buyer_commission_tahawy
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
       SELECT CASE WHEN carry>0 THEN CAST(carry AS TEXT)||output
         ELSE COALESCE(NULLIF(ltrim(output,'0'),''),'0') END
       FROM digits WHERE pos=0
     )
     SELECT value FROM result
   )
   OR NEW.budget_surplus_remainder_tahawy IS NOT '0'
 )
BEGIN
 SELECT RAISE(ABORT,'commission-gate activation TAHAWY payer amounts must equal exact 1.25% gross shares');
END;

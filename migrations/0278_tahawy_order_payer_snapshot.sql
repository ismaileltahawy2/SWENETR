-- Append-only TAHAWY-precision payer snapshot support.
-- Existing v1 minor-unit snapshots and historical orders remain untouched.
ALTER TABLE orders ADD COLUMN commission_payer_tahawy_rule_version TEXT;
ALTER TABLE orders ADD COLUMN commission_gross_tahawy TEXT;
ALTER TABLE orders ADD COLUMN commission_total_tahawy TEXT;
ALTER TABLE orders ADD COLUMN buyer_commission_tahawy TEXT;
ALTER TABLE orders ADD COLUMN seller_commission_tahawy TEXT;
ALTER TABLE orders ADD COLUMN budget_surplus_remainder_tahawy TEXT;
ALTER TABLE orders ADD COLUMN buyer_payable_total_tahawy TEXT;
ALTER TABLE orders ADD COLUMN seller_net_tahawy TEXT;

CREATE TRIGGER trg_orders_tahawy_payer_snapshot_insert_guard
BEFORE INSERT ON orders
WHEN (
   NEW.commission_payer_tahawy_rule_version IS NOT NULL
   OR NEW.commission_gross_tahawy IS NOT NULL
   OR NEW.commission_total_tahawy IS NOT NULL
   OR NEW.buyer_commission_tahawy IS NOT NULL
   OR NEW.seller_commission_tahawy IS NOT NULL
   OR NEW.budget_surplus_remainder_tahawy IS NOT NULL
   OR NEW.buyer_payable_total_tahawy IS NOT NULL
   OR NEW.seller_net_tahawy IS NOT NULL
 )
 AND (
   NEW.commission_snapshot_required IS NOT 1
   OR NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-split-v2-tahawy-equal'
   OR NEW.commission_gross_tahawy IS NULL
   OR NEW.commission_total_tahawy IS NULL
   OR NEW.buyer_commission_tahawy IS NULL
   OR NEW.seller_commission_tahawy IS NULL
   OR NEW.budget_surplus_remainder_tahawy IS NULL
   OR NEW.buyer_payable_total_tahawy IS NULL
   OR NEW.seller_net_tahawy IS NULL
   OR length(NEW.commission_gross_tahawy)=0
   OR NEW.commission_gross_tahawy GLOB '*[^0-9]*'
   OR NEW.commission_gross_tahawy GLOB '0*'
   OR length(NEW.commission_total_tahawy)=0
   OR NEW.commission_total_tahawy GLOB '*[^0-9]*'
   OR NEW.commission_total_tahawy GLOB '0*'
   OR length(NEW.buyer_commission_tahawy)=0
   OR NEW.buyer_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.buyer_commission_tahawy GLOB '0*' AND NEW.buyer_commission_tahawy<>'0')
   OR length(NEW.seller_commission_tahawy)=0
   OR NEW.seller_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.seller_commission_tahawy GLOB '0*' AND NEW.seller_commission_tahawy<>'0')
   OR length(NEW.budget_surplus_remainder_tahawy)=0
   OR NEW.budget_surplus_remainder_tahawy GLOB '*[^0-9]*'
   OR (NEW.budget_surplus_remainder_tahawy GLOB '0*' AND NEW.budget_surplus_remainder_tahawy<>'0')
   OR length(NEW.buyer_payable_total_tahawy)=0
   OR NEW.buyer_payable_total_tahawy GLOB '*[^0-9]*'
   OR NEW.buyer_payable_total_tahawy GLOB '0*'
   OR length(NEW.seller_net_tahawy)=0
   OR NEW.seller_net_tahawy GLOB '*[^0-9]*'
   OR NEW.seller_net_tahawy GLOB '0*'
   -- Equal payer split and its sole possible indivisible remainder are
   -- enforceable without SQLite INTEGER/REAL coercion.
   OR NEW.buyer_commission_tahawy IS NOT NEW.seller_commission_tahawy
   OR NEW.budget_surplus_remainder_tahawy IS NOT CASE
     WHEN substr(NEW.commission_total_tahawy,-1,1) IN ('1','3','5','7','9') THEN '1'
     ELSE '0'
   END
 )
BEGIN
 SELECT RAISE(ABORT, 'TAHAWY payer snapshot requires complete canonical decimal facts and the approved rule version');
END;

CREATE TRIGGER trg_orders_tahawy_payer_snapshot_immutable
BEFORE UPDATE OF
 commission_payer_tahawy_rule_version,
 commission_gross_tahawy,
 commission_total_tahawy,
 buyer_commission_tahawy,
 seller_commission_tahawy,
 budget_surplus_remainder_tahawy,
 buyer_payable_total_tahawy,
 seller_net_tahawy
ON orders
WHEN NEW.commission_payer_tahawy_rule_version IS NOT OLD.commission_payer_tahawy_rule_version
 OR NEW.commission_gross_tahawy IS NOT OLD.commission_gross_tahawy
 OR NEW.commission_total_tahawy IS NOT OLD.commission_total_tahawy
 OR NEW.buyer_commission_tahawy IS NOT OLD.buyer_commission_tahawy
 OR NEW.seller_commission_tahawy IS NOT OLD.seller_commission_tahawy
 OR NEW.budget_surplus_remainder_tahawy IS NOT OLD.budget_surplus_remainder_tahawy
 OR NEW.buyer_payable_total_tahawy IS NOT OLD.buyer_payable_total_tahawy
 OR NEW.seller_net_tahawy IS NOT OLD.seller_net_tahawy
BEGIN
 SELECT RAISE(ABORT, 'TAHAWY payer order snapshots are immutable');
END;

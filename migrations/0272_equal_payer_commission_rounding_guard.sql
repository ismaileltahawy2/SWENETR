-- No owner-approved rule exists for assigning an indivisible minor unit.
-- Enforce an exact 50/50 payer split at the database boundary for new snapshots.
-- Historical snapshots are not rewritten; the application calculator also fails closed.

CREATE TRIGGER trg_orders_shared_commission_requires_even_minor_units
BEFORE INSERT ON orders
WHEN NEW.commission_snapshot_required=1
  AND (
    typeof(NEW.commission_total_minor)<>'integer'
    OR NEW.commission_total_minor<0
    OR NEW.commission_total_minor%2<>0
    OR NEW.buyer_commission_minor IS NOT NEW.commission_total_minor/2
    OR NEW.seller_commission_minor IS NOT NEW.commission_total_minor/2
  )
BEGIN
  SELECT RAISE(ABORT, 'shared buyer-seller commission must split into equal whole minor units');
END;

CREATE TRIGGER trg_fulfilled_orders_shared_commission_requires_even_minor_units
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled'
  AND NEW.commission_snapshot_required=1
  AND (
    typeof(NEW.commission_total_minor)<>'integer'
    OR NEW.commission_total_minor<0
    OR NEW.commission_total_minor%2<>0
    OR NEW.buyer_commission_minor IS NOT NEW.commission_total_minor/2
    OR NEW.seller_commission_minor IS NOT NEW.commission_total_minor/2
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfillment requires an exactly equal whole-minor-unit buyer-seller commission split');
END;

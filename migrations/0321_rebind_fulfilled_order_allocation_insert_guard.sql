-- Rebind all orders guards that query commission_allocations after historical table rebuilds.
-- This is also a forward repair for databases that already applied migration 0133.

DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_commission_allocation_on_insert;
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_commission_allocation;
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_matching_buyer_paid_snapshot;

CREATE TRIGGER trg_fulfilled_order_requires_commission_allocation_on_insert
BEFORE INSERT ON orders
WHEN NEW.status = 'fulfilled'
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations
    WHERE order_id = NEW.id
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a commission allocation');
END;

CREATE TRIGGER trg_fulfilled_order_requires_commission_allocation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND OLD.status <> 'fulfilled'
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations
    WHERE order_id = NEW.id
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a commission allocation');
END;

CREATE TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled'
  AND NEW.commission_snapshot_required=1
  AND NOT EXISTS (
    SELECT 1
    FROM commission_allocations a
    WHERE a.order_id=NEW.id
      AND a.gross_minor=NEW.commission_basis_minor
      AND a.currency=NEW.currency
      AND a.commission_minor=NEW.commission_total_minor
      AND a.commission_rate_rule_version=NEW.commission_rate_rule_version
      AND a.rule_version=NEW.commission_split_rule_version
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled order requires a commission allocation matching its immutable buyer-paid snapshot');
END;

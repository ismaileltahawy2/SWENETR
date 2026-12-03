-- Rebind fulfillment guards for the immutable pending-vault fulfillment path.
-- A matching commission_pending_vault row is an approved fulfillment anchor;
-- it must not be forced into commission_allocations before settlement promotion.
-- Legacy rows without a payer snapshot remain blocked by the dedicated 0154 guard.

DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_commission_allocation;
CREATE TRIGGER trg_fulfilled_order_requires_commission_allocation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND OLD.status <> 'fulfilled'
  AND NEW.commission_snapshot_required = 1
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations
    WHERE order_id = NEW.id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM commission_pending_vault v
    WHERE v.order_id = NEW.id
      AND v.gross_minor = NEW.commission_basis_minor
      AND v.currency = NEW.currency
      AND v.commission_total_minor = NEW.commission_total_minor
      AND v.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND v.commission_split_rule_version = NEW.commission_split_rule_version
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a matching commission allocation or immutable pending vault');
END;

DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_matching_buyer_paid_snapshot;
CREATE TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND NEW.commission_snapshot_required = 1
  AND NOT EXISTS (
    SELECT 1
    FROM commission_allocations a
    WHERE a.order_id = NEW.id
      AND a.gross_minor = NEW.commission_basis_minor
      AND a.currency = NEW.currency
      AND a.commission_minor = NEW.commission_total_minor
      AND a.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND a.rule_version = NEW.commission_split_rule_version
  )
  AND NOT EXISTS (
    SELECT 1
    FROM commission_pending_vault v
    WHERE v.order_id = NEW.id
      AND v.gross_minor = NEW.commission_basis_minor
      AND v.currency = NEW.currency
      AND v.commission_total_minor = NEW.commission_total_minor
      AND v.commission_rate_rule_version = NEW.commission_rate_rule_version
      AND v.commission_split_rule_version = NEW.commission_split_rule_version
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled order requires a matching immutable commission allocation or pending-vault snapshot');
END;

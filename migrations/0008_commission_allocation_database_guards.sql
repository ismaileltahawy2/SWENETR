-- Make the fixed commission snapshot agree with the fulfilled order facts.
-- These guards only validate financial snapshots; they never release or pay funds.
CREATE TRIGGER IF NOT EXISTS commission_allocation_matches_fulfilled_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders
  WHERE orders.id = NEW.order_id
    AND orders.status = 'fulfilled'
    AND orders.total_minor = NEW.gross_minor
    AND orders.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match a fulfilled order snapshot');
END;

CREATE TRIGGER IF NOT EXISTS commission_component_matches_allocation
BEFORE INSERT ON commission_allocation_components
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations AS allocation
  WHERE allocation.id = NEW.allocation_id
    AND allocation.currency = NEW.currency
    AND CASE NEW.component_key
      WHEN 'project' THEN allocation.project_share_minor
      WHEN 'vertical_referral' THEN allocation.vertical_referral_share_minor
      WHEN 'horizontal_referral' THEN allocation.horizontal_referral_share_minor
      WHEN 'merchant_association' THEN allocation.merchant_association_share_minor
      ELSE -1
    END = NEW.amount_minor
)
BEGIN
  SELECT RAISE(ABORT, 'commission component must match its reserved allocation amount');
END;

CREATE TRIGGER IF NOT EXISTS fulfilled_order_event_requires_complete_commission
BEFORE INSERT ON order_events
WHEN NEW.event_type = 'fulfilled'
  AND NOT EXISTS (
    SELECT 1
    FROM commission_allocations AS allocation
    WHERE allocation.order_id = NEW.order_id
      AND (
        SELECT COUNT(*) FROM commission_allocation_components AS component
        WHERE component.allocation_id = allocation.id
      ) = 4
      AND (
        SELECT COALESCE(SUM(amount_minor), 0)
        FROM commission_allocation_components AS component
        WHERE component.allocation_id = allocation.id
      ) = allocation.commission_minor
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled order event requires four conserved commission components');
END;

CREATE TRIGGER IF NOT EXISTS commission_order_financial_snapshot_immutable
BEFORE UPDATE OF product_id,merchant_id,quantity,unit_price_minor,total_minor,currency ON orders
WHEN EXISTS (
  SELECT 1 FROM commission_allocations WHERE order_id = OLD.id
)
BEGIN
  SELECT RAISE(ABORT, 'commission order financial snapshot is immutable');
END;

CREATE TRIGGER IF NOT EXISTS commission_fulfilled_order_status_immutable
BEFORE UPDATE OF status ON orders
WHEN OLD.status = 'fulfilled' AND NEW.status <> 'fulfilled'
  AND EXISTS (
    SELECT 1 FROM commission_allocations WHERE order_id = OLD.id
  )
BEGIN
  SELECT RAISE(ABORT, 'commission fulfilled order status is immutable');
END;

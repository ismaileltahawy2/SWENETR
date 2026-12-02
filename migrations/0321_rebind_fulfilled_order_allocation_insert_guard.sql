-- Rebind the legacy fulfilled-on-insert guard after commission_allocations table rebuilds.
-- Migration 0133 replaces commission_allocations; SQLite can leave an orders trigger
-- bound to the pre-rebuild table object. Recreate it against the canonical table name.
DROP TRIGGER IF EXISTS trg_fulfilled_order_requires_commission_allocation_on_insert;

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

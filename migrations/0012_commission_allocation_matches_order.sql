-- Keep commission ledger amounts and currency anchored to the accepted order.
-- This prevents a caller from recording a valid 1% calculation against the wrong sale.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_matches_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND total_minor = NEW.gross_minor
    AND currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation gross and currency must match the order');
END;

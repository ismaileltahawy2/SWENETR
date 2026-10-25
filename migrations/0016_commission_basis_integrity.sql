-- Enforce the saved order commission snapshot without deriving another 1% from customer total.
-- Legacy orders with no commission-rate snapshot remain unchanged and are not auto-repriced.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_matches_order_commission_snapshot
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND COALESCE(swenetr_commission_rate_bps, 0) > 0
)
AND NOT EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND status = 'accepted'
    AND total_minor = NEW.gross_minor
    AND currency = NEW.currency
    AND unit_price_minor * quantity = NEW.commission_basis_minor
    AND swenetr_commission_unit_minor * quantity = NEW.commission_minor
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match the saved order commission snapshot');
END;

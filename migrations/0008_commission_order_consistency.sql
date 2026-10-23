-- Enforce that the immutable commission snapshot matches the accepted order.
-- Additive guard: protects the ledger even if a future server path is implemented incorrectly.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_matches_accepted_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1
  FROM orders
  WHERE id = NEW.order_id
    AND status = 'accepted'
    AND total_minor = NEW.gross_minor
    AND currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match an accepted order');
END;

-- Once an allocation exists, the order's financial basis cannot be rewritten.
-- Corrections must use a compensating ledger entry, not mutate the original sale.
CREATE TRIGGER IF NOT EXISTS trg_allocated_order_financial_basis_immutable
BEFORE UPDATE OF total_minor, currency ON orders
WHEN EXISTS (
  SELECT 1 FROM commission_allocations WHERE order_id = OLD.id
)
AND (
  NEW.total_minor <> OLD.total_minor
  OR NEW.currency <> OLD.currency
)
BEGIN
  SELECT RAISE(ABORT, 'allocated order financial basis is immutable');
END;

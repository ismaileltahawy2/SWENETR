-- Once a sale has a commission allocation, its gross and currency are financial facts.
-- Corrections must use an explicit compensating workflow rather than rewriting the source order.
CREATE TRIGGER IF NOT EXISTS trg_allocated_order_financial_facts_immutable
BEFORE UPDATE OF total_minor, currency ON orders
WHEN (NEW.total_minor IS NOT OLD.total_minor OR NEW.currency IS NOT OLD.currency)
  AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'allocated order gross and currency are immutable');
END;

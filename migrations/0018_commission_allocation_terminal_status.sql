-- Terminal commission allocations cannot be reopened by changing only their status.
-- Correct financial history through a compensating entry, not by reactivating the original row.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_terminal_status
BEFORE UPDATE OF status ON commission_allocations
WHEN OLD.status IN ('cancelled','reversed')
  AND NEW.status NOT IN ('cancelled','reversed')
BEGIN
  SELECT RAISE(ABORT, 'cancelled or reversed commission allocations cannot be reopened');
END;

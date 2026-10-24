-- Terminal commission allocation outcomes must be reached through a reviewed
-- transition workflow, not supplied by a caller at initial insert time.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_terminal_insert
BEFORE INSERT ON commission_allocations
WHEN NEW.status IN ('cancelled', 'reversed')
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot be created in a terminal status');
END;

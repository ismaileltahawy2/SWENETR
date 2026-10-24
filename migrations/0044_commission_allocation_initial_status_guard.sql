-- Terminal allocation outcomes must be reached only through a reviewed workflow.
-- Prevent callers from bypassing transition controls by inserting a row already cancelled/reversed.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_terminal_insert
BEFORE INSERT ON commission_allocations
WHEN NEW.status IN ('cancelled', 'reversed')
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot be created in a terminal status');
END;

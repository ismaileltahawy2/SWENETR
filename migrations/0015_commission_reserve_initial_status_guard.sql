-- Reserve rows must enter the ledger in the reserved state.
-- Terminal states can only be reached through a future reviewed workflow.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_initial_status_reserved
BEFORE INSERT ON commission_reserves
WHEN NEW.status <> 'reserved'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves must be created in reserved status');
END;

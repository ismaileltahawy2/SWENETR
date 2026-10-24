-- A reversed commission reserve is a terminal ledger outcome.
-- Reopening it or changing it to another status would rewrite reconciliation history.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_terminal_status_immutable
BEFORE UPDATE OF status ON commission_reserves
WHEN OLD.status = 'reversed'
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'commission reserve terminal status is immutable');
END;

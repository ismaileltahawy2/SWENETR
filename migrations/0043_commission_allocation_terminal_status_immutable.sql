-- Cancelled and reversed commission allocations are terminal accounting facts.
-- Reopening or switching terminal outcomes would rewrite transaction history; use
-- a reviewed compensating allocation/ledger entry instead.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_terminal_status_immutable
BEFORE UPDATE OF status ON commission_allocations
WHEN OLD.status IN ('cancelled', 'reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'commission allocation terminal status is immutable');
END;

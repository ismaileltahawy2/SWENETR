-- Cancelled and reversed Association rewards are terminal ledger states.
-- Reopening or switching between terminal outcomes requires a compensating entry,
-- not rewriting the existing financial history.
CREATE TRIGGER IF NOT EXISTS trg_association_rewards_terminal_status_immutable
BEFORE UPDATE OF status ON association_pool_rewards
WHEN OLD.status IN ('cancelled', 'reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'Association reward terminal status is immutable');
END;

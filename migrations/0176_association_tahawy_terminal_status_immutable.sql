-- TAHAWY Association reversals are terminal financial evidence.
-- Match the legacy Association reward ledger's no-reopen rule: once reversed,
-- the TAHAWY source cannot be reopened or switched to another status.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_terminal_status_immutable
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN OLD.status = 'reversed'
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward terminal status is immutable');
END;

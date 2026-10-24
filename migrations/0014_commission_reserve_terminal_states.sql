-- Keep terminal commission reserve states immutable.
-- A reserve may reach released/reversed only through an authorized future workflow;
-- once terminal, its status must not be reopened or rewritten.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_terminal_status_immutable
BEFORE UPDATE OF status ON commission_reserves
WHEN OLD.status IN ('released', 'reversed')
  AND NEW.status <> OLD.status
BEGIN
  SELECT RAISE(ABORT, 'terminal commission reserve status is immutable');
END;

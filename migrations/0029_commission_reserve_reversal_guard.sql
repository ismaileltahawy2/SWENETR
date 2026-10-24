-- Reversal is a terminal financial transition and must fail closed until a
-- reviewed, authorized reversal workflow is implemented.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_unreviewed_reversal
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'reversed' AND OLD.status <> 'reversed'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be reversed before reviewed reconciliation controls exist');
END;

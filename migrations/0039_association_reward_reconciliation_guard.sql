-- Fail closed on Association reward cancellation/reversal until reviewed
-- reconciliation controls can create and audit compensating ledger entries.
CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_unreviewed_reconciliation_update
BEFORE UPDATE OF status ON association_pool_rewards
WHEN NEW.status IN ('cancelled', 'reversed')
  AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'Association rewards cannot be cancelled or reversed before reviewed reconciliation controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_unreviewed_reconciliation_insert
BEFORE INSERT ON association_pool_rewards
WHEN NEW.status IN ('cancelled', 'reversed')
BEGIN
  SELECT RAISE(ABORT, 'Association rewards cannot be cancelled or reversed before reviewed reconciliation controls exist');
END;

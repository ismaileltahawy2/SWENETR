-- The TAHAWY-native Association ledger is record-only until legal, accounting,
-- reconciliation, and settlement controls are reviewed and explicitly enabled.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_payout_insert
BEFORE INSERT ON association_reward_tahawy
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association settlement remains disabled pending reviewed reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_payout_update
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN NEW.status IN ('eligible','payable','paid')
  AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association settlement remains disabled pending reviewed reconciliation');
END;

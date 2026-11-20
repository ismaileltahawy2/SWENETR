-- TAHAWY Association source and paired component accrual rows must not enter
-- or transition to reversed until an independently reviewed paired compensation
-- workflow exists. Existing claims and historical facts are not rewritten.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_unreviewed_reversed_insert
BEFORE INSERT ON association_reward_tahawy
WHEN NEW.status = 'reversed'
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association rewards cannot be inserted reversed before paired reconciliation controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_no_unreviewed_reversed_insert
BEFORE INSERT ON commission_component_accruals
WHEN NEW.status = 'reversed'
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accruals cannot be inserted reversed before paired reconciliation controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_no_unreviewed_reversed_update
BEFORE UPDATE OF status ON commission_component_accruals
WHEN NEW.status = 'reversed'
 AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accrual reversal requires reviewed paired compensation controls');
END;

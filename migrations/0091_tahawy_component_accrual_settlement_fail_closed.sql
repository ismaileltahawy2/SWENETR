-- TAHAWY component accruals are audit records only until a separately reviewed
-- settlement workflow exists. Enforce the documented fail-closed policy in SQL.
CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_no_payout_insert
BEFORE INSERT ON commission_component_accruals
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component settlement remains disabled pending reviewed reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_no_payout_update
BEFORE UPDATE OF status ON commission_component_accruals
WHEN NEW.status IN ('eligible','payable','paid')
  AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component settlement remains disabled pending reviewed reconciliation');
END;

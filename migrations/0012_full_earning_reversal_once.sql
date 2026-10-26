-- A reversal is a full, one-time compensation for an earning.
-- Partial corrections use an explicitly modeled adjustment entry; never let repeated
-- reversal rows exceed the original earning by multiplying the same reversal.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_reversal_full_once
BEFORE INSERT ON beneficiary_ledger_entries
WHEN NEW.entry_kind = 'reversal'
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM beneficiary_ledger_entries original
      WHERE original.id = NEW.reverses_entry_id
        AND original.entry_kind = 'earning'
        AND original.amount_units = NEW.amount_units
    )
      THEN RAISE(ABORT, 'full reversal amount must exactly match original earning')
    WHEN EXISTS (
      SELECT 1
      FROM beneficiary_ledger_entries prior_reversal
      WHERE prior_reversal.entry_kind = 'reversal'
        AND prior_reversal.reverses_entry_id = NEW.reverses_entry_id
    )
      THEN RAISE(ABORT, 'earning already has a reversal')
  END;
END;

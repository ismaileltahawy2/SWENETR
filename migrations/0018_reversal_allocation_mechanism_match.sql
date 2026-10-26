-- A reversal must remain attached to the exact original allocation and earning mechanism.
-- Existing reversal rows are not rewritten; this protects future inserts at the database boundary.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_reversal_same_allocation_mechanism
BEFORE INSERT ON beneficiary_ledger_entries
WHEN NEW.entry_kind = 'reversal'
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM beneficiary_ledger_entries original
      WHERE original.id = NEW.reverses_entry_id
        AND original.entry_kind = 'earning'
        AND original.allocation_id = NEW.allocation_id
        AND original.mechanism = NEW.mechanism
    )
      THEN RAISE(ABORT, 'reversal must match original earning allocation and mechanism')
  END;
END;

-- Fail closed on adjustment entries until an audited adjustment policy exists.
-- The schema permits the enum for forward compatibility, but no current workflow validates
-- adjustment authority, linkage, sign, or cumulative limits. Do not accept financial rows by default.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_adjustment_requires_policy
BEFORE INSERT ON beneficiary_ledger_entries
WHEN NEW.entry_kind = 'adjustment'
BEGIN
  SELECT RAISE(ABORT, 'beneficiary ledger adjustments are disabled until an audited adjustment policy is implemented');
END;

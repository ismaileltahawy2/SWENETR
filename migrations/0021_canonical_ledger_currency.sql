-- Enforce the same canonical currency format in D1 as the reconciliation helper.
-- Existing immutable rows are not rewritten; new ledger entries must use three uppercase ASCII letters.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_currency_canonical
BEFORE INSERT ON beneficiary_ledger_entries
WHEN NEW.currency NOT GLOB '[A-Z][A-Z][A-Z]'
BEGIN
  SELECT RAISE(ABORT, 'ledger currency must be a 3-letter uppercase currency code');
END;

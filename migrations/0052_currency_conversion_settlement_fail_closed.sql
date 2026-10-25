-- Settlement conversions require a dedicated reviewed and authorized workflow.
-- The reporting/comparison writer intentionally excludes settlement; keep direct
-- database writes fail-closed until the separate settlement controls exist.
CREATE TRIGGER IF NOT EXISTS trg_currency_conversion_settlement_fail_closed
BEFORE INSERT ON currency_conversions
WHEN NEW.purpose = 'settlement'
BEGIN
  SELECT RAISE(ABORT, 'settlement currency conversions are blocked until reviewed settlement controls exist');
END;

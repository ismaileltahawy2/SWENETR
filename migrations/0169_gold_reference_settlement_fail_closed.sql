-- Keep the gold-reference valuation bridge reporting/comparison-only.
-- Its original table CHECK includes 'settlement' for schema compatibility, but
-- settlement has no approved writer, authorization, remainder handling, or
-- end-to-end conservation contract. Fail closed at the SQL boundary as well.
CREATE TRIGGER IF NOT EXISTS trg_gold_reference_conversion_settlement_fail_closed
BEFORE INSERT ON gold_reference_conversions
WHEN NEW.purpose = 'settlement'
BEGIN
  SELECT RAISE(ABORT, 'gold-reference settlement conversions are blocked until reviewed settlement controls exist');
END;

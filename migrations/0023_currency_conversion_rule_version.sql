-- Keep persisted conversion records on the single arithmetic rule implemented by
-- src/lib/commerce/currency-conversion.ts and validated by the application guard.
-- A future rule change must use an explicit migration and a reviewed versioned path.
CREATE TRIGGER IF NOT EXISTS trg_currency_conversion_supported_rule_version
BEFORE INSERT ON currency_conversions
WHEN NEW.conversion_rule_version <> 'fx-minor-units-v1'
BEGIN
  SELECT RAISE(ABORT, 'unsupported currency conversion rule version');
END;

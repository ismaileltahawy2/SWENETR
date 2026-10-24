-- Keep gold-reference conversions on the same explicitly versioned arithmetic
-- rule as direct FX conversions. Future rule changes require a reviewed migration.
CREATE TRIGGER IF NOT EXISTS trg_gold_reference_conversion_supported_rule_version
BEFORE INSERT ON gold_reference_conversions
WHEN NEW.conversion_rule_version <> 'fx-minor-units-v1'
BEGIN
  SELECT RAISE(ABORT, 'unsupported gold reference conversion rule version');
END;

-- Gold-reference conversion has its own explicit arithmetic rule version.
-- Keep the database guard aligned with GOLD_REFERENCE_CONVERSION_RULE_VERSION;
-- future rule changes require a reviewed migration.
CREATE TRIGGER IF NOT EXISTS trg_gold_reference_conversion_supported_rule_version
BEFORE INSERT ON gold_reference_conversions
WHEN NEW.conversion_rule_version <> 'fx-gold-reference-v1'
BEGIN
  SELECT RAISE(ABORT, 'unsupported gold reference conversion rule version');
END;

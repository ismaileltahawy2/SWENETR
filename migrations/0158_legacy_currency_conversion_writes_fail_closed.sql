-- FX is display-only under the current owner policy. The legacy
-- currency_conversions ledger is not a product-display quote store and must
-- accept no new reporting/comparison conversions. Existing rows remain
-- readable and immutable; this trigger affects inserts only.
CREATE TRIGGER IF NOT EXISTS trg_currency_conversions_display_only_fail_closed
BEFORE INSERT ON currency_conversions
WHEN NEW.purpose IN ('reporting', 'comparison')
BEGIN
  SELECT RAISE(ABORT, 'new reporting/comparison FX conversions are disabled; use the isolated product-display quote model');
END;

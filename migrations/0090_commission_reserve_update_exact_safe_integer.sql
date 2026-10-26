-- Reserve amounts may be adjusted only through guarded reconciliation workflows,
-- but those updates must obey the same exact minor-unit bounds as initial inserts.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_amount_exact_safe_integer_update
BEFORE UPDATE OF amount_minor ON commission_reserves
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor <= 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'commission reserve amount must be a positive safe integer minor-unit amount');
END;

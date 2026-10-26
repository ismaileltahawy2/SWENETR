-- Commission reserves are monetary ledger facts expressed in integer minor units.
-- INTEGER affinity alone accepts fractional REAL values and 64-bit integers that
-- JavaScript cannot represent exactly; reject both at the database boundary.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_amount_exact_safe_integer
BEFORE INSERT ON commission_reserves
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor <= 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'commission reserve amount must be a positive safe integer minor-unit amount');
END;

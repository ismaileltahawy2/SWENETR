-- Legacy minor-unit Association rewards must remain exact at the database boundary.
-- The TAHAWY-native Association ledger stores decimal text and has its own exact
-- arithmetic guards; this protects the separate integer-minor-unit ledger.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_reward_amount_exact_safe_integer
BEFORE INSERT ON association_pool_rewards
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor < 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'Association pool reward amount must be an exact safe integer minor-unit amount');
END;

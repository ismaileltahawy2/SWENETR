-- Referral rewards are monetary ledger facts in integer minor units. SQLite's
-- INTEGER affinity still accepts fractional REAL values and unsafe 64-bit integers.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_amount_exact_safe_integer
BEFORE INSERT ON referral_tree_rewards
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor < 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward amount must be an exact safe integer minor-unit amount');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_amount_exact_safe_integer
BEFORE INSERT ON transaction_referral_rewards
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor < 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward amount must be an exact safe integer minor-unit amount');
END;

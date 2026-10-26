-- Zero-value referral rewards are not monetary entitlements and can consume
-- the UNIQUE(allocation_id, beneficiary) slot, blocking a later valid reward.
-- Keep existing historical rows intact; enforce positive values on future writes.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_positive_amount_insert
BEFORE INSERT ON referral_tree_rewards
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'referral tree rewards must have a positive amount');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_positive_amount_update
BEFORE UPDATE OF amount_minor ON referral_tree_rewards
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'referral tree rewards must have a positive amount');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_positive_amount_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'transaction referral rewards must have a positive amount');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_positive_amount_update
BEFORE UPDATE OF amount_minor ON transaction_referral_rewards
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'transaction referral rewards must have a positive amount');
END;

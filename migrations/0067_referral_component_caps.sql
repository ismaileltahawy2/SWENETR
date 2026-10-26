-- Cap each new referral ledger independently at its immutable component share.
-- Existing v1 allocations have zero subcomponent values and cannot receive v2 rewards.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_component_cap
BEFORE INSERT ON referral_tree_rewards
WHEN COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id=NEW.allocation_id),0)
 + NEW.amount_minor > COALESCE((
   SELECT referral_tree_share_minor FROM commission_allocations
   WHERE id=NEW.allocation_id AND rule_version='commission-split-v2-50-20-20-10'
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral tree rewards exceed the fixed 20% tree component');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_component_cap
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=NEW.allocation_id),0)
 + NEW.amount_minor > COALESCE((
   SELECT transaction_referral_share_minor FROM commission_allocations
   WHERE id=NEW.allocation_id AND rule_version='commission-split-v2-50-20-20-10'
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral rewards exceed the fixed 20% transaction component');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_child_not_beneficiary
BEFORE INSERT ON referral_tree_rewards
WHEN NEW.child_user_id = NEW.beneficiary_user_id
BEGIN
  SELECT RAISE(ABORT, 'a referral account cannot receive a parent entitlement for itself');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_distinct_merchants
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.beneficiary_merchant_id = NEW.referred_to_merchant_id
BEGIN
  SELECT RAISE(ABORT, 'transaction referral requires two distinct merchants');
END;

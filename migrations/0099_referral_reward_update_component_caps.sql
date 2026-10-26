-- Updates must obey the same immutable allocation-component ceilings as inserts.
-- Otherwise a valid small reward could be increased later to consume another component's share.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_component_cap_update
BEFORE UPDATE OF amount_minor, allocation_id ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(amount_minor)
  FROM referral_tree_rewards
  WHERE allocation_id=NEW.allocation_id AND id<>OLD.id
),0) + NEW.amount_minor > COALESCE((
  SELECT referral_tree_share_minor
  FROM commission_allocations
  WHERE id=NEW.allocation_id
    AND rule_version='commission-split-v2-50-20-20-10'
),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral tree rewards exceed the fixed 20% tree component');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_component_cap_update
BEFORE UPDATE OF amount_minor, allocation_id ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(amount_minor)
  FROM transaction_referral_rewards
  WHERE allocation_id=NEW.allocation_id AND id<>OLD.id
),0) + NEW.amount_minor > COALESCE((
  SELECT transaction_referral_share_minor
  FROM commission_allocations
  WHERE id=NEW.allocation_id
    AND rule_version='commission-split-v2-50-20-20-10'
),-1)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral rewards exceed the fixed 20% transaction component');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_amount_exact_safe_integer_update
BEFORE UPDATE OF amount_minor ON referral_tree_rewards
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor <= 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward amount must be an exact safe integer minor-unit amount');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_amount_exact_safe_integer_update
BEFORE UPDATE OF amount_minor ON transaction_referral_rewards
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor <= 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward amount must be an exact safe integer minor-unit amount');
END;

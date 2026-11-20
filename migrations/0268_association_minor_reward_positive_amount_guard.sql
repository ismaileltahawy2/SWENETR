-- A zero minor-unit Association amount is not a payable/reward row.
-- The allocation plan skips these rows; enforce the same invariant for direct writes.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_reward_positive_amount_insert
BEFORE INSERT ON association_pool_rewards
WHEN NEW.amount_minor<=0
BEGIN
  SELECT RAISE(ABORT, 'Association minor-unit reward must be positive');
END;

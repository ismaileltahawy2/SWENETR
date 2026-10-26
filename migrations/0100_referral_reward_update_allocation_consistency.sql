-- Referral rewards must remain attached to their original allocation's order and currency
-- during updates as well as inserts; otherwise post-insert edits can bypass attribution checks.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_allocation_consistency_update
BEFORE UPDATE OF allocation_id, order_id, currency ON referral_tree_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations AS allocation
  WHERE allocation.id = NEW.allocation_id
    AND allocation.order_id = NEW.order_id
    AND allocation.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward must match its allocation order and currency');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_allocation_consistency_update
BEFORE UPDATE OF allocation_id, order_id, currency ON transaction_referral_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations AS allocation
  WHERE allocation.id = NEW.allocation_id
    AND allocation.order_id = NEW.order_id
    AND allocation.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward must match its allocation order and currency');
END;

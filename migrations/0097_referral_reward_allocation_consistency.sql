-- A referral reward must belong to the exact order and currency of its allocation.
-- Independent foreign keys and currency-only checks do not prevent cross-order attribution.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_allocation_consistency
BEFORE INSERT ON referral_tree_rewards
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

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_allocation_consistency
BEFORE INSERT ON transaction_referral_rewards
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

-- Association rewards must be attributed to the exact sale allocation and currency.
-- Independent foreign keys alone do not prevent cross-order or cross-currency ledger rows.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_allocation_consistency_insert
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward must match its allocation order and currency');
END;

-- Keep the same invariant if a future schema permits changes to immutable facts.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_allocation_consistency_update
BEFORE UPDATE OF allocation_id, order_id, currency ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward must match its allocation order and currency');
END;

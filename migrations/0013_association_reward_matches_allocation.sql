-- Association rewards must remain attached to the same sale and currency as their source allocation.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_matches_allocation
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'association reward order and currency must match its commission allocation');
END;

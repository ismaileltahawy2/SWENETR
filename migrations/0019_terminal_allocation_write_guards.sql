-- No new reserves or Association rewards may be attached to a terminal allocation.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_requires_open_allocation
BEFORE INSERT ON commission_reserves
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.status NOT IN ('cancelled','reversed','paid')
)
BEGIN
  SELECT RAISE(ABORT, 'cannot reserve funds against a terminal or missing commission allocation');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_requires_open_allocation
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.status NOT IN ('cancelled','reversed','paid')
)
BEGIN
  SELECT RAISE(ABORT, 'cannot create an Association reward against a terminal or missing commission allocation');
END;

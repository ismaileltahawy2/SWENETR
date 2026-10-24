-- Status restoration must obey the same pool cap as new entries.
-- Reversed entries release capacity, but restoring them cannot over-allocate the pool.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_restore_within_pool
BEFORE UPDATE OF status ON association_pool_rewards
WHEN NEW.status <> OLD.status
  AND NEW.status <> 'reversed'
  AND COALESCE((
    SELECT SUM(r.amount_minor)
    FROM association_pool_rewards r
    WHERE r.allocation_id = NEW.allocation_id
      AND r.id <> OLD.id
      AND r.status <> 'reversed'
  ), 0)
  + COALESCE((
    SELECT SUM(c.amount_minor)
    FROM commission_reserves c
    WHERE c.allocation_id = NEW.allocation_id
      AND c.bucket_key = 'association'
      AND c.status <> 'reversed'
  ), 0)
  + NEW.amount_minor
  > COALESCE((
    SELECT a.association_pool_minor
    FROM commission_allocations a
    WHERE a.id = NEW.allocation_id
  ), -1)
BEGIN
  SELECT RAISE(ABORT, 'association rewards and reserves cannot exceed the allocated pool');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reserve_restore_within_pool
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.bucket_key = 'association'
  AND NEW.status <> OLD.status
  AND NEW.status <> 'reversed'
  AND COALESCE((
    SELECT SUM(r.amount_minor)
    FROM association_pool_rewards r
    WHERE r.allocation_id = NEW.allocation_id
      AND r.status <> 'reversed'
  ), 0)
  + COALESCE((
    SELECT SUM(c.amount_minor)
    FROM commission_reserves c
    WHERE c.allocation_id = NEW.allocation_id
      AND c.bucket_key = 'association'
      AND c.id <> OLD.id
      AND c.status <> 'reversed'
  ), 0)
  + NEW.amount_minor
  > COALESCE((
    SELECT a.association_pool_minor
    FROM commission_allocations a
    WHERE a.id = NEW.allocation_id
  ), -1)
BEGIN
  SELECT RAISE(ABORT, 'association rewards and reserves cannot exceed the allocated pool');
END;

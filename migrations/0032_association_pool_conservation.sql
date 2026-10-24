-- Association rewards and association reserves share one finite pool. Guard the
-- combined ledger total at the database boundary, regardless of which write path
-- attempts to record the amount.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_pool_cap
BEFORE INSERT ON association_pool_rewards
WHEN COALESCE((
  SELECT SUM(r.amount_minor)
  FROM association_pool_rewards r
  WHERE r.allocation_id = NEW.allocation_id
), 0)
+ COALESCE((
  SELECT SUM(cr.amount_minor)
  FROM commission_reserves cr
  WHERE cr.allocation_id = NEW.allocation_id
    AND cr.bucket_key = 'association'
), 0)
+ NEW.amount_minor
> COALESCE((
  SELECT a.association_pool_minor
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
), -1)
BEGIN
  SELECT RAISE(ABORT, 'association reward exceeds remaining association pool');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reserve_pool_cap
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key = 'association'
  AND COALESCE((
    SELECT SUM(r.amount_minor)
    FROM association_pool_rewards r
    WHERE r.allocation_id = NEW.allocation_id
  ), 0)
  + COALESCE((
    SELECT SUM(cr.amount_minor)
    FROM commission_reserves cr
    WHERE cr.allocation_id = NEW.allocation_id
      AND cr.bucket_key = 'association'
  ), 0)
  + NEW.amount_minor
  > COALESCE((
    SELECT a.association_pool_minor
    FROM commission_allocations a
    WHERE a.id = NEW.allocation_id
  ), -1)
BEGIN
  SELECT RAISE(ABORT, 'association reserve exceeds remaining association pool');
END;

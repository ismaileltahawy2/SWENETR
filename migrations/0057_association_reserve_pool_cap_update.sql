-- Preserve Association pool conservation if a reserve amount is corrected by a future
-- reviewed workflow. Inserts are guarded separately; updates must include existing
-- rewards and every other Association reserve in the same finite allocation pool.
CREATE TRIGGER IF NOT EXISTS trg_association_reserve_pool_cap_update
BEFORE UPDATE OF allocation_id, bucket_key, amount_minor ON commission_reserves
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
      AND cr.id <> OLD.id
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

-- Association rewards, reserves, and Budget Surplus entries share one finite
-- allocation pool. Updates to an existing reward must preserve the same invariant
-- as inserts, including any amount already assigned to the immutable surplus ledger.
DROP TRIGGER IF EXISTS trg_association_reward_pool_cap_update;

CREATE TRIGGER trg_association_reward_pool_cap_update
BEFORE UPDATE OF allocation_id, amount_minor ON association_pool_rewards
WHEN COALESCE((
  SELECT SUM(r.amount_minor)
  FROM association_pool_rewards r
  WHERE r.allocation_id = NEW.allocation_id
    AND r.id <> OLD.id
), 0)
+ COALESCE((
  SELECT SUM(cr.amount_minor)
  FROM commission_reserves cr
  WHERE cr.allocation_id = NEW.allocation_id
    AND cr.bucket_key = 'association'
), 0)
+ COALESCE((
  SELECT SUM(bs.amount_minor)
  FROM budget_surplus_entries bs
  WHERE bs.allocation_id = NEW.allocation_id
    AND bs.bucket_key = 'association'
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

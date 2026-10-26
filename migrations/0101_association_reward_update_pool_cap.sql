-- Association rewards and reserves share a finite allocation pool. Updates to an existing
-- reward must exclude its old amount and include every reserve, just like inserts do.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_pool_cap_update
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
+ NEW.amount_minor
> COALESCE((
  SELECT a.association_pool_minor
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
), -1)
BEGIN
  SELECT RAISE(ABORT, 'association reward exceeds remaining association pool');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_amount_exact_safe_integer_update
BEFORE UPDATE OF amount_minor ON association_pool_rewards
WHEN typeof(NEW.amount_minor) <> 'integer'
  OR NEW.amount_minor <= 0
  OR NEW.amount_minor > 9007199254740991
BEGIN
  SELECT RAISE(ABORT, 'Association reward amount must be an exact safe integer minor-unit amount');
END;

-- Keep referral reserves within the referral share, and ensure reversed association entries
-- do not consume active pool capacity merely because they are retained for audit history.
DROP TRIGGER IF EXISTS trg_association_reward_within_pool;
DROP TRIGGER IF EXISTS trg_association_reserve_within_pool;

CREATE TRIGGER trg_association_reward_within_pool
BEFORE INSERT ON association_pool_rewards
WHEN NEW.status <> 'reversed'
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

CREATE TRIGGER trg_association_reserve_within_pool
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key = 'association'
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

CREATE TRIGGER IF NOT EXISTS trg_referral_reserve_within_share
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key = 'referral'
  AND NEW.status <> 'reversed'
  AND COALESCE((
    SELECT SUM(c.amount_minor)
    FROM commission_reserves c
    WHERE c.allocation_id = NEW.allocation_id
      AND c.bucket_key = 'referral'
      AND c.status <> 'reversed'
  ), 0) + NEW.amount_minor
  > COALESCE((
    SELECT a.referral_share_minor
    FROM commission_allocations a
    WHERE a.id = NEW.allocation_id
  ), -1)
BEGIN
  SELECT RAISE(ABORT, 'referral reserves cannot exceed the allocated referral share');
END;

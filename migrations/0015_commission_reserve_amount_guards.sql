-- Reserve entries may never exceed the allocation's share for their bucket.
-- Existing reservations that were explicitly reversed no longer consume the active reserved cap.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_amount_within_bucket_share
BEFORE INSERT ON commission_reserves
WHEN NEW.amount_minor > COALESCE((
  SELECT
    CASE NEW.bucket_key
      WHEN 'referral' THEN a.referral_share_minor
      WHEN 'association' THEN a.association_pool_minor
      WHEN 'rounding' THEN a.commission_minor
    END
    - COALESCE((
      SELECT SUM(r.amount_minor)
      FROM commission_reserves r
      WHERE r.allocation_id = NEW.allocation_id
        AND r.bucket_key = NEW.bucket_key
        AND r.status <> 'reversed'
    ), 0)
    - CASE NEW.bucket_key
        WHEN 'association' THEN COALESCE((
          SELECT SUM(reward.amount_minor)
          FROM association_pool_rewards reward
          WHERE reward.allocation_id = a.id
        ), 0)
        ELSE 0
      END
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
), -1)
BEGIN
  SELECT RAISE(ABORT, 'commission reserve exceeds remaining allocation bucket share');
END;

-- Total active reserves plus Association rewards cannot exceed the distributable referral and Association shares.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_total_within_commission
BEFORE INSERT ON commission_reserves
WHEN NEW.amount_minor
  + COALESCE((
      SELECT SUM(r.amount_minor)
      FROM commission_reserves r
      WHERE r.allocation_id = NEW.allocation_id
        AND r.status <> 'reversed'
    ), 0)
  + COALESCE((
      SELECT SUM(reward.amount_minor)
      FROM association_pool_rewards reward
      WHERE reward.allocation_id = NEW.allocation_id
    ), 0)
  > COALESCE((
      SELECT referral_share_minor + association_pool_minor
      FROM commission_allocations
      WHERE id = NEW.allocation_id
    ), -1)
BEGIN
  SELECT RAISE(ABORT, 'reserves and Association rewards exceed distributable commission shares');
END;

-- A reversed reserve is a terminal accounting state and cannot be reactivated.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_reversed_terminal
BEFORE UPDATE OF status ON commission_reserves
WHEN OLD.status = 'reversed'
  AND NEW.status <> 'reversed'
BEGIN
  SELECT RAISE(ABORT, 'reversed commission reserves are terminal');
END;

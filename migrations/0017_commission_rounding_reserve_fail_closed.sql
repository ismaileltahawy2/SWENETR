-- Rounding remainders are not a fourth commission allocation share.
-- Until a dedicated ledger field exists, fail closed rather than borrowing the project share.
DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_insert;
DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_update;

CREATE TRIGGER trg_commission_reserve_bucket_cap_insert
BEFORE INSERT ON commission_reserves
WHEN COALESCE((
  SELECT SUM(amount_minor)
  FROM commission_reserves
  WHERE allocation_id = NEW.allocation_id
    AND bucket_key = NEW.bucket_key
), 0) + NEW.amount_minor > (
  SELECT CASE NEW.bucket_key
    WHEN 'referral' THEN referral_share_minor
    WHEN 'association' THEN association_pool_minor
    WHEN 'rounding' THEN 0
  END
  FROM commission_allocations
  WHERE id = NEW.allocation_id
)
BEGIN
  SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share');
END;

CREATE TRIGGER trg_commission_reserve_bucket_cap_update
BEFORE UPDATE OF allocation_id, bucket_key, amount_minor ON commission_reserves
WHEN COALESCE((
  SELECT SUM(amount_minor)
  FROM commission_reserves
  WHERE allocation_id = NEW.allocation_id
    AND bucket_key = NEW.bucket_key
    AND id <> OLD.id
), 0) + NEW.amount_minor > (
  SELECT CASE NEW.bucket_key
    WHEN 'referral' THEN referral_share_minor
    WHEN 'association' THEN association_pool_minor
    WHEN 'rounding' THEN 0
  END
  FROM commission_allocations
  WHERE id = NEW.allocation_id
)
BEGIN
  SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share');
END;

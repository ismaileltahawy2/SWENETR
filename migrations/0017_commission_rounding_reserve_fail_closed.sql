-- Rounding remainders are not a fourth commission allocation share.
-- Keep this additive and fail closed instead of borrowing the project share.
CREATE TRIGGER IF NOT EXISTS trg_commission_rounding_reserve_requires_allocation
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key = 'rounding' AND NEW.amount_minor > 0
BEGIN
  SELECT RAISE(ABORT, 'rounding reserves require a dedicated allocated share');
END;

-- Financial facts are currently immutable, but guard future schema changes too.
CREATE TRIGGER IF NOT EXISTS trg_commission_rounding_reserve_update_requires_allocation
BEFORE UPDATE OF allocation_id, bucket_key, amount_minor ON commission_reserves
WHEN NEW.bucket_key = 'rounding' AND NEW.amount_minor > 0
BEGIN
  SELECT RAISE(ABORT, 'rounding reserves require a dedicated allocated share');
END;

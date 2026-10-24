-- A reserve's allocation and bucket define which financial pool owns it.
-- They must not be reassigned after insertion, otherwise pool caps can be bypassed.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_identity_immutable
BEFORE UPDATE OF allocation_id, bucket_key ON commission_reserves
WHEN NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.bucket_key IS NOT OLD.bucket_key
BEGIN
  SELECT RAISE(ABORT, 'commission reserve allocation and bucket are immutable');
END;

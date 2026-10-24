-- A reserve is a positive amount of money held from a specific allocation bucket.
-- Zero-value rows consume the (allocation, bucket, reason) uniqueness slot and could
-- prevent a later real reserve from being recorded.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_positive_amount_insert
BEFORE INSERT ON commission_reserves
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'commission reserves must hold a positive amount');
END;

-- Preserve the same rule if future schema changes permit amount corrections.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_positive_amount_update
BEFORE UPDATE OF amount_minor ON commission_reserves
WHEN NEW.amount_minor <= 0
BEGIN
  SELECT RAISE(ABORT, 'commission reserves must hold a positive amount');
END;

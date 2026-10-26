-- Keep merchant price, SWENETR commission, and any external-platform fee distinct.
-- Existing orders keep historical totals; no historical commission or platform fee is inferred.
ALTER TABLE orders ADD COLUMN swenetr_commission_unit_minor INTEGER NOT NULL DEFAULT 0 CHECK (swenetr_commission_unit_minor >= 0);
ALTER TABLE orders ADD COLUMN swenetr_commission_total_minor INTEGER NOT NULL DEFAULT 0 CHECK (swenetr_commission_total_minor >= 0);
ALTER TABLE orders ADD COLUMN swenetr_commission_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (swenetr_commission_rate_bps >= 0);
ALTER TABLE orders ADD COLUMN external_platform_fee_total_minor INTEGER NOT NULL DEFAULT 0 CHECK (external_platform_fee_total_minor >= 0);
ALTER TABLE orders ADD COLUMN external_platform_id TEXT;
ALTER TABLE orders ADD COLUMN external_platform_fee_policy_version TEXT;

-- Validate the payable total for new orders that explicitly record a commission or platform fee.
-- Legacy rows with all new fee fields at their defaults remain untouched.
CREATE TRIGGER IF NOT EXISTS trg_orders_separate_commission_total_insert
BEFORE INSERT ON orders
WHEN NEW.swenetr_commission_rate_bps > 0
  OR NEW.swenetr_commission_unit_minor > 0
  OR NEW.swenetr_commission_total_minor > 0
  OR NEW.external_platform_fee_total_minor > 0
BEGIN
  SELECT CASE
    WHEN NEW.swenetr_commission_rate_bps > 0 AND NEW.swenetr_commission_rate_bps != 100
    THEN RAISE(ABORT, 'current SWENETR commission rate must be 100 basis points')
    WHEN NEW.swenetr_commission_rate_bps > 0
      AND NEW.swenetr_commission_unit_minor != CAST((NEW.unit_price_minor * NEW.swenetr_commission_rate_bps + 5000) / 10000 AS INTEGER)
    THEN RAISE(ABORT, 'SWENETR commission must match the saved rate and merchant unit price')
    WHEN NEW.swenetr_commission_rate_bps > 0
      AND NEW.swenetr_commission_total_minor != CAST((NEW.unit_price_minor * NEW.quantity * NEW.swenetr_commission_rate_bps + 5000) / 10000 AS INTEGER)
    THEN RAISE(ABORT, 'total SWENETR commission must match the saved rate and merchant subtotal')
    WHEN NEW.swenetr_commission_rate_bps = 0 AND (NEW.swenetr_commission_unit_minor > 0 OR NEW.swenetr_commission_total_minor > 0)
    THEN RAISE(ABORT, 'a nonzero SWENETR commission requires a saved rate')
    WHEN NEW.external_platform_fee_total_minor > 0
      AND (NEW.external_platform_id IS NULL OR TRIM(NEW.external_platform_id) = ''
        OR NEW.external_platform_fee_policy_version IS NULL OR TRIM(NEW.external_platform_fee_policy_version) = '')
    THEN RAISE(ABORT, 'external platform fees require a platform ID and policy version')
    WHEN NEW.total_minor != (NEW.unit_price_minor * NEW.quantity)
      + NEW.swenetr_commission_total_minor
      + NEW.external_platform_fee_total_minor
    THEN RAISE(ABORT, 'order total must equal merchant price plus separate commission and applicable platform fee')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_separate_commission_total_update
BEFORE UPDATE OF unit_price_minor, total_minor, quantity, swenetr_commission_unit_minor,
  swenetr_commission_total_minor, swenetr_commission_rate_bps, external_platform_fee_total_minor, external_platform_id,
  external_platform_fee_policy_version ON orders
WHEN NEW.swenetr_commission_rate_bps > 0
  OR NEW.swenetr_commission_unit_minor > 0
  OR NEW.swenetr_commission_total_minor > 0
  OR NEW.external_platform_fee_total_minor > 0
BEGIN
  SELECT CASE
    WHEN NEW.swenetr_commission_rate_bps > 0 AND NEW.swenetr_commission_rate_bps != 100
    THEN RAISE(ABORT, 'current SWENETR commission rate must be 100 basis points')
    WHEN NEW.swenetr_commission_rate_bps > 0
      AND NEW.swenetr_commission_unit_minor != CAST((NEW.unit_price_minor * NEW.swenetr_commission_rate_bps + 5000) / 10000 AS INTEGER)
    THEN RAISE(ABORT, 'SWENETR commission must match the saved rate and merchant unit price')
    WHEN NEW.swenetr_commission_rate_bps > 0
      AND NEW.swenetr_commission_total_minor != CAST((NEW.unit_price_minor * NEW.quantity * NEW.swenetr_commission_rate_bps + 5000) / 10000 AS INTEGER)
    THEN RAISE(ABORT, 'total SWENETR commission must match the saved rate and merchant subtotal')
    WHEN NEW.swenetr_commission_rate_bps = 0 AND (NEW.swenetr_commission_unit_minor > 0 OR NEW.swenetr_commission_total_minor > 0)
    THEN RAISE(ABORT, 'a nonzero SWENETR commission requires a saved rate')
    WHEN NEW.external_platform_fee_total_minor > 0
      AND (NEW.external_platform_id IS NULL OR TRIM(NEW.external_platform_id) = ''
        OR NEW.external_platform_fee_policy_version IS NULL OR TRIM(NEW.external_platform_fee_policy_version) = '')
    THEN RAISE(ABORT, 'external platform fees require a platform ID and policy version')
    WHEN NEW.total_minor != (NEW.unit_price_minor * NEW.quantity)
      + NEW.swenetr_commission_total_minor
      + NEW.external_platform_fee_total_minor
    THEN RAISE(ABORT, 'order total must equal merchant price plus separate commission and applicable platform fee')
  END;
END;

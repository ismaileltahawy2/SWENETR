
-- The explicit base-price snapshot must match the immutable unit-price fact for new commission-bearing orders.
CREATE TRIGGER IF NOT EXISTS trg_order_base_price_snapshot_matches_unit_price_on_insert
BEFORE INSERT ON orders
WHEN COALESCE(NEW.swenetr_commission_rate_bps, 0) > 0
  AND NEW.base_unit_price_minor <> NEW.unit_price_minor
BEGIN
  SELECT RAISE(ABORT, 'base price snapshot must match merchant unit price');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_base_price_snapshot_matches_unit_price_on_update
BEFORE UPDATE OF base_unit_price_minor, unit_price_minor, swenetr_commission_rate_bps ON orders
WHEN COALESCE(NEW.swenetr_commission_rate_bps, 0) > 0
  AND NEW.base_unit_price_minor <> NEW.unit_price_minor
BEGIN
  SELECT RAISE(ABORT, 'base price snapshot must match merchant unit price');
END;

-- Enforce the saved order commission snapshot without deriving another 1% from customer total.
-- Legacy orders with no commission-rate snapshot remain unchanged and are not auto-repriced.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_matches_order_commission_snapshot
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND COALESCE(swenetr_commission_rate_bps, 0) > 0
)
AND NOT EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND status = 'accepted'
    AND total_minor = NEW.gross_minor
    AND currency = NEW.currency
    AND unit_price_minor * quantity = NEW.commission_basis_minor
    AND base_unit_price_minor * quantity = NEW.commission_basis_minor
    AND swenetr_commission_total_minor = NEW.commission_minor
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation must match the saved order commission snapshot');
END;

-- Once an allocation exists, the order's saved commission and platform-policy snapshot is immutable.
CREATE TRIGGER IF NOT EXISTS trg_allocated_order_commission_snapshot_immutable
BEFORE UPDATE OF base_unit_price_minor, project_uplift_unit_minor, project_uplift_rate_bps,
  swenetr_commission_unit_minor, swenetr_commission_total_minor, swenetr_commission_rate_bps,
  external_platform_fee_total_minor, external_platform_id, external_platform_fee_policy_version
ON orders
WHEN EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
AND (
  NEW.base_unit_price_minor IS NOT OLD.base_unit_price_minor
  OR NEW.project_uplift_unit_minor IS NOT OLD.project_uplift_unit_minor
  OR NEW.project_uplift_rate_bps IS NOT OLD.project_uplift_rate_bps
  OR NEW.swenetr_commission_unit_minor IS NOT OLD.swenetr_commission_unit_minor
  OR NEW.swenetr_commission_total_minor IS NOT OLD.swenetr_commission_total_minor
  OR NEW.swenetr_commission_rate_bps IS NOT OLD.swenetr_commission_rate_bps
  OR NEW.external_platform_fee_total_minor IS NOT OLD.external_platform_fee_total_minor
  OR NEW.external_platform_id IS NOT OLD.external_platform_id
  OR NEW.external_platform_fee_policy_version IS NOT OLD.external_platform_fee_policy_version
)
BEGIN
  SELECT RAISE(ABORT, 'allocated order commission snapshot is immutable');
END;

-- Align the foundational order arithmetic guard with the order-level commission snapshot.
-- A rounded 1% order commission can differ from rounded per-unit commission × quantity.
-- Keep historical/legacy orders on their prior per-unit arithmetic when no rate snapshot exists.
DROP TRIGGER IF EXISTS trg_order_total_matches_quantity_and_unit_price_on_insert;
DROP TRIGGER IF EXISTS trg_order_total_matches_quantity_and_unit_price_on_update;

CREATE TRIGGER trg_order_total_matches_quantity_and_unit_price_on_insert
BEFORE INSERT ON orders
WHEN NEW.quantity < 1
  OR NEW.unit_price_minor < 1
  OR NEW.total_minor <> (NEW.unit_price_minor * NEW.quantity)
    + CASE
        WHEN COALESCE(NEW.swenetr_commission_rate_bps, 0) > 0
          THEN COALESCE(NEW.swenetr_commission_total_minor, 0)
        ELSE COALESCE(NEW.swenetr_commission_unit_minor, 0) * NEW.quantity
      END
    + COALESCE(NEW.external_platform_fee_total_minor, 0)
BEGIN
  SELECT RAISE(ABORT, 'order total must match product subtotal plus saved order commission and applicable platform fee');
END;

CREATE TRIGGER trg_order_total_matches_quantity_and_unit_price_on_update
BEFORE UPDATE OF quantity, unit_price_minor, total_minor, swenetr_commission_unit_minor,
  swenetr_commission_total_minor, swenetr_commission_rate_bps, external_platform_fee_total_minor
ON orders
WHEN NEW.quantity < 1
  OR NEW.unit_price_minor < 1
  OR NEW.total_minor <> (NEW.unit_price_minor * NEW.quantity)
    + CASE
        WHEN COALESCE(NEW.swenetr_commission_rate_bps, 0) > 0
          THEN COALESCE(NEW.swenetr_commission_total_minor, 0)
        ELSE COALESCE(NEW.swenetr_commission_unit_minor, 0) * NEW.quantity
      END
    + COALESCE(NEW.external_platform_fee_total_minor, 0)
BEGIN
  SELECT RAISE(ABORT, 'order total must match product subtotal plus saved order commission and applicable platform fee');
END;

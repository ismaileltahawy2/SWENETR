-- Enforce route eligibility against trusted persisted product identity and order state.
-- Caller-provided sales counts and manufacturing-year fields are snapshots, not proof.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_year_and_fulfilled_sales_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN canonical_product_identities identity
    ON identity.id = origin.canonical_product_id
  WHERE origin.id = NEW.original_product_id
    AND origin.canonical_product_id = NEW.canonical_product_id
    AND identity.verification_status = 'verified'
    AND json_valid(identity.canonical_key)
    AND lower(trim(NEW.manufacturing_year)) = json_extract(identity.canonical_key, '$[2]')
    AND (
      SELECT COUNT(*)
      FROM orders fulfilled_order
      WHERE fulfilled_order.product_id = origin.id
        AND fulfilled_order.status = 'fulfilled'
    ) >= 3
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires matching verified manufacturing year and three persisted fulfilled sales');
END;

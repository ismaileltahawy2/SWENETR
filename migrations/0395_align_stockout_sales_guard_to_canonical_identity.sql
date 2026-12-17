-- Align the route's manufacturing-year/sales guard with the canonical-product
-- eligibility contract. Sales may belong to another listing owned by the same
-- merchant; they must still be fulfilled sales of this exact verified identity.
DROP TRIGGER IF EXISTS trg_stockout_route_year_and_fulfilled_sales_guard;

CREATE TRIGGER trg_stockout_route_year_and_fulfilled_sales_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN canonical_product_identities identity
    ON identity.id=origin.canonical_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.owner_id=NEW.original_merchant_id
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND identity.verification_status='verified'
    AND json_valid(identity.canonical_key)
    AND lower(trim(NEW.manufacturing_year))=json_extract(identity.canonical_key,'$[2]')
    AND (
      SELECT COUNT(*) FROM orders fulfilled_order
      WHERE fulfilled_order.merchant_id=origin.owner_id
        AND fulfilled_order.canonical_product_id=origin.canonical_product_id
        AND fulfilled_order.status='fulfilled'
    )>=3
    AND NEW.confirmed_fulfilled_sales<=(
      SELECT COUNT(*) FROM orders fulfilled_order
      WHERE fulfilled_order.merchant_id=origin.owner_id
        AND fulfilled_order.canonical_product_id=origin.canonical_product_id
        AND fulfilled_order.status='fulfilled'
    )
)
BEGIN
  SELECT RAISE(ABORT,'stockout route requires matching verified manufacturing year and three persisted fulfilled canonical-product sales');
END;

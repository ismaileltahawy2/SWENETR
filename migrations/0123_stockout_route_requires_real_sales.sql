-- Do not trust the caller-supplied confirmed_fulfilled_sales snapshot.
-- A stock-out route requires at least three real fulfilled orders by the origin
-- merchant for the same canonical product identity.
DROP TRIGGER IF EXISTS trg_stockout_route_insert_verified_state;
CREATE TRIGGER trg_stockout_route_insert_verified_state
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN products receiver
    ON receiver.id = NEW.receiving_product_id
  WHERE origin.id = NEW.original_product_id
    AND origin.owner_id = NEW.original_merchant_id
    AND origin.stock = 0
    AND origin.status = 'active'
    AND origin.deleted_at IS NULL
    AND origin.canonical_product_id = NEW.canonical_product_id
    AND receiver.owner_id = NEW.receiving_merchant_id
    AND receiver.stock > 0
    AND receiver.status = 'active'
    AND receiver.deleted_at IS NULL
    AND receiver.canonical_product_id = NEW.canonical_product_id
    AND (
      SELECT COUNT(*)
      FROM orders completed
      WHERE completed.merchant_id = NEW.original_merchant_id
        AND completed.status = 'fulfilled'
        AND completed.canonical_product_id = NEW.canonical_product_id
    ) >= 3
    AND NEW.confirmed_fulfilled_sales <= (
      SELECT COUNT(*)
      FROM orders completed
      WHERE completed.merchant_id = NEW.original_merchant_id
        AND completed.status = 'fulfilled'
        AND completed.canonical_product_id = NEW.canonical_product_id
    )
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires three real fulfilled sales of the exact canonical product');
END;

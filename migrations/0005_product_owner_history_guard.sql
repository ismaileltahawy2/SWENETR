-- Preserve seller attribution after an order references a product.
-- Ownership transfer requires a separate audited workflow; do not rewrite history.
CREATE TRIGGER IF NOT EXISTS trg_product_owner_immutable_after_orders
BEFORE UPDATE OF owner_id ON products
WHEN NEW.owner_id IS NOT OLD.owner_id
  AND EXISTS (SELECT 1 FROM orders WHERE product_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'product owner cannot change after order history exists');
END;

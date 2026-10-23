-- Preserve historical seller attribution: once any order references a product,
-- changing its owner would make the stored order merchant disagree with the product.
-- Use an explicit future transfer workflow if ownership transfer is ever required.
CREATE TRIGGER IF NOT EXISTS trg_product_owner_immutable_after_orders
BEFORE UPDATE OF owner_id ON products
WHEN NEW.owner_id IS NOT OLD.owner_id
  AND EXISTS (SELECT 1 FROM orders WHERE product_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'product owner cannot change after order history exists');
END;

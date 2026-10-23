CREATE TRIGGER IF NOT EXISTS trg_order_merchant_matches_product_on_insert
BEFORE INSERT ON orders
WHEN NOT EXISTS (SELECT 1 FROM products WHERE products.id = NEW.product_id AND products.owner_id IS NEW.merchant_id)
BEGIN
  SELECT RAISE(ABORT, 'order merchant must match product owner');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_merchant_matches_product_on_update
BEFORE UPDATE OF product_id, merchant_id ON orders
WHEN NOT EXISTS (SELECT 1 FROM products WHERE products.id = NEW.product_id AND products.owner_id IS NEW.merchant_id)
BEGIN
  SELECT RAISE(ABORT, 'order merchant must match product owner');
END;

-- Preserve order and product identities against SQLite REPLACE. Order workflow
-- fields may still transition through UPDATE; commercial snapshots and historical
-- references must not be erased by conflict replacement.
CREATE TRIGGER trg_orders_reject_replacement
BEFORE INSERT ON orders
WHEN EXISTS (
  SELECT 1 FROM orders existing
  WHERE existing.id=NEW.id
     OR (
       NEW.idempotency_key IS NOT NULL
       AND existing.idempotency_key=NEW.idempotency_key
     )
)
BEGIN
  SELECT RAISE(ABORT,'order records are immutable snapshots and cannot be replaced');
END;

CREATE TRIGGER trg_products_with_order_history_reject_replacement
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  WHERE existing.id=NEW.id
    AND EXISTS (
      SELECT 1 FROM orders historical
      WHERE historical.product_id=existing.id
    )
)
BEGIN
  SELECT RAISE(ABORT,'product identity with order history cannot be replaced');
END;

CREATE TRIGGER trg_orders_reject_delete
BEFORE DELETE ON orders
BEGIN
  SELECT RAISE(ABORT,'orders are permanent commercial records; cancel instead of deleting');
END;

CREATE TRIGGER trg_products_with_order_history_reject_delete
BEFORE DELETE ON products
WHEN EXISTS (
  SELECT 1 FROM orders historical
  WHERE historical.product_id=OLD.id
)
BEGIN
  SELECT RAISE(ABORT,'product with order history cannot be deleted; use soft deletion');
END;

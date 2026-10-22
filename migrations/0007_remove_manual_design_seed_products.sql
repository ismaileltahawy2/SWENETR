-- Remove only the three manually created design-test products.
-- Keep any row referenced by an order so historical commerce data is never orphaned.
-- Products created by the system for design explanation use different IDs and are untouched.
DELETE FROM products
WHERE id IN (
  'seed-product-phone',
  'seed-product-home',
  'seed-product-office'
)
AND NOT EXISTS (
  SELECT 1 FROM orders WHERE orders.product_id = products.id
);

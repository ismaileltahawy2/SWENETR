-- Remove only the three explicitly identified manual design-test products.
-- Never delete orders or order_events in a cleanup migration: even an order without
-- a commission allocation may be a real customer order and part of the audit trail.
-- A product is removed only when no order or association reward references it.
DELETE FROM products
WHERE id IN (
  'seed-product-phone',
  'seed-product-home',
  'seed-product-office'
)
AND NOT EXISTS (
  SELECT 1 FROM orders WHERE orders.product_id = products.id
)
AND NOT EXISTS (
  SELECT 1 FROM commission_allocations
  WHERE commission_allocations.order_id IN (
    SELECT orders.id FROM orders WHERE orders.product_id = products.id
  )
)
AND NOT EXISTS (
  SELECT 1 FROM association_pool_rewards WHERE association_pool_rewards.matched_product_id = products.id
);

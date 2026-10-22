-- Clean only the three explicitly identified manual design-test products.
-- Their orders are disposable test artifacts only when no financial ledger was created.
-- Keep ledger-linked orders and all immutable commission/reward/reserve records intact.
-- order_events for deleted orders are removed by the orders FK's ON DELETE CASCADE.
DELETE FROM orders
WHERE product_id IN (
  'seed-product-phone',
  'seed-product-home',
  'seed-product-office'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_allocations WHERE commission_allocations.order_id = orders.id
)
AND NOT EXISTS (
  SELECT 1 FROM association_pool_rewards WHERE association_pool_rewards.order_id = orders.id
);

-- Delete the products only after disposable orders have been removed and only when
-- no remaining order or association reward references them.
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
  SELECT 1 FROM association_pool_rewards WHERE association_pool_rewards.matched_product_id = products.id
);

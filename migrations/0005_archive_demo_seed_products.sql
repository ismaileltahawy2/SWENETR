-- Archive only the three fixed-id demo products seeded by 0002.
-- Keep rows and all order references intact; storefront queries already exclude
-- paused/deleted products, so this removes mock inventory without data loss.
UPDATE products
SET status = 'paused',
    deleted_at = COALESCE(deleted_at, datetime('now'))
WHERE id IN ('seed-product-phone', 'seed-product-home', 'seed-product-office')
  AND owner_id IS NULL
  AND status = 'active'
  AND deleted_at IS NULL;

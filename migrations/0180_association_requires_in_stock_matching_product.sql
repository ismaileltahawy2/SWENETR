-- Association rewards are available only to merchants who can currently offer
-- the exact verified product. Historical fulfilled sales alone do not make an
-- out-of-stock listing eligible for a new Association share.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_reward_requires_in_stock_product
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM products p
  WHERE p.id = NEW.matched_product_id
    AND p.owner_id = NEW.merchant_id
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND p.stock > 0
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires an active in-stock matching product');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_reward_requires_in_stock_product
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1
  FROM products p
  WHERE p.id = NEW.matched_product_id
    AND p.owner_id = NEW.merchant_id
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND p.stock > 0
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward requires an active in-stock matching product');
END;

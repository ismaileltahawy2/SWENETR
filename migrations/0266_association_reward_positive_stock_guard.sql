-- Association rewards require a merchant listing with available inventory at
-- the exact write instant. A stockout is not a valid reward-earning state.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_reward_positive_stock_insert
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1 FROM products p
  WHERE p.id=NEW.matched_product_id
    AND p.owner_id=NEW.merchant_id
    AND p.stock>0
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires positive available stock');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_positive_stock_insert
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1 FROM products p
  WHERE p.id=NEW.matched_product_id
    AND p.owner_id=NEW.merchant_id
    AND p.stock>0
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward requires positive available stock');
END;

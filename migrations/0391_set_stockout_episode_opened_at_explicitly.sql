-- Make stockout episode timestamps explicit in the depletion trigger.
-- This avoids relying on a table default when the trigger opens a later episode
-- after prior schema evolution, while preserving the same verified-depletion gate.
DROP TRIGGER IF EXISTS trg_products_open_stockout_episode_after_depletion;

CREATE TRIGGER trg_products_open_stockout_episode_after_depletion
AFTER UPDATE OF stock ON products
WHEN OLD.stock>0 AND NEW.stock=0 AND NEW.owner_id IS NOT NULL
  AND NEW.canonical_product_id IS NOT NULL AND NEW.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.owner_id=NEW.owner_id
    AND p.canonical_product_id=NEW.canonical_product_id AND p.deleted_at IS NULL AND p.stock>0)
  AND NOT EXISTS (SELECT 1 FROM merchant_product_stockout_episodes e
    WHERE e.merchant_id=NEW.owner_id AND e.canonical_product_id=NEW.canonical_product_id AND e.status='open')
  AND EXISTS (SELECT 1 FROM canonical_product_identities c
    WHERE c.id=NEW.canonical_product_id AND c.verification_status='verified')
BEGIN
  INSERT INTO merchant_product_stockout_episodes
    (id,merchant_id,canonical_product_id,episode_number,status,opening_reason,opened_at)
  SELECT lower(hex(randomblob(16))),NEW.owner_id,NEW.canonical_product_id,
    COALESCE(MAX(e.episode_number),0)+1,'open','stock_depletion',datetime('now')
  FROM merchant_product_stockout_episodes e
  WHERE e.merchant_id=NEW.owner_id AND e.canonical_product_id=NEW.canonical_product_id;
END;

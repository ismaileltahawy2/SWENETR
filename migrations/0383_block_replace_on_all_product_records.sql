-- Product identity is stable across all lifecycle states. All legitimate product
-- changes use UPDATE; REPLACE would delete the old row and bypass its update guards.
DROP TRIGGER IF EXISTS trg_products_with_order_history_reject_replacement;
DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_replace;

CREATE TRIGGER trg_products_reject_replacement
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  WHERE existing.id=NEW.id
)
BEGIN
  SELECT RAISE(ABORT,'product records cannot be replaced; use the authorized update workflow');
END;

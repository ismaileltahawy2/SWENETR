-- Product identity is stable across all lifecycle states. All legitimate product
-- changes use UPDATE; REPLACE would delete the old row and bypass its update guards.
DROP TRIGGER IF EXISTS trg_products_with_order_history_reject_replacement;

-- Keep lifecycle-specific REPLACE guards installed. The general guard's predicate
-- is disjoint from open-episode and terminal-listing states, so specialized guards
-- enforce those states regardless of trigger execution order.
CREATE TRIGGER trg_products_reject_replacement
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  WHERE existing.id=NEW.id
    AND NOT EXISTS (
      SELECT 1
      FROM merchant_product_stockout_episodes episode
      WHERE episode.merchant_id=existing.owner_id
        AND episode.canonical_product_id=existing.canonical_product_id
        AND episode.status='open'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM stockout_referral_routes terminal
      WHERE terminal.original_product_id=existing.id
        AND terminal.original_merchant_id=existing.owner_id
        AND terminal.canonical_product_id=existing.canonical_product_id
        AND terminal.attempt_no=3
        AND terminal.route_status='listing_hidden'
        AND existing.status='paused'
        AND existing.deleted_at IS NOT NULL
    )
)
BEGIN
  SELECT RAISE(ABORT,'product records cannot be replaced; use the authorized update workflow');
END;

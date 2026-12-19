-- Reassert stockout route invariants after migration 0394's in-place trigger refresh.
-- No route-ledger table rebuild occurs. This forward-only migration repairs route
-- eligibility and paused terminal-hide lifecycle without rewriting historical evidence.

DROP TRIGGER IF EXISTS trg_stockout_route_receiver_merchant_guard;
CREATE TRIGGER trg_stockout_route_receiver_merchant_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products receiving
  JOIN users receiver ON receiver.id=receiving.owner_id
  WHERE receiving.id=NEW.receiving_product_id
    AND receiving.owner_id=NEW.receiving_merchant_id
    AND receiver.role='merchant'
)
BEGIN
  SELECT RAISE(ABORT,'stockout route receiver must be owned by a merchant account');
END;

DROP TRIGGER IF EXISTS trg_stockout_route_year_and_fulfilled_sales_guard;
CREATE TRIGGER trg_stockout_route_year_and_fulfilled_sales_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN canonical_product_identities identity
    ON identity.id=origin.canonical_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.owner_id=NEW.original_merchant_id
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND identity.verification_status='verified'
    AND json_valid(identity.canonical_key)
    AND lower(trim(NEW.manufacturing_year))=json_extract(identity.canonical_key,'$[2]')
    AND (
      SELECT COUNT(*)
      FROM orders fulfilled_order
      WHERE fulfilled_order.merchant_id=NEW.original_merchant_id
        AND fulfilled_order.canonical_product_id=NEW.canonical_product_id
        AND fulfilled_order.status='fulfilled'
    )>=3
)
BEGIN
  SELECT RAISE(ABORT,'stockout route requires three real fulfilled sales of the exact canonical product and matching verified manufacturing year');
END;

DROP TRIGGER IF EXISTS trg_stockout_origin_listing_lock_while_episode_open;
CREATE TRIGGER trg_stockout_origin_listing_lock_while_episode_open
BEFORE UPDATE OF title,description,category,price_minor,currency,
  currency_minor_unit_precision,currency_definition_version_id,status,deleted_at,canonical_product_id
ON products
WHEN EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN merchant_product_stockout_episodes e
    ON e.merchant_id=r.original_merchant_id
   AND e.canonical_product_id=r.canonical_product_id
   AND e.status='open'
   AND (e.id=r.stockout_episode_id OR r.stockout_episode_id IS NULL)
  WHERE r.original_product_id=OLD.id
    AND r.original_merchant_id=OLD.owner_id
    AND r.canonical_product_id=OLD.canonical_product_id
    AND r.route_status IN ('created','restock_notified','listing_hidden')
)
AND (
  NEW.title IS NOT OLD.title
  OR NEW.description IS NOT OLD.description
  OR NEW.category IS NOT OLD.category
  OR NEW.price_minor IS NOT OLD.price_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.currency_minor_unit_precision IS NOT OLD.currency_minor_unit_precision
  OR NEW.currency_definition_version_id IS NOT OLD.currency_definition_version_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR (
    (NEW.status IS NOT OLD.status OR NEW.deleted_at IS NOT OLD.deleted_at)
    AND NOT (
      OLD.status='active'
      AND OLD.deleted_at IS NULL
      AND NEW.status='paused'
      AND NEW.deleted_at IS OLD.deleted_at
      AND NEW.title IS OLD.title
      AND NEW.description IS OLD.description
      AND NEW.category IS OLD.category
      AND NEW.price_minor IS OLD.price_minor
      AND NEW.currency IS OLD.currency
      AND NEW.currency_minor_unit_precision IS OLD.currency_minor_unit_precision
      AND NEW.currency_definition_version_id IS OLD.currency_definition_version_id
      AND NEW.canonical_product_id IS OLD.canonical_product_id
      AND EXISTS (
        SELECT 1
        FROM stockout_referral_routes active_route
        JOIN merchant_product_stockout_episodes active_episode
          ON active_episode.id=active_route.stockout_episode_id
         AND active_episode.merchant_id=active_route.original_merchant_id
         AND active_episode.canonical_product_id=active_route.canonical_product_id
         AND active_episode.status='open'
        JOIN stockout_referral_routes terminal
          ON terminal.stockout_episode_id=active_episode.id
        WHERE active_route.original_product_id=OLD.id
          AND active_route.original_merchant_id=OLD.owner_id
          AND active_route.canonical_product_id=OLD.canonical_product_id
          AND active_route.route_status IN ('created','restock_notified','listing_hidden')
          AND terminal.original_product_id=OLD.id
          AND terminal.original_merchant_id=OLD.owner_id
          AND terminal.canonical_product_id=OLD.canonical_product_id
          AND terminal.attempt_no=3
          AND terminal.route_status='listing_hidden'
      )
      -- An unbound legacy route is deliberately fail-closed by the outer
      -- lock. A terminal route in this episode must not waive that legacy lock.
      AND NOT EXISTS (
        SELECT 1
        FROM stockout_referral_routes legacy_route
        WHERE legacy_route.original_product_id=OLD.id
          AND legacy_route.original_merchant_id=OLD.owner_id
          AND legacy_route.canonical_product_id=OLD.canonical_product_id
          AND legacy_route.stockout_episode_id IS NULL
          AND legacy_route.route_status IN ('created','restock_notified','listing_hidden')
      )
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'original merchant listing remains immutable until its stockout referral episode is closed or unresolved');
END;

DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_reopen;
CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_reopen
BEFORE UPDATE OF owner_id,title,description,category,price_minor,currency,
  currency_minor_unit_precision,currency_definition_version_id,stock,status,
  deleted_at,canonical_product_id
ON products
WHEN OLD.status='paused'
  AND EXISTS (
    SELECT 1 FROM stockout_referral_routes terminal
    WHERE terminal.original_product_id=OLD.id
      AND terminal.original_merchant_id=OLD.owner_id
      AND terminal.canonical_product_id=OLD.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
  AND (
    NEW.owner_id IS NOT OLD.owner_id
    OR NEW.title IS NOT OLD.title
    OR NEW.description IS NOT OLD.description
    OR NEW.category IS NOT OLD.category
    OR NEW.price_minor IS NOT OLD.price_minor
    OR NEW.currency IS NOT OLD.currency
    OR NEW.currency_minor_unit_precision IS NOT OLD.currency_minor_unit_precision
    OR NEW.currency_definition_version_id IS NOT OLD.currency_definition_version_id
    OR NEW.stock IS NOT OLD.stock
    OR NEW.status IS NOT OLD.status
    OR NEW.deleted_at IS NOT OLD.deleted_at
    OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired; create a new listing instead');
END;

DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_delete;
CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_delete
BEFORE DELETE ON products
WHEN OLD.status='paused'
  AND EXISTS (
    SELECT 1 FROM stockout_referral_routes terminal
    WHERE terminal.original_product_id=OLD.id
      AND terminal.original_merchant_id=OLD.owner_id
      AND terminal.canonical_product_id=OLD.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired and cannot be deleted');
END;

DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_replace;
CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_replace
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  JOIN stockout_referral_routes terminal
    ON terminal.original_product_id=existing.id
   AND terminal.original_merchant_id=existing.owner_id
   AND terminal.canonical_product_id=existing.canonical_product_id
  WHERE existing.id=NEW.id
    AND existing.status='paused'
    AND terminal.attempt_no=3
    AND terminal.route_status='listing_hidden'
)
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired and cannot be replaced');
END;

-- Make the generic duplicate-id guard disjoint from the precise open and
-- terminal lifecycle guards, irrespective of SQLite trigger firing order.
DROP TRIGGER IF EXISTS trg_products_reject_replacement;
CREATE TRIGGER trg_products_reject_replacement
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  WHERE existing.id=NEW.id
    AND NOT EXISTS (
      SELECT 1 FROM merchant_product_stockout_episodes episode
      WHERE episode.merchant_id=existing.owner_id
        AND episode.canonical_product_id=existing.canonical_product_id
        AND episode.status='open'
    )
    AND NOT EXISTS (
      SELECT 1 FROM stockout_referral_routes terminal
      WHERE terminal.original_product_id=existing.id
        AND terminal.original_merchant_id=existing.owner_id
        AND terminal.canonical_product_id=existing.canonical_product_id
        AND terminal.attempt_no=3
        AND terminal.route_status='listing_hidden'
        AND existing.status='paused'
    )
)
BEGIN
  SELECT RAISE(ABORT,'product records cannot be replaced; use the authorized update workflow');
END;

-- Product history still blocks hard deletion except for terminal listings,
-- whose stronger lifecycle guard above must own the rejection.
DROP TRIGGER IF EXISTS trg_products_with_order_history_reject_delete;
CREATE TRIGGER trg_products_with_order_history_reject_delete
BEFORE DELETE ON products
WHEN EXISTS (
  SELECT 1 FROM orders historical
  WHERE historical.product_id=OLD.id
)
AND NOT EXISTS (
  SELECT 1 FROM stockout_referral_routes terminal
  WHERE terminal.original_product_id=OLD.id
    AND terminal.original_merchant_id=OLD.owner_id
    AND terminal.canonical_product_id=OLD.canonical_product_id
    AND terminal.attempt_no=3
    AND terminal.route_status='listing_hidden'
    AND OLD.status='paused'
)
BEGIN
  SELECT RAISE(ABORT,'product with order history cannot be deleted; use soft deletion');
END;


-- The third notified route retires the origin listing only after the BEFORE
-- guard has proven that the episode is open, stock is zero, no merchant-owned
-- canonical inventory remains, and no pending/accepted origin order remains.
DROP TRIGGER IF EXISTS trg_stockout_route_hide_origin_listing_after_terminal_attempt;
CREATE TRIGGER trg_stockout_route_hide_origin_listing_after_terminal_attempt
AFTER UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND OLD.route_status<>'listing_hidden'
BEGIN
  UPDATE products
  SET status='paused'
  WHERE id=NEW.original_product_id
    AND owner_id=NEW.original_merchant_id
    AND canonical_product_id=NEW.canonical_product_id
    AND status='active'
    AND deleted_at IS NULL
    AND stock=0;
END;

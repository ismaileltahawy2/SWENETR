-- Once the third route hides an origin listing, only a distinct new listing
-- with a new_listing_stock event may close the episode. The hidden origin is
-- permanently retired; an ordinary merchant_restock must never reopen it.
DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard;
CREATE TRIGGER trg_stockout_episode_update_guard
BEFORE UPDATE ON merchant_product_stockout_episodes
WHEN NEW.id IS NOT OLD.id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.episode_number IS NOT OLD.episode_number
  OR NEW.opening_reason IS NOT OLD.opening_reason
  OR NEW.opened_at IS NOT OLD.opened_at
  OR NEW.opened_after_restock_event_rowid IS NOT OLD.opened_after_restock_event_rowid
  OR NOT (
    (
      OLD.status='open' AND NEW.status='open'
      AND NEW.closed_at IS OLD.closed_at
      AND NEW.closed_by_restock_event_id IS OLD.closed_by_restock_event_id
      AND (
        NEW.opened_after_restock_event_sequence IS OLD.opened_after_restock_event_sequence
        OR (
          OLD.opened_after_restock_event_sequence=0
          AND NEW.opened_after_restock_event_sequence=(
            SELECT COALESCE(MAX(s.sequence_id),0)
            FROM merchant_product_restock_event_sequences s
            JOIN merchant_product_restock_events r ON r.id=s.restock_event_id
            WHERE r.merchant_id=OLD.merchant_id
              AND r.canonical_product_id=OLD.canonical_product_id
          )
        )
      )
    )
    OR (
      OLD.status='open' AND NEW.status='closed'
      AND NEW.opened_after_restock_event_sequence IS OLD.opened_after_restock_event_sequence
      AND NEW.closed_at IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM merchant_product_restock_events r
        JOIN merchant_product_restock_event_sequences s ON s.restock_event_id=r.id
        JOIN products p
          ON p.id=r.product_id
         AND p.owner_id=r.merchant_id
         AND p.canonical_product_id=r.canonical_product_id
        WHERE r.id=NEW.closed_by_restock_event_id
          AND s.sequence_id>OLD.opened_after_restock_event_sequence
          AND r.merchant_id=OLD.merchant_id
          AND r.canonical_product_id=OLD.canonical_product_id
          AND r.actor_user_id=OLD.merchant_id
          AND r.event_kind IN ('merchant_restock','new_listing_stock')
          AND NEW.closed_at IS r.created_at
          AND p.status='active'
          AND p.deleted_at IS NULL
          AND p.stock=r.stock_after
          AND p.stock>0
          AND (
            NOT EXISTS (
              SELECT 1 FROM stockout_referral_routes terminal
              WHERE terminal.original_merchant_id=OLD.merchant_id
                AND terminal.canonical_product_id=OLD.canonical_product_id
                AND terminal.attempt_no=3
                AND terminal.route_status='listing_hidden'
            )
            OR (
              r.event_kind='new_listing_stock'
              AND EXISTS (
                SELECT 1 FROM canonical_product_identities identity
                WHERE identity.id=OLD.canonical_product_id
                  AND identity.verification_status='verified'
              )
              AND NOT EXISTS (
                SELECT 1 FROM stockout_referral_routes terminal
                WHERE terminal.original_product_id=r.product_id
                  AND terminal.original_merchant_id=OLD.merchant_id
                  AND terminal.canonical_product_id=OLD.canonical_product_id
                  AND terminal.attempt_no=3
                  AND terminal.route_status='listing_hidden'
              )
            )
          )
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT,'stockout episode update requires immutable identity and a fresh sequenced replenishment event');
END;

CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_reopen
BEFORE UPDATE OF owner_id,title,description,category,price_minor,currency,
  currency_minor_unit_precision,currency_definition_version_id,stock,status,
  deleted_at,canonical_product_id
ON products
WHEN OLD.status='paused'
  AND OLD.deleted_at IS NOT NULL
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

CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_delete
BEFORE DELETE ON products
WHEN OLD.status='paused'
  AND OLD.deleted_at IS NOT NULL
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
    AND existing.deleted_at IS NOT NULL
    AND terminal.attempt_no=3
    AND terminal.route_status='listing_hidden'
)
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired and cannot be replaced');
END;

-- A third route may hide the origin only while its stockout episode is still
-- open and the original listing remains active with zero stock. If the merchant
-- replenished first, the route must not hide or permanently retire that listing.
CREATE TRIGGER trg_stockout_terminal_hide_requires_open_zero_stock_origin
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND OLD.route_status<>'listing_hidden'
  AND NOT EXISTS (
    SELECT 1
    FROM products origin
    JOIN merchant_product_stockout_episodes episode
      ON episode.merchant_id=NEW.original_merchant_id
     AND episode.canonical_product_id=NEW.canonical_product_id
     AND episode.status='open'
    WHERE origin.id=NEW.original_product_id
      AND origin.owner_id=NEW.original_merchant_id
      AND origin.canonical_product_id=NEW.canonical_product_id
      AND origin.status='active'
      AND origin.deleted_at IS NULL
      AND origin.stock=0
      AND NOT EXISTS (
        SELECT 1 FROM products inventory
        WHERE inventory.owner_id=NEW.original_merchant_id
          AND inventory.canonical_product_id=NEW.canonical_product_id
          AND inventory.deleted_at IS NULL
          AND inventory.stock>0
      )
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout route requires an open episode and active zero-stock origin listing');
END;

-- A route must enter the lifecycle as created; callers cannot insert a row
-- directly into a notified or terminal state and bypass the hide transition.
CREATE TRIGGER trg_stockout_route_insert_requires_created_status
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.route_status<>'created'
BEGIN
  SELECT RAISE(ABORT,'stockout route must begin in created status');
END;

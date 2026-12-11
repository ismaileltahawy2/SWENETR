-- Timestamp precision is one second in the original restock ledger. Capture
-- the append-only event rowid high-water mark when each episode opens so an
-- older event can never be replayed to close a later episode, even in the same
-- wall-clock second or after cancellation restores the same stock quantity.
ALTER TABLE merchant_product_stockout_episodes
  ADD COLUMN opened_after_restock_event_rowid INTEGER NOT NULL DEFAULT 0
  CHECK (typeof(opened_after_restock_event_rowid)='integer' AND opened_after_restock_event_rowid>=0);

-- Migration 0367's close-only guard must not intercept this one-time schema
-- backfill of the new immutable episode cursor.
DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard;

UPDATE merchant_product_stockout_episodes
SET opened_after_restock_event_rowid = COALESCE((
  SELECT MAX(r.rowid)
  FROM merchant_product_restock_events r
  WHERE r.merchant_id=merchant_product_stockout_episodes.merchant_id
    AND r.canonical_product_id=merchant_product_stockout_episodes.canonical_product_id
),0);

DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard;
CREATE TRIGGER trg_stockout_episode_update_guard
BEFORE UPDATE ON merchant_product_stockout_episodes
WHEN NEW.id IS NOT OLD.id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.episode_number IS NOT OLD.episode_number
  OR NEW.opening_reason IS NOT OLD.opening_reason
  OR NEW.opened_at IS NOT OLD.opened_at
  OR NOT (
    (
      OLD.status='open' AND NEW.status='open'
      AND NEW.closed_at IS OLD.closed_at
      AND NEW.closed_by_restock_event_id IS OLD.closed_by_restock_event_id
      AND (
        NEW.opened_after_restock_event_rowid IS OLD.opened_after_restock_event_rowid
        OR (
          OLD.opened_after_restock_event_rowid=0
          AND NEW.opened_after_restock_event_rowid=(
            SELECT COALESCE(MAX(r.rowid),0)
            FROM merchant_product_restock_events r
            WHERE r.merchant_id=OLD.merchant_id
              AND r.canonical_product_id=OLD.canonical_product_id
          )
        )
      )
    )
    OR (
      OLD.status='open' AND NEW.status='closed'
      AND NEW.opened_after_restock_event_rowid IS OLD.opened_after_restock_event_rowid
      AND NEW.closed_at IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM merchant_product_restock_events r
        JOIN products p
          ON p.id=r.product_id
         AND p.owner_id=r.merchant_id
         AND p.canonical_product_id=r.canonical_product_id
        WHERE r.id=NEW.closed_by_restock_event_id
          AND r.rowid>OLD.opened_after_restock_event_rowid
          AND r.merchant_id=OLD.merchant_id
          AND r.canonical_product_id=OLD.canonical_product_id
          AND r.actor_user_id=OLD.merchant_id
          AND r.event_kind IN ('merchant_restock','new_listing_stock')
          AND NEW.closed_at IS r.created_at
          AND p.status='active'
          AND p.deleted_at IS NULL
          AND p.stock=r.stock_after
          AND p.stock>0
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT,'stockout episode update requires immutable identity and a fresh post-opening replenishment event');
END;

CREATE TRIGGER trg_stockout_episode_capture_restock_cursor
AFTER INSERT ON merchant_product_stockout_episodes
WHEN NEW.opened_after_restock_event_rowid=0
BEGIN
  UPDATE merchant_product_stockout_episodes
  SET opened_after_restock_event_rowid=(
    SELECT COALESCE(MAX(r.rowid),0)
    FROM merchant_product_restock_events r
    WHERE r.merchant_id=NEW.merchant_id
      AND r.canonical_product_id=NEW.canonical_product_id
  )
  WHERE id=NEW.id;
END;

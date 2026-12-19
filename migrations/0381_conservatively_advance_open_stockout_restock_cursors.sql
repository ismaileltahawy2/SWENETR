-- The earlier rowid-based cursor may have been captured before a VACUUM or
-- table rebuild changed implicit rowids. Conservatively advance every still-open
-- episode to the current durable sequence high-water mark. This may require a
-- fresh post-migration replenishment event, but can never let an old event close
-- an episode. Closed history is left untouched.
DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard;

UPDATE merchant_product_stockout_episodes
SET opened_after_restock_event_sequence=COALESCE((
  SELECT MAX(s.sequence_id)
  FROM merchant_product_restock_event_sequences s
  JOIN merchant_product_restock_events r ON r.id=s.restock_event_id
  WHERE r.merchant_id=merchant_product_stockout_episodes.merchant_id
    AND r.canonical_product_id=merchant_product_stockout_episodes.canonical_product_id
),0)
WHERE status='open';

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

-- Replace implicit SQLite rowid freshness with a durable, explicitly stored sequence ledger.
-- rowid may be rewritten by VACUUM for ordinary rowid tables; episode closure
-- must instead compare against a persistent sequence allocated independently.
CREATE TABLE merchant_product_restock_event_sequences (
  sequence_id INTEGER NOT NULL UNIQUE
    CHECK (typeof(sequence_id)='integer' AND sequence_id>0),
  restock_event_id TEXT NOT NULL PRIMARY KEY
    REFERENCES merchant_product_restock_events(id)
);

INSERT INTO merchant_product_restock_event_sequences (sequence_id,restock_event_id)
SELECT ROW_NUMBER() OVER (ORDER BY rowid),id
FROM merchant_product_restock_events
ORDER BY rowid;

ALTER TABLE merchant_product_stockout_episodes
  ADD COLUMN opened_after_restock_event_sequence INTEGER NOT NULL DEFAULT 0
  CHECK (typeof(opened_after_restock_event_sequence)='integer'
    AND opened_after_restock_event_sequence>=0);

-- Existing closure rules reject updates to already-closed episodes; remove the
-- old guard before backfilling the replacement cursor across all history.
DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard;

UPDATE merchant_product_stockout_episodes
SET opened_after_restock_event_sequence=COALESCE((
  SELECT MAX(s.sequence_id)
  FROM merchant_product_restock_event_sequences s
  JOIN merchant_product_restock_events r ON r.id=s.restock_event_id
  WHERE r.merchant_id=merchant_product_stockout_episodes.merchant_id
    AND r.canonical_product_id=merchant_product_stockout_episodes.canonical_product_id
    AND r.rowid<=merchant_product_stockout_episodes.opened_after_restock_event_rowid
),0);

DROP TRIGGER IF EXISTS trg_merchant_restock_event_enforce_monotonic_rowid;
DROP TRIGGER IF EXISTS trg_merchant_restock_closes_stockout_episode;
DROP TRIGGER IF EXISTS trg_stockout_episode_capture_restock_cursor;

CREATE TRIGGER trg_restock_sequence_reject_caller_sequence
BEFORE INSERT ON merchant_product_restock_event_sequences
WHEN NEW.sequence_id IS NOT (
    SELECT COALESCE(MAX(sequence_id),0)+1
    FROM merchant_product_restock_event_sequences
  )
  OR NOT EXISTS (SELECT 1 FROM merchant_product_restock_events r
    WHERE r.id=NEW.restock_event_id)
  OR NEW.restock_event_id IS NOT (
    SELECT r.id FROM merchant_product_restock_events r ORDER BY r.rowid DESC LIMIT 1
  )
  OR EXISTS (SELECT 1 FROM merchant_product_restock_event_sequences s
    WHERE s.restock_event_id=NEW.restock_event_id)
BEGIN
  SELECT RAISE(ABORT,'restock event sequence is database-managed');
END;

CREATE TRIGGER trg_restock_sequence_no_update
BEFORE UPDATE ON merchant_product_restock_event_sequences
BEGIN
  SELECT RAISE(ABORT,'restock event sequences are immutable');
END;

CREATE TRIGGER trg_restock_sequence_no_delete
BEFORE DELETE ON merchant_product_restock_event_sequences
BEGIN
  SELECT RAISE(ABORT,'restock event sequences are append-only');
END;

CREATE TRIGGER trg_stockout_episode_reject_caller_sequence
BEFORE INSERT ON merchant_product_stockout_episodes
WHEN NEW.opened_after_restock_event_sequence<>0
BEGIN
  SELECT RAISE(ABORT,'stockout episode sequence cursor is database-managed');
END;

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
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT,'stockout episode update requires immutable identity and a fresh sequenced replenishment event');
END;

CREATE TRIGGER trg_stockout_episode_capture_restock_sequence
AFTER INSERT ON merchant_product_stockout_episodes
WHEN NEW.opened_after_restock_event_sequence=0
BEGIN
  UPDATE merchant_product_stockout_episodes
  SET opened_after_restock_event_sequence=(
    SELECT COALESCE(MAX(s.sequence_id),0)
    FROM merchant_product_restock_event_sequences s
    JOIN merchant_product_restock_events r ON r.id=s.restock_event_id
    WHERE r.merchant_id=NEW.merchant_id
      AND r.canonical_product_id=NEW.canonical_product_id
  )
  WHERE id=NEW.id;
END;

-- One ordered trigger allocates the sequence before attempting episode closure.
CREATE TRIGGER trg_merchant_restock_sequence_and_close_episode
AFTER INSERT ON merchant_product_restock_events
BEGIN
  INSERT INTO merchant_product_restock_event_sequences (sequence_id,restock_event_id)
  SELECT COALESCE(MAX(sequence_id),0)+1,NEW.id
  FROM merchant_product_restock_event_sequences;

  UPDATE merchant_product_stockout_episodes
  SET status='closed',closed_at=NEW.created_at,closed_by_restock_event_id=NEW.id
  WHERE merchant_id=NEW.merchant_id
    AND canonical_product_id=NEW.canonical_product_id
    AND status='open'
    AND EXISTS (
      SELECT 1 FROM merchant_product_restock_event_sequences s
      WHERE s.restock_event_id=NEW.id
        AND s.sequence_id>opened_after_restock_event_sequence
    )
    AND EXISTS (
      SELECT 1 FROM products p
      WHERE p.id=NEW.product_id
        AND p.owner_id=NEW.merchant_id
        AND p.canonical_product_id=NEW.canonical_product_id
        AND p.status='active'
        AND p.deleted_at IS NULL
        AND p.stock=NEW.stock_after
        AND p.stock>0
    );
END;

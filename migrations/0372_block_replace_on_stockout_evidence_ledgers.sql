-- SQLite's REPLACE conflict algorithm can delete a conflicting row without
-- firing ordinary BEFORE DELETE append-only triggers unless recursive_triggers
-- is enabled. Reject replacement attempts at INSERT time for all stockout
-- evidence ledgers, including the episode's partial unique open key.
CREATE TRIGGER trg_merchant_restock_event_reject_replacement
BEFORE INSERT ON merchant_product_restock_events
WHEN EXISTS (
  SELECT 1 FROM merchant_product_restock_events existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT,'merchant restock events are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_stockout_episode_reject_replacement
BEFORE INSERT ON merchant_product_stockout_episodes
WHEN EXISTS (
  SELECT 1 FROM merchant_product_stockout_episodes existing
  WHERE existing.id=NEW.id
     OR (existing.merchant_id=NEW.merchant_id
       AND existing.canonical_product_id=NEW.canonical_product_id
       AND existing.episode_number=NEW.episode_number)
     OR (existing.merchant_id=NEW.merchant_id
       AND existing.canonical_product_id=NEW.canonical_product_id
       AND existing.status='open' AND NEW.status='open')
)
BEGIN
  SELECT RAISE(ABORT,'stockout episodes are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_restock_sequence_reject_replacement
BEFORE INSERT ON merchant_product_restock_event_sequences
WHEN EXISTS (
  SELECT 1 FROM merchant_product_restock_event_sequences existing
  WHERE existing.sequence_id=NEW.sequence_id
     OR existing.restock_event_id=NEW.restock_event_id
)
BEGIN
  SELECT RAISE(ABORT,'restock event sequences are append-only and cannot be replaced');
END;

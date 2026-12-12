-- The episode cursor is server-derived evidence. Callers must never choose
-- or advance it while creating an episode; the AFTER INSERT trigger in 0368
-- captures the append-only restock ledger high-water mark atomically.
CREATE TRIGGER trg_stockout_episode_reject_caller_cursor
BEFORE INSERT ON merchant_product_stockout_episodes
WHEN NEW.opened_after_restock_event_rowid<>0
BEGIN
  SELECT RAISE(ABORT,'stockout episode restock cursor is database-managed');
END;

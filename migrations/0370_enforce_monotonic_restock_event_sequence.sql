-- Episode freshness relies on the append-only restock ledger rowid as a
-- monotonic sequence. Reject explicit gaps, rewinds and caller-selected cursors;
-- ordinary inserts without a rowid receive SQLite's next integer automatically.
CREATE TRIGGER trg_merchant_restock_event_enforce_monotonic_rowid
AFTER INSERT ON merchant_product_restock_events
WHEN NEW.rowid<>COALESCE((
  SELECT MAX(existing.rowid)
  FROM merchant_product_restock_events existing
  WHERE existing.rowid<>NEW.rowid
),0)+1
BEGIN
  SELECT RAISE(ABORT,'merchant restock event sequence must be strictly append-only');
END;

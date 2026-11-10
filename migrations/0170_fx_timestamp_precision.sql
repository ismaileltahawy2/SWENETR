-- SQLite date functions retain only millisecond precision for instant comparisons.
-- Match the gold snapshot boundary: reject finer FX timestamp precision so the
-- capture-at-or-after-effective guard cannot collapse distinct sub-millisecond instants.
CREATE TRIGGER IF NOT EXISTS trg_exchange_rate_snapshot_millisecond_precision
BEFORE INSERT ON exchange_rate_snapshots
WHEN NEW.effective_at GLOB '*.[0-9][0-9][0-9][0-9]*'
  OR NEW.captured_at GLOB '*.[0-9][0-9][0-9][0-9]*'
BEGIN
  SELECT RAISE(ABORT, 'exchange-rate timestamps support at most millisecond precision');
END;

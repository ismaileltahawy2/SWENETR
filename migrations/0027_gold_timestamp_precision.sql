-- SQLite date functions retain only millisecond precision for instant comparisons.
-- Reject finer fractional precision at the persistence boundary so gold snapshot
-- matching cannot silently collapse distinct sub-millisecond instants.
CREATE TRIGGER IF NOT EXISTS trg_gold_reference_snapshot_millisecond_precision
BEFORE INSERT ON gold_reference_price_snapshots
WHEN NEW.effective_at GLOB '*.[0-9][0-9][0-9][0-9]*'
  OR NEW.captured_at GLOB '*.[0-9][0-9][0-9][0-9]*'
BEGIN
  SELECT RAISE(ABORT, 'gold reference timestamps support at most millisecond precision');
END;

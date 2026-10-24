-- Reject malformed or chronologically impossible FX snapshot timestamps.
-- julianday() normalizes equivalent offsets to an instant; NULL means SQLite
-- could not interpret the supplied value. This supplements, not replaces, the
-- application's stricter ISO-8601 timezone-qualified timestamp validation.
CREATE TRIGGER IF NOT EXISTS trg_exchange_rate_snapshot_valid_timestamps
BEFORE INSERT ON exchange_rate_snapshots
WHEN julianday(NEW.effective_at) IS NULL
  OR julianday(NEW.captured_at) IS NULL
  OR julianday(NEW.captured_at) < julianday(NEW.effective_at)
BEGIN
  SELECT RAISE(ABORT, 'exchange-rate snapshot requires valid timestamps and capture at or after effective time');
END;

CREATE TRIGGER IF NOT EXISTS trg_gold_reference_snapshot_valid_timestamps
BEFORE INSERT ON gold_reference_price_snapshots
WHEN julianday(NEW.effective_at) IS NULL
  OR julianday(NEW.captured_at) IS NULL
  OR julianday(NEW.captured_at) < julianday(NEW.effective_at)
BEGIN
  SELECT RAISE(ABORT, 'gold reference snapshot requires valid timestamps and capture at or after effective time');
END;

-- Same-currency snapshots are identity conversions; enforce this at the data
-- boundary even if a caller bypasses the TypeScript conversion helper.
CREATE TRIGGER IF NOT EXISTS trg_exchange_rate_snapshot_identity_rate
BEFORE INSERT ON exchange_rate_snapshots
WHEN NEW.source_currency = NEW.target_currency
  AND NEW.rate_scaled <> NEW.rate_scale
BEGIN
  SELECT RAISE(ABORT, 'same-currency exchange-rate snapshot must use the identity rate');
END;

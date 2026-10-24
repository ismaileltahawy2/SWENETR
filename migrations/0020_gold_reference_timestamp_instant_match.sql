-- Compare gold-reference timestamps by instant, not by their textual timezone representation.
-- Existing rows remain immutable; only future conversion inserts use this corrected guard.
DROP TRIGGER IF EXISTS trg_gold_reference_conversion_matches_snapshots;

CREATE TRIGGER trg_gold_reference_conversion_matches_snapshots
BEFORE INSERT ON gold_reference_conversions
WHEN NOT EXISTS (
  SELECT 1
  FROM gold_reference_price_snapshots source
  JOIN gold_reference_price_snapshots target
  WHERE source.id = NEW.source_price_snapshot_id
    AND target.id = NEW.target_price_snapshot_id
    AND source.currency = NEW.source_currency
    AND target.currency = NEW.target_currency
    AND source.minor_digits BETWEEN 0 AND 4
    AND target.minor_digits BETWEEN 0 AND 4
    -- SQLite returns NULL for unsupported/malformed timestamp text; NULL must fail closed.
    AND julianday(source.effective_at) IS NOT NULL
    AND julianday(target.effective_at) IS NOT NULL
    -- Equivalent ISO-8601 timestamps with different offsets represent the same instant.
    AND julianday(source.effective_at) = julianday(target.effective_at)
)
BEGIN
  SELECT RAISE(ABORT, 'gold fallback requires matching currencies and same valid effective instant');
END;

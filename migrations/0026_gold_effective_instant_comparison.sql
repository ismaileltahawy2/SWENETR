-- Compare gold snapshot effective instants, not their textual timezone forms.
-- Equivalent ISO-8601 timestamps such as 00:00Z and 03:00+03:00 represent
-- the same instant and must be eligible for the same gold-reference conversion.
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
    AND julianday(source.effective_at) IS NOT NULL
    AND julianday(target.effective_at) IS NOT NULL
    AND julianday(source.effective_at) = julianday(target.effective_at)
)
BEGIN
  SELECT RAISE(ABORT, 'gold fallback requires matching currencies and same effective timestamp');
END;

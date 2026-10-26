-- FX evidence must describe the exact source currency and rate snapshot recorded
-- on a TAHAWY aggregation claim. Existence alone is not sufficient evidence.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_fx_snapshot_consistency
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.source_fx_snapshot_id IS NOT NULL
 AND NOT EXISTS (
   SELECT 1
   FROM exchange_rate_snapshots fx
   WHERE fx.id = NEW.source_fx_snapshot_id
     AND fx.source_currency = NEW.source_currency
     AND fx.rate_source = NEW.source_fx_rate_source
     AND fx.effective_at = NEW.source_fx_effective_at
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation FX evidence must match its source currency and snapshot metadata');
END;

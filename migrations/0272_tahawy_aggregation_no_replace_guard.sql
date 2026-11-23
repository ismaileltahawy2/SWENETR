-- A REPLACE collision can erase immutable claim/reversal evidence when
-- SQLite recursive delete triggers are disabled. Reject collisions on every
-- primary and business-unique key before REPLACE conflict handling begins.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_no_replace
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN EXISTS (
  SELECT 1 FROM tahawy_aggregation_book_entries existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       NEW.entry_kind='claim'
       AND existing.entry_kind='claim'
       AND existing.source_entitlement_type=NEW.source_entitlement_type
       AND existing.source_entitlement_id=NEW.source_entitlement_id
     )
     OR (
       NEW.entry_kind='reversal'
       AND existing.entry_kind='reversal'
       AND existing.compensates_entry_id=NEW.compensates_entry_id
     )
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation book entries cannot be replaced');
END;

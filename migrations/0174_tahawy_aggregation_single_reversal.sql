-- A claim may have exactly one compensating reversal. Without this guard,
-- distinct idempotency keys could create multiple equal reversals for one claim.
CREATE TRIGGER trg_tahawy_aggregation_reversal_once
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='reversal'
 AND EXISTS (
   SELECT 1
   FROM tahawy_aggregation_book_entries prior
   WHERE prior.entry_kind='reversal'
     AND prior.compensates_entry_id=NEW.compensates_entry_id
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY aggregation claim already has a compensating reversal');
END;

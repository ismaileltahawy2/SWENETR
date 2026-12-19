-- The canonical commission journal is append-only. SQLite REPLACE may
-- delete a conflicting row without running its ordinary delete guard, so
-- reject conflicts on the journal's primary and natural idempotency keys.
CREATE TRIGGER trg_commission_ledger_reject_replacement
BEFORE INSERT ON commission_ledger_entries
WHEN EXISTS (
  SELECT 1 FROM commission_ledger_entries existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.source_table=NEW.source_table AND existing.source_id=NEW.source_id)
)
BEGIN
  SELECT RAISE(ABORT,'canonical commission ledger entries are append-only and cannot be replaced');
END;

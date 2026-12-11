-- The legacy budget-surplus ledger is immutable financial evidence.
-- Its UPDATE/DELETE guards do not protect against SQLite REPLACE when recursive
-- delete triggers are disabled, so protect every declared unique key here.
CREATE TRIGGER trg_budget_surplus_entries_reject_replacement
BEFORE INSERT ON budget_surplus_entries
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_entries existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       existing.allocation_id=NEW.allocation_id
       AND existing.bucket_key=NEW.bucket_key
       AND existing.reason=NEW.reason
     )
)
BEGIN
  SELECT RAISE(ABORT,'budget surplus financial evidence is append-only and cannot be replaced');
END;

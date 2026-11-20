-- Preserve original Budget Surplus source rows against SQLite conflict replacement.
-- The cash conflict target mirrors migration 0121's UNIQUE(allocation_id,bucket_key,reason).
-- Existing UPDATE/DELETE triggers do not by themselves cover INSERT OR REPLACE
-- when recursive delete triggers are disabled.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_entries_no_replace
BEFORE INSERT ON budget_surplus_entries
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_entries
  WHERE id=NEW.id
     OR idempotency_key=NEW.idempotency_key
     OR (allocation_id=NEW.allocation_id AND bucket_key=NEW.bucket_key AND reason=NEW.reason)
)
BEGIN SELECT RAISE(ABORT,'Original cash Budget Surplus entries cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_tahawy_entries_no_replace
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_tahawy_entries
  WHERE id=NEW.id
     OR idempotency_key=NEW.idempotency_key
     OR (allocation_id=NEW.allocation_id AND component_key=NEW.component_key AND reason=NEW.reason)
)
BEGIN SELECT RAISE(ABORT,'Original TAHAWY Budget Surplus entries cannot be replaced'); END;

-- SQLite REPLACE may delete a conflicting row before inserting its replacement.
-- Explicit BEFORE INSERT guards preserve append-only correction evidence even when
-- a writer uses INSERT OR REPLACE instead of a plain INSERT.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_cases_no_replace
BEFORE INSERT ON budget_surplus_correction_cases
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_correction_cases
  WHERE id=NEW.id OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction requests cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approvals_no_replace
BEFORE INSERT ON budget_surplus_correction_approvals
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_correction_approvals
  WHERE id=NEW.id OR case_id=NEW.case_id OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction approvals cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_reversals_no_replace
BEFORE INSERT ON budget_surplus_correction_reversal_entries
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_correction_reversal_entries
  WHERE id=NEW.id OR case_id=NEW.case_id OR idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction reversals cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_events_no_replace
BEFORE INSERT ON budget_surplus_correction_events
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_correction_events
  WHERE id=NEW.id OR (case_id=NEW.case_id AND event_type=NEW.event_type)
)
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction events cannot be replaced'); END;

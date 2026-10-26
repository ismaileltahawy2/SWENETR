-- SQLite trim() without a character set only removes ASCII spaces.
-- Reject all ASCII whitespace-only idempotency keys, including tabs and newlines.
DROP TRIGGER IF EXISTS trg_commission_component_accrual_idempotency_nonblank;
DROP TRIGGER IF EXISTS trg_budget_surplus_tahawy_idempotency_nonblank;

CREATE TRIGGER trg_commission_component_accrual_idempotency_nonblank
BEFORE INSERT ON commission_component_accruals
WHEN length(trim(NEW.idempotency_key, char(9)||char(10)||char(11)||char(12)||char(13)||' ')) = 0
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accrual idempotency key must not be blank');
END;

CREATE TRIGGER trg_budget_surplus_tahawy_idempotency_nonblank
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN length(trim(NEW.idempotency_key, char(9)||char(10)||char(11)||char(12)||char(13)||' ')) = 0
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY surplus idempotency key must not be blank');
END;

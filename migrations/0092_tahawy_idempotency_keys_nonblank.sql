-- Idempotency keys are part of the financial integrity boundary.
-- UNIQUE + NOT NULL still permit empty strings and whitespace-only values.
CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_idempotency_nonblank
BEFORE INSERT ON commission_component_accruals
WHEN length(trim(NEW.idempotency_key)) = 0
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accrual idempotency key must not be blank');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_tahawy_idempotency_nonblank
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN length(trim(NEW.idempotency_key)) = 0
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY surplus idempotency key must not be blank');
END;

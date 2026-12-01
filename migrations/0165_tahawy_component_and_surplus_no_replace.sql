-- Complete the REPLACE hardening for the two exact-TAHAWY append-only
-- projections not covered by 0164. Keep source facts and surplus destinations
-- immutable even when SQLite recursive DELETE triggers are disabled.
CREATE TRIGGER IF NOT EXISTS trg_commission_component_accruals_no_replace
BEFORE INSERT ON commission_component_accruals
WHEN EXISTS (
  SELECT 1
  FROM commission_component_accruals existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       existing.allocation_id=NEW.allocation_id
       AND existing.component_key=NEW.component_key
     )
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accrual identities cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_tahawy_entries_no_replace
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN EXISTS (
  SELECT 1
  FROM budget_surplus_tahawy_entries existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       existing.allocation_id=NEW.allocation_id
       AND existing.component_key=NEW.component_key
       AND existing.reason=NEW.reason
     )
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Budget Surplus identities cannot be replaced');
END;

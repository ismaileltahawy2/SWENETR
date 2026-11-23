-- SQLite REPLACE may delete a conflicting row without firing DELETE triggers
-- when recursive_triggers is disabled. Preserve append-only TAHAWY Association
-- evidence by rejecting every collision before the conflict handler runs.

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_replace
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1 FROM association_reward_tahawy
  WHERE id=NEW.id
     OR (allocation_id=NEW.allocation_id AND merchant_id=NEW.merchant_id)
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward facts cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_review_hold_no_replace
BEFORE INSERT ON association_tahawy_review_holds
WHEN EXISTS (
  SELECT 1 FROM association_tahawy_review_holds
  WHERE id=NEW.id
     OR allocation_id=NEW.allocation_id
     OR idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association review hold evidence cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_no_replace
BEFORE INSERT ON commission_component_accruals
WHEN EXISTS (
  SELECT 1 FROM commission_component_accruals
  WHERE id=NEW.id
     OR idempotency_key=NEW.idempotency_key
     OR (allocation_id=NEW.allocation_id AND component_key=NEW.component_key)
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accrual facts cannot be replaced');
END;

-- Append-only referral settlement headers and reserve reclassification facts
-- must not be replaceable through SQLite conflict resolution when recursive
-- DELETE triggers are disabled.
CREATE TRIGGER IF NOT EXISTS trg_commission_referral_settlements_no_replace
BEFORE INSERT ON commission_referral_settlements
WHEN EXISTS (
  SELECT 1
  FROM commission_referral_settlements existing
  WHERE existing.id=NEW.id
     OR existing.allocation_id=NEW.allocation_id
     OR existing.order_id=NEW.order_id
     OR existing.reserve_id=NEW.reserve_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT, 'referral settlement identities cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_reclassifications_no_replace
BEFORE INSERT ON commission_reserve_reclassifications
WHEN EXISTS (
  SELECT 1
  FROM commission_reserve_reclassifications existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       existing.destination_kind=NEW.destination_kind
       AND existing.destination_id=NEW.destination_id
       AND existing.component_key=NEW.component_key
     )
)
BEGIN
  SELECT RAISE(ABORT, 'referral reserve reclassification identities cannot be replaced');
END;

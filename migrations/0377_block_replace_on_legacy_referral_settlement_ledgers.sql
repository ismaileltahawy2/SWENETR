-- Legacy V2 referral settlement records remain append-only historical evidence.
-- Their UPDATE/DELETE guards do not stop SQLite REPLACE from deleting a conflicting
-- row when recursive triggers are disabled.
CREATE TRIGGER trg_commission_referral_settlement_reject_replacement
BEFORE INSERT ON commission_referral_settlements
WHEN EXISTS (
  SELECT 1 FROM commission_referral_settlements existing
  WHERE existing.id=NEW.id
     OR existing.allocation_id=NEW.allocation_id
     OR existing.order_id=NEW.order_id
     OR existing.reserve_id=NEW.reserve_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT,'legacy referral settlements are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_reserve_reclassification_reject_replacement
BEFORE INSERT ON commission_reserve_reclassifications
WHEN EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       existing.destination_kind=NEW.destination_kind
       AND existing.destination_id=NEW.destination_id
       AND existing.component_key=NEW.component_key
     )
)
BEGIN
  SELECT RAISE(ABORT,'referral reserve reclassifications are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_transaction_referral_reward_reject_replacement
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM transaction_referral_rewards existing
  WHERE existing.id=NEW.id
     OR (
       existing.allocation_id=NEW.allocation_id
       AND existing.beneficiary_merchant_id=NEW.beneficiary_merchant_id
     )
)
BEGIN
  SELECT RAISE(ABORT,'transaction referral rewards are append-only and cannot be replaced');
END;

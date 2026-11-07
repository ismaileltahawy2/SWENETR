-- Once V3 owns an allocation, its four exact TAHAWY component accruals
-- must remain held until a separately reviewed V3 disposition workflow exists.
-- The earlier fail-closed trigger blocks payout states, but still allowed a
-- legacy status transition to 'reversed' after enrollment.
CREATE TRIGGER trg_referral_v3_locks_component_accrual_status
BEFORE UPDATE OF status ON commission_component_accruals
WHEN NEW.status IS NOT OLD.status
 AND (
   EXISTS (
     SELECT 1 FROM commission_referral_v3_policy_enrollments v3
     WHERE v3.allocation_id=OLD.allocation_id
   )
   OR EXISTS (
     SELECT 1 FROM commission_referral_v3_policy_enrollments v3
     WHERE v3.allocation_id=NEW.allocation_id
   )
 )
BEGIN
  SELECT RAISE(ABORT,'V3 enrolled TAHAWY component accrual status remains held pending reviewed settlement');
END;

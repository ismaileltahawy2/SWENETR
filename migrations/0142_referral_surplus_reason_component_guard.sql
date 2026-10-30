-- Bind each referral Budget Surplus reason to the exact verified component attribution.
-- A component with no verified recipients may use no_referral_attribution.
-- A remainder is only valid when that component has a non-empty verified cohort.
CREATE TRIGGER trg_commission_referral_surplus_reason_matches_component
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing' AND NEW.status='committed'
 AND EXISTS (
   SELECT 1
   FROM commission_reserve_reclassifications x
   JOIN budget_surplus_entries d ON d.id=x.destination_id
   WHERE x.settlement_id=NEW.id
     AND x.destination_kind='budget_surplus'
     AND (
       (
         x.component_key='referral_tree'
         AND (
           (d.reason='no_referral_attribution'
             AND json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')<>0)
           OR
           (d.reason='referral_minor_unit_remainder'
             AND json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')=0)
         )
       )
       OR
       (
         x.component_key='transaction_referral'
         AND (
           (d.reason='no_referral_attribution'
             AND json_array_length(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds')<>0)
           OR
           (d.reason='referral_minor_unit_remainder'
             AND json_array_length(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds')=0)
         )
       )
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'referral surplus reason does not match verified referral component attribution');
END;

-- Allow an explicit reason for indivisible referral minor-unit remainders.
-- Keep the existing shared referral-pool cap, currency check, exact-safe-integer
-- guard, immutability, and no-delete controls unchanged.
DROP TRIGGER IF EXISTS trg_budget_surplus_reason_bucket_consistency;

CREATE TRIGGER trg_budget_surplus_reason_bucket_consistency
BEFORE INSERT ON budget_surplus_entries
WHEN NOT (
  (NEW.bucket_key='referral' AND NEW.reason IN ('no_referral_attribution','fractional_minor_unit_remainder'))
  OR (NEW.bucket_key='association' AND NEW.reason IN ('no_eligible_merchants','fractional_minor_unit_remainder'))
  OR (NEW.bucket_key='other' AND NEW.reason='unclaimed_commission_share')
)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus reason does not match its source bucket');
END;

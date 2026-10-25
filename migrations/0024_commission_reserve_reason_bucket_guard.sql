-- Reserve reasons must agree with their accounting bucket. Generic review holds
-- may apply to either live distributable bucket; referral and Association-specific
-- reasons may never be recorded against a different share.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_reason_matches_bucket
BEFORE INSERT ON commission_reserves
WHEN (NEW.reason = 'no_verified_referral' AND NEW.bucket_key <> 'referral')
  OR (NEW.reason IN ('no_eligible_merchants', 'fractional_minor_unit_remainder')
      AND NEW.bucket_key <> 'association')
BEGIN
  SELECT RAISE(ABORT, 'commission reserve reason does not match its accounting bucket');
END;

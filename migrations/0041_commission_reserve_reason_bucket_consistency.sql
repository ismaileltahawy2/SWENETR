-- Reserve reasons describe why a specific allocation bucket is held.
-- Reject mismatched reason/bucket pairs so ledger reports cannot misclassify held funds.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_reason_bucket_insert
BEFORE INSERT ON commission_reserves
WHEN (NEW.reason = 'no_verified_referral' AND NEW.bucket_key <> 'referral')
  OR (NEW.reason = 'no_eligible_merchants' AND NEW.bucket_key <> 'association')
  OR (NEW.reason = 'fractional_minor_unit_remainder'
      AND NEW.bucket_key NOT IN ('association', 'rounding'))
BEGIN
  SELECT RAISE(ABORT, 'commission reserve reason does not match its bucket');
END;

-- Keep the same invariant if a future schema permits reserve identity corrections.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserve_reason_bucket_update
BEFORE UPDATE OF bucket_key, reason ON commission_reserves
WHEN (NEW.reason = 'no_verified_referral' AND NEW.bucket_key <> 'referral')
  OR (NEW.reason = 'no_eligible_merchants' AND NEW.bucket_key <> 'association')
  OR (NEW.reason = 'fractional_minor_unit_remainder'
      AND NEW.bucket_key NOT IN ('association', 'rounding'))
BEGIN
  SELECT RAISE(ABORT, 'commission reserve reason does not match its bucket');
END;

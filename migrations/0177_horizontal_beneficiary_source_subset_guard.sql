-- Migration 0141 originally required every route merchant (both source and
-- receiver) to be a beneficiary. That conflicts with the later source-only rule
-- and the three-entitlement cap. Retain every route participant as evidence,
-- but require beneficiaries to be a unique subset of source merchants only.
DROP TRIGGER IF EXISTS trg_commission_referral_settlement_beneficiary_cohort_valid;

CREATE TRIGGER trg_commission_referral_settlement_beneficiary_cohort_valid
BEFORE INSERT ON commission_referral_settlements
WHEN CASE
  WHEN json_valid(NEW.attribution_snapshot) THEN NOT (
    json_type(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') IS 'array'
    AND json_type(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') IS 'array'
    AND (SELECT COUNT(*)
         FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds'))
      <= (SELECT COUNT(DISTINCT json_extract(p.value,'$.originalMerchantId'))
          FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p)
    AND (SELECT COUNT(*)
         FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds'))
      = (SELECT COUNT(DISTINCT value)
         FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds'))
    AND NOT EXISTS (
      SELECT 1
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') b
      WHERE b.type<>'text'
        OR length(trim(b.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR b.value<>trim(b.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
        OR NOT EXISTS (
          SELECT 1
          FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
          WHERE json_extract(p.value,'$.originalMerchantId')=b.value
        )
    )
  )
  ELSE 1
END
BEGIN
  SELECT RAISE(ABORT, 'referral settlement beneficiary cohort must be a unique subset of verified source merchants');
END;

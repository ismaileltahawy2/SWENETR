-- Persist the owner-approved transaction-referral beneficiary cohort explicitly.
-- The v2 merchantIds array remains the receiving-role evidence summary for
-- compatibility; beneficiaryMerchantIds is the equal-share cohort containing
-- both distinct original and receiving merchants from verified route evidence.
CREATE TRIGGER trg_commission_referral_settlement_beneficiary_cohort_valid
BEFORE INSERT ON commission_referral_settlements
WHEN CASE
  WHEN json_valid(NEW.attribution_snapshot) THEN NOT (
    json_type(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') IS 'array'
    AND NOT EXISTS (
      SELECT 1
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') b
      WHERE b.type<>'text'
        OR length(trim(b.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0
        OR b.value<>trim(b.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds'))
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds'))
      =(
        SELECT COUNT(*) FROM (
          SELECT json_extract(p.value,'$.originalMerchantId') AS merchant_id
          FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
          UNION
          SELECT json_extract(p.value,'$.receivingMerchantId') AS merchant_id
          FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
        )
      )
    AND NOT EXISTS (
      SELECT 1
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') b
      WHERE NOT EXISTS (
        SELECT 1
        FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
        WHERE b.value=json_extract(p.value,'$.originalMerchantId')
           OR b.value=json_extract(p.value,'$.receivingMerchantId')
      )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      WHERE NOT EXISTS (
        SELECT 1
        FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') b
        WHERE b.value=json_extract(p.value,'$.originalMerchantId')
      )
      OR NOT EXISTS (
        SELECT 1
        FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') b
        WHERE b.value=json_extract(p.value,'$.receivingMerchantId')
      )
    )
  )
  ELSE 1
END
BEGIN
  SELECT RAISE(ABORT, 'referral settlement attribution snapshot must be valid versioned JSON with exact original and receiving beneficiary cohort');
END;

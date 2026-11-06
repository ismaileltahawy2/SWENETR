-- Horizontal transaction-referral rewards belong only to merchants that
-- referred the sale onward. The final receiving/executing merchant is route
-- evidence, not a horizontal reward beneficiary.
--
-- The immutable snapshot retains every route participant and every merchant
-- ancestry for vertical attribution. Only the beneficiary cohort is narrowed.
CREATE TRIGGER trg_commission_referral_settlement_horizontal_source_beneficiaries_only
BEFORE INSERT ON commission_referral_settlements
WHEN json_valid(NEW.attribution_snapshot)=1
  AND json_extract(NEW.attribution_snapshot,'$.schemaVersion')=2
  AND (
    json_type(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') IS NOT 'array'
    OR json_type(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') IS NOT 'array'
    OR (
      SELECT COUNT(*)
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds')
    ) <> (
      SELECT COUNT(DISTINCT json_extract(p.value,'$.originalMerchantId'))
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
    )
    OR (
      SELECT COUNT(*)
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds')
    ) <> (
      SELECT COUNT(DISTINCT value)
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds')
    )
    OR EXISTS (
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
    OR EXISTS (
      SELECT 1
      FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      WHERE NOT EXISTS (
        SELECT 1
        FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') b
        WHERE b.type='text'
          AND b.value=json_extract(p.value,'$.originalMerchantId')
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'horizontal referral beneficiaries must equal verified source merchants and exclude the terminal executor');
END;

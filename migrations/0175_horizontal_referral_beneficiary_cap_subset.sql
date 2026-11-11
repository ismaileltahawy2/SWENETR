-- Horizontal beneficiaries are a resolver-approved subset of source merchants.
-- A source merchant at its three-entitlement epoch cap remains in route evidence
-- but is excluded from the beneficiary list; its share is redistributed by the
-- existing settlement plan or assigned to Budget Surplus when no claimant remains.
DROP TRIGGER IF EXISTS trg_commission_referral_settlement_horizontal_source_beneficiaries_only;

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
    ) > (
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
  )
BEGIN
  SELECT RAISE(ABORT, 'horizontal referral beneficiaries must be a unique subset of verified source merchants and exclude terminal-only executors');
END;

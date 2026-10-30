-- Validate the immutable attribution snapshot before a settlement header can be created.
-- The snapshot is a versioned, self-identifying JSON document, not an opaque text blob.
CREATE TRIGGER trg_commission_referral_settlement_attribution_snapshot_valid
BEFORE INSERT ON commission_referral_settlements
WHEN CASE
  WHEN json_valid(NEW.attribution_snapshot) THEN NOT (
    json_type(NEW.attribution_snapshot)='object'
    AND json_extract(NEW.attribution_snapshot,'$.schemaVersion')=1
    AND json_type(NEW.attribution_snapshot,'$.allocationId')='text'
    AND json_extract(NEW.attribution_snapshot,'$.allocationId')=NEW.allocation_id
    AND json_type(NEW.attribution_snapshot,'$.orderId')='text'
    AND json_extract(NEW.attribution_snapshot,'$.orderId')=NEW.order_id
    AND json_type(NEW.attribution_snapshot,'$.reserveId')='text'
    AND json_extract(NEW.attribution_snapshot,'$.reserveId')=NEW.reserve_id
    AND json_type(NEW.attribution_snapshot,'$.currency')='text'
    AND json_extract(NEW.attribution_snapshot,'$.currency')=NEW.currency
    AND json_type(NEW.attribution_snapshot,'$.ancestry.userIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.ancestry.edgeIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.ancestry.ruleVersions')='array'
    AND json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')
      =json_array_length(NEW.attribution_snapshot,'$.ancestry.edgeIds')
    AND json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds')
      =json_array_length(NEW.attribution_snapshot,'$.ancestry.ruleVersions')
    AND json_type(NEW.attribution_snapshot,'$.transactionReferral.merchantIds')='array'
    AND json_type(NEW.attribution_snapshot,'$.transactionReferral.routeIds')='array'
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.ancestry.userIds') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.ancestry.edgeIds') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.ancestry.ruleVersions') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.merchantIds') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeIds') j
      WHERE j.type<>'text' OR length(trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' '))=0 OR j.value<>trim(j.value, char(9)||char(10)||char(11)||char(12)||char(13)||' ')
    )
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.ancestry.userIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.ancestry.userIds'))
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.ancestry.edgeIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.ancestry.edgeIds'))
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.merchantIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.merchantIds'))
    AND (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeIds'))
      =(SELECT COUNT(DISTINCT value) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeIds'))
  )
  ELSE 1
END
BEGIN
  SELECT RAISE(ABORT, 'referral settlement attribution snapshot must be valid versioned JSON matching its source');
END;

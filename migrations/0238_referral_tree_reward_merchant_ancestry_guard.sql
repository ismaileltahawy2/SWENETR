-- Align vertical referral beneficiary authorization with the verified seller/merchant
-- ancestry snapshot. The older guard in migration 0138 still read the legacy
-- customer ancestry projection and rejected valid merchant-side beneficiaries.
-- Historical migrations remain immutable; this forward migration replaces only
-- the beneficiary guard and never changes reward or reserve records.

DROP TRIGGER IF EXISTS trg_referral_tree_reward_beneficiary_in_snapshot;

CREATE TRIGGER trg_referral_tree_reward_beneficiary_in_snapshot
BEFORE INSERT ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1
  FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='referral_tree_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='referral_tree'
    AND s.status='preparing'
    AND json_extract(s.attribution_snapshot,'$.schemaVersion')=2
    AND EXISTS (
      SELECT 1
      FROM json_each(s.attribution_snapshot,'$.merchantAncestries') merchant_ancestry
      JOIN json_each(merchant_ancestry.value,'$.userIds') beneficiary
      WHERE beneficiary.type='text'
        AND beneficiary.value=NEW.beneficiary_user_id
    )
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward beneficiary must exist in the verified merchant ancestry snapshot');
END;

-- Customer accounts are buyers only. New referral settlements must not snapshot
-- customer registration ancestry, and neither aggregate nor path ledgers may
-- create customer-derived referral entitlements. Historical rows are untouched.

CREATE TRIGGER trg_commission_referral_settlement_excludes_customer_ancestry
BEFORE INSERT ON commission_referral_settlements
WHEN json_valid(NEW.attribution_snapshot)=1
  AND (
    COALESCE(json_array_length(NEW.attribution_snapshot,'$.ancestry.userIds'),-1)<>0
    OR COALESCE(json_array_length(NEW.attribution_snapshot,'$.ancestry.edgeIds'),-1)<>0
    OR COALESCE(json_array_length(NEW.attribution_snapshot,'$.ancestry.ruleVersions'),-1)<>0
  )
BEGIN
  SELECT RAISE(ABORT, 'new referral settlement snapshots must exclude customer registration ancestry');
END;

CREATE TRIGGER trg_referral_tree_rewards_merchant_ancestry_only
BEFORE INSERT ON referral_tree_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_referral_settlements s
  JOIN json_each(s.attribution_snapshot,'$.merchantAncestries') m
  JOIN json_each(m.value,'$.userIds') u
  JOIN users beneficiary ON beneficiary.id=u.value AND beneficiary.role='merchant'
  WHERE s.id=(
    SELECT rc.settlement_id
    FROM commission_reserve_reclassifications rc
    WHERE rc.allocation_id=NEW.allocation_id
      AND rc.destination_kind='referral_tree_reward'
      AND rc.destination_id=NEW.id
      AND rc.component_key='referral_tree'
    LIMIT 1
  )
    AND s.status='preparing'
    AND u.type='text'
    AND u.value=NEW.beneficiary_user_id
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward beneficiary must exist in a verified merchant registration ancestry');
END;

CREATE TRIGGER trg_referral_tree_path_contributions_reject_customer_paths
BEFORE INSERT ON referral_tree_reward_path_contributions
WHEN NEW.path_kind<>'merchant'
BEGIN
  SELECT RAISE(ABORT, 'customer referral paths are not eligible for commission entitlements');
END;

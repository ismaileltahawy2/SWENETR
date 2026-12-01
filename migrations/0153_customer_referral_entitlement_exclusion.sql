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
WHEN EXISTS (
  SELECT 1 FROM users beneficiary
  WHERE beneficiary.id=NEW.beneficiary_user_id
    AND beneficiary.role='customer'
)
BEGIN
  SELECT RAISE(ABORT, 'customer accounts cannot receive referral tree entitlements');
END;

CREATE TRIGGER trg_referral_tree_path_contributions_reject_customer_paths
BEFORE INSERT ON referral_tree_reward_path_contributions
WHEN NEW.path_kind<>'merchant'
BEGIN
  SELECT RAISE(ABORT, 'customer referral paths are not eligible for commission entitlements');
END;

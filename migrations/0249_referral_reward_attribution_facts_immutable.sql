-- A held v2 reward's beneficiary and evidence payload are financial attribution facts.
-- Allocation/order/currency and tree weighting version have separate guards; amount
-- changes remain governed by exact reserve reclassification, and status transitions
-- remain available for the existing held/paid/cancelled lifecycle.

CREATE TRIGGER trg_referral_tree_reward_attribution_facts_immutable
BEFORE UPDATE OF id,beneficiary_user_id,child_user_id,depth_from_root,rule_version,ancestry_snapshot,attribution_evidence
ON referral_tree_rewards
WHEN (NEW.id IS NOT OLD.id
   OR NEW.beneficiary_user_id IS NOT OLD.beneficiary_user_id
   OR NEW.child_user_id IS NOT OLD.child_user_id
   OR NEW.depth_from_root IS NOT OLD.depth_from_root
   OR NEW.rule_version IS NOT OLD.rule_version
   OR NEW.ancestry_snapshot IS NOT OLD.ancestry_snapshot
   OR NEW.attribution_evidence IS NOT OLD.attribution_evidence)
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id,NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT,'v2 referral tree beneficiary and attribution evidence are immutable');
END;

CREATE TRIGGER trg_transaction_referral_reward_attribution_facts_immutable
BEFORE UPDATE OF id,beneficiary_merchant_id,referred_to_merchant_id,rule_version,eligibility_snapshot
ON transaction_referral_rewards
WHEN (NEW.id IS NOT OLD.id
   OR NEW.beneficiary_merchant_id IS NOT OLD.beneficiary_merchant_id
   OR NEW.referred_to_merchant_id IS NOT OLD.referred_to_merchant_id
   OR NEW.rule_version IS NOT OLD.rule_version
   OR NEW.eligibility_snapshot IS NOT OLD.eligibility_snapshot)
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id,NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN
  SELECT RAISE(ABORT,'v2 transaction referral beneficiary and eligibility evidence are immutable');
END;

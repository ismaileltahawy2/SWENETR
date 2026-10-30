-- A valid reserve reclassification is not enough: the reward beneficiary must
-- also appear in the immutable verified attribution snapshot for this settlement.
-- This restricts writes to evidence-backed candidates without deciding the
-- owner-approved entitlement rule among original/receiving route participants.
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
      SELECT 1 FROM json_each(s.attribution_snapshot,'$.ancestry.userIds') u
      WHERE u.type='text' AND u.value=NEW.beneficiary_user_id
    )
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward beneficiary must exist in the verified settlement ancestry snapshot');
END;

CREATE TRIGGER trg_transaction_referral_reward_beneficiary_in_snapshot
BEFORE INSERT ON transaction_referral_rewards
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
    AND rc.destination_kind='transaction_referral_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral'
    AND s.status='preparing'
    AND json_extract(s.attribution_snapshot,'$.schemaVersion')=2
    AND (
      EXISTS (
        SELECT 1 FROM json_each(s.attribution_snapshot,'$.transactionReferral.merchantIds') m
        WHERE m.type='text' AND m.value=NEW.beneficiary_merchant_id
      )
      OR EXISTS (
        SELECT 1 FROM json_each(s.attribution_snapshot,'$.transactionReferral.routeParticipants') p
        WHERE json_extract(p.value,'$.originalMerchantId')=NEW.beneficiary_merchant_id
           OR json_extract(p.value,'$.receivingMerchantId')=NEW.beneficiary_merchant_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward beneficiary must exist in the verified settlement route evidence snapshot');
END;

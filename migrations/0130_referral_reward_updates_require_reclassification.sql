-- Held v2 referral rewards must retain the exact reserve reclassification
-- invariant on updates as well as inserts. A post-insert edit must not bypass
-- the append-only reclassification ledger or alter its destination amount.
CREATE TRIGGER trg_referral_tree_reward_update_requires_reclassification
BEFORE UPDATE OF allocation_id, order_id, amount_minor, currency ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=OLD.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='referral_tree_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='referral_tree'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 referral tree reward update requires an exact reserve reclassification');
END;

CREATE TRIGGER trg_transaction_referral_reward_update_requires_reclassification
BEFORE UPDATE OF allocation_id, order_id, amount_minor, currency ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=OLD.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='transaction_referral_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 transaction referral reward update requires an exact reserve reclassification');
END;


-- Reward identity is immutable after accrual. Moving a row to another allocation
-- would otherwise let an update satisfy a different allocation's reclassification
-- while removing the original reward from its held reserve's accounting.
CREATE TRIGGER trg_referral_tree_reward_identity_immutable
BEFORE UPDATE OF id, allocation_id, order_id, currency ON referral_tree_rewards
WHEN NEW.id IS NOT OLD.id
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.currency IS NOT OLD.currency
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward identity is immutable');
END;

CREATE TRIGGER trg_transaction_referral_reward_identity_immutable
BEFORE UPDATE OF id, allocation_id, order_id, currency ON transaction_referral_rewards
WHEN NEW.id IS NOT OLD.id
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.currency IS NOT OLD.currency
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward identity is immutable');
END;

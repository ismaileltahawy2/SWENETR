-- Prevent a held TAHAWY entitlement from being both aggregated and later released
-- through the legacy reward-status workflow. This is a ledger-choice lock only;
-- it does not make the aggregation payable or authorize any money movement.

CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_claim_requires_held_source
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND NOT EXISTS (
   SELECT 1 FROM referral_tree_rewards r
   WHERE NEW.source_entitlement_type = 'referral_tree_reward'
     AND r.id = NEW.source_entitlement_id
     AND r.beneficiary_user_id = NEW.account_user_id
     AND r.status = 'held'
   UNION ALL
   SELECT 1 FROM association_reward_tahawy r
   WHERE NEW.source_entitlement_type = 'association_reward_tahawy'
     AND r.id = NEW.source_entitlement_id
     AND r.merchant_id = NEW.account_user_id
     AND r.status = 'held'
 )
 AND NOT EXISTS (
   SELECT 1 FROM referral_tree_rewards r
   WHERE NEW.source_entitlement_type = 'referral_tree_reward'
     AND r.id = NEW.source_entitlement_id
     AND r.status IN ('cancelled','reversed')
   UNION ALL
   SELECT 1 FROM association_reward_tahawy r
   WHERE NEW.source_entitlement_type = 'association_reward_tahawy'
     AND r.id = NEW.source_entitlement_id
     AND r.status = 'reversed'
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim requires a held source entitlement');
END;
-- Once claimed into the aggregation book, the same source cannot progress into
-- eligible/payable/paid status in the existing reward ledger. Any future transfer
-- must be a separately designed and approved atomic workflow.
CREATE TRIGGER IF NOT EXISTS trg_referral_reward_no_release_after_tahawy_aggregation
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN NEW.status IN ('eligible','payable','paid')
 AND EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries b
   WHERE b.entry_kind = 'claim'
     AND b.source_entitlement_type = 'referral_tree_reward'
     AND b.source_entitlement_id = OLD.id
 )
BEGIN
  SELECT RAISE(ABORT, 'referral reward is reserved in TAHAWY aggregation book');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_no_release_after_tahawy_aggregation
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN NEW.status IN ('eligible','payable','paid')
 AND EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries b
   WHERE b.entry_kind = 'claim'
     AND b.source_entitlement_type = 'association_reward_tahawy'
     AND b.source_entitlement_id = OLD.id
 )
BEGIN
  SELECT RAISE(ABORT, 'Association reward is reserved in TAHAWY aggregation book');
END;

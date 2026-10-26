-- Once a source entitlement has been claimed for TAHAWY aggregation, terminal
-- source-state changes must be accompanied by an immutable compensating reversal.
-- Insert the exact reversal first, then update the source state in the same
-- transaction. This prevents a later source reversal from leaving a live claim.
CREATE TRIGGER IF NOT EXISTS trg_referral_tahawy_claim_requires_compensation
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN NEW.status IN ('cancelled', 'reversed')
 AND OLD.status IS NOT NEW.status
 AND EXISTS (
   SELECT 1
   FROM tahawy_aggregation_book_entries claim
   WHERE claim.entry_kind = 'claim'
     AND claim.source_entitlement_type = 'referral_tree_reward'
     AND claim.source_entitlement_id = OLD.id
     AND NOT EXISTS (
       SELECT 1 FROM tahawy_aggregation_book_entries reversal
       WHERE reversal.entry_kind = 'reversal'
         AND reversal.compensates_entry_id = claim.id
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim requires a compensating reversal before source cancellation or reversal');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_claim_requires_compensation
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN NEW.status = 'reversed'
 AND OLD.status IS NOT NEW.status
 AND EXISTS (
   SELECT 1
   FROM tahawy_aggregation_book_entries claim
   WHERE claim.entry_kind = 'claim'
     AND claim.source_entitlement_type = 'association_reward_tahawy'
     AND claim.source_entitlement_id = OLD.id
     AND NOT EXISTS (
       SELECT 1 FROM tahawy_aggregation_book_entries reversal
       WHERE reversal.entry_kind = 'reversal'
         AND reversal.compensates_entry_id = claim.id
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim requires a compensating reversal before source reversal');
END;

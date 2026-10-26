-- A source entitlement that has been cancelled or reversed cannot be selected
-- for TAHAWY aggregation, even if its immutable amount and owner still match.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_source_not_terminal
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND (
   (
     NEW.source_entitlement_type = 'referral_tree_reward'
     AND EXISTS (
       SELECT 1 FROM referral_tree_rewards r
       WHERE r.id = NEW.source_entitlement_id
         AND r.status IN ('cancelled', 'reversed')
     )
   )
   OR
   (
     NEW.source_entitlement_type = 'association_reward_tahawy'
     AND EXISTS (
       SELECT 1 FROM association_reward_tahawy r
       WHERE r.id = NEW.source_entitlement_id
         AND r.status = 'reversed'
     )
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation cannot claim a cancelled or reversed source entitlement');
END;

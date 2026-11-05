-- Replace the permissive 0116 reservation predicate with a fail-closed source check.
-- A claim must resolve to the declared source family, exact beneficiary/account,
-- and a source row whose status is exactly held. Missing, mismatched, cancelled,
-- and reversed source rows are all rejected. This records no payout or conversion.
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_claim_requires_held_source;

CREATE TRIGGER trg_tahawy_aggregation_claim_requires_held_source
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND COALESCE((
   (
     NEW.source_entitlement_type = 'referral_tree_reward'
     AND EXISTS (
       SELECT 1
       FROM referral_tree_rewards r
       WHERE r.id = NEW.source_entitlement_id
         AND r.beneficiary_user_id = NEW.account_user_id
         AND r.status = 'held'
     )
   )
   OR
   (
     NEW.source_entitlement_type = 'association_reward_tahawy'
     AND EXISTS (
       SELECT 1
       FROM association_reward_tahawy r
       WHERE r.id = NEW.source_entitlement_id
         AND r.merchant_id = NEW.account_user_id
         AND r.status = 'held'
     )
   )
 ), 0) = 0
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim requires exact held source beneficiary');
END;

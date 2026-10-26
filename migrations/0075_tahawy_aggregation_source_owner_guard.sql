-- A TAHAWY aggregation claim must reference a real source entitlement owned by
-- the same account, with the exact TAHAWY amount and source currency.
-- The book records route choice only; it must not manufacture an entitlement.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_claim_source_owner_amount
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND NOT (
   (
     NEW.source_entitlement_type = 'referral_tree_reward'
     AND EXISTS (
       SELECT 1 FROM referral_tree_rewards r
       WHERE r.id = NEW.source_entitlement_id
         AND r.beneficiary_user_id = NEW.account_user_id
         AND r.amount_tahawy = NEW.amount_tahawy
         AND r.currency = NEW.source_currency
         AND (NEW.source_amount_minor IS NULL OR NEW.source_amount_minor = CAST(r.amount_minor AS TEXT))
     )
   )
   OR
   (
     NEW.source_entitlement_type = 'association_reward_tahawy'
     AND EXISTS (
       SELECT 1 FROM association_reward_tahawy r
       WHERE r.id = NEW.source_entitlement_id
         AND r.merchant_id = NEW.account_user_id
         AND r.amount_tahawy = NEW.amount_tahawy
         AND r.currency = NEW.source_currency
     )
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim must match an existing beneficiary-owned source entitlement');
END;

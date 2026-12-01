-- Require the immutable Referral Tree source snapshot to match the claim.
-- This protects the database boundary against direct/malformed claim inserts;
-- the API continues to perform authenticated ownership and precision checks.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_referral_claim_exact_source
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND NEW.source_entitlement_type = 'referral_tree_reward'
 AND NOT EXISTS (
   SELECT 1
   FROM referral_tree_rewards source
   WHERE source.id = NEW.source_entitlement_id
     AND source.beneficiary_user_id = NEW.account_user_id
     AND source.status = 'held'
     AND source.amount_tahawy = NEW.amount_tahawy
     AND CAST(source.amount_minor AS TEXT) = NEW.source_amount_minor
     AND source.currency = NEW.source_currency
     AND source.source_minor_digits = NEW.source_minor_digits
 )
BEGIN
  SELECT RAISE(ABORT, 'Referral Tree TAHAWY aggregation claim must match its exact held source snapshot');
END;

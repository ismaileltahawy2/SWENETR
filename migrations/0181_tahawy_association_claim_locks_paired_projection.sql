-- Bind an Association TAHAWY aggregation claim to the exact held minor-unit
-- projection at the database boundary. The API performs the same checks, but a
-- database trigger is required to close the read-then-insert race.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_association_claim_exact_pair
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND NEW.source_entitlement_type = 'association_reward_tahawy'
 AND NOT EXISTS (
   SELECT 1
   FROM association_reward_tahawy tahawy
   JOIN association_pool_rewards minor
     ON minor.allocation_id = tahawy.allocation_id
    AND minor.order_id = tahawy.order_id
    AND minor.merchant_id = tahawy.merchant_id
    AND minor.currency = tahawy.currency
   WHERE tahawy.id = NEW.source_entitlement_id
     AND tahawy.merchant_id = NEW.account_user_id
     AND tahawy.status = 'held'
     AND tahawy.amount_tahawy = NEW.amount_tahawy
     AND tahawy.currency = NEW.source_currency
     AND minor.status = 'held'
     AND minor.currency = NEW.source_currency
     AND CAST(minor.amount_minor AS TEXT) = NEW.source_amount_minor
 )
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY aggregation claim requires the exact held paired minor-unit projection');
END;

-- A claimed Association entitlement reserves both projections. The paired
-- minor-unit row cannot leave held until a separately reviewed atomic paired
-- compensation workflow exists. Existing terminal-state and payout guards
-- remain in force; this closes other status-transition paths as well.
CREATE TRIGGER IF NOT EXISTS trg_association_minor_reward_no_transition_after_tahawy_claim
BEFORE UPDATE OF status ON association_pool_rewards
WHEN OLD.status = 'held'
 AND NEW.status IS NOT OLD.status
 AND EXISTS (
   SELECT 1
   FROM association_reward_tahawy tahawy
   JOIN tahawy_aggregation_book_entries claim
     ON claim.entry_kind = 'claim'
    AND claim.source_entitlement_type = 'association_reward_tahawy'
    AND claim.source_entitlement_id = tahawy.id
   WHERE tahawy.allocation_id = OLD.allocation_id
     AND tahawy.order_id = OLD.order_id
     AND tahawy.merchant_id = OLD.merchant_id
     AND tahawy.currency = OLD.currency
     AND tahawy.status = 'held'
     AND NOT EXISTS (
       SELECT 1
       FROM tahawy_aggregation_book_entries reversal
       WHERE reversal.entry_kind = 'reversal'
         AND reversal.compensates_entry_id = claim.id
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'Association minor-unit reward is reserved by an active TAHAWY aggregation claim');
END;

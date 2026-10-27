-- A route-choice claim is permitted only for a finalized fulfilled sale.
-- This is a database guard in addition to server-side authorization; it does not
-- issue SWENETR, settle live currency, or change any historical ledger row.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_claim_requires_fulfilled_order
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND NOT EXISTS (
   SELECT 1
   FROM orders o
   JOIN referral_tree_rewards r
     ON NEW.source_entitlement_type = 'referral_tree_reward'
    AND r.id = NEW.source_entitlement_id
    AND r.order_id = o.id
   WHERE o.status = 'fulfilled'
   UNION ALL
   SELECT 1
   FROM orders o
   JOIN association_reward_tahawy r
     ON NEW.source_entitlement_type = 'association_reward_tahawy'
    AND r.id = NEW.source_entitlement_id
    AND r.order_id = o.id
   WHERE o.status = 'fulfilled'
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim requires a fulfilled source order');
END;

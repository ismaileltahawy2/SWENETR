-- New aggregation claims must preserve the exact legacy minor-unit amount
-- associated with their source entitlement. The source currency and precision
-- remain separately recorded; this guard does not enable conversion or payout.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_claim_requires_source_amount
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND (
   NEW.source_amount_minor IS NULL
   OR NOT (
     (
       NEW.source_entitlement_type = 'referral_tree_reward'
       AND EXISTS (
         SELECT 1
         FROM referral_tree_rewards r
         WHERE r.id = NEW.source_entitlement_id
           AND CAST(r.amount_minor AS TEXT) = NEW.source_amount_minor
           AND r.currency = NEW.source_currency
       )
     )
     OR
     (
       NEW.source_entitlement_type = 'association_reward_tahawy'
       AND EXISTS (
         SELECT 1
         FROM association_reward_tahawy r
         JOIN association_pool_rewards p
           ON p.allocation_id = r.allocation_id
          AND p.order_id = r.order_id
          AND p.merchant_id = r.merchant_id
          AND p.currency = r.currency
         WHERE r.id = NEW.source_entitlement_id
           AND CAST(p.amount_minor AS TEXT) = NEW.source_amount_minor
           AND p.currency = NEW.source_currency
       )
     )
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim must preserve its exact source minor amount and currency');
END;

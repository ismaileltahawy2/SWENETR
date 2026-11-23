-- TAHAWY may be a positive fractional entitlement even when its beneficiary's
-- live-currency minor-unit Association share is zero. Preserve exact source
-- provenance while allowing a canonical zero minor-unit snapshot only when no
-- matching minor reward exists for that same allocation/order/beneficiary.

DROP TRIGGER IF EXISTS trg_tahawy_aggregation_claim_requires_source_amount;
CREATE TRIGGER trg_tahawy_aggregation_claim_requires_source_amount
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (
   NEW.source_amount_minor IS NULL
   OR NOT (
     (
       NEW.source_entitlement_type='referral_tree_reward'
       AND EXISTS (
         SELECT 1 FROM referral_tree_rewards r
         WHERE r.id=NEW.source_entitlement_id
           AND CAST(r.amount_minor AS TEXT)=NEW.source_amount_minor
           AND r.currency=NEW.source_currency
       )
     )
     OR
     (
       NEW.source_entitlement_type='association_reward_tahawy'
       AND EXISTS (
         SELECT 1 FROM association_reward_tahawy r
         WHERE r.id=NEW.source_entitlement_id
           AND r.merchant_id=NEW.account_user_id
           AND r.amount_tahawy=NEW.amount_tahawy
           AND r.currency=NEW.source_currency
           AND (
             EXISTS (
               SELECT 1 FROM association_pool_rewards p
               WHERE p.allocation_id=r.allocation_id
                 AND p.order_id=r.order_id
                 AND p.merchant_id=r.merchant_id
                 AND p.matched_product_id=r.matched_product_id
                 AND p.currency=r.currency
                 AND CAST(p.amount_minor AS TEXT)=NEW.source_amount_minor
             )
             OR (
               NEW.source_amount_minor='0'
               AND NOT EXISTS (
                 SELECT 1 FROM association_pool_rewards p
                 WHERE p.allocation_id=r.allocation_id
                   AND p.order_id=r.order_id
                   AND p.merchant_id=r.merchant_id
               )
             )
           )
       )
     )
     OR
     (
       NEW.source_entitlement_type='referral_v3_settlement_line'
       AND EXISTS (
         SELECT 1 FROM commission_referral_v3_settlement_lines l
         JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
         WHERE l.id=NEW.source_entitlement_id
           AND l.disposition='reward'
           AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
           AND l.amount_tahawy=NEW.amount_tahawy
           AND s.currency=NEW.source_currency
       )
     )
     OR
     (
       NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
       AND NEW.source_amount_minor='0'
       AND EXISTS (
         SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
         JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
         WHERE l.id=NEW.source_entitlement_id AND l.disposition='reward'
           AND l.amount_tahawy=NEW.amount_tahawy AND s.currency=NEW.source_currency
           AND s.status='committed'
       )
     )
   )
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY aggregation claim must preserve its exact source minor amount and currency');
END;

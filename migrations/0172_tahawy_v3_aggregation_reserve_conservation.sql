-- A V3 TAHAWY aggregation claim must not rely only on the reserve's
-- identity/status. Reconcile the still-held referral reserve against both immutable
-- source pools at the SQL boundary, including direct writes that bypass the API.
CREATE TRIGGER trg_tahawy_v3_aggregation_reserve_conservation
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NEW.source_entitlement_type='referral_v3_settlement_line'
 AND NOT EXISTS (
   SELECT 1
   FROM commission_referral_v3_settlement_lines l
   JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
   JOIN commission_reserves r
     ON r.id=s.reserve_id
    AND r.allocation_id=s.allocation_id
    AND r.bucket_key='referral'
    AND r.reason='held_for_review'
    AND r.status='reserved'
    AND r.amount_minor=s.vertical_source_pool_minor+s.horizontal_source_pool_minor
   WHERE l.id=NEW.source_entitlement_id
     AND l.disposition='reward'
     AND l.recipient_id=NEW.account_user_id
     AND l.amount_tahawy=NEW.amount_tahawy
     AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
     AND s.status='committed'
 )
BEGIN
  SELECT RAISE(ABORT,'V3 TAHAWY aggregation requires the exact conserved referral reserve to remain held');
END;

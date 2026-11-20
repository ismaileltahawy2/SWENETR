-- A TAHAWY-only source is compensable only when it is genuinely cashless.
-- Block claiming it if any referral reserve exists for the same allocation, matching
-- the compensation source guard so a claimed source can never become unreturnable.
CREATE TRIGGER trg_tahawy_only_claim_requires_cashless_allocation
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
 AND EXISTS (
   SELECT 1
   FROM commission_referral_v3_tahawy_only_settlement_lines l
   JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
   JOIN commission_reserves cr
     ON cr.allocation_id=s.allocation_id
    AND cr.bucket_key='referral'
   WHERE l.id=NEW.source_entitlement_id
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY-only aggregation claim requires an allocation with no referral cash reserve');
END;

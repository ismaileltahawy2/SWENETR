-- Once a V3 reward line is claimed into the TAHAWY aggregation book,
-- its source referral reserve must remain intact. The claim is a mutually
-- exclusive route choice, not a payout; reserve release/reclassification must
-- wait for an explicitly reviewed compensating workflow.
CREATE TRIGGER trg_tahawy_v3_aggregation_locks_referral_reserve_update
BEFORE UPDATE OF status,amount_minor,bucket_key,reason,allocation_id ON commission_reserves
WHEN EXISTS (
  SELECT 1
  FROM commission_referral_v3_settlements s
  JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id
  JOIN tahawy_aggregation_book_entries b
    ON b.source_entitlement_type='referral_v3_settlement_line'
   AND b.source_entitlement_id=l.id
   AND b.entry_kind='claim'
  WHERE s.reserve_id=OLD.id
)
AND (
  NEW.status IS NOT 'reserved'
  OR NEW.bucket_key IS NOT 'referral'
  OR NEW.reason IS NOT 'held_for_review'
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.amount_minor IS NOT (
    SELECT s.vertical_source_pool_minor+s.horizontal_source_pool_minor
    FROM commission_referral_v3_settlements s
    WHERE s.reserve_id=OLD.id
  )
)
BEGIN
  SELECT RAISE(ABORT,'V3 referral reserve is locked by a TAHAWY aggregation claim; use a reviewed compensating workflow');
END;

CREATE TRIGGER trg_tahawy_v3_aggregation_locks_referral_reserve_delete
BEFORE DELETE ON commission_reserves
WHEN EXISTS (
  SELECT 1
  FROM commission_referral_v3_settlements s
  JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id
  JOIN tahawy_aggregation_book_entries b
    ON b.source_entitlement_type='referral_v3_settlement_line'
   AND b.source_entitlement_id=l.id
   AND b.entry_kind='claim'
  WHERE s.reserve_id=OLD.id
)
BEGIN
  SELECT RAISE(ABORT,'V3 referral reserve is locked by a TAHAWY aggregation claim and cannot be deleted');
END;

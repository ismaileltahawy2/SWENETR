-- A V3 TAHAWY claim must be backed by the independent TAHAWY hold as well
-- as the still-held cash reserve. The source line -> settlement -> hold chain is
-- immutable; reversals must continue to compensate the exact original claim.
DROP TRIGGER IF EXISTS trg_tahawy_v3_aggregation_reserve_conservation;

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
   JOIN commission_referral_v3_tahawy_holds h
     ON h.id=s.tahawy_hold_id
    AND h.status='held'
    AND h.enrollment_id=s.enrollment_id
    AND h.evidence_snapshot_id=s.evidence_snapshot_id
    AND h.allocation_id=s.allocation_id
    AND h.order_id=s.order_id
    AND h.policy_version=s.policy_version
    AND h.vertical_source_pool_tahawy=s.vertical_source_pool_tahawy
    AND h.horizontal_source_pool_tahawy=s.horizontal_source_pool_tahawy
   JOIN commission_referral_v3_tahawy_hold_lines hl
     ON hl.hold_id=h.id
    AND hl.source_mechanism=l.source_mechanism_tahawy
    AND hl.amount_tahawy=CASE l.source_mechanism_tahawy
      WHEN 'vertical' THEN h.vertical_source_pool_tahawy
      ELSE h.horizontal_source_pool_tahawy
    END
   WHERE l.id=NEW.source_entitlement_id
     AND l.disposition='reward'
     AND l.recipient_id=NEW.account_user_id
     AND l.amount_tahawy=NEW.amount_tahawy
     AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
     AND s.currency=NEW.source_currency
     AND s.status='committed'
 )
BEGIN
  SELECT RAISE(ABORT,'V3 TAHAWY aggregation requires the exact held TAHAWY source pool and its conserved referral cash reserve');
END;

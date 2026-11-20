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

-- Close the opposite ordering/race: once a TAHAWY-only source has been claimed,
-- the same allocation must not later acquire a referral cash reserve.
CREATE TRIGGER trg_commission_reserve_no_cashless_tahawy_claim
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND EXISTS (
   SELECT 1
   FROM tahawy_aggregation_book_entries b
   JOIN commission_referral_v3_tahawy_only_settlement_lines l
     ON l.id=b.source_entitlement_id
   JOIN commission_referral_v3_tahawy_only_settlements s
     ON s.id=l.settlement_id
   WHERE b.entry_kind='claim'
     AND b.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
     AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id)
     AND s.allocation_id=NEW.allocation_id
 )
BEGIN
  SELECT RAISE(ABORT,'referral cash reserve cannot be added to an allocation with a TAHAWY-only aggregation claim');
END;

CREATE TRIGGER trg_commission_reserve_update_no_cashless_tahawy_claim
BEFORE UPDATE OF allocation_id,bucket_key ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND EXISTS (
   SELECT 1
   FROM tahawy_aggregation_book_entries b
   JOIN commission_referral_v3_tahawy_only_settlement_lines l
     ON l.id=b.source_entitlement_id
   JOIN commission_referral_v3_tahawy_only_settlements s
     ON s.id=l.settlement_id
   WHERE b.entry_kind='claim'
     AND b.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
     AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id)
     AND s.allocation_id=NEW.allocation_id
 )
BEGIN
  SELECT RAISE(ABORT,'referral cash reserve cannot be assigned to an allocation with a TAHAWY-only aggregation claim');
END;

-- Expose pre-existing rows that predate this guard instead of silently rewriting
-- historical claims. Operators can inspect these conflicts before any remediation.
CREATE VIEW tahawy_only_claim_referral_reserve_conflicts AS
SELECT
  b.id AS claim_entry_id,
  b.account_user_id,
  b.source_entitlement_id,
  s.id AS settlement_id,
  s.allocation_id,
  cr.id AS reserve_id,
  cr.status AS reserve_status,
  cr.amount_minor AS reserve_amount_minor
FROM tahawy_aggregation_book_entries b
JOIN commission_referral_v3_tahawy_only_settlement_lines l
  ON l.id=b.source_entitlement_id
JOIN commission_referral_v3_tahawy_only_settlements s
  ON s.id=l.settlement_id
JOIN commission_reserves cr
  ON cr.allocation_id=s.allocation_id
 AND cr.bucket_key='referral'
WHERE b.entry_kind='claim'
  AND b.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
  AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id);

-- Preserve visibility of pre-existing conflicts: a conflicting referral reserve
-- cannot be deleted or reclassified away from the allocation while its claim exists.
-- Historical remediation must use an explicit, separately audited correction path.
CREATE TRIGGER trg_commission_reserve_delete_conflicting_tahawy_claim
BEFORE DELETE ON commission_reserves
WHEN OLD.bucket_key='referral'
 AND EXISTS (
   SELECT 1
   FROM tahawy_aggregation_book_entries b
   JOIN commission_referral_v3_tahawy_only_settlement_lines l
     ON l.id=b.source_entitlement_id
   JOIN commission_referral_v3_tahawy_only_settlements s
     ON s.id=l.settlement_id
   WHERE b.entry_kind='claim'
     AND b.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
     AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id)
     AND s.allocation_id=OLD.allocation_id
 )
BEGIN
  SELECT RAISE(ABORT,'conflicting referral reserve cannot be deleted while a TAHAWY-only claim exists');
END;

CREATE TRIGGER trg_commission_reserve_reclassify_conflicting_tahawy_claim
BEFORE UPDATE OF allocation_id,bucket_key ON commission_reserves
WHEN OLD.bucket_key='referral'
 AND EXISTS (
   SELECT 1
   FROM tahawy_aggregation_book_entries b
   JOIN commission_referral_v3_tahawy_only_settlement_lines l
     ON l.id=b.source_entitlement_id
   JOIN commission_referral_v3_tahawy_only_settlements s
     ON s.id=l.settlement_id
   WHERE b.entry_kind='claim'
     AND b.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
     AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id)
     AND s.allocation_id=OLD.allocation_id
 )
BEGIN
  SELECT RAISE(ABORT,'conflicting referral reserve cannot be reclassified while a TAHAWY-only claim exists');
END;

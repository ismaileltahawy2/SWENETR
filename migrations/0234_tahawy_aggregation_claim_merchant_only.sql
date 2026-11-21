-- TAHAWY aggregation claims are merchant-only. Customers are purchasers,
-- not commission/referral beneficiaries, even if legacy source rows exist.
-- This database guard complements the authenticated API role check.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_claim_merchant_only
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND NOT EXISTS (
   SELECT 1 FROM users u
   WHERE u.id = NEW.account_user_id
     AND u.role = 'merchant'
 )
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY aggregation claim requires merchant account');
END;

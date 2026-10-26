-- Referral reward rows are financial ledger facts. Deleting one would erase
-- entitlement/audit history and make the aggregate share appear available again.
-- Corrections must use reviewed compensating entries, not destructive deletes.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_rewards_no_delete
BEFORE DELETE ON referral_tree_rewards
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward ledger entries cannot be deleted; use reviewed compensating entries');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_rewards_no_delete
BEFORE DELETE ON transaction_referral_rewards
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward ledger entries cannot be deleted; use reviewed compensating entries');
END;

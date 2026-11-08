-- Fail closed on direct creation of terminal financial source rows.
-- Existing historical rows are preserved; this migration runs after 0150's
-- Transaction Referral table rebuild and all prior backfill/copy migrations.
-- First terminal transitions for Transaction Referral and component accruals
-- remain blocked until their source-family compensation workflows are reviewed.
-- This does not alter the existing claim-scoped 0079 Referral/Association contract.

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_no_terminal_insert
BEFORE INSERT ON referral_tree_rewards
WHEN NEW.status IN ('cancelled','reversed')
BEGIN
  SELECT RAISE(ABORT, 'referral tree rewards must be created held; terminal insertion requires reviewed reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_no_terminal_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.status IN ('cancelled','reversed')
BEGIN
  SELECT RAISE(ABORT, 'transaction referral rewards must be created held; terminal insertion requires reviewed reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_no_unreviewed_terminal_update
BEFORE UPDATE OF status ON transaction_referral_rewards
WHEN NEW.status IN ('cancelled','reversed')
 AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'transaction referral rewards cannot be cancelled or reversed before reviewed compensation controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_reversed_insert
BEFORE INSERT ON association_reward_tahawy
WHEN NEW.status='reversed'
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association rewards must be created held; terminal insertion requires paired reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_no_reversed_insert
BEFORE INSERT ON commission_component_accruals
WHEN NEW.status='reversed'
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accruals must be created held; terminal insertion requires reviewed reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_component_accrual_no_unreviewed_reversal
BEFORE UPDATE OF status ON commission_component_accruals
WHEN NEW.status='reversed'
 AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY component accruals cannot be reversed before reviewed compensation controls exist');
END;

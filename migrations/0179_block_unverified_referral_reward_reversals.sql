-- Referral reward statuses are financial state, not free-form metadata.
-- A future compensating reversal workflow must be explicitly designed and audited
-- before a reward can be marked cancelled or reversed. This guard deliberately
-- blocks status-only changes; it does not move funds or alter entitlement history.
CREATE TRIGGER trg_referral_tree_reward_reversal_requires_compensation_workflow
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN NEW.status IN ('cancelled','reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'referral reward reversal requires an approved compensating workflow; status-only reversal is blocked');
END;

CREATE TRIGGER trg_transaction_referral_reward_reversal_requires_compensation_workflow
BEFORE UPDATE OF status ON transaction_referral_rewards
WHEN NEW.status IN ('cancelled','reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'referral reward reversal requires an approved compensating workflow; status-only reversal is blocked');
END;

CREATE TRIGGER trg_referral_tree_reward_reversal_status_insert_guard
BEFORE INSERT ON referral_tree_rewards
WHEN NEW.status IN ('cancelled','reversed')
BEGIN
  SELECT RAISE(ABORT, 'referral reward reversal requires an approved compensating workflow; status-only reversal is blocked');
END;

CREATE TRIGGER trg_transaction_referral_reward_reversal_status_insert_guard
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.status IN ('cancelled','reversed')
BEGIN
  SELECT RAISE(ABORT, 'referral reward reversal requires an approved compensating workflow; status-only reversal is blocked');
END;

CREATE TRIGGER trg_referral_tree_reward_reversal_terminal_state_immutable
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN OLD.status IN ('cancelled','reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'cancelled or reversed referral reward states are terminal and immutable');
END;

CREATE TRIGGER trg_transaction_referral_reward_reversal_terminal_state_immutable
BEFORE UPDATE OF status ON transaction_referral_rewards
WHEN OLD.status IN ('cancelled','reversed')
  AND NEW.status IS NOT OLD.status
BEGIN
  SELECT RAISE(ABORT, 'cancelled or reversed referral reward states are terminal and immutable');
END;

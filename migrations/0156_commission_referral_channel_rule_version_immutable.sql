-- The referral channel policy is part of the immutable allocation snapshot.
-- A later code release must never reinterpret an already-created allocation.
CREATE TRIGGER trg_commission_referral_channel_rule_version_immutable
BEFORE UPDATE OF referral_channel_rule_version ON commission_allocations
WHEN NEW.referral_channel_rule_version IS NOT OLD.referral_channel_rule_version
BEGIN
  SELECT RAISE(ABORT, 'commission referral channel rule version is immutable');
END;

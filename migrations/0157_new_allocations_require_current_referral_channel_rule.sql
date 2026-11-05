-- V1 is retained solely as the read/replay interpretation for rows that
-- predate the channel-policy rollout. Every new allocation must explicitly
-- opt into the current verified-single-path policy.
CREATE TRIGGER trg_commission_allocations_require_current_referral_channel_rule
BEFORE INSERT ON commission_allocations
WHEN NEW.referral_channel_rule_version <> 'referral-channel-v2-full-share-to-sole-verified-path'
BEGIN
  SELECT RAISE(ABORT, 'new commission allocations must use the current referral channel rule');
END;

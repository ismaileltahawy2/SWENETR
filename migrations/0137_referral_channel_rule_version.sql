-- Version the referral-channel allocation independently from the unchanged
-- 50/20/20/10 commission split. Historical allocations retain fixed 10% + 10%;
-- new fulfillments use the approved sole-verified-path 20% rule.
ALTER TABLE commission_allocations
ADD COLUMN referral_channel_rule_version TEXT NOT NULL
DEFAULT 'referral-channel-v1-fixed-10-10'
CHECK (referral_channel_rule_version IN (
  'referral-channel-v1-fixed-10-10',
  'referral-channel-v2-full-share-to-sole-verified-path'
));

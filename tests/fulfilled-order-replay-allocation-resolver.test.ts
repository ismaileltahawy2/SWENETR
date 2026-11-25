import { expect, test } from "bun:test";
import { resolveLegacyFulfilledReplayAllocation } from "../src/lib/commerce/fulfilled-order-replay-allocation-resolver";
import { calculateFixedCommissionComponents } from "../src/lib/commerce/commission-allocation";
import { splitCommissionTahawy } from "../src/lib/commerce/commission-tahawy";
import { REFERRAL_DISTRIBUTION_POLICY_V1, REFERRAL_DISTRIBUTION_POLICY_V2 } from "../src/lib/commerce/referral-channel-allocation";

const baseExpected = calculateFixedCommissionComponents(100);
const baseExpectedTahawy = splitCommissionTahawy(10_000n);

test("legacy V1 replay preserves its fixed referral components without V2-only transfer", () => {
  const result = resolveLegacyFulfilledReplayAllocation({
    policyVersion: REFERRAL_DISTRIBUTION_POLICY_V1,
    baseExpected,
    baseExpectedTahawy,
    availability: { treeAvailable: true, transactionAvailable: false, evidenceVerified: true },
    referralChannelRuleVersion: "referral-channel-v1-fixed-10-10",
  });

  expect(result.expected.referralTreeShareMinor).toBe(20);
  expect(result.expected.transactionReferralShareMinor).toBe(0);
  expect(result.expectedTahawy.referralTreeTahawy).toBe(2_000n);
  expect(result.expectedTahawy.transactionReferralTahawy).toBe(2_000n);
});

test("legacy replay does not redistribute when the channel evidence is not verified", () => {
  const result = resolveLegacyFulfilledReplayAllocation({
    policyVersion: REFERRAL_DISTRIBUTION_POLICY_V1,
    baseExpected,
    baseExpectedTahawy,
    availability: { treeAvailable: true, transactionAvailable: false, evidenceVerified: false },
    referralChannelRuleVersion: "referral-channel-v1-fixed-10-10",
  });

  expect(result.expected.referralTreeShareMinor).toBe(20);
  expect(result.expected.transactionReferralShareMinor).toBe(20);
  expect(result.expectedTahawy.referralTreeTahawy).toBe(2_000n);
  expect(result.expectedTahawy.transactionReferralTahawy).toBe(2_000n);
});

test("V2 channel-rule snapshots enable their versioned sole-path transfer during legacy replay", () => {
  const result = resolveLegacyFulfilledReplayAllocation({
    policyVersion: REFERRAL_DISTRIBUTION_POLICY_V1,
    baseExpected,
    baseExpectedTahawy,
    availability: { treeAvailable: true, transactionAvailable: false, evidenceVerified: true },
    referralChannelRuleVersion: "referral-channel-v2-full-share-to-sole-verified-path",
  });

  expect(result.expected.referralTreeShareMinor).toBe(40);
  expect(result.expected.transactionReferralShareMinor).toBe(0);
});

test("dual-vertical V2 order snapshots preserve independent referral pools regardless of channel availability", () => {
  const result = resolveLegacyFulfilledReplayAllocation({
    policyVersion: REFERRAL_DISTRIBUTION_POLICY_V2,
    baseExpected,
    baseExpectedTahawy,
    availability: { treeAvailable: false, transactionAvailable: true, evidenceVerified: true },
    referralChannelRuleVersion: "referral-channel-v1-fixed-10-10",
  });

  expect(result.expected.referralTreeShareMinor).toBe(20);
  expect(result.expected.transactionReferralShareMinor).toBe(20);
  expect(result.expectedTahawy.referralTreeTahawy).toBe(2_000n);
  expect(result.expectedTahawy.transactionReferralTahawy).toBe(2_000n);
});

import {
  resolveReferralDistributionMinorShares,
  resolveReferralDistributionTahawyShares,
  type ReferralChannelAvailability,
  type ReferralDistributionPolicyVersion,
} from "./referral-channel-allocation";
import { calculateFixedCommissionComponents } from "./commission-allocation";
import { splitCommissionTahawy } from "./commission-tahawy";

type ReplayBaseMinorComponents = ReturnType<typeof calculateFixedCommissionComponents>;
type ReplayBaseTahawyComponents = ReturnType<typeof splitCommissionTahawy>;

export function resolveLegacyFulfilledReplayAllocation(input: {
  policyVersion: ReferralDistributionPolicyVersion;
  baseExpected: ReplayBaseMinorComponents;
  baseExpectedTahawy: ReplayBaseTahawyComponents;
  availability: ReferralChannelAvailability;
  referralChannelRuleVersion: string;
}): {
  expected: ReplayBaseMinorComponents;
  expectedTahawy: ReplayBaseTahawyComponents;
} {
  const versionedAvailability = {
    ...input.availability,
    evidenceVerified: input.availability.evidenceVerified
      && input.referralChannelRuleVersion === "referral-channel-v2-full-share-to-sole-verified-path",
  };
  return {
    expected: {
      ...input.baseExpected,
      ...resolveReferralDistributionMinorShares(
        input.policyVersion,
        input.baseExpected.referralTreeShareMinor,
        input.baseExpected.transactionReferralShareMinor,
        versionedAvailability,
      ),
    },
    expectedTahawy: {
      ...input.baseExpectedTahawy,
      ...resolveReferralDistributionTahawyShares(
        input.policyVersion,
        input.baseExpectedTahawy.referralTreeTahawy,
        input.baseExpectedTahawy.transactionReferralTahawy,
        versionedAvailability,
      ),
    },
  };
}

import {
  calculateCommissionMinor,
  calculateFixedCommissionComponents,
} from "./commission-allocation";
import {
  calculateCommissionTahawy,
  splitCommissionTahawy,
} from "./commission-tahawy";
import {
  resolveReferralDistributionMinorShares,
  resolveReferralDistributionTahawyShares,
  type ReferralChannelAvailability,
} from "./referral-channel-allocation";

type ReferralDistributionPolicyVersion = Parameters<typeof resolveReferralDistributionMinorShares>[0];

/**
 * Pure, deterministic composition of the approved minor-unit and TAHAWY
 * commission components for one fulfillment attempt.
 *
 * Evidence loading and all persistence remain in the command coordinator.
 * This planner performs no I/O and does not alter the single atomic D1 batch.
 */
export function buildCommissionFulfillmentPlan(
  grossBasisMinor: number,
  policyVersion: ReferralDistributionPolicyVersion,
  channelAvailability: ReferralChannelAvailability,
  roundingSurplusMinorOverride?: number,
) {
  const commissionMinor = calculateCommissionMinor(grossBasisMinor);
  const roundingSurplusMinor = roundingSurplusMinorOverride ?? commissionMinor % 2;
  if (!Number.isSafeInteger(roundingSurplusMinor) || ![0, 1].includes(roundingSurplusMinor)
    || roundingSurplusMinor > commissionMinor) {
    throw new RangeError("rounding surplus must be zero or one minor unit within the commission total");
  }
  const distributableCommissionMinor = commissionMinor - roundingSurplusMinor;
  const baseAllocation = calculateFixedCommissionComponents(distributableCommissionMinor);
  const allocation = {
    ...baseAllocation,
    ...resolveReferralDistributionMinorShares(
      policyVersion,
      baseAllocation.referralTreeShareMinor,
      baseAllocation.transactionReferralShareMinor,
      channelAvailability,
    ),
  };
  const baseTahawyAllocation = splitCommissionTahawy(
    calculateCommissionTahawy(BigInt(grossBasisMinor)),
  );
  const tahawyAllocation = {
    ...baseTahawyAllocation,
    ...resolveReferralDistributionTahawyShares(
      policyVersion,
      baseTahawyAllocation.referralTreeTahawy,
      baseTahawyAllocation.transactionReferralTahawy,
      channelAvailability,
    ),
  };

  return { commissionMinor, roundingSurplusMinor, distributableCommissionMinor, baseAllocation, allocation, baseTahawyAllocation, tahawyAllocation };
}

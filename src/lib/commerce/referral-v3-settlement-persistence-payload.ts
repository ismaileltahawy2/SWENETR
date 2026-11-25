import {
  materializeReferralV3SourceAwareLines,
  type ReferralV3Mechanism,
  type ReferralV3SourceAwareLine,
} from "./referral-v3-source-attribution";
import type { ReferralV3SettlementLine } from "./referral-v3-settlement-plan";
import {
  REFERRAL_MECHANISM_POOL_RULE_V2,
  REGISTRATION_TREE_RULE_V1,
  REGISTRATION_TREE_RULE_V2,
  type RegistrationTreeRuleVersion,
} from "./registration-referral-weighting";

type TahawyPlanLine = {
  mechanism: ReferralV3Mechanism;
  subpath: "vertical_merchant" | "vertical_customer" | "horizontal_merchant" | null;
  recipientId: string | null;
  disposition: "reward" | "budget_surplus" | "held";
  dispositionReason: "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified";
  amountTahawy: string;
  depthFromRoot: number | null;
};

type MinorTransfer = {
  sourceMechanism: ReferralV3Mechanism;
  destinationMechanism: ReferralV3Mechanism;
  amountMinor: number;
} | null;

type TahawyTransfer = {
  sourceMechanism: ReferralV3Mechanism;
  destinationMechanism: ReferralV3Mechanism;
  amountTahawy: string;
} | null;

const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

export type ReferralV3SettlementPersistencePayload = {
  settlement: {
    id: string;
    preparedByUserId: string;
    enrollmentId: string;
    evidenceSnapshotId: string;
    reserveId: string;
    tahawyHoldId: string | null;
    allocationId: string;
    orderId: string;
    policyVersion: string;
    currency: string;
    verticalSourcePoolMinor: number;
    horizontalSourcePoolMinor: number;
    verticalSourcePoolTahawy: string;
    horizontalSourcePoolTahawy: string;
    planJson: string;
    planSha256: string;
    idempotencyKey: string;
  };
  transfers: Array<{
    id: string;
    settlementId: string;
    sourceMechanism: ReferralV3Mechanism;
    destinationMechanism: ReferralV3Mechanism;
    amountMinor: number;
    amountTahawy: string;
    idempotencyKey: string;
  }>;
  lines: Array<ReferralV3SourceAwareLine & {
    id: string;
    settlementId: string;
  }>;
};

export async function buildReferralV3SettlementPersistencePayload(input: {
  settlementId: string;
  preparedByUserId: string;
  enrollmentId: string;
  evidenceSnapshotId: string;
  evidenceSnapshotSha256: string;
  reserveId: string;
  allocationId: string;
  orderId: string;
  currency: string;
  policyVersion: "referral-channel-v3-sole-available-mechanism-transfer";
  treeWeightingRuleVersion: string;
  minorPools: { vertical: number; horizontal: number };
  tahawyPools: { vertical: bigint; horizontal: bigint };
  minorPlan: {
    ruleVersion: string;
    poolAllocationRuleVersion: string;
    treeWeightingRuleVersion: RegistrationTreeRuleVersion;
    orderId: string;
    lines: readonly ReferralV3SettlementLine[];
    poolTransfers: readonly NonNullable<MinorTransfer>[];
    totalInputMinor: number;
    totalAccountedMinor: number;
  };
  tahawyPlan: {
    ruleVersion: string;
    poolAllocationRuleVersion: string;
    treeWeightingRuleVersion: RegistrationTreeRuleVersion;
    orderId: string;
    lines: readonly TahawyPlanLine[];
    poolTransfers: readonly NonNullable<TahawyTransfer>[];
    totalInputTahawy: string;
    totalAccountedTahawy: string;
  };
}): Promise<ReferralV3SettlementPersistencePayload> {
  const clean = (value: string) => value.length > 0 && value.trim() === value;
  if (![input.settlementId, input.preparedByUserId, input.enrollmentId, input.evidenceSnapshotId, input.reserveId, input.allocationId, input.orderId]
    .every(clean) || !/^[A-Z]{3}$/.test(input.currency)
    || !/^[0-9a-f]{64}$/.test(input.evidenceSnapshotSha256)
    || input.settlementId !== `referral-v3-settlement:${input.allocationId}`
    || input.policyVersion !== "referral-channel-v3-sole-available-mechanism-transfer"
    || input.minorPlan.ruleVersion !== input.policyVersion
    || input.tahawyPlan.ruleVersion !== input.policyVersion
    || input.minorPlan.poolAllocationRuleVersion !== REFERRAL_MECHANISM_POOL_RULE_V2
    || input.tahawyPlan.poolAllocationRuleVersion !== REFERRAL_MECHANISM_POOL_RULE_V2
    || input.minorPlan.poolTransfers.length !== 0
    || input.tahawyPlan.poolTransfers.length !== 0
    || input.minorPlan.treeWeightingRuleVersion !== input.treeWeightingRuleVersion
    || input.tahawyPlan.treeWeightingRuleVersion !== input.treeWeightingRuleVersion
    || input.minorPlan.orderId !== input.orderId || input.tahawyPlan.orderId !== input.orderId
    || input.minorPlan.totalInputMinor !== input.minorPlan.totalAccountedMinor
    || input.tahawyPlan.totalInputTahawy !== input.tahawyPlan.totalAccountedTahawy
    || (input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1
      && input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V2)
    || input.minorPlan.totalInputMinor !== input.minorPools.vertical + input.minorPools.horizontal
    || BigInt(input.tahawyPlan.totalInputTahawy) !== input.tahawyPools.vertical + input.tahawyPools.horizontal) {
    throw new TypeError("V3 persistence payload inputs are not bound to one conserved order plan");
  }
  if (input.minorPlan.poolTransfers.length > 1 || input.tahawyPlan.poolTransfers.length > 1) {
    throw new TypeError("V3 persistence payload supports at most one broad-mechanism transfer per unit");
  }
  const minorTransfer: MinorTransfer = input.minorPlan.poolTransfers[0] ?? null;
  const tahawyTransfer: TahawyTransfer = input.tahawyPlan.poolTransfers[0] ?? null;
  if (minorTransfer && tahawyTransfer && (
    minorTransfer.sourceMechanism !== tahawyTransfer.sourceMechanism
    || minorTransfer.destinationMechanism !== tahawyTransfer.destinationMechanism
  )) throw new TypeError("Minor-unit and TAHAWY transfer directions must match the same verified evidence states");

  const lines = materializeReferralV3SourceAwareLines({
    orderId: input.orderId,
    minorLines: input.minorPlan.lines,
    tahawyLines: input.tahawyPlan.lines,
    minorPools: input.minorPools,
    tahawyPools: input.tahawyPools,
    minorTransfer,
    tahawyTransfer,
  });
  const transferDirection = minorTransfer ?? tahawyTransfer;
  const transfers = transferDirection ? [{
    id: `referral-v3-transfer:${input.settlementId}:${transferDirection.sourceMechanism}`,
    settlementId: input.settlementId,
    sourceMechanism: transferDirection.sourceMechanism,
    destinationMechanism: transferDirection.destinationMechanism,
    amountMinor: minorTransfer?.amountMinor ?? 0,
    amountTahawy: tahawyTransfer?.amountTahawy ?? "0",
    idempotencyKey: `referral-v3-transfer:${input.settlementId}:${transferDirection.sourceMechanism}`,
  }] : [];

  const canonicalPlan = {
    ruleVersion: input.policyVersion,
    poolAllocationRuleVersion: REFERRAL_MECHANISM_POOL_RULE_V2,
    preparedByUserId: input.preparedByUserId,
    orderId: input.orderId,
    allocationId: input.allocationId,
    enrollmentId: input.enrollmentId,
    evidenceSnapshotId: input.evidenceSnapshotId,
    reserveId: input.reserveId,
    tahawyHoldId: input.tahawyPools.vertical + input.tahawyPools.horizontal > 0n
      ? `referral-v3-tahawy-hold:${input.allocationId}` : null,
    evidenceSnapshotSha256: input.evidenceSnapshotSha256,
    treeWeightingRuleVersion: input.treeWeightingRuleVersion,
    sourcePools: {
      verticalMinor: input.minorPools.vertical,
      horizontalMinor: input.minorPools.horizontal,
      verticalTahawy: input.tahawyPools.vertical.toString(),
      horizontalTahawy: input.tahawyPools.horizontal.toString(),
    },
    transfers,
    lines,
  };
  const planJson = JSON.stringify(canonicalPlan);
  const planSha256 = await sha256Hex(planJson);
  return {
    settlement: {
      id: input.settlementId,
      preparedByUserId: input.preparedByUserId,
      enrollmentId: input.enrollmentId,
      evidenceSnapshotId: input.evidenceSnapshotId,
      reserveId: input.reserveId,
      tahawyHoldId: input.tahawyPools.vertical + input.tahawyPools.horizontal > 0n
        ? `referral-v3-tahawy-hold:${input.allocationId}` : null,
      allocationId: input.allocationId,
      orderId: input.orderId,
      policyVersion: input.policyVersion,
      currency: input.currency,
      verticalSourcePoolMinor: input.minorPools.vertical,
      horizontalSourcePoolMinor: input.minorPools.horizontal,
      verticalSourcePoolTahawy: input.tahawyPools.vertical.toString(),
      horizontalSourcePoolTahawy: input.tahawyPools.horizontal.toString(),
      planJson,
      planSha256,
      idempotencyKey: `referral-v3-settlement:${input.allocationId}`,
    },
    transfers,
    lines: lines.map((line) => ({
      ...line,
      id: line.idempotencyKey,
      settlementId: input.settlementId,
    })),
  };
}

import {
  COMMISSION_RATE_BASIS_POINTS,
  COMMISSION_RATE_RULE_VERSION,
  FIXED_COMMISSION_RULE_VERSION,
  BASIS_POINTS_DENOMINATOR,
} from "./commission-allocation";

export const LEGACY_COMMISSION_RATE_RULE_VERSION = "commission-rate-v1-100bp" as const;
export const LEGACY_COMMISSION_SPLIT_RULE_VERSION = "commission-split-v1-50-40-10" as const;

export type HistoricalCommissionSource = {
  allocationId: string;
  orderId: string;
  currency: string;
  grossMinor: number;
  commissionMinor: number;
  commissionRateRuleVersion: string;
  splitRuleVersion: string;
};

export type RestatementPreviewComponent = {
  componentKey:
    | "project"
    | "referral_aggregate"
    | "association"
    | "referral_tree_target"
    | "transaction_referral_target";
  reconciliationRole: "aggregate" | "target_detail";
  sourceMinor: number | null;
  targetMinor: number;
  deltaMinor: number | null;
};

export type CommissionRateRestatementPreview = {
  sourceAllocationId: string;
  sourceOrderId: string;
  currency: string;
  grossMinor: number;
  sourceRateRuleVersion: typeof LEGACY_COMMISSION_RATE_RULE_VERSION;
  targetRateRuleVersion: typeof COMMISSION_RATE_RULE_VERSION;
  sourceSplitRuleVersion: typeof LEGACY_COMMISSION_SPLIT_RULE_VERSION;
  targetSplitRuleVersion: typeof FIXED_COMMISSION_RULE_VERSION;
  sourceCommissionMinor: number;
  targetCommissionMinor: number;
  totalDeltaMinor: number;
  precisionProvenance: "legacy_unknown";
  components: RestatementPreviewComponent[];
};

const CURRENCY_CODE = /^[A-Z]{3}$/;

function assertIdentity(value: string, label: string): void {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new TypeError(label + " must be a non-empty, trimmed identity");
  }
}

function assertMinor(value: number, label: string, allowZero = true): void {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new RangeError(label + " must be a safe integer in minor units");
  }
}

function calculateRate(grossMinor: number, basisPoints: number): number {
  const numerator = BigInt(grossMinor) * BigInt(basisPoints) +
    BigInt(BASIS_POINTS_DENOMINATOR / 2);
  const amount = Number(numerator / BigInt(BASIS_POINTS_DENOMINATOR));
  assertMinor(amount, "commissionMinor");
  return amount;
}

function apportion(commissionMinor: number, weights: readonly number[]): number[] {
  const parts = weights.map((weight, order) => {
    const numerator = BigInt(commissionMinor) * BigInt(weight);
    return {
      order,
      amount: Number(numerator / 100n),
      remainder: numerator % 100n,
    };
  });
  let remaining = commissionMinor - parts.reduce((sum, part) => sum + part.amount, 0);
  const priority = [...parts].sort((a, b) =>
    a.remainder === b.remainder
      ? a.order - b.order
      : a.remainder > b.remainder ? -1 : 1
  );
  for (let index = 0; remaining > 0; index += 1, remaining -= 1) {
    priority[index].amount += 1;
  }
  const result = [...parts].sort((a, b) => a.order - b.order).map((part) => part.amount);
  if (result.reduce((sum, value) => sum + value, 0) !== commissionMinor) {
    throw new Error("Restatement component conservation invariant failed");
  }
  return result;
}

/**
 * Build a read-only, minor-unit restatement preview from one immutable historical v1 source.
 * It does not persist a record, create a receivable, collect cash, or authorize settlement.
 */
export function calculateCommissionRateRestatementPreview(
  source: HistoricalCommissionSource,
): CommissionRateRestatementPreview {
  assertIdentity(source.allocationId, "allocationId");
  assertIdentity(source.orderId, "orderId");
  if (typeof source.currency !== "string" || !CURRENCY_CODE.test(source.currency)) {
    throw new TypeError("currency must be a three-letter uppercase code");
  }
  assertMinor(source.grossMinor, "grossMinor", false);
  assertMinor(source.commissionMinor, "commissionMinor");

  if (source.commissionRateRuleVersion !== LEGACY_COMMISSION_RATE_RULE_VERSION) {
    throw new RangeError("only immutable historical 100bp source allocations can be restated");
  }
  if (source.splitRuleVersion !== LEGACY_COMMISSION_SPLIT_RULE_VERSION) {
    throw new RangeError("historical source allocation must use the v1 50/40/10 split");
  }

  const expectedSourceCommission = calculateRate(source.grossMinor, 100);
  if (source.commissionMinor !== expectedSourceCommission) {
    throw new RangeError("historical source commission does not match its 100bp rate snapshot");
  }

  const targetCommissionMinor = calculateRate(
    source.grossMinor,
    COMMISSION_RATE_BASIS_POINTS,
  );
  const totalDeltaMinor = targetCommissionMinor - source.commissionMinor;
  if (totalDeltaMinor < 0) {
    throw new RangeError("target commission cannot be lower than the immutable source amount");
  }

  const [sourceProject, sourceReferral, sourceAssociation] =
    apportion(source.commissionMinor, [50, 40, 10]);
  const [
    targetProject,
    targetReferralTree,
    targetTransactionReferral,
    targetAssociation,
  ] = apportion(targetCommissionMinor, [50, 20, 20, 10]);
  const targetReferralAggregate = targetReferralTree + targetTransactionReferral;

  const components: RestatementPreviewComponent[] = [
    {
      componentKey: "project",
      reconciliationRole: "aggregate",
      sourceMinor: sourceProject,
      targetMinor: targetProject,
      deltaMinor: targetProject - sourceProject,
    },
    {
      componentKey: "referral_aggregate",
      reconciliationRole: "aggregate",
      sourceMinor: sourceReferral,
      targetMinor: targetReferralAggregate,
      deltaMinor: targetReferralAggregate - sourceReferral,
    },
    {
      componentKey: "association",
      reconciliationRole: "aggregate",
      sourceMinor: sourceAssociation,
      targetMinor: targetAssociation,
      deltaMinor: targetAssociation - sourceAssociation,
    },
    {
      componentKey: "referral_tree_target",
      reconciliationRole: "target_detail",
      sourceMinor: null,
      targetMinor: targetReferralTree,
      deltaMinor: null,
    },
    {
      componentKey: "transaction_referral_target",
      reconciliationRole: "target_detail",
      sourceMinor: null,
      targetMinor: targetTransactionReferral,
      deltaMinor: null,
    },
  ];

  const sourceTotal = components
    .filter((component) => component.reconciliationRole === "aggregate")
    .reduce((sum, component) => sum + (component.sourceMinor ?? 0), 0);
  const targetTotal = components
    .filter((component) => component.reconciliationRole === "aggregate")
    .reduce((sum, component) => sum + component.targetMinor, 0);
  const deltaTotal = components
    .filter((component) => component.reconciliationRole === "aggregate")
    .reduce((sum, component) => sum + (component.deltaMinor ?? 0), 0);
  if (
    sourceTotal !== source.commissionMinor ||
    targetTotal !== targetCommissionMinor ||
    deltaTotal !== totalDeltaMinor
  ) {
    throw new Error("Restatement aggregate reconciliation invariant failed");
  }

  return {
    sourceAllocationId: source.allocationId,
    sourceOrderId: source.orderId,
    currency: source.currency,
    grossMinor: source.grossMinor,
    sourceRateRuleVersion: LEGACY_COMMISSION_RATE_RULE_VERSION,
    targetRateRuleVersion: COMMISSION_RATE_RULE_VERSION,
    sourceSplitRuleVersion: LEGACY_COMMISSION_SPLIT_RULE_VERSION,
    targetSplitRuleVersion: FIXED_COMMISSION_RULE_VERSION,
    sourceCommissionMinor: source.commissionMinor,
    targetCommissionMinor,
    totalDeltaMinor,
    precisionProvenance: "legacy_unknown",
    components,
  };
}

import {
  distributeRegistrationReferralPool,
  REGISTRATION_TREE_RULE_V1,
  type RegistrationTreeRuleVersion,
} from "./registration-referral-weighting";

export const COMMISSION_DESTINATION_POLICY_V2 =
  "commission-destination-v2-project50-association10-horizontal20-vertical20" as const;

export type CommissionBeneficiaryPath = {
  state: "verified_present" | "verified_absent" | "unverified";
  recipients: readonly { id: string; depthFromRoot?: number }[];
};

export type CommissionDestinationLine = {
  sourceComponent: "project" | "association" | "vertical" | "horizontal";
  destination: "project" | "association" | "vertical_merchant" | "vertical_customer" | "horizontal_merchant" | "budget_surplus";
  recipientId: string | null;
  disposition: "retained" | "reward" | "budget_surplus" | "held";
  reason:
    | "project_share"
    | "eligible_beneficiary"
    | "verified_absent"
    | "fractional_remainder"
    | "evidence_unverified";
  amountMinor: number;
  depthFromRoot: number | null;
};

export type CommissionDestinationPlan = {
  policyVersion: typeof COMMISSION_DESTINATION_POLICY_V2;
  commissionMinor: number;
  projectShareMinor: number;
  associationPoolMinor: number;
  associationState: "verified_present" | "verified_absent" | "unverified";
  verticalPoolMinor: number;
  horizontalPoolMinor: number;
  lines: CommissionDestinationLine[];
  totalAccountedMinor: number;
};

function assertMinor(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(label + " must be a non-negative safe integer");
  }
}

function splitWeightedPool(commissionMinor: number): {
  project: number; association: number; vertical: number; horizontal: number;
} {
  const weights = [
    { key: "project" as const, weight: 50 },
    { key: "association" as const, weight: 10 },
    { key: "vertical" as const, weight: 20 },
    { key: "horizontal" as const, weight: 20 },
  ];
  const rows = weights.map((item, order) => {
    const numerator = BigInt(commissionMinor) * BigInt(item.weight);
    return { ...item, order, amount: numerator / 100n, remainder: numerator % 100n };
  });
  let remaining = BigInt(commissionMinor) - rows.reduce((sum, row) => sum + row.amount, 0n);
  const priority = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? a.order - b.order : a.remainder > b.remainder ? -1 : 1
  );
  for (let i = 0; remaining > 0n; i += 1, remaining -= 1n) priority[i].amount += 1n;
  return {
    project: Number(rows[0].amount),
    association: Number(rows[1].amount),
    vertical: Number(rows[2].amount),
    horizontal: Number(rows[3].amount),
  };
}

function validatePath(
  label: string,
  path: CommissionBeneficiaryPath,
  subjectId: string,
  vertical: boolean,
): void {
  if (!path || !["verified_present", "verified_absent", "unverified"].includes(path.state)) {
    throw new TypeError(label + " evidence state is invalid");
  }
  const ids = path.recipients.map((recipient) => recipient.id);
  if (ids.some((id) => typeof id !== "string" || !id || id.trim() !== id)
    || new Set(ids).size !== ids.length) throw new TypeError(label + " recipients must be unique trimmed identities");
  if (path.state === "verified_present" && ids.length === 0) throw new TypeError(label + " present evidence requires recipients");
  if (path.state !== "verified_present" && ids.length !== 0) throw new TypeError(label + " non-present evidence cannot carry recipients");
  if (ids.includes(subjectId)) throw new TypeError(label + " cannot reward its transaction executor");
  if (vertical) path.recipients.forEach((recipient, index) => {
    if (recipient.depthFromRoot !== index) throw new TypeError(label + " ancestry must be contiguous root-to-leaf");
  });
  else if (path.recipients.some((recipient) => recipient.depthFromRoot !== undefined)) {
    throw new TypeError(label + " horizontal recipients cannot carry vertical depth");
  }
}

function pushSurplus(
  lines: CommissionDestinationLine[],
  sourceComponent: "association" | "vertical" | "horizontal",
  amountMinor: number,
  reason: "verified_absent" | "fractional_remainder" | "evidence_unverified",
): void {
  if (amountMinor > 0) lines.push({
    sourceComponent, destination: "budget_surplus", recipientId: null, disposition: "budget_surplus",
    reason, amountMinor, depthFromRoot: null,
  });
}

function addVerticalPath(
  lines: CommissionDestinationLine[],
  destination: "vertical_merchant" | "vertical_customer",
  recipients: CommissionBeneficiaryPath["recipients"],
  amountMinor: number,
  treeRuleVersion: RegistrationTreeRuleVersion,
): void {
  if (amountMinor === 0) return;
  const result = distributeRegistrationReferralPool(BigInt(amountMinor), recipients.map((recipient) => recipient.id), treeRuleVersion);
  result.shares.forEach((share) => lines.push({
    sourceComponent: "vertical", destination, recipientId: share.userId, disposition: "reward", reason: "eligible_beneficiary",
    amountMinor: Number(share.amount), depthFromRoot: share.depthFromRoot,
  }));
  if (result.undistributed > 0n) pushSurplus(lines, "vertical", Number(result.undistributed), "fractional_remainder");
}

/**
 * Pure owner-policy planner. Evidence must already be authoritative and bound to
 * the fulfilled order. It does not load evidence, write ledgers, or enable payouts.
 * Unverified evidence is held; only authoritatively absent eligibility is surplus.
 */
export function buildCommissionDestinationPlanV2(input: {
  commissionMinor: number;
  sellerMerchantId: string;
  customerId: string;
  associationMerchantIds: readonly string[];
  associationState: "verified_present" | "verified_absent" | "unverified";
  verticalMerchant: CommissionBeneficiaryPath;
  verticalCustomer: CommissionBeneficiaryPath;
  horizontalMerchant: CommissionBeneficiaryPath;
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
}): CommissionDestinationPlan {
  assertMinor(input.commissionMinor, "commissionMinor");
  if (!["verified_present", "verified_absent", "unverified"].includes(input.associationState)) {
    throw new TypeError("Association evidence state is invalid");
  }
  if (input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1) throw new TypeError("new destination policy requires the approved root-to-leaf 1:2:4 weighting version");
  if (!input.sellerMerchantId || input.sellerMerchantId.trim() !== input.sellerMerchantId
    || !input.customerId || input.customerId.trim() !== input.customerId
    || input.sellerMerchantId === input.customerId) throw new TypeError("transaction principals must be distinct trimmed identities");
  validatePath("vertical merchant", input.verticalMerchant, input.sellerMerchantId, true);
  validatePath("vertical customer", input.verticalCustomer, input.customerId, true);
  validatePath("horizontal merchant", input.horizontalMerchant, input.sellerMerchantId, false);
  const principals = new Set([input.sellerMerchantId, input.customerId]);
  if ([...input.verticalMerchant.recipients, ...input.verticalCustomer.recipients, ...input.horizontalMerchant.recipients]
    .some((recipient) => principals.has(recipient.id))) throw new TypeError("transaction executors cannot receive referral rewards");

  const components = splitWeightedPool(input.commissionMinor);
  const lines: CommissionDestinationLine[] = [];
  if (components.project > 0) lines.push({
    sourceComponent: "project", destination: "project", recipientId: "swenetr_project", disposition: "retained",
    reason: "project_share", amountMinor: components.project, depthFromRoot: null,
  });

  if (!Array.isArray(input.associationMerchantIds)
    || input.associationMerchantIds.some((id) => typeof id !== "string" || !id || id.trim() !== id)) {
    throw new TypeError("Association beneficiaries must be non-empty trimmed merchant identities");
  }
  const associationCandidateIds = [...new Set(input.associationMerchantIds)].sort();
  // Association eligibility excludes the selling merchant only. A buyer who
  // independently qualifies as a merchant remains eligible for this separate scheme.
  const associationIds = associationCandidateIds
    .filter((id) => id !== input.sellerMerchantId);
  if (components.association === 0) {
    // No line is needed for a zero minor-unit component.
  } else if (input.associationState === "unverified") {
    if (associationIds.length > 0) throw new TypeError("unverified Association evidence cannot carry beneficiaries");
    lines.push({ sourceComponent: "association", destination: "association", recipientId: null, disposition: "held",
      reason: "evidence_unverified", amountMinor: components.association, depthFromRoot: null });
  } else if (input.associationState === "verified_absent") {
    if (associationIds.length > 0) throw new TypeError("verified-absent Association evidence cannot carry beneficiaries");
    pushSurplus(lines, "association", components.association, "verified_absent");
  } else if (associationIds.length === 0) {
    if (associationCandidateIds.length === 0) {
      throw new TypeError("verified-present Association evidence requires candidates");
    }
    // Verified candidates may all be transaction principals; executors are never
    // commission beneficiaries, so the unclaimable Association pool is surplus.
    pushSurplus(lines, "association", components.association, "verified_absent");
  } else {
    const each = Math.floor(components.association / associationIds.length);
    for (const recipientId of associationIds) if (each > 0) lines.push({
      sourceComponent: "association", destination: "association", recipientId, disposition: "reward",
      reason: "eligible_beneficiary", amountMinor: each, depthFromRoot: null,
    });
    pushSurplus(lines, "association", components.association - each * associationIds.length, "fractional_remainder");
  }

  if (components.vertical > 0) {
    const m = input.verticalMerchant.state, c = input.verticalCustomer.state;
    if (m === "unverified" || c === "unverified") {
      lines.push({ sourceComponent: "vertical", destination: "vertical_merchant", recipientId: null, disposition: "held",
        reason: "evidence_unverified", amountMinor: components.vertical, depthFromRoot: null });
    } else if (m === "verified_absent" && c === "verified_absent") {
      pushSurplus(lines, "vertical", components.vertical, "verified_absent");
    } else if (m === "verified_present" && c === "verified_absent") {
      addVerticalPath(lines, "vertical_merchant", input.verticalMerchant.recipients, components.vertical, input.treeWeightingRuleVersion);
    } else if (m === "verified_absent" && c === "verified_present") {
      addVerticalPath(lines, "vertical_customer", input.verticalCustomer.recipients, components.vertical, input.treeWeightingRuleVersion);
    } else {
      const each = Math.floor(components.vertical / 2);
      addVerticalPath(lines, "vertical_merchant", input.verticalMerchant.recipients, each, input.treeWeightingRuleVersion);
      addVerticalPath(lines, "vertical_customer", input.verticalCustomer.recipients, each, input.treeWeightingRuleVersion);
      pushSurplus(lines, "vertical", components.vertical - each * 2, "fractional_remainder");
    }
  }

  if (components.horizontal > 0) {
    if (input.horizontalMerchant.state === "unverified") {
      lines.push({ sourceComponent: "horizontal", destination: "horizontal_merchant", recipientId: null, disposition: "held",
        reason: "evidence_unverified", amountMinor: components.horizontal, depthFromRoot: null });
    } else if (input.horizontalMerchant.state === "verified_absent") {
      pushSurplus(lines, "horizontal", components.horizontal, "verified_absent");
    } else {
      const ids = input.horizontalMerchant.recipients.map((recipient) => recipient.id).sort();
      const each = Math.floor(components.horizontal / ids.length);
      for (const recipientId of ids) if (each > 0) lines.push({
        sourceComponent: "horizontal", destination: "horizontal_merchant", recipientId, disposition: "reward",
        reason: "eligible_beneficiary", amountMinor: each, depthFromRoot: null,
      });
      pushSurplus(lines, "horizontal", components.horizontal - each * ids.length, "fractional_remainder");
    }
  }

  const totalAccountedMinor = lines.reduce((sum, line) => sum + line.amountMinor, 0);
  if (totalAccountedMinor !== input.commissionMinor) throw new Error("commission destination plan does not conserve the complete commission");
  return {
    policyVersion: COMMISSION_DESTINATION_POLICY_V2,
    commissionMinor: input.commissionMinor,
    projectShareMinor: components.project,
    associationPoolMinor: components.association,
    associationState: input.associationState,
    verticalPoolMinor: components.vertical,
    horizontalPoolMinor: components.horizontal,
    lines,
    totalAccountedMinor,
  };
}

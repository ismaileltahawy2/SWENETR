import {
  calculateCommissionTahawy,
  splitCommissionTahawy,
  TAHAWY_COMMISSION_RULE_VERSION,
  TAHAWY_COMMISSION_RATE_RULE_VERSION,
  type TahawyCommissionComponents,
} from "./commission-tahawy";
import {
  resolveReferralSubpathTahawyShares,
} from "./referral-channel-allocation";
import {
  distributeRegistrationReferralTahawy,
  REGISTRATION_TREE_RULE_V1,
  REGISTRATION_TREE_RULE_V2,
  type RegistrationTreeRuleVersion,
} from "./registration-referral-weighting";


export type TahawyCommissionLine = {
  component: "project" | "association" | "vertical" | "horizontal";
  destination: "project" | "association" | "vertical_merchant" | "vertical_customer" | "horizontal_merchant" | "budget_surplus";
  recipientId: string | null;
  disposition: "retained" | "reward" | "budget_surplus" | "held";
  reason: "project_share" | "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified";
  amountTahawy: string;
  depthFromRoot: number | null;
};

export type TahawyCommissionPlan = {
  commissionTahawy: string;
  projectTahawy: string;
  referralTreeTahawy: string;
  transactionReferralTahawy: string;
  associationTahawy: string;
  rateRuleVersion: typeof TAHAWY_COMMISSION_RATE_RULE_VERSION;
  splitRuleVersion: typeof TAHAWY_COMMISSION_RULE_VERSION;
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
  lines: TahawyCommissionLine[];
  totalAccountedTahawy: string;
};

type PathState = "verified_present" | "verified_absent" | "unverified";
type ReferralEvidence = {
  sellerMerchantId: string;
  customerId: string;
  associationMerchantIds: readonly string[];
  associationState: PathState;
  verticalMerchant: { state: PathState; recipients: readonly { id: string; depthFromRoot: number }[] };
  verticalCustomer: { state: PathState; recipients: readonly { id: string; depthFromRoot: number }[] };
  horizontalMerchant: { state: PathState; recipients: readonly { id: string }[] };
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
};

function assertRecipients(
  state: PathState,
  recipients: readonly { id: string; depthFromRoot?: number }[],
  label: string,
  vertical: boolean,
  excludedIds: ReadonlySet<string>,
): void {
  if (!["verified_present", "verified_absent", "unverified"].includes(state)) {
    throw new TypeError(label + " evidence state is invalid");
  }
  const ids = recipients.map((recipient) => recipient.id);
  if (new Set(ids).size !== ids.length
    || ids.some((id) => typeof id !== "string" || !id || id.trim() !== id || excludedIds.has(id))) {
    throw new TypeError(label + " recipients must be unique verified identities excluding order principals");
  }
  if (state !== "verified_present" && recipients.length !== 0) {
    throw new TypeError(label + " cannot carry recipients without verified presence");
  }
  if (state === "verified_present" && recipients.length === 0) {
    throw new TypeError(label + " verified presence requires at least one recipient");
  }
  if (vertical) {
    recipients.forEach((recipient, index) => {
      if (recipient.depthFromRoot !== index) {
        throw new TypeError(label + " must preserve contiguous root-to-leaf ancestry depths");
      }
    });
  } else if (recipients.some((recipient) => recipient.depthFromRoot !== undefined)) {
    throw new TypeError(label + " horizontal recipients cannot carry ancestry depth");
  }
}

function line(
  component: TahawyCommissionLine["component"],
  destination: TahawyCommissionLine["destination"],
  recipientId: string | null,
  disposition: TahawyCommissionLine["disposition"],
  reason: TahawyCommissionLine["reason"],
  amount: bigint,
  depthFromRoot: number | null = null,
): TahawyCommissionLine {
  if (amount <= 0n) throw new RangeError("TAHAWY commission lines must be positive");
  return { component, destination, recipientId, disposition, reason, amountTahawy: amount.toString(), depthFromRoot };
}

function weightedVerticalLines(
  component: "vertical",
  destination: "vertical_merchant" | "vertical_customer",
  recipients: readonly { id: string; depthFromRoot: number }[],
  amount: bigint,
  weightingRule: RegistrationTreeRuleVersion,
): TahawyCommissionLine[] {
  if (amount === 0n) return [];
  const shares = distributeRegistrationReferralTahawy(amount, recipients.map((recipient) => recipient.id), weightingRule).shares;
  return shares.flatMap((share, index) => share.amount > 0n
    ? [line(component, destination, recipients[index].id, "reward", "eligible_beneficiary", share.amount, recipients[index].depthFromRoot)]
    : []);
}

function equalMerchantLines(
  component: "association" | "horizontal",
  destination: "association" | "horizontal_merchant",
  recipients: readonly { id: string }[],
  amount: bigint,
): TahawyCommissionLine[] {
  if (amount === 0n) return [];
  if (recipients.length === 0) {
    return [line(component, "budget_surplus", null, "budget_surplus", "verified_absent", amount)];
  }
  const each = amount / BigInt(recipients.length);
  const remainder = amount % BigInt(recipients.length);
  const rewards = recipients.flatMap((recipient) => each > 0n
    ? [line(component, destination, recipient.id, "reward", "eligible_beneficiary", each)]
    : []);
  if (remainder > 0n) {
    rewards.push(line(component, "budget_surplus", null, "budget_surplus", "fractional_remainder", remainder));
  }
  if (each === 0n && rewards.length === 0) {
    return [line(component, "budget_surplus", null, "budget_surplus", "fractional_remainder", amount)];
  }
  return rewards;
}

/**
 * Build exact TAHAWY component and beneficiary entitlements from the same
 * verified paths as the cash destination plan. TAHAWY remains a distinct unit
 * domain and is never converted into cash or SWENETR by this planner.
 */
export function planCommissionTahawyEntitlements(input: {
  grossMinor: number;
  evidence: ReferralEvidence;
}): TahawyCommissionPlan {
  if (!Number.isSafeInteger(input.grossMinor) || input.grossMinor <= 0) {
    throw new RangeError("grossMinor must be a positive safe integer");
  }
  const evidence = input.evidence;
  if (evidence.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1
    && evidence.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V2) {
    throw new TypeError("TAHAWY referral plan requires a supported persisted tree weighting rule");
  }
  if (!evidence.sellerMerchantId || evidence.sellerMerchantId.trim() !== evidence.sellerMerchantId
    || !evidence.customerId || evidence.customerId.trim() !== evidence.customerId
    || evidence.sellerMerchantId === evidence.customerId) {
    throw new TypeError("TAHAWY commission order principals must be distinct valid identities");
  }
  const excluded = new Set([evidence.sellerMerchantId,evidence.customerId]);
  assertRecipients(evidence.verticalMerchant.state,evidence.verticalMerchant.recipients,"vertical merchant",true,excluded);
  assertRecipients(evidence.verticalCustomer.state,evidence.verticalCustomer.recipients,"vertical customer",true,excluded);
  assertRecipients(evidence.horizontalMerchant.state,evidence.horizontalMerchant.recipients,"horizontal merchant",false,excluded);
  if (!["verified_present", "verified_absent", "unverified"].includes(evidence.associationState)) {
    throw new TypeError("association evidence state is invalid");
  }
  if (!Array.isArray(evidence.associationMerchantIds)
    || evidence.associationMerchantIds.some((id) => typeof id !== "string" || !id || id.trim() !== id)) {
    throw new TypeError("association candidates must be non-empty trimmed merchant identities");
  }
  if (evidence.associationState !== "verified_present" && evidence.associationMerchantIds.length > 0) {
    throw new TypeError("non-present association evidence cannot carry beneficiary candidates");
  }
  const associationCandidates = evidence.associationState === "verified_present"
    ? [...new Set(evidence.associationMerchantIds)].sort()
    : [];
  if (evidence.associationState === "verified_present" && associationCandidates.length === 0) {
    throw new TypeError("verified association presence requires source candidates");
  }
  // The seller and buyer are transaction principals, never commission
  // beneficiaries. If they are the only verified candidates, the pool falls
  // through to Budget Surplus rather than failing fulfillment or rewarding them.
  const associationIds = associationCandidates.filter((id) => !excluded.has(id));
  if (evidence.associationState === "verified_absent" && evidence.associationMerchantIds.length > 0) {
    throw new TypeError("verified absence cannot carry association candidates");
  }

  const components: TahawyCommissionComponents = splitCommissionTahawy(
    calculateCommissionTahawy(BigInt(input.grossMinor)),
  );
  const lines: TahawyCommissionLine[] = [
    line("project","project","swenetr_project","retained","project_share",components.projectTahawy),
  ];

  if (evidence.associationState === "unverified") {
    lines.push(line("association","association",null,"held","evidence_unverified",components.associationTahawy));
  } else if (evidence.associationState === "verified_absent") {
    lines.push(line("association","budget_surplus",null,"budget_surplus","verified_absent",components.associationTahawy));
  } else {
    lines.push(...equalMerchantLines("association","association",associationIds.map((id) => ({id})),components.associationTahawy));
  }

  const vertical = resolveReferralSubpathTahawyShares(
    components.referralTreeTahawy,
    evidence.verticalMerchant.state,
    evidence.verticalCustomer.state,
  );
  if (vertical.heldTahawy > 0n) {
    lines.push(line("vertical","vertical_merchant",null,"held","evidence_unverified",vertical.heldTahawy));
  } else if (evidence.verticalMerchant.state === "verified_absent"
    && evidence.verticalCustomer.state === "verified_absent") {
    if (vertical.surplusTahawy > 0n) {
      lines.push(line("vertical","budget_surplus",null,"budget_surplus","verified_absent",vertical.surplusTahawy));
    }
  } else {
    lines.push(
      ...weightedVerticalLines("vertical","vertical_merchant",evidence.verticalMerchant.recipients,vertical.merchantShareTahawy,evidence.treeWeightingRuleVersion),
      ...weightedVerticalLines("vertical","vertical_customer",evidence.verticalCustomer.recipients,vertical.customerShareTahawy,evidence.treeWeightingRuleVersion),
    );
    if (vertical.surplusTahawy > 0n) {
      lines.push(line("vertical","budget_surplus",null,"budget_surplus","fractional_remainder",vertical.surplusTahawy));
    }
  }

  if (evidence.horizontalMerchant.state === "unverified") {
    lines.push(line("horizontal","horizontal_merchant",null,"held","evidence_unverified",components.transactionReferralTahawy));
  } else if (evidence.horizontalMerchant.state === "verified_absent") {
    lines.push(line("horizontal","budget_surplus",null,"budget_surplus","verified_absent",components.transactionReferralTahawy));
  } else {
    lines.push(...equalMerchantLines("horizontal","horizontal_merchant",evidence.horizontalMerchant.recipients,components.transactionReferralTahawy));
  }

  const total = lines.reduce((sum,item) => sum + BigInt(item.amountTahawy),0n);
  if (total !== components.commissionTahawy) {
    throw new Error("TAHAWY commission destination plan does not conserve the full commission");
  }
  return {
    commissionTahawy:components.commissionTahawy.toString(),
    projectTahawy:components.projectTahawy.toString(),
    referralTreeTahawy:components.referralTreeTahawy.toString(),
    transactionReferralTahawy:components.transactionReferralTahawy.toString(),
    associationTahawy:components.associationTahawy.toString(),
    rateRuleVersion:TAHAWY_COMMISSION_RATE_RULE_VERSION,
    splitRuleVersion:TAHAWY_COMMISSION_RULE_VERSION,
    treeWeightingRuleVersion:evidence.treeWeightingRuleVersion,
    lines,
    totalAccountedTahawy:total.toString(),
  };
}

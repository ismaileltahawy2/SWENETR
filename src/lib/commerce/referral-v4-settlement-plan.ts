import { type ReferralSubpathEvidenceState } from "./referral-channel-allocation";
import {
  validateReferralV3OrderEvidence,
  type ReferralV3OrderEvidence,
  type ReferralV3Subpath,
} from "./referral-v3-order-evidence";
import {
  distributeRegistrationReferralPool,
  REGISTRATION_TREE_RULE_V1,
  type RegistrationTreeRuleVersion,
} from "./registration-referral-weighting";

export type ReferralV4Recipient = {
  id: string;
  /** Required only for vertical chains; root is depth 0 and each child increments by one. */
  depthFromRoot?: number;
};

export type ReferralV4SettlementInput = {
  orderEvidence: ReferralV3OrderEvidence;
  /** Must be copied from the immutable order/allocation weighting snapshot. */
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
  verticalMerchantRecipients: readonly ReferralV4Recipient[];
  verticalCustomerRecipients: readonly ReferralV4Recipient[];
  horizontalMerchantRecipients: readonly ReferralV4Recipient[];
  verticalPoolMinor: number;
  horizontalPoolMinor: number;
};

export type ReferralV4SettlementLine = {
  mechanism: "vertical" | "horizontal";
  subpath: ReferralV3Subpath | null;
  recipientId: string | null;
  disposition: "reward" | "budget_surplus" | "held";
  dispositionReason: "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified";
  amountMinor: number;
  depthFromRoot: number | null;
};

function validateRecipients(
  subpath: ReferralV3Subpath,
  state: ReferralSubpathEvidenceState,
  subjectId: string,
  evidenceBeneficiaryIds: readonly string[],
  recipients: readonly ReferralV4Recipient[],
): void {
  const ids = recipients.map((item) => item.id);
  if (ids.some((id) => typeof id !== "string" || id.length === 0 || id.trim() !== id)
    || new Set(ids).size !== ids.length) {
    throw new TypeError(`${subpath} recipients must have unique non-empty identities`);
  }
  if (state !== "verified_present" && recipients.length !== 0) {
    throw new TypeError(`${subpath} non-present evidence cannot carry beneficiaries`);
  }
  if (state === "verified_present" && recipients.length === 0) {
    throw new TypeError(`${subpath} verified presence requires recipients`);
  }
  if (ids.length !== evidenceBeneficiaryIds.length
    || ids.some((id, index) => id !== evidenceBeneficiaryIds[index])) {
    throw new TypeError(`${subpath} recipients do not match the identities in the verified evidence snapshot`);
  }
  if (ids.includes(subjectId)) throw new TypeError(`${subpath} cannot reward the order principal itself`);
  if (subpath.startsWith("vertical_")) {
    recipients.forEach((recipient, index) => {
      if (recipient.depthFromRoot !== index) {
        throw new TypeError(`${subpath} vertical recipients must be contiguous root-to-leaf depths beginning at zero`);
      }
    });
  } else if (recipients.some((recipient) => recipient.depthFromRoot !== undefined)) {
    throw new TypeError(`${subpath} horizontal recipients must not carry vertical ancestry depths`);
  }
}

/**
 * The order's two principals are excluded from every vertical and horizontal
 * beneficiary set. A party cannot earn a referral reward on its own order,
 * even if it appears in the other party's ancestry or route evidence.
 */
function assertCrossPrincipalExclusion(input: {
  orderEvidence: ReferralV3OrderEvidence;
  verticalMerchantRecipients: readonly ReferralV4Recipient[];
  verticalCustomerRecipients: readonly ReferralV4Recipient[];
  horizontalMerchantRecipients: readonly ReferralV4Recipient[];
}): void {
  const principals = new Set([input.orderEvidence.merchantId, input.orderEvidence.customerId]);
  if (principals.size !== 2 || [...principals].some((id) => typeof id !== "string" || !id.trim() || id.trim() !== id)) {
    throw new TypeError("referral order principals must be distinct valid identities");
  }
  const allRecipients = [
    ...input.verticalMerchantRecipients,
    ...input.verticalCustomerRecipients,
    ...input.horizontalMerchantRecipients,
  ];
  if (allRecipients.some((recipient) => principals.has(recipient.id))) {
    throw new TypeError("neither order principal may receive a vertical or horizontal referral reward");
  }
}

function rewardLinesMinor(
  subpath: "vertical_merchant" | "vertical_customer",
  recipients: readonly ReferralV4Recipient[],
  amount: bigint,
  treeWeightingRuleVersion: RegistrationTreeRuleVersion,
): ReferralV4SettlementLine[] {
  if (amount === 0n) return [];
  const shares = distributeRegistrationReferralPool(
    amount, recipients.map((recipient) => recipient.id), treeWeightingRuleVersion,
  ).shares;
  return shares.flatMap((share, index) => share.amount > 0n ? [{
    mechanism: "vertical" as const,
    subpath,
    recipientId: recipients[index].id,
    disposition: "reward" as const,
    dispositionReason: "eligible_beneficiary" as const,
    amountMinor: Number(share.amount),
    depthFromRoot: recipients[index].depthFromRoot!,
  }] : []);
}

function equalHorizontalRewardLinesMinor(
  recipients: readonly ReferralV4Recipient[],
  amount: bigint,
): ReferralV4SettlementLine[] {
  if (amount === 0n) return [];
  const each = amount / BigInt(recipients.length);
  const remainder = amount % BigInt(recipients.length);
  const rewards: ReferralV4SettlementLine[] = each > 0n ? recipients.map((recipient) => ({
    mechanism: "horizontal",
    subpath: "horizontal_merchant",
    recipientId: recipient.id,
    disposition: "reward",
    dispositionReason: "eligible_beneficiary",
    amountMinor: Number(each),
    depthFromRoot: null,
  })) : [];
  if (remainder > 0n) {
    rewards.push({
      mechanism: "horizontal",
      subpath: null,
      recipientId: null,
      disposition: "budget_surplus",
      dispositionReason: "fractional_remainder",
      amountMinor: Number(remainder),
      depthFromRoot: null,
    });
  }
  return rewards;
}

function planVerticalMinor(
  pool: number,
  evidence: ReferralV3OrderEvidence,
  merchantRecipients: readonly ReferralV4Recipient[],
  customerRecipients: readonly ReferralV4Recipient[],
  treeWeightingRuleVersion: RegistrationTreeRuleVersion,
): ReferralV4SettlementLine[] {
  const merchant = evidence.verticalMerchant;
  const customer = evidence.verticalCustomer;
  validateRecipients("vertical_merchant", merchant.state, merchant.subjectId, merchant.beneficiaryIds, merchantRecipients);
  validateRecipients("vertical_customer", customer.state, customer.subjectId, customer.beneficiaryIds, customerRecipients);
  if (pool === 0) return [];
  if (merchant.state === "unverified" || customer.state === "unverified") {
    return [{ mechanism: "vertical", subpath: null, recipientId: null, disposition: "held",
      dispositionReason: "evidence_unverified", amountMinor: pool, depthFromRoot: null }];
  }
  if (merchant.state === "verified_absent" && customer.state === "verified_absent") {
    return [{ mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus",
      dispositionReason: "verified_absent", amountMinor: pool, depthFromRoot: null }];
  }
  if (merchant.state === "verified_present" && customer.state === "verified_absent") {
    return rewardLinesMinor("vertical_merchant", merchantRecipients, BigInt(pool), treeWeightingRuleVersion);
  }
  if (merchant.state === "verified_absent" && customer.state === "verified_present") {
    return rewardLinesMinor("vertical_customer", customerRecipients, BigInt(pool), treeWeightingRuleVersion);
  }
  const each = Math.floor(pool / 2);
  const lines = [
    ...rewardLinesMinor("vertical_merchant", merchantRecipients, BigInt(each), treeWeightingRuleVersion),
    ...rewardLinesMinor("vertical_customer", customerRecipients, BigInt(each), treeWeightingRuleVersion),
  ];
  const remainder = pool - each * 2;
  if (remainder > 0) lines.push({
    mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus",
    dispositionReason: "fractional_remainder", amountMinor: remainder, depthFromRoot: null,
  });
  return lines;
}

function planHorizontalMerchantMinor(
  pool: number,
  evidence: ReferralV3OrderEvidence["horizontalMerchant"],
  recipients: readonly ReferralV4Recipient[],
): ReferralV4SettlementLine[] {
  validateRecipients("horizontal_merchant", evidence.state, evidence.subjectId, evidence.beneficiaryIds, recipients);
  if (pool === 0) return [];
  if (evidence.state === "unverified") return [{ mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountMinor: pool, depthFromRoot: null }];
  if (evidence.state === "verified_absent") return [{ mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountMinor: pool, depthFromRoot: null }];
  return equalHorizontalRewardLinesMinor(recipients, BigInt(pool));
}



export type ReferralV4TahawySettlementLine = {
  mechanism: "vertical" | "horizontal";
  subpath: ReferralV3Subpath | null;
  recipientId: string | null;
  disposition: "reward" | "budget_surplus" | "held";
  dispositionReason: "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified";
  amountTahawy: string;
  depthFromRoot: number | null;
};

function rewardLinesTahawy(
  subpath: "vertical_merchant" | "vertical_customer",
  recipients: readonly ReferralV4Recipient[],
  amount: bigint,
): ReferralV4TahawySettlementLine[] {
  if (amount === 0n) return [];
  const shares = distributeRegistrationReferralPool(
    amount, recipients.map((recipient) => recipient.id), REGISTRATION_TREE_RULE_V1,
  ).shares;
  return shares.flatMap((share, index) => share.amount > 0n ? [{
    mechanism: "vertical" as const, subpath, recipientId: recipients[index].id,
    disposition: "reward" as const, dispositionReason: "eligible_beneficiary" as const,
    amountTahawy: share.amount.toString(), depthFromRoot: recipients[index].depthFromRoot!,
  }] : []);
}

function planVerticalTahawy(
  pool: bigint,
  evidence: ReferralV3OrderEvidence,
  merchantRecipients: readonly ReferralV4Recipient[],
  customerRecipients: readonly ReferralV4Recipient[],
): ReferralV4TahawySettlementLine[] {
  const merchant = evidence.verticalMerchant, customer = evidence.verticalCustomer;
  validateRecipients("vertical_merchant", merchant.state, merchant.subjectId, merchant.beneficiaryIds, merchantRecipients);
  validateRecipients("vertical_customer", customer.state, customer.subjectId, customer.beneficiaryIds, customerRecipients);
  if (pool === 0n) return [];
  if (merchant.state === "unverified" || customer.state === "unverified") return [{
    mechanism: "vertical", subpath: null, recipientId: null, disposition: "held",
    dispositionReason: "evidence_unverified", amountTahawy: pool.toString(), depthFromRoot: null,
  }];
  if (merchant.state === "verified_absent" && customer.state === "verified_absent") return [{
    mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus",
    dispositionReason: "verified_absent", amountTahawy: pool.toString(), depthFromRoot: null,
  }];
  if (merchant.state === "verified_present" && customer.state === "verified_absent")
    return rewardLinesTahawy("vertical_merchant", merchantRecipients, pool);
  if (merchant.state === "verified_absent" && customer.state === "verified_present")
    return rewardLinesTahawy("vertical_customer", customerRecipients, pool);
  const merchantShare = pool / 2n;
  const customerShare = pool / 2n;
  const lines = [
    ...rewardLinesTahawy("vertical_merchant", merchantRecipients, merchantShare),
    ...rewardLinesTahawy("vertical_customer", customerRecipients, customerShare),
  ];
  const remainder = pool - merchantShare - customerShare;
  if (remainder > 0n) lines.push({
    mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus",
    dispositionReason: "fractional_remainder", amountTahawy: remainder.toString(), depthFromRoot: null,
  });
  return lines;
}

function planHorizontalTahawy(
  pool: bigint,
  evidence: ReferralV3OrderEvidence["horizontalMerchant"],
  recipients: readonly ReferralV4Recipient[],
): ReferralV4TahawySettlementLine[] {
  validateRecipients("horizontal_merchant", evidence.state, evidence.subjectId, evidence.beneficiaryIds, recipients);
  if (pool === 0n) return [];
  if (evidence.state === "unverified") return [{
    mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held",
    dispositionReason: "evidence_unverified", amountTahawy: pool.toString(), depthFromRoot: null,
  }];
  if (evidence.state === "verified_absent") return [{
    mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus",
    dispositionReason: "verified_absent", amountTahawy: pool.toString(), depthFromRoot: null,
  }];
  const each = pool / BigInt(recipients.length);
  const remainder = pool % BigInt(recipients.length);
  const lines: ReferralV4TahawySettlementLine[] = each > 0n ? recipients.map((recipient) => ({
    mechanism: "horizontal" as const, subpath: "horizontal_merchant" as const,
    recipientId: recipient.id, disposition: "reward" as const,
    dispositionReason: "eligible_beneficiary" as const,
    amountTahawy: each.toString(), depthFromRoot: null,
  })) : [];
  if (remainder > 0n) lines.push({
    mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus",
    dispositionReason: "fractional_remainder", amountTahawy: remainder.toString(), depthFromRoot: null,
  });
  return lines;
}

/**
 * Successor settlement policy for new allocations. Vertical and horizontal
 * source pools remain independent; verified absence goes to Budget Surplus.
 * Historical V3 transfers remain in the V3 planner and are not rewritten.
 */
export const REFERRAL_SETTLEMENT_POLICY_V4 = "referral-settlement-v4-independent-vertical-horizontal-pools" as const;

export function buildReferralV4SettlementPlan(input: ReferralV4SettlementInput) {
  if (!Number.isSafeInteger(input.verticalPoolMinor) || input.verticalPoolMinor < 0
    || !Number.isSafeInteger(input.horizontalPoolMinor) || input.horizontalPoolMinor < 0
    || !Number.isSafeInteger(input.verticalPoolMinor + input.horizontalPoolMinor)) {
    throw new RangeError("V4 referral pools must be non-negative safe integers");
  }
  if (input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1) {
    throw new TypeError("V4 settlement requires the approved root-to-leaf 1:2:4:8 geometric weighting version");
  }
  const snapshot = validateReferralV3OrderEvidence(input.orderEvidence);
  assertCrossPrincipalExclusion(input);
  const lines = [
    ...planVerticalMinor(input.verticalPoolMinor, input.orderEvidence,
      input.verticalMerchantRecipients, input.verticalCustomerRecipients, input.treeWeightingRuleVersion),
    ...planHorizontalMerchantMinor(input.horizontalPoolMinor,
      input.orderEvidence.horizontalMerchant, input.horizontalMerchantRecipients),
  ];
  const totalAccountedMinor = lines.reduce((sum, line) => sum + line.amountMinor, 0);
  const totalInputMinor = input.verticalPoolMinor + input.horizontalPoolMinor;
  if (totalAccountedMinor !== totalInputMinor) {
    throw new Error("V4 independent referral settlement does not conserve source pools");
  }
  return {
    policyVersion: REFERRAL_SETTLEMENT_POLICY_V4,
    evidenceRuleVersion: snapshot.ruleVersion,
    treeWeightingRuleVersion: input.treeWeightingRuleVersion,
    orderId: snapshot.orderId,
    snapshotCanonicalMaterial: snapshot.snapshotCanonicalMaterial,
    poolTransfers: [] as const,
    lines,
    totalInputMinor,
    totalAccountedMinor,
  };
}


export function buildReferralV4SettlementPlanTahawy(input: Omit<ReferralV4SettlementInput, "verticalPoolMinor" | "horizontalPoolMinor"> & {
  verticalPoolTahawy: bigint;
  horizontalPoolTahawy: bigint;
}) {
  if (typeof input.verticalPoolTahawy !== "bigint" || input.verticalPoolTahawy < 0n
    || typeof input.horizontalPoolTahawy !== "bigint" || input.horizontalPoolTahawy < 0n) {
    throw new RangeError("V4 TAHAWY referral pools must be non-negative bigints");
  }
  if (input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1) {
    throw new TypeError("V4 TAHAWY settlement requires the approved root-to-leaf 1:2:4:8 geometric weighting version");
  }
  const snapshot = validateReferralV3OrderEvidence(input.orderEvidence);
  assertCrossPrincipalExclusion(input);
  const lines = [
    ...planVerticalTahawy(input.verticalPoolTahawy, input.orderEvidence,
      input.verticalMerchantRecipients, input.verticalCustomerRecipients),
    ...planHorizontalTahawy(input.horizontalPoolTahawy,
      input.orderEvidence.horizontalMerchant, input.horizontalMerchantRecipients),
  ];
  const totalInputTahawy = input.verticalPoolTahawy + input.horizontalPoolTahawy;
  const totalAccountedTahawy = lines.reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n);
  if (totalInputTahawy !== totalAccountedTahawy) {
    throw new Error("V4 independent TAHAWY referral settlement does not conserve source pools");
  }
  return {
    policyVersion: REFERRAL_SETTLEMENT_POLICY_V4,
    evidenceRuleVersion: snapshot.ruleVersion,
    treeWeightingRuleVersion: input.treeWeightingRuleVersion,
    orderId: snapshot.orderId,
    snapshotCanonicalMaterial: snapshot.snapshotCanonicalMaterial,
    poolTransfers: [] as const,
    lines,
    totalInputTahawy: totalInputTahawy.toString(),
    totalAccountedTahawy: totalAccountedTahawy.toString(),
  };
}

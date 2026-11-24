import {
  resolveReferralMechanismPoolsV3Minor,
  resolveReferralMechanismPoolsV3Tahawy,
  resolveReferralSubpathMinorShares,
  resolveReferralSubpathTahawyShares,
  type ReferralSubpathEvidenceState,
} from "./referral-channel-allocation";
import {
  validateReferralV3OrderEvidence,
  type ReferralV3OrderEvidence,
  type ReferralV3Subpath,
} from "./referral-v3-order-evidence";
import {
  distributeRegistrationReferralPool,
  REGISTRATION_TREE_RULE_V1,
  REGISTRATION_TREE_RULE_V2,
  type RegistrationTreeRuleVersion,
} from "./registration-referral-weighting";

export type ReferralV3Recipient = {
  id: string;
  /** Required only for vertical chains; root is depth 0 and each child increments by one. */
  depthFromRoot?: number;
};

export type ReferralV3SettlementInput = {
  orderEvidence: ReferralV3OrderEvidence;
  /** Must be copied from the immutable order/allocation weighting snapshot. */
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
  verticalMerchantRecipients: readonly ReferralV3Recipient[];
  verticalCustomerRecipients: readonly ReferralV3Recipient[];
  horizontalMerchantRecipients: readonly ReferralV3Recipient[];
  verticalPoolMinor: number;
  horizontalPoolMinor: number;
};

export type ReferralV3SettlementLine = {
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
  recipients: readonly ReferralV3Recipient[],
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
  verticalMerchantRecipients: readonly ReferralV3Recipient[];
  verticalCustomerRecipients: readonly ReferralV3Recipient[];
  horizontalMerchantRecipients: readonly ReferralV3Recipient[];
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
  recipients: readonly ReferralV3Recipient[],
  amount: bigint,
  treeWeightingRuleVersion: RegistrationTreeRuleVersion,
): ReferralV3SettlementLine[] {
  if (amount === 0n) return [];
  const shares = distributeRegistrationReferralPool(
    amount, recipients.map((recipient) => recipient.id), treeWeightingRuleVersion,
  ).shares;
  return shares.map((share, index) => ({
    mechanism: "vertical",
    subpath,
    recipientId: recipients[index].id,
    disposition: "reward",
    dispositionReason: "eligible_beneficiary",
    amountMinor: Number(share.amount),
    depthFromRoot: recipients[index].depthFromRoot!,
  }));
}

function equalHorizontalRewardLinesMinor(
  recipients: readonly ReferralV3Recipient[],
  amount: bigint,
): ReferralV3SettlementLine[] {
  if (amount === 0n) return [];
  const each = amount / BigInt(recipients.length);
  const remainder = amount % BigInt(recipients.length);
  const rewards: ReferralV3SettlementLine[] = recipients.map((recipient) => ({
    mechanism: "horizontal",
    subpath: "horizontal_merchant",
    recipientId: recipient.id,
    disposition: "reward",
    dispositionReason: "eligible_beneficiary",
    amountMinor: Number(each),
    depthFromRoot: null,
  }));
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

type ReferralV3TahawyLine = {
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
  recipients: readonly ReferralV3Recipient[],
  amount: bigint,
  treeWeightingRuleVersion: RegistrationTreeRuleVersion,
): ReferralV3TahawyLine[] {
  if (amount === 0n) return [];
  const shares = distributeRegistrationReferralPool(
    amount, recipients.map((recipient) => recipient.id), treeWeightingRuleVersion,
  ).shares;
  return shares.map((share, index) => ({
    mechanism: "vertical",
    subpath,
    recipientId: recipients[index].id,
    disposition: "reward",
    dispositionReason: "eligible_beneficiary",
    amountTahawy: share.amount.toString(),
    depthFromRoot: recipients[index].depthFromRoot!,
  }));
}

function equalHorizontalRewardLinesTahawy(
  recipients: readonly ReferralV3Recipient[],
  amount: bigint,
): ReferralV3TahawyLine[] {
  if (amount === 0n) return [];
  const each = amount / BigInt(recipients.length);
  const remainder = amount % BigInt(recipients.length);
  const rewards: ReferralV3TahawyLine[] = recipients.map((recipient) => ({
    mechanism: "horizontal",
    subpath: "horizontal_merchant",
    recipientId: recipient.id,
    disposition: "reward",
    dispositionReason: "eligible_beneficiary",
    amountTahawy: each.toString(),
    depthFromRoot: null,
  }));
  if (remainder > 0n) {
    rewards.push({
      mechanism: "horizontal",
      subpath: null,
      recipientId: null,
      disposition: "budget_surplus",
      dispositionReason: "fractional_remainder",
      amountTahawy: remainder.toString(),
      depthFromRoot: null,
    });
  }
  return rewards;
}

function planVerticalMinor(
  pool: number,
  evidence: ReferralV3OrderEvidence,
  merchantRecipients: readonly ReferralV3Recipient[],
  customerRecipients: readonly ReferralV3Recipient[],
  treeWeightingRuleVersion: RegistrationTreeRuleVersion,
): ReferralV3SettlementLine[] {
  const merchant = evidence.verticalMerchant;
  const customer = evidence.verticalCustomer;
  const shares = resolveReferralSubpathMinorShares(pool, merchant.state, customer.state);
  validateRecipients("vertical_merchant", merchant.state, merchant.subjectId, merchant.beneficiaryIds, merchantRecipients);
  validateRecipients("vertical_customer", customer.state, customer.subjectId, customer.beneficiaryIds, customerRecipients);
  if (shares.heldMinor > 0) return [{ mechanism: "vertical", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountMinor: shares.heldMinor, depthFromRoot: null }];
  if (shares.surplusMinor > 0) return [{ mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountMinor: shares.surplusMinor, depthFromRoot: null }];
  return [
    ...rewardLinesMinor("vertical_merchant", merchantRecipients, BigInt(shares.merchantShareMinor), treeWeightingRuleVersion),
    ...rewardLinesMinor("vertical_customer", customerRecipients, BigInt(shares.customerShareMinor), treeWeightingRuleVersion),
  ];
}

function planHorizontalMerchantMinor(
  pool: number,
  evidence: ReferralV3OrderEvidence["horizontalMerchant"],
  recipients: readonly ReferralV3Recipient[],
): ReferralV3SettlementLine[] {
  validateRecipients("horizontal_merchant", evidence.state, evidence.subjectId, evidence.beneficiaryIds, recipients);
  if (pool === 0) return [];
  if (evidence.state === "unverified") return [{ mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountMinor: pool, depthFromRoot: null }];
  if (evidence.state === "verified_absent") return [{ mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountMinor: pool, depthFromRoot: null }];
  return equalHorizontalRewardLinesMinor(recipients, BigInt(pool));
}

/** V3 has two vertical subpaths and exactly one horizontal subpath: merchant reroute only. */
export function buildReferralV3SettlementPlan(input: ReferralV3SettlementInput) {
  if (!Number.isSafeInteger(input.verticalPoolMinor) || input.verticalPoolMinor < 0
    || !Number.isSafeInteger(input.horizontalPoolMinor) || input.horizontalPoolMinor < 0
    || !Number.isSafeInteger(input.verticalPoolMinor + input.horizontalPoolMinor)) {
    throw new RangeError("V3 referral pools must be non-negative safe integers");
  }
  if (input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1
    && input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V2) {
    throw new TypeError("V3 settlement requires a known persisted registration tree weighting version");
  }
  const snapshot = validateReferralV3OrderEvidence(input.orderEvidence);
  assertCrossPrincipalExclusion(input);
  const pools = resolveReferralMechanismPoolsV3Minor(input.verticalPoolMinor, input.horizontalPoolMinor, {
    verticalMerchant: input.orderEvidence.verticalMerchant.state,
    verticalCustomer: input.orderEvidence.verticalCustomer.state,
    horizontalMerchant: input.orderEvidence.horizontalMerchant.state,
  });
  const lines = [
    ...planVerticalMinor(pools.verticalPoolMinor, input.orderEvidence, input.verticalMerchantRecipients, input.verticalCustomerRecipients, input.treeWeightingRuleVersion),
    ...planHorizontalMerchantMinor(pools.horizontalPoolMinor, input.orderEvidence.horizontalMerchant, input.horizontalMerchantRecipients),
  ];
  const totalAccountedMinor = lines.reduce((sum, line) => sum + line.amountMinor, 0);
  const totalInputMinor = input.verticalPoolMinor + input.horizontalPoolMinor;
  if (totalAccountedMinor !== totalInputMinor) throw new Error("V3 three-path settlement plan does not conserve referral pools");
  return {
    ruleVersion: snapshot.ruleVersion,
    treeWeightingRuleVersion: input.treeWeightingRuleVersion,
    orderId: snapshot.orderId,
    snapshotCanonicalMaterial: snapshot.snapshotCanonicalMaterial,
    poolTransfers: pools.transfer ? [pools.transfer] : [],
    lines,
    totalInputMinor,
    totalAccountedMinor,
  };
}

export function buildReferralV3SettlementPlanTahawy(input: {
  orderEvidence: ReferralV3OrderEvidence;
  /** Must be copied from the immutable order/allocation weighting snapshot. */
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
  verticalMerchantRecipients: readonly ReferralV3Recipient[];
  verticalCustomerRecipients: readonly ReferralV3Recipient[];
  horizontalMerchantRecipients: readonly ReferralV3Recipient[];
  verticalPoolTahawy: bigint;
  horizontalPoolTahawy: bigint;
}) {
  if (typeof input.verticalPoolTahawy !== "bigint" || input.verticalPoolTahawy < 0n
    || typeof input.horizontalPoolTahawy !== "bigint" || input.horizontalPoolTahawy < 0n) {
    throw new RangeError("V3 TAHAWY referral pools must be non-negative bigints");
  }
  if (input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1
    && input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V2) {
    throw new TypeError("V3 TAHAWY settlement requires a known persisted registration tree weighting version");
  }
  const snapshot = validateReferralV3OrderEvidence(input.orderEvidence);
  assertCrossPrincipalExclusion(input);
  const pools = resolveReferralMechanismPoolsV3Tahawy(input.verticalPoolTahawy, input.horizontalPoolTahawy, {
    verticalMerchant: input.orderEvidence.verticalMerchant.state,
    verticalCustomer: input.orderEvidence.verticalCustomer.state,
    horizontalMerchant: input.orderEvidence.horizontalMerchant.state,
  });
  const vertical = resolveReferralSubpathTahawyShares(
    pools.verticalPoolTahawy, input.orderEvidence.verticalMerchant.state, input.orderEvidence.verticalCustomer.state,
  );
  validateRecipients("vertical_merchant", input.orderEvidence.verticalMerchant.state, input.orderEvidence.verticalMerchant.subjectId, input.orderEvidence.verticalMerchant.beneficiaryIds, input.verticalMerchantRecipients);
  validateRecipients("vertical_customer", input.orderEvidence.verticalCustomer.state, input.orderEvidence.verticalCustomer.subjectId, input.orderEvidence.verticalCustomer.beneficiaryIds, input.verticalCustomerRecipients);
  const verticalLines: ReferralV3TahawyLine[] = vertical.heldTahawy > 0n
    ? [{ mechanism: "vertical", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountTahawy: vertical.heldTahawy.toString(), depthFromRoot: null }]
    : vertical.surplusTahawy > 0n
      ? [{ mechanism: "vertical", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountTahawy: vertical.surplusTahawy.toString(), depthFromRoot: null }]
      : [
          ...rewardLinesTahawy("vertical_merchant", input.verticalMerchantRecipients, vertical.merchantShareTahawy, input.treeWeightingRuleVersion),
          ...rewardLinesTahawy("vertical_customer", input.verticalCustomerRecipients, vertical.customerShareTahawy, input.treeWeightingRuleVersion),
        ];
  const horizontalEvidence = input.orderEvidence.horizontalMerchant;
  validateRecipients("horizontal_merchant", horizontalEvidence.state, horizontalEvidence.subjectId, horizontalEvidence.beneficiaryIds, input.horizontalMerchantRecipients);
  const horizontalLines: ReferralV3TahawyLine[] = pools.horizontalPoolTahawy === 0n ? [] : horizontalEvidence.state === "unverified"
    ? [{ mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountTahawy: pools.horizontalPoolTahawy.toString(), depthFromRoot: null }]
    : horizontalEvidence.state === "verified_absent"
      ? [{ mechanism: "horizontal", subpath: null, recipientId: null, disposition: "budget_surplus", dispositionReason: "verified_absent", amountTahawy: pools.horizontalPoolTahawy.toString(), depthFromRoot: null }]
      : equalHorizontalRewardLinesTahawy(input.horizontalMerchantRecipients, pools.horizontalPoolTahawy);
  const lines = [...verticalLines, ...horizontalLines];
  const totalInput = input.verticalPoolTahawy + input.horizontalPoolTahawy;
  const totalAccounted = lines.reduce((sum, line) => sum + BigInt(String(line.amountTahawy ?? 0)), 0n);
  if (totalInput !== totalAccounted) throw new Error("V3 TAHAWY three-path settlement plan does not conserve referral pools");
  return {
    ruleVersion: snapshot.ruleVersion,
    treeWeightingRuleVersion: input.treeWeightingRuleVersion,
    orderId: snapshot.orderId,
    snapshotCanonicalMaterial: snapshot.snapshotCanonicalMaterial,
    poolTransfers: pools.transfer ? [pools.transfer] : [],
    lines,
    totalInputTahawy: totalInput.toString(),
    totalAccountedTahawy: totalAccounted.toString(),
  };
}


/**
 * Successor settlement policy for new allocations. Unlike V3, the vertical and
 * horizontal source pools are independent: a verified-absent mechanism is sent
 * to Budget Surplus and is never transferred into the other mechanism.
 * Existing V3 snapshots continue to use buildReferralV3SettlementPlan unchanged.
 */
export const REFERRAL_SETTLEMENT_POLICY_V4 = "referral-settlement-v4-independent-vertical-horizontal-pools" as const;

export function buildReferralV4SettlementPlan(input: ReferralV3SettlementInput) {
  if (!Number.isSafeInteger(input.verticalPoolMinor) || input.verticalPoolMinor < 0
    || !Number.isSafeInteger(input.horizontalPoolMinor) || input.horizontalPoolMinor < 0
    || !Number.isSafeInteger(input.verticalPoolMinor + input.horizontalPoolMinor)) {
    throw new RangeError("V4 referral pools must be non-negative safe integers");
  }
  if (input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1) {
    throw new TypeError("V4 settlement requires the approved root-to-leaf 1:2:4 weighting version");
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

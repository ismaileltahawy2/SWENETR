import {
  resolveReferralSubpathMinorShares,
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



import {
  resolveReferralSubpathMinorShares,
  resolveReferralSubpathTahawyShares,
  type ReferralSubpathEvidenceState,
} from "./referral-channel-allocation";
import {
  validateReferralV3OrderEvidence,
  type ReferralV3OrderEvidence,
  type ReferralV3Subpath,
} from "./referral-v3-order-evidence";

export type ReferralV3Recipient = {
  id: string;
  /** Required only for vertical chains; root is depth 0 and each child increments by one. */
  depthFromRoot?: number;
};

export type ReferralV3SettlementInput = {
  orderEvidence: ReferralV3OrderEvidence;
  verticalMerchantRecipients: readonly ReferralV3Recipient[];
  verticalCustomerRecipients: readonly ReferralV3Recipient[];
  horizontalMerchantRecipients: readonly ReferralV3Recipient[];
  horizontalCustomerRecipients: readonly ReferralV3Recipient[];
  verticalPoolMinor: number;
  horizontalPoolMinor: number;
};

export type ReferralV3SettlementLine = {
  mechanism: "vertical" | "horizontal";
  subpath: ReferralV3Subpath | null;
  recipientId: string | null;
  disposition: "reward" | "budget_surplus" | "held";
  amountMinor: number;
  depthFromRoot: number | null;
};

function allocateByWeights(amount: bigint, weights: readonly bigint[]): bigint[] {
  if (weights.length === 0) {
    if (amount !== 0n) throw new TypeError("a present referral path requires recipients");
    return [];
  }
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0n);
  const rows = weights.map((weight, index) => {
    const numerator = amount * weight;
    return { index, amount: numerator / totalWeight, remainder: numerator % totalWeight };
  });
  let remaining = amount - rows.reduce((sum, row) => sum + row.amount, 0n);
  rows.sort((a, b) => a.remainder === b.remainder
    ? a.index - b.index
    : a.remainder > b.remainder ? -1 : 1);
  for (let i = 0; remaining > 0n; i++, remaining--) {
    rows[i % rows.length].amount += 1n;
  }
  rows.sort((a, b) => a.index - b.index);
  return rows.map((row) => row.amount);
}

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
  if (ids.length !== evidenceBeneficiaryIds.length
    || ids.some((id, index) => id !== evidenceBeneficiaryIds[index])) {
    throw new TypeError(`${subpath} recipients do not match the identities in the verified evidence snapshot`);
  }
  if (ids.includes(subjectId)) {
    throw new TypeError(`${subpath} cannot reward the order principal itself`);
  }
  if (state === "unverified" && recipients.length !== 0) {
    throw new TypeError(`${subpath} unverified evidence cannot carry beneficiaries`);
  }
  if (state === "verified_absent" && recipients.length !== 0) {
    throw new TypeError(`${subpath} verified absence cannot contain recipients`);
  }
  if (state === "verified_present" && recipients.length === 0) {
    throw new TypeError(`${subpath} verified presence requires recipients`);
  }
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

function buildPathLines(
  mechanism: "vertical" | "horizontal",
  subpath: ReferralV3Subpath,
  recipients: readonly ReferralV3Recipient[],
  amountMinor: number,
  disposition: "reward" | "budget_surplus" | "held",
): ReferralV3SettlementLine[] {
  if (amountMinor === 0) return [];
  if (disposition !== "reward") {
    return [{ mechanism, subpath, recipientId: null, disposition, amountMinor, depthFromRoot: null }];
  }
  const weights = subpath.startsWith("vertical_")
    ? recipients.map((_, index) => 2n ** BigInt(index))
    : recipients.map(() => 1n);
  const amounts = allocateByWeights(BigInt(amountMinor), weights);
  return recipients.map((recipient, index) => ({
    mechanism,
    subpath,
    recipientId: recipient.id,
    disposition: "reward" as const,
    amountMinor: Number(amounts[index]),
    depthFromRoot: subpath.startsWith("vertical_") ? recipient.depthFromRoot! : null,
  }));
}

function planMechanism(
  mechanism: "vertical" | "horizontal",
  pool: number,
  merchantKey: ReferralV3Subpath,
  customerKey: ReferralV3Subpath,
  evidence: ReferralV3OrderEvidence,
  merchantRecipients: readonly ReferralV3Recipient[],
  customerRecipients: readonly ReferralV3Recipient[],
): ReferralV3SettlementLine[] {
  const merchantState = evidence[merchantKey === "vertical_merchant" ? "verticalMerchant" : "horizontalMerchant"].state;
  const customerState = evidence[customerKey === "vertical_customer" ? "verticalCustomer" : "horizontalCustomer"].state;
  const shares = resolveReferralSubpathMinorShares(pool, merchantState, customerState);
  validateRecipients(merchantKey, merchantState, evidence[merchantKey === "vertical_merchant" ? "verticalMerchant" : "horizontalMerchant"].subjectId, evidence[merchantKey === "vertical_merchant" ? "verticalMerchant" : "horizontalMerchant"].beneficiaryIds, merchantRecipients);
  validateRecipients(customerKey, customerState, evidence[customerKey === "vertical_customer" ? "verticalCustomer" : "horizontalCustomer"].subjectId, evidence[customerKey === "vertical_customer" ? "verticalCustomer" : "horizontalCustomer"].beneficiaryIds, customerRecipients);
  if (shares.heldMinor > 0) {
    return [{
      mechanism, subpath: null,
      recipientId: null, disposition: "held", amountMinor: shares.heldMinor, depthFromRoot: null,
    }];
  }
  if (shares.surplusMinor > 0) {
    return [{
      mechanism, subpath: null, recipientId: null, disposition: "budget_surplus",
      amountMinor: shares.surplusMinor, depthFromRoot: null,
    }];
  }
  return [
    ...buildPathLines(mechanism, merchantKey, merchantRecipients, shares.merchantShareMinor, "reward"),
    ...buildPathLines(mechanism, customerKey, customerRecipients, shares.customerShareMinor, "reward"),
  ];
}

/**
 * Pure V3 allocation planner. All four recipient lists must come from separate,
 * authoritative loaders; this function never queries storage or infers attribution.
 * The caller must persist the validated evidence snapshot and this plan atomically.
 */
export function buildReferralV3SettlementPlan(input: ReferralV3SettlementInput) {
  if (!Number.isSafeInteger(input.verticalPoolMinor) || input.verticalPoolMinor < 0
    || !Number.isSafeInteger(input.horizontalPoolMinor) || input.horizontalPoolMinor < 0
    || !Number.isSafeInteger(input.verticalPoolMinor + input.horizontalPoolMinor)) {
    throw new RangeError("V3 referral pools must be non-negative safe integers");
  }
  const snapshot = validateReferralV3OrderEvidence(input.orderEvidence);
  const verticalLines = planMechanism(
    "vertical", input.verticalPoolMinor, "vertical_merchant", "vertical_customer",
    input.orderEvidence, input.verticalMerchantRecipients, input.verticalCustomerRecipients,
  );
  const horizontalLines = planMechanism(
    "horizontal", input.horizontalPoolMinor, "horizontal_merchant", "horizontal_customer",
    input.orderEvidence, input.horizontalMerchantRecipients, input.horizontalCustomerRecipients,
  );
  const lines = [...verticalLines, ...horizontalLines];
  const totalAccountedMinor = lines.reduce((sum, line) => sum + line.amountMinor, 0);
  const totalInputMinor = input.verticalPoolMinor + input.horizontalPoolMinor;
  if (totalAccountedMinor !== totalInputMinor) {
    throw new Error("V3 four-subpath settlement plan does not conserve referral pools");
  }
  return {
    ruleVersion: snapshot.ruleVersion,
    orderId: snapshot.orderId,
    snapshotCanonicalMaterial: snapshot.snapshotCanonicalMaterial,
    lines,
    totalInputMinor,
    totalAccountedMinor,
  };
}

export function buildReferralV3SettlementPlanTahawy(input: {
  orderEvidence: ReferralV3OrderEvidence;
  verticalMerchantRecipients: readonly ReferralV3Recipient[];
  verticalCustomerRecipients: readonly ReferralV3Recipient[];
  horizontalMerchantRecipients: readonly ReferralV3Recipient[];
  horizontalCustomerRecipients: readonly ReferralV3Recipient[];
  verticalPoolTahawy: bigint;
  horizontalPoolTahawy: bigint;
}) {
  if (typeof input.verticalPoolTahawy !== "bigint" || input.verticalPoolTahawy < 0n
    || typeof input.horizontalPoolTahawy !== "bigint" || input.horizontalPoolTahawy < 0n) {
    throw new RangeError("V3 TAHAWY referral pools must be non-negative bigints");
  }
  const snapshot = validateReferralV3OrderEvidence(input.orderEvidence);
  const build = (
    pool: bigint,
    merchantKey: ReferralV3Subpath,
    customerKey: ReferralV3Subpath,
    merchantRecipients: readonly ReferralV3Recipient[],
    customerRecipients: readonly ReferralV3Recipient[],
  ) => {
    const merchantEvidence = input.orderEvidence[merchantKey === "vertical_merchant" ? "verticalMerchant" : "horizontalMerchant"];
    const customerEvidence = input.orderEvidence[customerKey === "vertical_customer" ? "verticalCustomer" : "horizontalCustomer"];
    const shares = resolveReferralSubpathTahawyShares(pool, merchantEvidence.state, customerEvidence.state);
    validateRecipients(merchantKey, merchantEvidence.state, merchantEvidence.subjectId, merchantEvidence.beneficiaryIds, merchantRecipients);
    validateRecipients(customerKey, customerEvidence.state, customerEvidence.subjectId, customerEvidence.beneficiaryIds, customerRecipients);
    const path = (
      subpath: ReferralV3Subpath,
      recipients: readonly ReferralV3Recipient[],
      amount: bigint,
      disposition: "reward" | "budget_surplus" | "held",
    ) => {
      if (amount === 0n) return [];
      if (disposition !== "reward") return [{ mechanism: subpath.startsWith("vertical_") ? "vertical" as const : "horizontal" as const, subpath, recipientId: null, disposition, amountTahawy: amount.toString(), depthFromRoot: null }];
      const weights = subpath.startsWith("vertical_")
        ? recipients.map((_, index) => 2n ** BigInt(index))
        : recipients.map(() => 1n);
      return allocateByWeights(amount, weights).map((value, index) => ({
        mechanism: subpath.startsWith("vertical_") ? "vertical" as const : "horizontal" as const,
        subpath, recipientId: recipients[index].id, disposition: "reward" as const,
        amountTahawy: value.toString(),
        depthFromRoot: subpath.startsWith("vertical_") ? recipients[index].depthFromRoot! : null,
      }));
    };
    const held = shares.heldTahawy > 0n;
    const surplus = shares.surplusTahawy > 0n;
    if (held) return [{
      mechanism: merchantKey.startsWith("vertical_") ? "vertical" as const : "horizontal" as const,
      subpath: null, recipientId: null, disposition: "held" as const,
      amountTahawy: shares.heldTahawy.toString(), depthFromRoot: null,
    }];
    if (surplus) return [{
      mechanism: merchantKey.startsWith("vertical_") ? "vertical" as const : "horizontal" as const,
      subpath: null, recipientId: null, disposition: "budget_surplus" as const,
      amountTahawy: shares.surplusTahawy.toString(), depthFromRoot: null,
    }];
    return [
      ...path(merchantKey, merchantRecipients, shares.merchantShareTahawy, "reward"),
      ...path(customerKey, customerRecipients, shares.customerShareTahawy, "reward"),
    ];
  };
  const lines = [
    ...build(input.verticalPoolTahawy, "vertical_merchant", "vertical_customer", input.verticalMerchantRecipients, input.verticalCustomerRecipients),
    ...build(input.horizontalPoolTahawy, "horizontal_merchant", "horizontal_customer", input.horizontalMerchantRecipients, input.horizontalCustomerRecipients),
  ];
  const totalInput = input.verticalPoolTahawy + input.horizontalPoolTahawy;
  const totalAccounted = lines.reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n);
  if (totalInput !== totalAccounted) throw new Error("V3 TAHAWY settlement plan does not conserve referral pools");
  return {
    ruleVersion: snapshot.ruleVersion,
    orderId: snapshot.orderId,
    snapshotCanonicalMaterial: snapshot.snapshotCanonicalMaterial,
    lines,
    totalInputTahawy: totalInput.toString(),
    totalAccountedTahawy: totalAccounted.toString(),
  };
}

export const REFERRAL_CHANNEL_RULE_VERSION_V1 = "referral-channel-v1-fixed-10-10";
export const REFERRAL_CHANNEL_RULE_VERSION_V2 = "referral-channel-v2-full-share-to-sole-verified-path";
/** Current owner-approved rule: transfer an authoritatively absent broad-path pool to the sole remaining mechanism. */
export const REFERRAL_CHANNEL_RULE_VERSION_V3 = "referral-channel-v3-sole-available-mechanism-transfer";

/** Order-bound policy versions distinguish the historical single-tree/channel fallback from the final dual-tree independent pools. */
export const REFERRAL_DISTRIBUTION_POLICY_V1 = "referral-distribution-v1-customer-tree-channel-fallback" as const;
export const REFERRAL_DISTRIBUTION_POLICY_V2 = "referral-distribution-v2-dual-vertical-independent-channels" as const;
export type ReferralDistributionPolicyVersion =
  | typeof REFERRAL_DISTRIBUTION_POLICY_V1
  | typeof REFERRAL_DISTRIBUTION_POLICY_V2;


export function resolveReferralDistributionMinorShares(
  policyVersion: ReferralDistributionPolicyVersion,
  referralTreeShareMinor: number,
  transactionReferralShareMinor: number,
  availability: ReferralChannelAvailability,
) {
  if (policyVersion === REFERRAL_DISTRIBUTION_POLICY_V2) {
    if (!Number.isSafeInteger(referralTreeShareMinor) || referralTreeShareMinor < 0
      || !Number.isSafeInteger(transactionReferralShareMinor) || transactionReferralShareMinor < 0
      || !Number.isSafeInteger(referralTreeShareMinor + transactionReferralShareMinor)) {
      throw new RangeError("independent referral pools must be non-negative safe integers");
    }
    // The vertical and horizontal 20% pools are independent. Missing vertical
    // beneficiaries are resolved inside the two vertical role paths only.
    return { referralTreeShareMinor, transactionReferralShareMinor };
  }
  if (policyVersion === REFERRAL_DISTRIBUTION_POLICY_V1) {
    return resolveReferralChannelMinorShares(referralTreeShareMinor, transactionReferralShareMinor, availability);
  }
  throw new TypeError("unknown referral distribution policy version");
}

export function resolveReferralDistributionTahawyShares(
  policyVersion: ReferralDistributionPolicyVersion,
  referralTreeShareTahawy: bigint,
  transactionReferralShareTahawy: bigint,
  availability: ReferralChannelAvailability,
) {
  if (policyVersion === REFERRAL_DISTRIBUTION_POLICY_V2) {
    if (typeof referralTreeShareTahawy !== "bigint" || referralTreeShareTahawy < 0n
      || typeof transactionReferralShareTahawy !== "bigint" || transactionReferralShareTahawy < 0n) {
      throw new RangeError("independent TAHAWY referral pools must be non-negative bigints");
    }
    return { referralTreeShareTahawy, transactionReferralShareTahawy };
  }
  if (policyVersion === REFERRAL_DISTRIBUTION_POLICY_V1) {
    return resolveReferralChannelTahawyShares(referralTreeShareTahawy, transactionReferralShareTahawy, availability);
  }
  throw new TypeError("unknown referral distribution policy version");
}

export type ReferralChannelAvailability = {
  treeAvailable: boolean;
  transactionAvailable: boolean;
  evidenceVerified: boolean;
};

export function resolveReferralChannelMinorShares(
  referralTreeShareMinor: number,
  transactionReferralShareMinor: number,
  availability: ReferralChannelAvailability,
) {
  if (!Number.isSafeInteger(referralTreeShareMinor) || referralTreeShareMinor < 0
    || !Number.isSafeInteger(transactionReferralShareMinor) || transactionReferralShareMinor < 0) {
    throw new RangeError("referral channel shares must be non-negative safe integers");
  }
  if (!availability.evidenceVerified) {
    return { referralTreeShareMinor, transactionReferralShareMinor };
  }
  const total = referralTreeShareMinor + transactionReferralShareMinor;
  if (availability.treeAvailable && !availability.transactionAvailable) {
    return { referralTreeShareMinor: total, transactionReferralShareMinor: 0 };
  }
  if (!availability.treeAvailable && availability.transactionAvailable) {
    return { referralTreeShareMinor: 0, transactionReferralShareMinor: total };
  }
  // If both paths exist, preserve the configured 10% + 10% split. If neither
  // exists, retain both component identities so each unassigned half is
  // accounted to Budget Surplus with its own evidence/reason.
  return { referralTreeShareMinor, transactionReferralShareMinor };
}

export function resolveReferralChannelTahawyShares(
  referralTreeShareTahawy: bigint,
  transactionReferralShareTahawy: bigint,
  availability: ReferralChannelAvailability,
) {
  if (referralTreeShareTahawy < 0n || transactionReferralShareTahawy < 0n) {
    throw new RangeError("TAHAWY referral channel shares must be non-negative");
  }
  if (!availability.evidenceVerified) {
    return { referralTreeShareTahawy, transactionReferralShareTahawy };
  }
  const total = referralTreeShareTahawy + transactionReferralShareTahawy;
  if (availability.treeAvailable && !availability.transactionAvailable) {
    return { referralTreeShareTahawy: total, transactionReferralShareTahawy: 0n };
  }
  if (!availability.treeAvailable && availability.transactionAvailable) {
    return { referralTreeShareTahawy: 0n, transactionReferralShareTahawy: total };
  }
  return { referralTreeShareTahawy, transactionReferralShareTahawy };
}


/**
 * V3 owner policy: vertical registration referral and horizontal transaction
 * referral are the two broad mechanisms. Each receives 10% when both are
 * available. If one is authoritatively absent, its 10% moves to the other
 * mechanism, including when that remaining mechanism is unverified (the
 * combined amount is then held, never paid). If both are absent, each
 * mechanism's original pool remains separately attributable to Budget
 * Surplus. Unverified is never treated as absent.
 */
export function resolveReferralMechanismPoolsV3Minor(
  verticalPoolMinor: number,
  horizontalPoolMinor: number,
  evidence: {
    verticalMerchant: ReferralSubpathEvidenceState;
    verticalCustomer: ReferralSubpathEvidenceState;
    horizontalMerchant: ReferralSubpathEvidenceState;
  },
) {
  if (!Number.isSafeInteger(verticalPoolMinor) || verticalPoolMinor < 0
    || !Number.isSafeInteger(horizontalPoolMinor) || horizontalPoolMinor < 0
    || !Number.isSafeInteger(verticalPoolMinor + horizontalPoolMinor)) {
    throw new RangeError("V3 referral mechanism pools must be non-negative safe integers");
  }
  const verticalStates = [evidence.verticalMerchant, evidence.verticalCustomer];
  if (verticalStates.some((state) => !["verified_present", "verified_absent", "unverified"].includes(state))
    || !["verified_present", "verified_absent", "unverified"].includes(evidence.horizontalMerchant)) {
    throw new TypeError("V3 referral mechanism evidence state is invalid");
  }
  const verticalState: ReferralSubpathEvidenceState = verticalStates.includes("unverified")
    ? "unverified"
    : verticalStates.includes("verified_present") ? "verified_present" : "verified_absent";
  const horizontalState = evidence.horizontalMerchant;
  let vertical = verticalPoolMinor;
  let horizontal = horizontalPoolMinor;
  let transfer: { sourceMechanism: "vertical" | "horizontal"; destinationMechanism: "vertical" | "horizontal"; amountMinor: number } | null = null;
  if (verticalState === "verified_absent" && horizontalState !== "verified_absent") {
    horizontal += vertical;
    transfer = vertical > 0 ? { sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: vertical } : null;
    vertical = 0;
  } else if (horizontalState === "verified_absent" && verticalState !== "verified_absent") {
    vertical += horizontal;
    transfer = horizontal > 0 ? { sourceMechanism: "horizontal", destinationMechanism: "vertical", amountMinor: horizontal } : null;
    horizontal = 0;
  }
  return { verticalPoolMinor: vertical, horizontalPoolMinor: horizontal, verticalState, horizontalState, transfer };
}

export function resolveReferralMechanismPoolsV3Tahawy(
  verticalPoolTahawy: bigint,
  horizontalPoolTahawy: bigint,
  evidence: {
    verticalMerchant: ReferralSubpathEvidenceState;
    verticalCustomer: ReferralSubpathEvidenceState;
    horizontalMerchant: ReferralSubpathEvidenceState;
  },
) {
  if (typeof verticalPoolTahawy !== "bigint" || verticalPoolTahawy < 0n
    || typeof horizontalPoolTahawy !== "bigint" || horizontalPoolTahawy < 0n) {
    throw new RangeError("V3 TAHAWY referral mechanism pools must be non-negative bigints");
  }
  const verticalStates = [evidence.verticalMerchant, evidence.verticalCustomer];
  if (verticalStates.some((state) => !["verified_present", "verified_absent", "unverified"].includes(state))
    || !["verified_present", "verified_absent", "unverified"].includes(evidence.horizontalMerchant)) {
    throw new TypeError("V3 TAHAWY referral mechanism evidence state is invalid");
  }
  const verticalState: ReferralSubpathEvidenceState = verticalStates.includes("unverified")
    ? "unverified"
    : verticalStates.includes("verified_present") ? "verified_present" : "verified_absent";
  const horizontalState = evidence.horizontalMerchant;
  let vertical = verticalPoolTahawy;
  let horizontal = horizontalPoolTahawy;
  let transfer: { sourceMechanism: "vertical" | "horizontal"; destinationMechanism: "vertical" | "horizontal"; amountTahawy: string } | null = null;
  if (verticalState === "verified_absent" && horizontalState !== "verified_absent") {
    horizontal += vertical;
    transfer = vertical > 0n ? { sourceMechanism: "vertical", destinationMechanism: "horizontal", amountTahawy: vertical.toString() } : null;
    vertical = 0n;
  } else if (horizontalState === "verified_absent" && verticalState !== "verified_absent") {
    vertical += horizontal;
    transfer = horizontal > 0n ? { sourceMechanism: "horizontal", destinationMechanism: "vertical", amountTahawy: horizontal.toString() } : null;
    horizontal = 0n;
  }
  return { verticalPoolTahawy: vertical, horizontalPoolTahawy: horizontal, verticalState, horizontalState, transfer };
}

/**
 * Resolve V3 mechanism pools before splitting the vertical pool between the
 * merchant and customer registration ancestries.
 */
export type ReferralSubpathEvidenceState = "verified_present" | "verified_absent" | "unverified";

/**
 * Apply the owner-approved merchant/customer split within one mechanism only.
 * Any unverified subpath holds the entire mechanism pool: uncertainty is not
 * absence and must not trigger redistribution to the other subpath.
 */
export function resolveReferralSubpathMinorShares(
  mechanismPoolMinor: number,
  merchantPath: ReferralSubpathEvidenceState,
  customerPath: ReferralSubpathEvidenceState,
) {
  if (!Number.isSafeInteger(mechanismPoolMinor) || mechanismPoolMinor < 0) {
    throw new RangeError("mechanismPoolMinor must be a non-negative safe integer");
  }
  const states = [merchantPath, customerPath];
  if (states.some((state) => !["verified_present", "verified_absent", "unverified"].includes(state))) {
    throw new TypeError("referral subpath evidence state is invalid");
  }
  if (states.includes("unverified")) {
    return { merchantShareMinor: 0, customerShareMinor: 0, surplusMinor: 0, heldMinor: mechanismPoolMinor };
  }
  const presentCount = states.filter((state) => state === "verified_present").length;
  if (presentCount === 0) {
    return { merchantShareMinor: 0, customerShareMinor: 0, surplusMinor: mechanismPoolMinor, heldMinor: 0 };
  }
  if (presentCount === 1) {
    return {
      merchantShareMinor: merchantPath === "verified_present" ? mechanismPoolMinor : 0,
      customerShareMinor: customerPath === "verified_present" ? mechanismPoolMinor : 0,
      surplusMinor: 0,
      heldMinor: 0,
    };
  }
  const merchantShareMinor = Math.floor(mechanismPoolMinor / 2);
  return {
    merchantShareMinor,
    customerShareMinor: mechanismPoolMinor - merchantShareMinor,
    surplusMinor: 0,
    heldMinor: 0,
  };
}

export function resolveReferralSubpathTahawyShares(
  mechanismPoolTahawy: bigint,
  merchantPath: ReferralSubpathEvidenceState,
  customerPath: ReferralSubpathEvidenceState,
) {
  if (typeof mechanismPoolTahawy !== "bigint" || mechanismPoolTahawy < 0n) {
    throw new RangeError("mechanismPoolTahawy must be a non-negative bigint");
  }
  const states = [merchantPath, customerPath];
  if (states.some((state) => !["verified_present", "verified_absent", "unverified"].includes(state))) {
    throw new TypeError("referral subpath evidence state is invalid");
  }
  if (states.includes("unverified")) {
    return { merchantShareTahawy: 0n, customerShareTahawy: 0n, surplusTahawy: 0n, heldTahawy: mechanismPoolTahawy };
  }
  const presentCount = states.filter((state) => state === "verified_present").length;
  if (presentCount === 0) {
    return { merchantShareTahawy: 0n, customerShareTahawy: 0n, surplusTahawy: mechanismPoolTahawy, heldTahawy: 0n };
  }
  if (presentCount === 1) {
    return {
      merchantShareTahawy: merchantPath === "verified_present" ? mechanismPoolTahawy : 0n,
      customerShareTahawy: customerPath === "verified_present" ? mechanismPoolTahawy : 0n,
      surplusTahawy: 0n,
      heldTahawy: 0n,
    };
  }
  const merchantShareTahawy = mechanismPoolTahawy / 2n;
  return {
    merchantShareTahawy,
    customerShareTahawy: mechanismPoolTahawy - merchantShareTahawy,
    surplusTahawy: 0n,
    heldTahawy: 0n,
  };
}


/** Compose the vertical merchant/customer split and merchant-only horizontal pool. */
export function resolveReferralPolicyV3Minor(
  verticalPoolMinor: number,
  horizontalPoolMinor: number,
  evidence: {
    verticalMerchant: ReferralSubpathEvidenceState;
    verticalCustomer: ReferralSubpathEvidenceState;
    horizontalMerchant: ReferralSubpathEvidenceState;
  },
) {
  if (!Number.isSafeInteger(horizontalPoolMinor) || horizontalPoolMinor < 0) {
    throw new RangeError("horizontalPoolMinor must be a non-negative safe integer");
  }
  const pools = resolveReferralMechanismPoolsV3Minor(verticalPoolMinor, horizontalPoolMinor, evidence);
  const vertical = resolveReferralSubpathMinorShares(
    pools.verticalPoolMinor, evidence.verticalMerchant, evidence.verticalCustomer,
  );
  const horizontal = evidence.horizontalMerchant === "verified_present"
    ? { merchantShareMinor: pools.horizontalPoolMinor, surplusMinor: 0, heldMinor: 0 }
    : evidence.horizontalMerchant === "verified_absent"
      ? { merchantShareMinor: 0, surplusMinor: pools.horizontalPoolMinor, heldMinor: 0 }
      : evidence.horizontalMerchant === "unverified"
        ? { merchantShareMinor: 0, surplusMinor: 0, heldMinor: pools.horizontalPoolMinor }
        : (() => { throw new TypeError("horizontal merchant evidence state is invalid"); })();
  const totalInput = verticalPoolMinor + horizontalPoolMinor;
  const totalAccounted = vertical.merchantShareMinor + vertical.customerShareMinor
    + vertical.surplusMinor + vertical.heldMinor
    + horizontal.merchantShareMinor + horizontal.surplusMinor + horizontal.heldMinor;
  if (!Number.isSafeInteger(totalInput) || totalAccounted !== totalInput) {
    throw new Error("V3 referral mechanism conservation invariant failed");
  }
  return { vertical, horizontal, poolTransfers: pools.transfer ? [pools.transfer] : [], totalInputMinor: totalInput, totalAccountedMinor: totalAccounted };
}

export function resolveReferralPolicyV3Tahawy(
  verticalPoolTahawy: bigint,
  horizontalPoolTahawy: bigint,
  evidence: {
    verticalMerchant: ReferralSubpathEvidenceState;
    verticalCustomer: ReferralSubpathEvidenceState;
    horizontalMerchant: ReferralSubpathEvidenceState;
  },
) {
  if (typeof horizontalPoolTahawy !== "bigint" || horizontalPoolTahawy < 0n) {
    throw new RangeError("horizontalPoolTahawy must be a non-negative bigint");
  }
  const pools = resolveReferralMechanismPoolsV3Tahawy(verticalPoolTahawy, horizontalPoolTahawy, evidence);
  const vertical = resolveReferralSubpathTahawyShares(
    pools.verticalPoolTahawy, evidence.verticalMerchant, evidence.verticalCustomer,
  );
  const horizontal = evidence.horizontalMerchant === "verified_present"
    ? { merchantShareTahawy: pools.horizontalPoolTahawy, surplusTahawy: 0n, heldTahawy: 0n }
    : evidence.horizontalMerchant === "verified_absent"
      ? { merchantShareTahawy: 0n, surplusTahawy: pools.horizontalPoolTahawy, heldTahawy: 0n }
      : evidence.horizontalMerchant === "unverified"
        ? { merchantShareTahawy: 0n, surplusTahawy: 0n, heldTahawy: pools.horizontalPoolTahawy }
        : (() => { throw new TypeError("horizontal merchant evidence state is invalid"); })();
  const totalInput = verticalPoolTahawy + horizontalPoolTahawy;
  const totalAccounted = vertical.merchantShareTahawy + vertical.customerShareTahawy
    + vertical.surplusTahawy + vertical.heldTahawy
    + horizontal.merchantShareTahawy + horizontal.surplusTahawy + horizontal.heldTahawy;
  if (totalAccounted !== totalInput) {
    throw new Error("V3 TAHAWY referral mechanism conservation invariant failed");
  }
  return { vertical, horizontal, poolTransfers: pools.transfer ? [pools.transfer] : [], totalInputTahawy: totalInput, totalAccountedTahawy: totalAccounted };
}


export const REFERRAL_MECHANISM_POOL_RULE_V1 = "referral-mechanism-pools-v1-sole-available-transfer" as const;
export const REFERRAL_MECHANISM_POOL_RULE_V2 = "referral-mechanism-pools-v2-independent" as const;

/**
 * Current owner policy: vertical registration referrals and horizontal merchant
 * transaction referrals are independent 20% pools. Absence or uncertainty in
 * one mechanism never moves its allocation into the other mechanism.
 */
export function resolveIndependentReferralMechanismPoolsMinor(
  verticalPoolMinor: number,
  horizontalPoolMinor: number,
) {
  if (!Number.isSafeInteger(verticalPoolMinor) || verticalPoolMinor < 0
    || !Number.isSafeInteger(horizontalPoolMinor) || horizontalPoolMinor < 0
    || !Number.isSafeInteger(verticalPoolMinor + horizontalPoolMinor)) {
    throw new RangeError("independent referral pools must be non-negative safe integers");
  }
  return { verticalPoolMinor, horizontalPoolMinor, transfer: null };
}

export function resolveIndependentReferralMechanismPoolsTahawy(
  verticalPoolTahawy: bigint,
  horizontalPoolTahawy: bigint,
) {
  if (typeof verticalPoolTahawy !== "bigint" || verticalPoolTahawy < 0n
    || typeof horizontalPoolTahawy !== "bigint" || horizontalPoolTahawy < 0n) {
    throw new RangeError("independent TAHAWY referral pools must be non-negative bigints");
  }
  return { verticalPoolTahawy, horizontalPoolTahawy, transfer: null };
}

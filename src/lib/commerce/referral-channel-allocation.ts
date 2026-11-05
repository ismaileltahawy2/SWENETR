export const REFERRAL_CHANNEL_RULE_VERSION_V1 = "referral-channel-v1-fixed-10-10";
export const REFERRAL_CHANNEL_RULE_VERSION_V2 = "referral-channel-v2-full-share-to-sole-verified-path";
/** Current owner-approved rule: vertical and horizontal 20% pools remain independent. */
export const REFERRAL_CHANNEL_RULE_VERSION_V3 = "referral-channel-v3-independent-mechanisms";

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
 * V3 keeps the vertical registration-tree pool and horizontal order-journey
 * pool independent. Absence inside either pool is handled by that component's
 * own planner/surplus accounting; it must never be transferred to the other
 * mechanism. Unverified evidence is not absence and must remain held.
 */
export function resolveIndependentReferralMechanismMinorShares(
  referralTreeShareMinor: number,
  transactionReferralShareMinor: number,
  evidenceVerified: boolean,
) {
  if (!Number.isSafeInteger(referralTreeShareMinor) || referralTreeShareMinor < 0
    || !Number.isSafeInteger(transactionReferralShareMinor) || transactionReferralShareMinor < 0) {
    throw new RangeError("referral mechanism shares must be non-negative safe integers");
  }
  // Keep the pools unchanged whether evidence is verified or held. The caller
  // must block materialization on unverified evidence; this helper never treats
  // uncertainty as an absent path or reallocates across mechanisms.
  void evidenceVerified;
  return { referralTreeShareMinor, transactionReferralShareMinor };
}

export function resolveIndependentReferralMechanismTahawyShares(
  referralTreeShareTahawy: bigint,
  transactionReferralShareTahawy: bigint,
  evidenceVerified: boolean,
) {
  if (typeof referralTreeShareTahawy !== "bigint" || referralTreeShareTahawy < 0n
    || typeof transactionReferralShareTahawy !== "bigint" || transactionReferralShareTahawy < 0n) {
    throw new RangeError("TAHAWY referral mechanism shares must be non-negative bigints");
  }
  void evidenceVerified;
  return { referralTreeShareTahawy, transactionReferralShareTahawy };
}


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
  const vertical = resolveReferralSubpathMinorShares(
    verticalPoolMinor, evidence.verticalMerchant, evidence.verticalCustomer,
  );
  const horizontal = evidence.horizontalMerchant === "verified_present"
    ? { merchantShareMinor: horizontalPoolMinor, surplusMinor: 0, heldMinor: 0 }
    : evidence.horizontalMerchant === "verified_absent"
      ? { merchantShareMinor: 0, surplusMinor: horizontalPoolMinor, heldMinor: 0 }
      : evidence.horizontalMerchant === "unverified"
        ? { merchantShareMinor: 0, surplusMinor: 0, heldMinor: horizontalPoolMinor }
        : (() => { throw new TypeError("horizontal merchant evidence state is invalid"); })();
  const totalInput = verticalPoolMinor + horizontalPoolMinor;
  const totalAccounted = vertical.merchantShareMinor + vertical.customerShareMinor
    + vertical.surplusMinor + vertical.heldMinor
    + horizontal.merchantShareMinor + horizontal.surplusMinor + horizontal.heldMinor;
  if (!Number.isSafeInteger(totalInput) || totalAccounted !== totalInput) {
    throw new Error("V3 referral mechanism conservation invariant failed");
  }
  return { vertical, horizontal, totalInputMinor: totalInput, totalAccountedMinor: totalAccounted };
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
  const vertical = resolveReferralSubpathTahawyShares(
    verticalPoolTahawy, evidence.verticalMerchant, evidence.verticalCustomer,
  );
  const horizontal = evidence.horizontalMerchant === "verified_present"
    ? { merchantShareTahawy: horizontalPoolTahawy, surplusTahawy: 0n, heldTahawy: 0n }
    : evidence.horizontalMerchant === "verified_absent"
      ? { merchantShareTahawy: 0n, surplusTahawy: horizontalPoolTahawy, heldTahawy: 0n }
      : evidence.horizontalMerchant === "unverified"
        ? { merchantShareTahawy: 0n, surplusTahawy: 0n, heldTahawy: horizontalPoolTahawy }
        : (() => { throw new TypeError("horizontal merchant evidence state is invalid"); })();
  const totalInput = verticalPoolTahawy + horizontalPoolTahawy;
  const totalAccounted = vertical.merchantShareTahawy + vertical.customerShareTahawy
    + vertical.surplusTahawy + vertical.heldTahawy
    + horizontal.merchantShareTahawy + horizontal.surplusTahawy + horizontal.heldTahawy;
  if (totalAccounted !== totalInput) {
    throw new Error("V3 TAHAWY referral mechanism conservation invariant failed");
  }
  return { vertical, horizontal, totalInputTahawy: totalInput, totalAccountedTahawy: totalAccounted };
}

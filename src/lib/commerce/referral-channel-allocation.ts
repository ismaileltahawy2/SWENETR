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

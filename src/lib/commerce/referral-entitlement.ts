/**
 * Pure disposition logic for the existing 40% referral bucket.
 *
 * This helper only applies an already-calculated referralShareMinor. It does not
 * calculate the platform commission, establish eligibility, write a ledger, or
 * authorize payout. Callers must supply independently evidenced decisions.
 */
export type ReferralEligibilityDecision = "qualifies" | "does_not_qualify" | "unresolved";

export type ReferralEntitlementDisposition = {
  generationTreeMinor: number;
  merchantRerouteMinor: number;
  budgetSurplusMinor: number;
  heldForReviewMinor: number;
  disposition: "split" | "generation_tree_only" | "merchant_reroute_only" | "surplus" | "held";
};

function assertReferralMinorAmount(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("referralShareMinor must be a non-negative safe integer in minor units");
  }
}

/**
 * Apply the approved entitlement matrix to the one existing referral bucket.
 * If either mechanism is unresolved, hold the whole bucket because the final
 * split depends on that decision. If exactly one qualifies and the other is
 * conclusively ineligible, that one receives the entire bucket. If both are
 * conclusively ineligible, the bucket goes to budget surplus exactly once.
 */
export function decideReferralEntitlementDisposition(
  referralShareMinor: number,
  generationTree: ReferralEligibilityDecision,
  merchantReroute: ReferralEligibilityDecision,
): ReferralEntitlementDisposition {
  assertReferralMinorAmount(referralShareMinor);

  const validDecisions: readonly string[] = ["qualifies", "does_not_qualify", "unresolved"];
  if (!validDecisions.includes(generationTree) || !validDecisions.includes(merchantReroute)) {
    throw new RangeError("referral eligibility decisions must use a recognized decision state");
  }

  if (generationTree === "unresolved" || merchantReroute === "unresolved") {
    return {
      generationTreeMinor: 0,
      merchantRerouteMinor: 0,
      budgetSurplusMinor: 0,
      heldForReviewMinor: referralShareMinor,
      disposition: "held",
    };
  }

  if (generationTree === "qualifies" && merchantReroute === "qualifies") {
    const merchantRerouteMinor = Math.floor(referralShareMinor / 2);
    const generationTreeMinor = referralShareMinor - merchantRerouteMinor;
    return {
      generationTreeMinor,
      merchantRerouteMinor,
      budgetSurplusMinor: 0,
      heldForReviewMinor: 0,
      disposition: "split",
    };
  }

  if (generationTree === "qualifies") {
    return {
      generationTreeMinor: referralShareMinor,
      merchantRerouteMinor: 0,
      budgetSurplusMinor: 0,
      heldForReviewMinor: 0,
      disposition: "generation_tree_only",
    };
  }

  if (merchantReroute === "qualifies") {
    return {
      generationTreeMinor: 0,
      merchantRerouteMinor: referralShareMinor,
      budgetSurplusMinor: 0,
      heldForReviewMinor: 0,
      disposition: "merchant_reroute_only",
    };
  }

  return {
    generationTreeMinor: 0,
    merchantRerouteMinor: 0,
    budgetSurplusMinor: referralShareMinor,
    heldForReviewMinor: 0,
    disposition: "surplus",
  };
}

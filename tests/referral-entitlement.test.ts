import { describe, expect, test } from "bun:test";
import { decideReferralEntitlementDisposition } from "../src/lib/commerce/referral-entitlement";

describe("approved referral entitlement disposition", () => {
  test("awards the full existing referral bucket to the only qualifying mechanism", () => {
    expect(decideReferralEntitlementDisposition(400, "qualifies", "does_not_qualify")).toEqual({
      generationTreeMinor: 400,
      merchantRerouteMinor: 0,
      budgetSurplusMinor: 0,
      heldForReviewMinor: 0,
      disposition: "generation_tree_only",
    });
    expect(decideReferralEntitlementDisposition(400, "does_not_qualify", "qualifies")).toEqual({
      generationTreeMinor: 0,
      merchantRerouteMinor: 400,
      budgetSurplusMinor: 0,
      heldForReviewMinor: 0,
      disposition: "merchant_reroute_only",
    });
  });

  test("splits the same bucket when both mechanisms qualify and conserves odd minor units", () => {
    expect(decideReferralEntitlementDisposition(400, "qualifies", "qualifies")).toEqual({
      generationTreeMinor: 200,
      merchantRerouteMinor: 200,
      budgetSurplusMinor: 0,
      heldForReviewMinor: 0,
      disposition: "split",
    });
    const odd = decideReferralEntitlementDisposition(101, "qualifies", "qualifies");
    expect(odd.generationTreeMinor).toBe(51);
    expect(odd.merchantRerouteMinor).toBe(50);
    expect(odd.generationTreeMinor + odd.merchantRerouteMinor).toBe(101);
  });

  test("moves the bucket to budget surplus only when both mechanisms are conclusively ineligible", () => {
    expect(decideReferralEntitlementDisposition(400, "does_not_qualify", "does_not_qualify")).toEqual({
      generationTreeMinor: 0,
      merchantRerouteMinor: 0,
      budgetSurplusMinor: 400,
      heldForReviewMinor: 0,
      disposition: "surplus",
    });
  });

  test("holds the entire bucket if either decision is unresolved", () => {
    for (const decisions of [
      ["qualifies", "unresolved"],
      ["unresolved", "qualifies"],
      ["does_not_qualify", "unresolved"],
      ["unresolved", "does_not_qualify"],
      ["unresolved", "unresolved"],
    ] as const) {
      expect(decideReferralEntitlementDisposition(400, decisions[0], decisions[1])).toEqual({
        generationTreeMinor: 0,
        merchantRerouteMinor: 0,
        budgetSurplusMinor: 0,
        heldForReviewMinor: 400,
        disposition: "held",
      });
    }
  });

  test("conserves every minor unit across all disposition combinations", () => {
    const statuses = ["qualifies", "does_not_qualify", "unresolved"] as const;
    for (let amount = 0; amount <= 1_000; amount += 1) {
      for (const generationTree of statuses) {
        for (const merchantReroute of statuses) {
          const result = decideReferralEntitlementDisposition(amount, generationTree, merchantReroute);
          expect(
            result.generationTreeMinor +
              result.merchantRerouteMinor +
              result.budgetSurplusMinor +
              result.heldForReviewMinor,
          ).toBe(amount);
        }
      }
    }
  });

  test("rejects negative, fractional and unsafe monetary inputs", () => {
    expect(() => decideReferralEntitlementDisposition(-1, "qualifies", "does_not_qualify")).toThrow(RangeError);
    expect(() => decideReferralEntitlementDisposition(1.5, "qualifies", "does_not_qualify")).toThrow(RangeError);
    expect(() => decideReferralEntitlementDisposition(Number.MAX_SAFE_INTEGER + 1, "qualifies", "does_not_qualify")).toThrow(RangeError);
  });

  test("rejects unknown runtime decision states instead of treating them as ineligible", () => {
    expect(() => decideReferralEntitlementDisposition(400, "qualifies", "unexpected" as never)).toThrow(RangeError);
    expect(() => decideReferralEntitlementDisposition(400, "unexpected" as never, "does_not_qualify")).toThrow(RangeError);
  });
});

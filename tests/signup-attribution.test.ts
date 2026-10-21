import { describe, expect, test } from "bun:test";
import { resolveSignupAttribution } from "../src/lib/commerce/signup-attribution";
import { calculateCommissionAllocation } from "../src/lib/commerce/commission-allocation";

describe("signup referral link role neutrality", () => {
  test.each([
    ["customer", "customer"], ["customer", "merchant"], ["customer", "supplier"],
    ["merchant", "customer"], ["merchant", "merchant"], ["merchant", "supplier"],
    ["supplier", "customer"], ["supplier", "merchant"], ["supplier", "supplier"],
  ] as const)("keeps account role %s independent of %s link owner", (accountRole, linkOwnerRole) => {
    expect(resolveSignupAttribution({
      accountRole,
      linkOwnerRole,
      referralCode: " SWN-123 ",
    })).toEqual({
      accountRole,
      referralLinkOwnerRole: linkOwnerRole,
      referralCode: "SWN-123",
    });
  });

  test("signup referral owner does not alter the pure 1% commission allocation", () => {
    const expected = calculateCommissionAllocation(100_000);
    for (const accountRole of ["customer", "merchant", "supplier"] as const) {
      for (const linkOwnerRole of ["customer", "merchant", "supplier"] as const) {
        resolveSignupAttribution({ accountRole, linkOwnerRole, referralCode: "SWN-123" });
        expect(calculateCommissionAllocation(100_000)).toEqual(expected);
      }
    }
  });

  test("rejects an empty referral code rather than recording empty attribution", () => {
    expect(() => resolveSignupAttribution({
      accountRole: "merchant",
      linkOwnerRole: "customer",
      referralCode: "  ",
    })).toThrow("referralCode must be non-empty");
  });
});

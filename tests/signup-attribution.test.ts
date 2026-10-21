import { describe, expect, test } from "bun:test";
import { resolveSignupAttribution } from "../src/lib/commerce/signup-attribution";

describe("signup referral link role neutrality", () => {
  test.each([
    ["customer", "customer"],
    ["customer", "merchant"],
    ["merchant", "customer"],
    ["merchant", "merchant"],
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

  test("rejects an empty referral code rather than recording empty attribution", () => {
    expect(() => resolveSignupAttribution({
      accountRole: "merchant",
      linkOwnerRole: "customer",
      referralCode: "  ",
    })).toThrow("referralCode must be non-empty");
  });
});

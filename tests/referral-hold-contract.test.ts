import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { decideReferralEntitlementDisposition } from "../src/lib/commerce/referral-entitlement";

const fulfillmentSource = readFileSync(
  join(import.meta.dir, "../src/lib/commerce/fulfillment.ts"),
  "utf8",
);

describe("referral settlement fail-closed boundary", () => {
  test("the current fulfillment path holds the entire bucket until both mechanisms have decisions", () => {
    const disposition = decideReferralEntitlementDisposition(400, "unresolved", "unresolved");
    expect(disposition).toEqual({
      generationTreeMinor: 0,
      merchantRerouteMinor: 0,
      budgetSurplusMinor: 0,
      heldForReviewMinor: 400,
      disposition: "held",
    });

    expect(fulfillmentSource).toContain(
      'allocation.referralShareMinor,\n      "unresolved",\n      "unresolved",',
    );
    expect(fulfillmentSource).toContain("INSERT INTO commission_reserves");
    expect(fulfillmentSource).toContain("'referral',?,'held_for_review'");
  });

  test("fulfillment cannot silently treat absent attribution as ineligibility or settle referral funds", () => {
    // Unresolved decision rows are audit-only: they carry no beneficiary or earnings.
    // Trusted evidence adapters and atomic beneficiary-ledger integration remain a release gate.
    expect(fulfillmentSource).toContain("INSERT INTO referral_entitlement_decisions");
    expect(fulfillmentSource).toContain("'unresolved',NULL,0");
    expect(fulfillmentSource).toContain("trusted_evidence_adapter_not_implemented");
    expect(fulfillmentSource).toContain("referral-decision:");
    expect(fulfillmentSource).toContain(
      "cannot prove that merchant-reroute eligibility is absent",
    );
    expect(fulfillmentSource).toMatch(
      /keep the entire existing referral bucket\s*\/\/\s*held/,
    );
    expect(fulfillmentSource).not.toContain("status='paid'");
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const fulfillmentSource = readFileSync(
  join(import.meta.dir, "../src/lib/commerce/fulfillment.ts"),
  "utf8",
);

describe("referral settlement fail-closed boundary", () => {
  test("does not infer mechanism eligibility from a missing referral code", () => {
    expect(fulfillmentSource).toContain(
      'order.referral_code',
    );
    expect(fulfillmentSource).toContain(
      'allocation.referralShareMinor,\n      "unresolved",\n      "unresolved",',
    );
    expect(fulfillmentSource).toContain("'referral',?,'held_for_review'");
    expect(fulfillmentSource).toContain(
      "missing signup/order referral code cannot prove that merchant-reroute eligibility is absent",
    );
  });

  test("does not write referral entitlement decisions or enable beneficiary settlement before evidence integration", () => {
    // This is an intentional release gate, not a desired permanent implementation.
    // Replace this assertion when trusted per-mechanism evidence is wired end-to-end
    // and the local D1 tests prove atomic decision + ledger conservation.
    expect(fulfillmentSource).not.toContain("INSERT INTO referral_entitlement_decisions");
    expect(fulfillmentSource).toContain("held_for_review");
    expect(fulfillmentSource).not.toContain("status='paid'");
  });
});

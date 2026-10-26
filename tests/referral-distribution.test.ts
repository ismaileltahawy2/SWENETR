import { describe, expect, test } from "bun:test";
import {
  distributeReferralTreePool,
  distributeTransactionReferralPool,
} from "../src/lib/commerce/referral-distribution";

describe("referral distribution rules", () => {
  test("empty verified tree leaves the pool undistributed for explicit surplus/review handling", () => {
    expect(distributeReferralTreePool(101, [])).toEqual({ shares: [], undistributedMinor: 101 });
  });

  test("tree shares follow geometric root-to-leaf weights and conserve the full pool", () => {
    const result = distributeReferralTreePool(70, ["root", "middle", "leaf"]);
    expect(result.shares.map((share) => share.weight)).toEqual([1n, 2n, 4n]);
    expect(result.shares.map((share) => share.amountMinor)).toEqual([10, 20, 40]);
    expect(result.shares.reduce((sum, share) => sum + share.amountMinor, 0)).toBe(70);
    expect(result.undistributedMinor).toBe(0);
  });

  test("tree distribution deterministically preserves odd minor units", () => {
    const first = distributeReferralTreePool(101, ["root", "parent", "leaf"]);
    const second = distributeReferralTreePool(101, ["root", "parent", "leaf"]);
    expect(first).toEqual(second);
    expect(first.shares.reduce((sum, share) => sum + share.amountMinor, 0)).toBe(101);
  });

  test("rejects duplicate or malformed ancestry identities", () => {
    expect(() => distributeReferralTreePool(10, ["root", "root"])).toThrow(TypeError);
    expect(() => distributeReferralTreePool(10, ["root", " "])).toThrow(TypeError);
    expect(() => distributeReferralTreePool(-1, ["root"])).toThrow(RangeError);
  });

  test("transaction referral splits equally between distinct eligible merchants", () => {
    expect(distributeTransactionReferralPool(101, ["m3", "m1", "m2"])).toEqual({
      shares: [
        { merchantId: "m1", amountMinor: 33 },
        { merchantId: "m2", amountMinor: 33 },
        { merchantId: "m3", amountMinor: 33 },
      ],
      undistributedMinor: 2,
    });
  });

  test("transaction referral sends all amount to undistributed handling if nobody qualifies", () => {
    expect(distributeTransactionReferralPool(20, [])).toEqual({ shares: [], undistributedMinor: 20 });
  });
});

import { describe, expect, test } from "bun:test";
import {
  distributeReferralTreePool,
  distributeReferralTreePoolTahawy,
  distributeTransactionReferralPool,
} from "../src/lib/commerce/referral-distribution";

describe("referral distribution rules", () => {
  test("empty verified tree leaves the pool undistributed for explicit surplus/review handling", () => {
    expect(distributeReferralTreePool(101, [])).toEqual({ shares: [], undistributedMinor: 101 });
  });

  test("each lower registration level receives half the immediately higher level", () => {
    const twoLevels = distributeReferralTreePool(20, ["root", "nearest"]);
    expect(twoLevels.shares.map((share) => share.weight)).toEqual([2n, 1n]);
    expect(twoLevels.shares.map((share) => share.amountMinor)).toEqual([13, 7]);

    const threeLevels = distributeReferralTreePool(70, ["root", "middle", "nearest"]);
    expect(threeLevels.shares.map((share) => share.weight)).toEqual([4n, 2n, 1n]);
    expect(threeLevels.shares.map((share) => share.amountMinor)).toEqual([40, 20, 10]);
    expect(threeLevels.shares.reduce((sum, share) => sum + share.amountMinor, 0)).toBe(70);
    expect(threeLevels.undistributedMinor).toBe(0);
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

describe("exact TAHAWY referral-tree distribution", () => {
  test("conserves the exact pool with descending root-to-leaf weights", () => {
    const result = distributeReferralTreePoolTahawy(7_000_000_001n, ["root", "middle", "nearest"]);
    expect(result.undistributedTahawy).toBe(0n);
    expect(result.shares.reduce((sum, share) => sum + share.amountTahawy, 0n)).toBe(7_000_000_001n);
    expect(result.shares.map((share) => share.userId)).toEqual(["root", "middle", "nearest"]);
    expect(result.shares.map((share) => share.weight)).toEqual([4n, 2n, 1n]);
  });

  test("routes the entire pool to unearned when ancestry is empty", () => {
    expect(distributeReferralTreePoolTahawy(123n, [])).toEqual({ shares: [], undistributedTahawy: 123n });
  });

  test("rejects negative values and duplicate ancestry", () => {
    expect(() => distributeReferralTreePoolTahawy(-1n, ["root"])).toThrow(RangeError);
    expect(() => distributeReferralTreePoolTahawy(10n, ["root", "root"])).toThrow(TypeError);
  });
});

describe("transaction referral identity validation", () => {
  test("rejects duplicate merchant identities", () => {
    expect(() => distributeTransactionReferralPool(10, ["merchant", "merchant"])).toThrow(TypeError);
  });
});

describe("referral minor-unit pool validation", () => {
  test("rejects fractional and unsafe integer pools for both referral splitters", () => {
    expect(() => distributeReferralTreePool(1.5, ["root"])).toThrow(RangeError);
    expect(() => distributeReferralTreePool(Number.MAX_SAFE_INTEGER + 1, ["root"])).toThrow(RangeError);
    expect(() => distributeTransactionReferralPool(1.5, ["merchant"])).toThrow(RangeError);
    expect(() => distributeTransactionReferralPool(Number.MAX_SAFE_INTEGER + 1, ["merchant"])).toThrow(RangeError);
  });
});

describe("referral distribution conservation regression", () => {
  test("conserves every pool from 0 through 128 minor units across varied beneficiary counts", () => {
    for (let pool = 0; pool <= 128; pool += 1) {
      for (let count = 0; count <= 8; count += 1) {
        const treeIds = Array.from({ length: count }, (_, index) => `tree-${index}`);
        const merchantIds = Array.from({ length: count }, (_, index) => `merchant-${index}`);
        const tree = distributeReferralTreePool(pool, treeIds);
        const transaction = distributeTransactionReferralPool(pool, merchantIds);

        expect(tree.shares.reduce((sum, share) => sum + share.amountMinor, 0) + tree.undistributedMinor).toBe(pool);
        expect(transaction.shares.reduce((sum, share) => sum + share.amountMinor, 0) + transaction.undistributedMinor).toBe(pool);
        expect(tree.shares.every((share) => Number.isSafeInteger(share.amountMinor) && share.amountMinor >= 0)).toBe(true);
        expect(transaction.shares.every((share) => Number.isSafeInteger(share.amountMinor) && share.amountMinor >= 0)).toBe(true);
      }
    }
  });
});

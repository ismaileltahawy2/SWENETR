import { expect, test } from "bun:test";
import {
  distributeReferralTreePool,
  distributeReferralTreePoolTahawy,
  distributeTransactionReferralPool,
} from "../src/lib/commerce/referral-distribution";

test("vertical registration referrals use the approved root-to-leaf 1:2:4 weights", () => {
  const result = distributeReferralTreePool(28, ["root", "middle", "leaf"]);
  expect(result.shares.map((share) => [share.userId, share.weight, share.amountMinor])).toEqual([
    ["root", 1n, 4],
    ["middle", 2n, 8],
    ["leaf", 4n, 16],
  ]);
  expect(result.undistributedMinor).toBe(0);
});

test("a fourth vertical level is not assigned an invented 1:2:4:8 share", () => {
  const result = distributeReferralTreePool(28, ["a", "b", "c", "d"]);
  expect(result.shares).toEqual([]);
  expect(result.undistributedMinor).toBe(28);
});

test("TAHAWY vertical referrals follow the same 1:2:4 weights and depth guard", () => {
  const result = distributeReferralTreePoolTahawy(28n, ["root", "middle", "leaf"]);
  expect(result.shares.map((share) => [share.userId, share.weight, share.amountTahawy])).toEqual([
    ["root", 1n, 4n],
    ["middle", 2n, 8n],
    ["leaf", 4n, 16n],
  ]);
  const deeper = distributeReferralTreePoolTahawy(28n, ["a", "b", "c", "d"]);
  expect(deeper.shares).toEqual([]);
  expect(deeper.undistributedTahawy).toBe(28n);
});

test("horizontal transaction referrals remain equal-share and preserve minor-unit remainder", () => {
  const result = distributeTransactionReferralPool(20, ["merchant-c", "merchant-a", "merchant-b"]);
  expect(result.shares).toEqual([
    { merchantId: "merchant-a", amountMinor: 6 },
    { merchantId: "merchant-b", amountMinor: 6 },
    { merchantId: "merchant-c", amountMinor: 6 },
  ]);
  expect(result.undistributedMinor).toBe(2);
});

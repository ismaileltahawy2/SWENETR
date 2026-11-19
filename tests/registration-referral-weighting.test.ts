import { describe, expect, test } from "bun:test";
import {
  distributeRegistrationReferralMinor,
  distributeRegistrationReferralTahawy,
  registrationTreeWeights,
  REGISTRATION_TREE_RULE_V1,
  REGISTRATION_TREE_RULE_V2,
} from "../src/lib/commerce/registration-referral-weighting";

describe("versioned registration-referral weighting", () => {
  test("applies final vertical v1 weights 1:2:4", () => {
    const result = distributeRegistrationReferralMinor(700, ["root", "middle", "nearest"], REGISTRATION_TREE_RULE_V1);
    expect(result.shares.map((row) => row.weight)).toEqual([1n, 2n, 4n]);
    expect(result.shares.map((row) => row.amountMinor)).toEqual([100, 200, 400]);
    expect(result.undistributedMinor).toBe(0);
  });

  test("preserves historical v2 reverse weights 4:2:1", () => {
    const result = distributeRegistrationReferralMinor(700, ["root", "middle", "nearest"], REGISTRATION_TREE_RULE_V2);
    expect(result.shares.map((row) => row.weight)).toEqual([4n, 2n, 1n]);
    expect(result.shares.map((row) => row.amountMinor)).toEqual([400, 200, 100]);
    expect(result.shares.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(700);
  });

  test("uses deterministic largest remainder for 500 minor units under v2", () => {
    const result = distributeRegistrationReferralMinor(500, ["root", "middle", "nearest"], REGISTRATION_TREE_RULE_V2);
    expect(result.shares.map((row) => row.amountMinor)).toEqual([286, 143, 71]);
    expect(result.shares.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(500);
  });

  test("keeps one-recipient and two-recipient chains normalized by depth", () => {
    expect(distributeRegistrationReferralMinor(9, ["root"], REGISTRATION_TREE_RULE_V2).shares.map((x) => x.amountMinor)).toEqual([9]);
    expect(distributeRegistrationReferralMinor(9, ["root", "nearest"], REGISTRATION_TREE_RULE_V2).shares.map((x) => x.weight)).toEqual([2n, 1n]);
  });

  test("keeps TAHAWY exact and version-specific", () => {
    const result = distributeRegistrationReferralTahawy(7_000_000_001n, ["root", "middle", "nearest"], REGISTRATION_TREE_RULE_V2);
    expect(result.shares.map((row) => row.weight)).toEqual([4n, 2n, 1n]);
    expect(result.shares.reduce((sum, row) => sum + row.amount, 0n)).toBe(7_000_000_001n);
    expect(result.undistributedTahawy).toBe(0n);
  });

  test("returns an empty chain's pool undistributed without inventing recipients", () => {
    expect(distributeRegistrationReferralMinor(101, [], REGISTRATION_TREE_RULE_V2)).toEqual({
      shares: [], undistributedMinor: 101,
    });
  });

  test("rejects malformed identities and invalid pools while allowing deep finite chains", () => {
    expect(() => distributeRegistrationReferralMinor(-1, ["root"], REGISTRATION_TREE_RULE_V2)).toThrow(RangeError);
    expect(() => distributeRegistrationReferralMinor(1.5, ["root"], REGISTRATION_TREE_RULE_V2)).toThrow(RangeError);
    expect(() => distributeRegistrationReferralMinor(1, ["root", "root"], REGISTRATION_TREE_RULE_V2)).toThrow(TypeError);
    expect(() => distributeRegistrationReferralMinor(1, [" "], REGISTRATION_TREE_RULE_V2)).toThrow(TypeError);
    expect(() => distributeRegistrationReferralMinor(1, ["root"], "unknown" as never)).toThrow(TypeError);
    expect(() => registrationTreeWeights(0, 1, "unknown" as never)).toThrow(TypeError);
    const deep = distributeRegistrationReferralMinor(65, Array.from({ length: 65 }, (_, i) => `u${i}`), REGISTRATION_TREE_RULE_V1);
    expect(deep.shares).toHaveLength(65);
    expect(deep.shares[64]?.weight).toBe(1n << 64n);
    expect(deep.shares.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(65);
    expect(registrationTreeWeights(1024, 1025, REGISTRATION_TREE_RULE_V1)).toBe(1n << 1024n);
  });

  test("geometric weighting and bigint apportionment continue beyond the operational ancestry-read budget", () => {
    const depth = 2048;
    expect(registrationTreeWeights(depth, depth + 1, REGISTRATION_TREE_RULE_V1)).toBe(1n << 2048n);
    const ids = Array.from({ length: depth + 1 }, (_, index) => `deep-user-${index}`);
    const result = distributeRegistrationReferralMinor(depth + 1, ids, REGISTRATION_TREE_RULE_V1);
    expect(result.shares).toHaveLength(depth + 1);
    expect(result.shares[depth]?.weight).toBe(1n << 2048n);
    expect(result.shares.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(depth + 1);
    expect(result.undistributedMinor).toBe(0);
  });

  test("retains final and historical algorithms as distinct immutable identifiers", () => {
    expect(REGISTRATION_TREE_RULE_V1).not.toBe(REGISTRATION_TREE_RULE_V2);
  });
});

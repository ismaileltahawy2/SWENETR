import { describe, expect, test } from "bun:test";
import {
  resolveReferralChannelMinorShares,
  resolveReferralChannelTahawyShares,
} from "../src/lib/commerce/referral-channel-allocation";

describe("referral channel allocation", () => {
  test("preserves the configured 10% + 10% split when both paths exist", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: true, transactionAvailable: true, evidenceVerified: true,
    })).toEqual({ referralTreeShareMinor: 5, transactionReferralShareMinor: 5 });
  });

  test("moves the complete referral 20% to the only verified registration-tree path", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: true, transactionAvailable: false, evidenceVerified: true,
    })).toEqual({ referralTreeShareMinor: 10, transactionReferralShareMinor: 0 });
  });

  test("moves the complete referral 20% to the only verified horizontal merchant path", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: false, transactionAvailable: true, evidenceVerified: true,
    })).toEqual({ referralTreeShareMinor: 0, transactionReferralShareMinor: 10 });
  });

  test("keeps both components separately identifiable when neither path exists", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: false, transactionAvailable: false, evidenceVerified: true,
    })).toEqual({ referralTreeShareMinor: 5, transactionReferralShareMinor: 5 });
  });

  test("does not reallocate when attribution evidence is invalid or unverified", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: false, transactionAvailable: true, evidenceVerified: false,
    })).toEqual({ referralTreeShareMinor: 5, transactionReferralShareMinor: 5 });
  });

  test("applies the same single-path rule to TAHAWY accounting units", () => {
    expect(resolveReferralChannelTahawyShares(500n, 500n, {
      treeAvailable: false, transactionAvailable: true, evidenceVerified: true,
    })).toEqual({ referralTreeShareTahawy: 0n, transactionReferralShareTahawy: 1000n });
  });

  test("rejects invalid minor-unit amounts", () => {
    expect(() => resolveReferralChannelMinorShares(-1, 5, {
      treeAvailable: true, transactionAvailable: false, evidenceVerified: true,
    })).toThrow(RangeError);
  });
});

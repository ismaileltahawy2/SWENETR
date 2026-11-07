import { describe, expect, test } from "bun:test";
import {
  MAX_VERIFIED_REFERRAL_ANCESTRY_DEPTH,
  resolveVerifiedReferralAncestry,
  type ReferralAncestryEdge,
} from "../src/lib/commerce/referral-ancestry";

const edge = (
  parent_user_id: string,
  child_user_id: string,
  status: string = "verified",
): ReferralAncestryEdge => ({ parent_user_id, child_user_id, status });

describe("verified registration referral ancestry", () => {
  test("returns the verified chain root-to-leaf and excludes the sale customer", () => {
    expect(resolveVerifiedReferralAncestry("customer", [
      edge("root", "middle"),
      edge("middle", "customer"),
    ])).toEqual({
      ok: true,
      rootToLeafUserIds: ["root", "middle"],
      reason: "verified_chain",
    });
  });



  test("rewards only the actual ancestor chain and excludes every same-depth peer branch", () => {
    const result = resolveVerifiedReferralAncestry("customer", [
      edge("root", "middle"),
      edge("root", "same-depth-peer"),
      edge("middle", "customer"),
      edge("same-depth-peer", "peer-child"),
      edge("middle", "customer-sibling"),
    ]);

    expect(result).toEqual({
      ok: true,
      rootToLeafUserIds: ["root", "middle"],
      reason: "verified_chain",
    });
    if (result.ok) {
      expect(result.rootToLeafUserIds).not.toContain("same-depth-peer");
      expect(result.rootToLeafUserIds).not.toContain("peer-child");
      expect(result.rootToLeafUserIds).not.toContain("customer-sibling");
    }
  });

  test("returns an empty successful result when the account has no referral parent", () => {
    expect(resolveVerifiedReferralAncestry("customer", [
      edge("root", "other"),
    ])).toEqual({
      ok: true,
      rootToLeafUserIds: [],
      reason: "no_referral_chain",
    });
  });

  test("fails closed when the direct edge is held, rejected, or reversed", () => {
    for (const status of ["held", "rejected", "reversed"]) {
      expect(resolveVerifiedReferralAncestry("customer", [
        edge("root", "customer", status),
      ])).toEqual({
        ok: false,
        rootToLeafUserIds: [],
        reason: "unverified_edge",
      });
    }
  });

  test("does not pay a partial chain when an older edge is not verified", () => {
    expect(resolveVerifiedReferralAncestry("customer", [
      edge("root", "middle", "held"),
      edge("middle", "customer"),
    ])).toEqual({
      ok: false,
      rootToLeafUserIds: [],
      reason: "unverified_edge",
    });
  });

  test("rejects duplicate child edges rather than choosing one nondeterministically", () => {
    expect(resolveVerifiedReferralAncestry("customer", [
      edge("root-a", "customer"),
      edge("root-b", "customer"),
    ])).toEqual({
      ok: false,
      rootToLeafUserIds: [],
      reason: "duplicate_child_edge",
    });
  });

  test("detects cycles and never returns a partial payout chain", () => {
    expect(resolveVerifiedReferralAncestry("customer", [
      edge("middle", "customer"),
      edge("customer", "middle"),
    ])).toEqual({
      ok: false,
      rootToLeafUserIds: [],
      reason: "cycle_detected",
    });
  });

  test("enforces a bounded ancestry depth", () => {
    expect(resolveVerifiedReferralAncestry("u3", [
      edge("u0", "u1"),
      edge("u1", "u2"),
      edge("u2", "u3"),
    ], 2)).toEqual({
      ok: false,
      rootToLeafUserIds: [],
      reason: "depth_limit_exceeded",
    });
    expect(MAX_VERIFIED_REFERRAL_ANCESTRY_DEPTH).toBe(32);
  });

  test("rejects malformed IDs and unsafe depth settings", () => {
    expect(resolveVerifiedReferralAncestry(" customer", [])).toEqual({
      ok: false,
      rootToLeafUserIds: [],
      reason: "invalid_input",
    });
    expect(resolveVerifiedReferralAncestry("customer", [], 33)).toEqual({
      ok: false,
      rootToLeafUserIds: [],
      reason: "invalid_input",
    });
  });
});

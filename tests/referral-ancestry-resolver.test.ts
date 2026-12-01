import { expect, test } from "bun:test";
import { resolveVerifiedReferralAncestry, type ReferralTreeEdgeFact } from "../src/lib/commerce/referral-ancestry-resolver";

const edge = (
  id: string,
  parent_user_id: string,
  child_user_id: string,
  status: ReferralTreeEdgeFact["status"] = "verified",
): ReferralTreeEdgeFact => ({
  id, parent_user_id, child_user_id, status,
  rule_version: "referral-tree-v1-parent-half-child",
});

test("resolves only verified ancestors in root-to-leaf order and excludes the sale customer", () => {
  expect(resolveVerifiedReferralAncestry("customer", [
    edge("e2", "middle", "customer"),
    edge("e1", "root", "middle"),
    edge("unrelated", "other-root", "other-child"),
  ])).toEqual({
    ok: true,
    rootToLeafUserIds: ["root", "middle"],
    edgeIdsRootToLeaf: ["e1", "e2"],
    ruleVersions: [
      "referral-tree-v1-parent-half-child",
      "referral-tree-v1-parent-half-child",
    ],
  });
});

test("preserves the exact rule version for each edge in the ancestry chain", () => {
  const result = resolveVerifiedReferralAncestry("customer", [
    edge("edge-customer", "middle", "customer"),
    { ...edge("edge-middle", "root", "middle"), rule_version: "referral-tree-v2-parent-half-child" },
  ]);
  expect(result).toMatchObject({
    ok: true,
    rootToLeafUserIds: ["root", "middle"],
    edgeIdsRootToLeaf: ["edge-middle", "edge-customer"],
    ruleVersions: [
      "referral-tree-v2-parent-half-child",
      "referral-tree-v1-parent-half-child",
    ],
  });
});

test("routes absent ancestry to surplus rather than inventing a beneficiary", () => {
  expect(resolveVerifiedReferralAncestry("customer", [])).toMatchObject({
    ok: false, reason: "no_referral_attribution",
    rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
  });
});

test("does not skip a held, rejected, or reversed edge to create partial ancestry", () => {
  for (const status of ["held", "rejected", "reversed"] as const) {
    expect(resolveVerifiedReferralAncestry("customer", [
      edge("e2", "middle", "customer"),
      edge("e1", "root", "middle", status),
    ])).toMatchObject({
      ok: false, reason: "unverified_ancestry",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    });
  }
});

test("rejects duplicate parent evidence and ancestry cycles", () => {
  expect(resolveVerifiedReferralAncestry("customer", [
    edge("e1", "root-a", "customer"),
    edge("e2", "root-b", "customer"),
  ])).toMatchObject({ ok: false, reason: "invalid_ancestry" });

  expect(resolveVerifiedReferralAncestry("customer", [
    edge("e1", "parent", "customer"),
    edge("e2", "customer", "parent"),
  ])).toMatchObject({ ok: false, reason: "invalid_ancestry" });
});

test("rejects malformed identifiers and self-parent edges", () => {
  expect(resolveVerifiedReferralAncestry(" customer", [])).toMatchObject({
    ok: false, reason: "invalid_ancestry",
  });
  expect(resolveVerifiedReferralAncestry("customer", [
    edge("e1", "customer", "customer"),
  ])).toMatchObject({ ok: false, reason: "invalid_ancestry" });
});

test("unrelated malformed legacy edge does not poison a separate valid ancestry path", () => {
  const result = resolveVerifiedReferralAncestry("customer", [
    edge("e1", "root", "customer"),
    {
      id: "bad-unrelated",
      parent_user_id: " ",
      child_user_id: "unrelated-child",
      status: "held",
      rule_version: "referral-tree-v1-parent-half-child",
    },
  ]);
  expect(result).toMatchObject({
    ok: true,
    rootToLeafUserIds: ["root"],
    edgeIdsRootToLeaf: ["e1"],
  });
});

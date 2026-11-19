import { expect, test } from "bun:test";
import { resolveOrderReferralAncestry, resolveVerifiedReferralAncestry, type ReferralTreeEdgeFact } from "../src/lib/commerce/referral-ancestry-resolver";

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
    ruleVersions: ["referral-tree-v1-parent-half-child"],
  });
});


test("returns only the target account's ancestors and excludes same-depth peers and sibling branches", () => {
  const result = resolveVerifiedReferralAncestry("customer", [
    edge("e1", "root", "middle"),
    edge("peer", "root", "same-depth-peer"),
    edge("e2", "middle", "customer"),
    edge("peer-child", "same-depth-peer", "peer-child"),
    edge("customer-sibling", "middle", "customer-sibling"),
  ]);

  expect(result).toEqual({
    ok: true,
    rootToLeafUserIds: ["root", "middle"],
    edgeIdsRootToLeaf: ["e1", "e2"],
    ruleVersions: ["referral-tree-v1-parent-half-child"],
  });
});

test("treats a missing order customer identity as invalid evidence, not absent referral ancestry", () => {
  expect(resolveOrderReferralAncestry(null, [])).toMatchObject({
    ok: false, reason: "invalid_ancestry",
    rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
  });
  expect(resolveOrderReferralAncestry("customer", [])).toMatchObject({
    ok: false, reason: "no_referral_attribution",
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
    edge("e1", "same", "same"),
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


test("pure ancestry resolver accepts a complete chain exactly at the operational budget", () => {
  const edges = Array.from({ length: 1024 }, (_, index) =>
    edge(`budget-${index}`, `budget-node-${index}`, index === 0 ? "budget-leaf" : `budget-node-${index - 1}`),
  );
  const result = resolveVerifiedReferralAncestry("budget-leaf", edges);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("expected the complete 1,024-edge path to be accepted");
  expect(result.rootToLeafUserIds).toHaveLength(1024);
  expect(result.rootToLeafUserIds[0]).toBe("budget-node-1023");
  expect(result.rootToLeafUserIds[1023]).toBe("budget-node-0");
});

test("pure ancestry resolver rejects a chain beyond the shared operational budget", () => {
  const edges = Array.from({ length: 1025 }, (_, index) =>
    edge(`deep-${index}`, `node-${index}`, index === 0 ? "leaf" : `node-${index - 1}`),
  );
  expect(resolveVerifiedReferralAncestry("leaf", edges)).toMatchObject({
    ok: false,
    reason: "invalid_ancestry",
    rootToLeafUserIds: [],
  });
});

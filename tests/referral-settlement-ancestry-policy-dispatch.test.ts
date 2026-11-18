import { expect, test } from "bun:test";
import { loadVerifiedReferralAncestry, type ReferralEdgeReader } from "../src/lib/commerce/referral-ancestry-loader";
import { loadVerifiedReferralV3RoleAncestry, type ReferralV3AncestryReader } from "../src/lib/commerce/referral-v3-role-ancestry-loader";

const legacyEdge = {
  id: "legacy-edge",
  parent_user_id: "legacy-root",
  child_user_id: "customer-leaf",
  status: "verified" as const,
  rule_version: "referral-tree-v1-parent-half-child",
  parent_role_at_creation: null,
  child_role_at_creation: null,
};

function legacyReader(): ReferralEdgeReader {
  return {
    prepare(sql: string) {
      expect(sql).toContain("FROM referral_tree_edges WHERE child_user_id=?");
      return {
        bind(child: unknown) {
          return {
            async all<T>() {
              return {
                results: (child === "customer-leaf" ? [legacyEdge] : []) as T[],
              };
            },
          };
        },
      };
    },
  };
}

function roleBoundReader(): ReferralV3AncestryReader {
  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async first<T>() {
              return null as T | null;
            },
            async all<T>() {
              if (sql.includes("FROM orders")) return { results: [{ id: "order-legacy" }] as T[] };
              if (sql.includes("FROM users")) return { results: [{ id: "customer-leaf", role: "customer" }] as T[] };
              if (sql.includes("FROM referral_tree_edges")) {
                const child = values[0];
                return {
                  results: (child === "customer-leaf" ? [{
                    ...legacyEdge,
                    current_parent_role: "merchant",
                    current_child_role: "customer",
                  }] : []) as T[],
                };
              }
              throw new Error("unexpected ancestry query");
            },
          };
        },
      };
    },
  };
}

test("legacy V1 ancestry remains readable when role-at-creation snapshots are NULL", async () => {
  const result = await loadVerifiedReferralAncestry(legacyReader(), "customer-leaf");
  expect(result).toMatchObject({
    ok: true,
    rootToLeafUserIds: ["legacy-root"],
    edgeIdsRootToLeaf: ["legacy-edge"],
  });
});

test("role-bound V2 ancestry fails closed for the same legacy edge without role snapshots", async () => {
  const result = await loadVerifiedReferralV3RoleAncestry(
    roleBoundReader(),
    "order-legacy",
    "customer-leaf",
    "customer",
    "fulfilled",
  );
  expect(result.evidence).toMatchObject({
    state: "unverified",
    authoritativeComplete: false,
  });
  expect(result.beneficiaryIdsRootToLeaf).toEqual([]);
});

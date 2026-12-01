import { expect, test } from "bun:test";
import { loadVerifiedReferralAncestry, type ReferralEdgeReader } from "../src/lib/commerce/referral-ancestry-loader";

type Row = {
  id: string;
  parent_user_id: string | null;
  child_user_id: string;
  status: "held" | "verified" | "rejected" | "reversed";
  rule_version: string;
};

function reader(rows: Row[], calls: string[] = []): ReferralEdgeReader {
  return {
    prepare(sql: string) {
      expect(sql).toContain("FROM referral_tree_edges WHERE child_user_id=?");
      return {
        bind(child: unknown) {
          calls.push(String(child));
          return {
            async all<T>() {
              return { results: rows.filter((row) => row.child_user_id === child).slice(0, 2) as T[] };
            },
          };
        },
      };
    },
  };
}

const row = (id: string, parent_user_id: string | null, child_user_id: string, status: Row["status"] = "verified"): Row => ({
  id, parent_user_id, child_user_id, status, rule_version: "referral-tree-v1-parent-half-child",
});

test("loads only the sale customer's ancestry path from persisted edge rows", async () => {
  const calls: string[] = [];
  const result = await loadVerifiedReferralAncestry(reader([
    row("e2", "middle", "customer"),
    row("e1", "root", "middle"),
    row("unrelated", "other", "unrelated-child"),
  ], calls), "customer");
  expect(result).toMatchObject({ ok: true, rootToLeafUserIds: ["root", "middle"], edgeIdsRootToLeaf: ["e1", "e2"] });
  expect(calls).toEqual(["customer", "middle", "root"]);
});

test("fails closed on a NULL-parent sentinel rather than inventing attribution", async () => {
  const result = await loadVerifiedReferralAncestry(reader([
    row("sentinel", null, "customer"),
  ]), "customer");
  expect(result).toMatchObject({ ok: false, reason: "invalid_ancestry", rootToLeafUserIds: [] });
});

test("does not skip a held edge or continue into older ancestors", async () => {
  const calls: string[] = [];
  const result = await loadVerifiedReferralAncestry(reader([
    row("e2", "middle", "customer"),
    row("e1", "root", "middle", "held"),
  ], calls), "customer");
  expect(result).toMatchObject({ ok: false, reason: "unverified_ancestry" });
  expect(calls).toEqual(["customer", "middle"]);
});

test("detects duplicate rows and caps cycles/depth safely", async () => {
  const duplicate = await loadVerifiedReferralAncestry(reader([
    row("e1", "root-a", "customer"),
    row("e2", "root-b", "customer"),
  ]), "customer");
  expect(duplicate).toMatchObject({ ok: false, reason: "invalid_ancestry" });

  const cycle = await loadVerifiedReferralAncestry(reader([
    row("e1", "parent", "customer"),
    row("e2", "customer", "parent"),
  ]), "customer");
  expect(cycle).toMatchObject({ ok: false, reason: "invalid_ancestry" });
});


test("fails closed when the persisted ancestry read throws", async () => {
  const db: ReferralEdgeReader = {
    prepare() {
      return {
        bind() {
          return {
            async all<T>(): Promise<{ results?: T[] }> {
              throw new Error("temporary database failure");
            },
          };
        },
      };
    },
  };
  const result = await loadVerifiedReferralAncestry(db, "customer");
  expect(result).toMatchObject({ ok: false, reason: "invalid_ancestry", rootToLeafUserIds: [] });
});


test("fails closed when ancestry exceeds the persisted 53-edge beneficiary ceiling", async () => {
  const edges: Row[] = Array.from({ length: 54 }, (_, index) => row(
    `edge-${index}`,
    `user-${index + 1}`,
    index === 0 ? "customer" : `user-${index}`,
  ));
  const calls: string[] = [];
  const result = await loadVerifiedReferralAncestry(reader(edges, calls), "customer");
  expect(result).toMatchObject({ ok: false, reason: "invalid_ancestry", rootToLeafUserIds: [] });
  expect(calls).toHaveLength(54);
});

test("accepts exactly 53 ancestry edges (depth indexes 0..52) after confirming the root has no parent", async () => {
  const edges: Row[] = Array.from({ length: 53 }, (_, index) => row(
    `edge-${index}`,
    `user-${index + 1}`,
    index === 0 ? "customer" : `user-${index}`,
  ));
  const calls: string[] = [];
  const result = await loadVerifiedReferralAncestry(reader(edges, calls), "customer");
  expect(result).toMatchObject({ ok: true });
  if (result.ok) {
    expect(result.rootToLeafUserIds).toHaveLength(53);
    expect(result.edgeIdsRootToLeaf).toHaveLength(53);
    expect(result.ruleVersions).toHaveLength(53);
  }
  expect(calls).toHaveLength(54);
});


test("fails closed on malformed persisted edge facts", async () => {
  const malformed = {
    id: "edge-bad",
    parent_user_id: "root",
    child_user_id: "customer",
    status: "unexpected-status",
    rule_version: "referral-tree-v1-parent-half-child",
  } as unknown as Row;
  const result = await loadVerifiedReferralAncestry(reader([malformed]), "customer");
  expect(result).toMatchObject({ ok: false, reason: "invalid_ancestry", rootToLeafUserIds: [] });
});


for (const status of ["rejected", "reversed"] as const) {
  test(`fails closed on a ${status} ancestry edge`, async () => {
    const calls: string[] = [];
    const result = await loadVerifiedReferralAncestry(reader([
      row("edge-current", "middle", "customer"),
      row("edge-parent", "root", "middle", status),
    ], calls), "customer");
    expect(result).toMatchObject({ ok: false, reason: "unverified_ancestry", rootToLeafUserIds: [] });
    expect(calls).toEqual(["customer", "middle"]);
  });
}


test("fails closed when the database adapter omits the results array", async () => {
  const db: ReferralEdgeReader = {
    prepare() {
      return {
        bind() {
          return {
            async all<T>() {
              return {} as { results?: T[] };
            },
          };
        },
      };
    },
  };
  const result = await loadVerifiedReferralAncestry(db, "customer");
  expect(result).toMatchObject({ ok: false, reason: "invalid_ancestry", rootToLeafUserIds: [] });
});

test("fails closed on null or structurally incomplete persisted rows", async () => {
  for (const malformed of [
    null,
    { id: "edge-missing-parent", child_user_id: "customer", status: "verified", rule_version: "referral-tree-v1-parent-half-child" },
    { id: "", parent_user_id: "root", child_user_id: "customer", status: "verified", rule_version: "referral-tree-v1-parent-half-child" },
    { id: "edge-blank-parent", parent_user_id: "   ", child_user_id: "customer", status: "verified", rule_version: "referral-tree-v1-parent-half-child" },
    { id: "edge-padded-parent", parent_user_id: " root ", child_user_id: "customer", status: "verified", rule_version: "referral-tree-v1-parent-half-child" },
    { id: "edge-blank-rule", parent_user_id: "root", child_user_id: "customer", status: "verified", rule_version: "   " },
    { id: "edge-padded-rule", parent_user_id: "root", child_user_id: "customer", status: "verified", rule_version: " referral-tree-v1-parent-half-child " },
    { id: "edge-padded-id ", parent_user_id: "root", child_user_id: "customer", status: "verified", rule_version: "referral-tree-v1-parent-half-child" },
  ]) {
    const db: ReferralEdgeReader = {
      prepare() {
        return {
          bind() {
            return {
              async all<T>() {
                return { results: [malformed] as T[] };
              },
            };
          },
        };
      },
    };
    await expect(loadVerifiedReferralAncestry(db, "customer")).resolves.toMatchObject({
      ok: false, reason: "invalid_ancestry", rootToLeafUserIds: [],
    });
  }
});

test("fails closed when a query returns an edge for a different child", async () => {
  const db: ReferralEdgeReader = {
    prepare() {
      return {
        bind() {
          return {
            async all<T>() {
              return { results: [row("wrong-child-edge", "root", "someone-else")] as T[] };
            },
          };
        },
      };
    },
  };
  const result = await loadVerifiedReferralAncestry(db, "customer");
  expect(result).toMatchObject({ ok: false, reason: "invalid_ancestry", rootToLeafUserIds: [] });
});

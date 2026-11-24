import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  buildReferralV3RoleAncestryBatchGuard,
} from "../src/lib/commerce/referral-v3-ancestry-batch-guard";
import type { ReferralV3RoleAncestryResult } from "../src/lib/commerce/referral-v3-role-ancestry-loader";

function makePath(input: {
  orderId: string;
  subjectId: string;
  role: "merchant" | "customer";
  edges?: Array<{ id: string; parent: string; child: string; version?: string }>;
}): ReferralV3RoleAncestryResult {
  const edges = input.edges ?? [];
  return {
    evidence: {
      state: edges.length ? "verified_present" : "verified_absent",
      orderId: input.orderId,
      subjectId: input.subjectId,
      source: `referral_tree_edges.role_bound.${input.role}.accepted_preflight`,
      evidenceIds: edges.length ? edges.map((edge) => edge.id) : [`query:referral_tree_edges:child=${input.subjectId}`],
      beneficiaryIds: edges.map((edge) => edge.parent),
      snapshotDigest: "a".repeat(64),
      authoritativeComplete: true,
    },
    beneficiaryIdsRootToLeaf: edges.map((edge) => edge.parent),
    edgeIdsRootToLeaf: edges.map((edge) => edge.id),
    ruleVersions: [...new Set(edges.map((edge) => edge.version ?? "tree-v2"))],
    edgeFactsRootToLeaf: edges.map((edge) => ({
      id: edge.id,
      parentUserId: edge.parent,
      childUserId: edge.child,
      ruleVersion: edge.version ?? "tree-v2",
      parentRoleAtCreation: input.role,
      childRoleAtCreation: input.role,
    })),
  };
}

function createDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE orders(
      id TEXT PRIMARY KEY, status TEXT NOT NULL,
      merchant_id TEXT NOT NULL, customer_user_id TEXT NOT NULL
    );
    CREATE TABLE referral_tree_edges(
      id TEXT PRIMARY KEY, parent_user_id TEXT NOT NULL, child_user_id TEXT NOT NULL,
      status TEXT NOT NULL, rule_version TEXT NOT NULL,
      parent_role_at_creation TEXT, child_role_at_creation TEXT
    );
    CREATE TABLE order_events(
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL, event_type TEXT NOT NULL,
      note TEXT NOT NULL, actor_user_id TEXT NOT NULL
    );
    INSERT INTO users VALUES
      ('merchant-root','merchant'),('merchant-middle','merchant'),('merchant-leaf','merchant'),
      ('customer-root','customer'),('customer-leaf','customer'),('actor','admin');
    INSERT INTO orders VALUES
      ('order-a','fulfilled','merchant-leaf','customer-leaf');
    INSERT INTO referral_tree_edges VALUES
      ('merchant-edge-1','merchant-root','merchant-middle','verified','tree-v2','merchant','merchant'),
      ('merchant-edge-2','merchant-middle','merchant-leaf','verified','tree-v2','merchant','merchant'),
      ('customer-edge-1','customer-root','customer-leaf','verified','tree-v2','customer','customer');
  `);
  const adapter = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return { sql, values };
        },
      };
    },
  };
  return { sqlite, adapter };
}

type BoundStatement = { sql: string; values: unknown[] };

function buildGuard(adapter: ReturnType<typeof createDb>["adapter"]): BoundStatement {
  const merchant = makePath({
    orderId: "order-a", subjectId: "merchant-leaf", role: "merchant",
    edges: [
      { id: "merchant-edge-1", parent: "merchant-root", child: "merchant-middle" },
      { id: "merchant-edge-2", parent: "merchant-middle", child: "merchant-leaf" },
    ],
  });
  const customer = makePath({
    orderId: "order-a", subjectId: "customer-leaf", role: "customer",
    edges: [{ id: "customer-edge-1", parent: "customer-root", child: "customer-leaf" }],
  });
  const statement = buildReferralV3RoleAncestryBatchGuard(adapter, {
    orderId: "order-a", merchantId: "merchant-leaf", customerId: "customer-leaf",
    actorId: "actor", guardId: "guard-a",
    merchant: { role: "merchant", subjectId: "merchant-leaf", result: merchant },
    customer: { role: "customer", subjectId: "customer-leaf", result: customer },
  });
  expect(statement).not.toBeNull();
  return statement as unknown as BoundStatement;
}

function runGuard(sqlite: Database, statement: BoundStatement) {
  sqlite.query(statement.sql).run(...statement.values as never[]);
}

test("batch ancestry guard accepts exact merchant and customer paths", () => {
  const { sqlite, adapter } = createDb();
  try {
    const statement = buildGuard(adapter);
    expect(() => runGuard(sqlite, statement as unknown as BoundStatement)).not.toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard aborts if an edge changes after accepted-order preflight", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.query("UPDATE referral_tree_edges SET status='reversed' WHERE id='merchant-edge-2'").run();
    const statement = buildGuard(adapter);
    expect(() => runGuard(sqlite, statement)).toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard aborts if a new ancestor is attached to a captured root", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec(`
      INSERT INTO users VALUES ('late-parent','merchant');
      INSERT INTO referral_tree_edges VALUES
        ('late-edge','late-parent','merchant-root','verified','tree-v2','merchant','merchant');
    `);
    const statement = buildGuard(adapter);
    expect(() => runGuard(sqlite, statement)).toThrow();
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard proves absence only while the subject still has no parent edge", () => {
  const { sqlite, adapter } = createDb();
  try {
    const merchant = makePath({ orderId: "order-a", subjectId: "merchant-leaf", role: "merchant" });
    const customer = makePath({ orderId: "order-a", subjectId: "customer-leaf", role: "customer" });
    sqlite.query("DELETE FROM referral_tree_edges").run();
    const statement = buildReferralV3RoleAncestryBatchGuard(adapter, {
      orderId: "order-a", merchantId: "merchant-leaf", customerId: "customer-leaf",
      actorId: "actor", guardId: "guard-absent",
      merchant: { role: "merchant", subjectId: "merchant-leaf", result: merchant },
      customer: { role: "customer", subjectId: "customer-leaf", result: customer },
    });
    expect(statement).not.toBeNull();
    expect(() => runGuard(sqlite, statement)).not.toThrow();
    sqlite.exec(`
      INSERT INTO users VALUES ('late-parent','merchant');
      INSERT INTO referral_tree_edges VALUES
        ('late-edge','late-parent','merchant-leaf','verified','tree-v2','merchant','merchant');
    `);
    expect(() => runGuard(sqlite, statement)).toThrow();
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard rejects malformed or cross-role captured paths before SQL construction", () => {
  const { sqlite, adapter } = createDb();
  try {
    const statement = buildReferralV3RoleAncestryBatchGuard(adapter, {
      orderId: "order-a", merchantId: "merchant-leaf", customerId: "customer-leaf",
      actorId: "actor", guardId: "guard-invalid",
      merchant: {
        role: "merchant", subjectId: "merchant-leaf",
        result: makePath({
          orderId: "order-a", subjectId: "merchant-leaf", role: "merchant",
          edges: [{ id: "wrong-edge", parent: "merchant-root", child: "not-merchant-leaf" }],
        }),
      },
      customer: {
        role: "customer", subjectId: "customer-leaf",
        result: makePath({ orderId: "order-a", subjectId: "customer-leaf", role: "customer" }),
      },
    });
    expect(statement).toBeNull();
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard aborts if a captured ancestor changes role after preflight", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.query("UPDATE users SET role='customer' WHERE id='merchant-middle'").run();
    const statement = buildGuard(adapter);
    expect(() => runGuard(sqlite, statement)).toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard aborts if an interior child gains a second parent edge", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.exec(`
      INSERT INTO users VALUES ('alternate-parent','merchant');
      INSERT INTO referral_tree_edges VALUES
        ('alternate-edge','alternate-parent','merchant-middle','verified','tree-v2','merchant','merchant');
    `);
    const statement = buildGuard(adapter);
    expect(() => runGuard(sqlite, statement)).toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard aborts if a captured edge rule version changes after preflight", () => {
  const { sqlite, adapter } = createDb();
  try {
    sqlite.query("UPDATE referral_tree_edges SET rule_version='tree-v3' WHERE id='merchant-edge-1'").run();
    const statement = buildGuard(adapter);
    expect(() => runGuard(sqlite, statement)).toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard rejects evidence IDs or beneficiaries that diverge from captured edge facts", () => {
  const { sqlite, adapter } = createDb();
  try {
    const merchant = makePath({
      orderId: "order-a", subjectId: "merchant-leaf", role: "merchant",
      edges: [
        { id: "merchant-edge-1", parent: "merchant-root", child: "merchant-middle" },
        { id: "merchant-edge-2", parent: "merchant-middle", child: "merchant-leaf" },
      ],
    });
    const customer = makePath({
      orderId: "order-a", subjectId: "customer-leaf", role: "customer",
      edges: [{ id: "customer-edge-1", parent: "customer-root", child: "customer-leaf" }],
    });
    const badEvidenceIds = {
      ...merchant,
      evidence: { ...merchant.evidence, evidenceIds: ["substituted-edge-id", "merchant-edge-2"] },
    };
    const badBeneficiaries = {
      ...merchant,
      evidence: { ...merchant.evidence, beneficiaryIds: ["substituted-parent", "merchant-middle"] },
    };
    for (const result of [badEvidenceIds, badBeneficiaries]) {
      expect(buildReferralV3RoleAncestryBatchGuard(adapter, {
        orderId: "order-a", merchantId: "merchant-leaf", customerId: "customer-leaf",
        actorId: "actor", guardId: "guard-inconsistent-evidence",
        merchant: { role: "merchant", subjectId: "merchant-leaf", result },
        customer: { role: "customer", subjectId: "customer-leaf", result: customer },
      })).toBeNull();
    }
  } finally {
    sqlite.close();
  }
});


test("batch ancestry guard rejects paths beyond the operational evidence budget", () => {
  const { sqlite, adapter } = createDb();
  try {
    const edges = Array.from({ length: 1025 }, (_, index) => ({
      id: `deep-edge-${index}`,
      parent: `merchant-node-${index}`,
      child: index === 1024 ? "merchant-leaf" : `merchant-node-${index + 1}`,
    })).reverse();
    const deepMerchant = makePath({
      orderId: "order-a", subjectId: "merchant-leaf", role: "merchant", edges,
    });
    const customer = makePath({
      orderId: "order-a", subjectId: "customer-leaf", role: "customer",
    });
    expect(buildReferralV3RoleAncestryBatchGuard(adapter, {
      orderId: "order-a", merchantId: "merchant-leaf", customerId: "customer-leaf",
      actorId: "actor", guardId: "guard-too-deep",
      merchant: { role: "merchant", subjectId: "merchant-leaf", result: deepMerchant },
      customer: { role: "customer", subjectId: "customer-leaf", result: customer },
    })).toBeNull();
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard rejects a principal shared across merchant and customer role paths", () => {
  const { sqlite, adapter } = createDb();
  try {
    const merchant = makePath({
      orderId: "order-a", subjectId: "merchant-leaf", role: "merchant",
      edges: [{ id: "shared-edge", parent: "shared-principal", child: "merchant-leaf" }],
    });
    const customer = makePath({
      orderId: "order-a", subjectId: "customer-leaf", role: "customer",
      edges: [{ id: "customer-shared-edge", parent: "shared-principal", child: "customer-leaf" }],
    });
    expect(buildReferralV3RoleAncestryBatchGuard(adapter, {
      orderId: "order-a", merchantId: "merchant-leaf", customerId: "customer-leaf",
      actorId: "actor", guardId: "guard-cross-role",
      merchant: { role: "merchant", subjectId: "merchant-leaf", result: merchant },
      customer: { role: "customer", subjectId: "customer-leaf", result: customer },
    })).toBeNull();
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard accepts unverified evidence without asserting that the path is absent", () => {
  const { sqlite, adapter } = createDb();
  try {
    const merchant = {
      evidence: {
        state: "unverified" as const,
        orderId: "order-a",
        subjectId: "merchant-leaf",
        source: "referral_tree_edges.role_bound.merchant",
        evidenceIds: ["partially-read-edge"],
        beneficiaryIds: [],
        snapshotDigest: null,
        authoritativeComplete: false,
      },
      beneficiaryIdsRootToLeaf: [],
      edgeIdsRootToLeaf: [],
      ruleVersions: [],
      edgeFactsRootToLeaf: [],
    };
    sqlite.query("DELETE FROM referral_tree_edges WHERE id='customer-edge-1'").run();
    const customer = makePath({ orderId: "order-a", subjectId: "customer-leaf", role: "customer" });
    const statement = buildReferralV3RoleAncestryBatchGuard(adapter, {
      orderId: "order-a", merchantId: "merchant-leaf", customerId: "customer-leaf",
      actorId: "actor", guardId: "guard-unverified",
      merchant: { role: "merchant", subjectId: "merchant-leaf", result: merchant },
      customer: { role: "customer", subjectId: "customer-leaf", result: customer },
    });
    expect(statement).not.toBeNull();
    expect(() => runGuard(sqlite, statement as unknown as BoundStatement)).not.toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
    sqlite.exec("INSERT INTO users VALUES ('late-ancestor','merchant')");
    sqlite.exec("INSERT INTO referral_tree_edges VALUES ('late-edge','late-ancestor','merchant-leaf','verified','tree-v2','merchant','merchant')");
    // A later-resolved edge does not rewrite the immutable unverified snapshot;
    // it also cannot make this already-captured state look verified.
    expect(() => runGuard(sqlite, statement as unknown as BoundStatement)).not.toThrow();
  } finally {
    sqlite.close();
  }
});

test("batch ancestry guard supports both role paths unverified without asserting either is absent", () => {
  const { sqlite, adapter } = createDb();
  try {
    const makeUnverified = (subjectId: string, role: "merchant" | "customer"): ReferralV3RoleAncestryResult => ({
      evidence: {
        state: "unverified", orderId: "order-a", subjectId,
        source: `referral_tree_edges.role_bound.${role}`,
        evidenceIds: [], beneficiaryIds: [], snapshotDigest: null, authoritativeComplete: false,
      },
      beneficiaryIdsRootToLeaf: [], edgeIdsRootToLeaf: [], ruleVersions: [], edgeFactsRootToLeaf: [],
    });
    const statement = buildReferralV3RoleAncestryBatchGuard(adapter, {
      orderId: "order-a", merchantId: "merchant-leaf", customerId: "customer-leaf",
      actorId: "actor", guardId: "guard-both-unverified",
      merchant: { role: "merchant", subjectId: "merchant-leaf", result: makeUnverified("merchant-leaf", "merchant") },
      customer: { role: "customer", subjectId: "customer-leaf", result: makeUnverified("customer-leaf", "customer") },
    });
    expect(statement).not.toBeNull();
    expect(() => runGuard(sqlite, statement as unknown as BoundStatement)).not.toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({ count: 0 });
  } finally {
    sqlite.close();
  }
});

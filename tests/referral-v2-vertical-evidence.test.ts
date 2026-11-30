import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";
import { expect, test } from "bun:test";
import {
  buildReferralV2VerticalEvidenceInsertPlan,
  loadReferralV2VerticalEvidenceSnapshot,
  type ReferralV2VerticalEvidenceDb,
} from "../src/lib/commerce/referral-v2-vertical-evidence";
import type { ReferralV3RoleAncestryResult } from "../src/lib/commerce/referral-v3-role-ancestry-loader";
import { buildVersionedVerifiedReferralAttributionPlan } from "../src/lib/commerce/verified-referral-attribution-plan";
import { buildReferralSettlementDestinations } from "../src/lib/commerce/referral-settlement-destinations";
import { writeReferralSettlementMaterialization } from "../src/lib/commerce/referral-settlement-writer";
import { reconcileHeldReferralSettlement } from "../src/lib/commerce/referral-settlement-audit";
import { verifyReferralSettlementMaterialization } from "../src/lib/commerce/referral-settlement-materialization-verifier";


function createMigratedDatabase(throughMigration?: string) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  let reachedRequestedMigration = throughMigration === undefined;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, migration);
    if (file === throughMigration) {
      reachedRequestedMigration = true;
      break;
    }
  }
  if (!reachedRequestedMigration) {
    db.close();
    throw new Error(`Requested migration boundary was not found: ${throughMigration}`);
  }
  return db;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function path(role: "merchant" | "customer", subjectId: string, parentId: string | null): ReferralV3RoleAncestryResult {
  const edgeFactsRootToLeaf = parentId ? [{
    id: `edge-${role}`,
    parentUserId: parentId,
    childUserId: subjectId,
    ruleVersion: "referral-tree-v1-parent-half-child",
    parentRoleAtCreation: role,
    childRoleAtCreation: role,
  }] : [];
  const edgeIdsRootToLeaf = edgeFactsRootToLeaf.map((edge) => edge.id);
  const beneficiaryIdsRootToLeaf = edgeFactsRootToLeaf.map((edge) => edge.parentUserId);
  return {
    evidence: {
      state: parentId ? "verified_present" : "verified_absent",
      orderId: "order-1",
      subjectId,
      source: `referral_tree_edges.role_bound.${role}.accepted_preflight`,
      evidenceIds: parentId ? edgeIdsRootToLeaf : [`query:referral_tree_edges:child=${subjectId}`],
      beneficiaryIds: beneficiaryIdsRootToLeaf,
      snapshotDigest: "a".repeat(64),
      authoritativeComplete: true,
    },
    beneficiaryIdsRootToLeaf,
    edgeIdsRootToLeaf,
    ruleVersions: parentId ? ["referral-tree-v1-parent-half-child"] : [],
    edgeFactsRootToLeaf,
  };
}

const input = {
  orderId: "order-1",
  allocationId: "allocation-1",
  merchantId: "merchant-1",
  customerId: "customer-1",
  treeRuleVersion: "registration-tree-v1-child-double-parent" as const,
  distributionPolicyVersion: "referral-distribution-v2-dual-vertical-independent-channels" as const,
  merchantPath: path("merchant", "merchant-1", "merchant-parent"),
  customerPath: path("customer", "customer-1", null),
};

test("V2 vertical snapshot binds both role-specific paths and exact order/allocation policy", async () => {
  const plan = await buildReferralV2VerticalEvidenceInsertPlan(input);
  expect(plan).not.toBeNull();
  expect(plan?.expected.id).toBe("referral-v2-vertical-evidence:allocation-1");
  expect(plan?.expected.distribution_policy_version).toBe(input.distributionPolicyVersion);
  const snapshot = JSON.parse(plan!.expected.snapshot_json);
  expect(snapshot.merchantPath.evidence.beneficiaryIds).toEqual(["merchant-parent"]);
  expect(snapshot.customerPath.evidence.state).toBe("verified_absent");
  expect(plan?.expected.snapshot_sha256).toBe(await sha256Hex(plan!.expected.snapshot_json));
});

test("V2 vertical snapshot preserves unverified ancestry for held settlement and rejects cross-principal evidence", async () => {
  const unverified = {
    ...input,
    customerPath: {
      ...input.customerPath,
      evidence: { ...input.customerPath.evidence, state: "unverified", source: "referral_tree_edges.role_bound.customer", authoritativeComplete: false, snapshotDigest: null },
    },
  } as unknown as typeof input;
  const unverifiedPlan = await buildReferralV2VerticalEvidenceInsertPlan(unverified);
  expect(unverifiedPlan).not.toBeNull();
  expect(JSON.parse(unverifiedPlan!.expected.snapshot_json).customerPath.evidence).toMatchObject({
    state: "unverified", authoritativeComplete: false, snapshotDigest: null,
  });

  const wrongSubject = {
    ...input,
    merchantPath: path("merchant", "other-merchant", "merchant-parent"),
  };
  expect(await buildReferralV2VerticalEvidenceInsertPlan(wrongSubject)).toBeNull();
});

test("V2 settlement loader reads only a valid immutable snapshot and returns both paths", async () => {
  const plan = await buildReferralV2VerticalEvidenceInsertPlan(input);
  if (!plan) throw new Error("expected a valid insert plan");
  const observedSql: string[] = [];
  const db: ReferralV2VerticalEvidenceDb = {
    prepare(sql: string) {
      observedSql.push(sql);
      return {
        bind() { return this; },
        async all<T>() { return { results: [plan.expected] as T[] }; },
      };
    },
  };
  const loaded = await loadReferralV2VerticalEvidenceSnapshot(db, {
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: input.distributionPolicyVersion,
  });
  expect(loaded?.merchant.beneficiaryIdsRootToLeaf).toEqual(["merchant-parent"]);
  expect(loaded?.customer.evidence.state).toBe("verified_absent");
  expect(loaded?.merchant.evidence.source).toBe("referral_tree_edges.role_bound.merchant.fulfilled_order");
  expect(observedSql).toHaveLength(1);
  expect(observedSql[0]).toContain("commission_referral_v2_vertical_evidence_snapshots");
  expect(observedSql[0]).not.toContain("FROM referral_tree_edges");
});

test("V2 settlement loader rejects a changed digest or duplicate snapshot rows", async () => {
  const plan = await buildReferralV2VerticalEvidenceInsertPlan(input);
  if (!plan) throw new Error("expected a valid insert plan");
  const makeDb = (rows: unknown[]): ReferralV2VerticalEvidenceDb => ({
    prepare() {
      return {
        bind() { return this; },
        async all<T>() { return { results: rows as T[] }; },
      };
    },
  });
  const args = {
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: input.distributionPolicyVersion,
  };
  expect(await loadReferralV2VerticalEvidenceSnapshot(makeDb([
    { ...plan.expected, snapshot_sha256: "f".repeat(64) },
  ]), args)).toBeNull();
  expect(await loadReferralV2VerticalEvidenceSnapshot(makeDb([
    plan.expected, plan.expected,
  ]), args)).toBeNull();
});


test("V2 evidence migration binds snapshots to fulfilled V2 orders and prevents mutation", async () => {
  const migration = readFileSync(new URL("../migrations/0248_referral_v2_vertical_fulfillment_evidence.sql", import.meta.url), "utf8");
  expect(migration).toContain("commission_referral_v2_vertical_evidence_snapshots");
  expect(migration).toContain("o.status='fulfilled'");
  expect(migration).toContain("o.referral_distribution_policy_version=NEW.distribution_policy_version");
  expect(migration).toContain("a.referral_channel_rule_version='referral-channel-v2-full-share-to-sole-verified-path'");
  expect(migration).toContain("trg_referral_v2_vertical_evidence_immutable");
  expect(migration).toContain("trg_referral_v2_vertical_evidence_no_delete");
  expect(migration).toContain("length(trim(json_extract(edge.value,'$.ruleVersion')))=0");
  expect(migration).not.toContain("json_extract(edge.value,'$.ruleVersion')<>NEW.tree_rule_version");
  expect(migration).not.toContain("commission_referral_v3_evidence_snapshots");
});


test("V2 snapshot keeps edge-provenance rule distinct from order weighting rule", async () => {
  const plan = await buildReferralV2VerticalEvidenceInsertPlan({
    ...input,
    treeRuleVersion: "registration-tree-v2-parent-double-child",
  });
  expect(plan).not.toBeNull();
  expect(JSON.parse(plan!.expected.snapshot_json).merchantPath.ruleVersions)
    .toEqual(["referral-tree-v1-parent-half-child"]);
});

test("V2 snapshot rejects a rule-version list that disagrees with captured edge facts", async () => {
  const mismatched = {
    ...input,
    merchantPath: {
      ...input.merchantPath,
      ruleVersions: ["unrelated-edge-rule"],
    },
  };
  expect(await buildReferralV2VerticalEvidenceInsertPlan(mismatched)).toBeNull();
});


test("migration 0248 applies after the complete migration chain and installs V2 append-only guards", () => {
  const db = createMigratedDatabase();
  try {
    const objects = db.query(
      "SELECT type,name FROM sqlite_schema WHERE name IN (?,?,?)",
    ).all(
      "commission_referral_v2_vertical_evidence_snapshots",
      "trg_referral_v2_vertical_evidence_insert_guard",
      "trg_referral_v2_vertical_evidence_immutable",
    ) as Array<{type:string;name:string}>;
    expect(new Set(objects.map((row) => row.name))).toEqual(new Set([
      "commission_referral_v2_vertical_evidence_snapshots",
      "trg_referral_v2_vertical_evidence_insert_guard",
      "trg_referral_v2_vertical_evidence_immutable",
    ]));
    const deleteGuard = db.query(
      "SELECT name FROM sqlite_schema WHERE type='trigger' AND name=?",
    ).get("trg_referral_v2_vertical_evidence_no_delete") as {name:string} | null;
    expect(deleteGuard?.name).toBe("trg_referral_v2_vertical_evidence_no_delete");
    const table = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='table' AND name='commission_referral_v2_vertical_evidence_snapshots'",
    ).get() as {sql:string};
    expect(table.sql).toContain("UNIQUE");
    expect(table.sql).toContain("json_valid(snapshot_json)");
    const snapshotCount = db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_v2_vertical_evidence_snapshots",
    ).get() as {count:number};
    expect(snapshotCount.count).toBe(0);
  } finally {
    db.close();
  }
});


test("V2 settlement recipients remain bound to fulfillment snapshot after a live edge is reversed", async () => {
  const db = new Database(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY);
      CREATE TABLE orders (
        id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL,
        customer_user_id TEXT NOT NULL
      );
      CREATE TABLE commission_allocations (
        id TEXT PRIMARY KEY, order_id TEXT NOT NULL, rule_version TEXT NOT NULL,
        currency TEXT NOT NULL, referral_share_minor INTEGER NOT NULL,
        referral_tree_share_minor INTEGER NOT NULL, transaction_referral_share_minor INTEGER NOT NULL
      );
      CREATE TABLE commission_reserves (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL,
        amount_minor INTEGER NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL
      );
      CREATE TABLE commission_referral_held_components (
        id TEXT PRIMARY KEY, settlement_id TEXT NOT NULL, allocation_id TEXT NOT NULL,
        reserve_id TEXT NOT NULL, component_key TEXT NOT NULL, amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL, reason TEXT NOT NULL, evidence_sha256 TEXT NOT NULL,
        idempotency_key TEXT NOT NULL
      );
      CREATE TABLE referral_tree_edges (
        id TEXT PRIMARY KEY, parent_user_id TEXT NOT NULL, child_user_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('held','verified','rejected','reversed'))
      );
      CREATE TABLE referral_tree_rewards (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
        beneficiary_user_id TEXT NOT NULL, child_user_id TEXT NOT NULL, depth_from_root INTEGER NOT NULL,
        amount_minor INTEGER NOT NULL, currency TEXT NOT NULL, rule_version TEXT NOT NULL,
        ancestry_snapshot TEXT NOT NULL, attribution_evidence TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'held'
      );
      CREATE TABLE transaction_referral_rewards (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
        beneficiary_merchant_id TEXT NOT NULL, referred_to_merchant_id TEXT NOT NULL,
        amount_minor INTEGER NOT NULL, currency TEXT NOT NULL, rule_version TEXT NOT NULL,
        eligibility_snapshot TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'held'
      );
      CREATE TABLE budget_surplus_entries (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL,
        amount_minor INTEGER NOT NULL, currency TEXT NOT NULL, reason TEXT NOT NULL,
        idempotency_key TEXT NOT NULL
      );
    `);
    for (const migrationName of [
      "0087_referral_edge_reversal_immutable.sql",
      "0122_referral_reserve_reclassification_ledger.sql",
      "0123_referral_reserve_net_pool_conservation.sql",
      "0155_referral_channel_rule_version.sql",
      "0161_registration_tree_weighting_version_snapshots.sql",
      "0246_referral_reclassification_requires_existing_held_destination.sql",
      "0247_referral_distribution_policy_snapshot.sql",
      "0248_referral_v2_vertical_fulfillment_evidence.sql",
      "0249_referral_reward_attribution_facts_immutable.sql",
      "0252_referral_v2_vertical_held_component_ledger.sql",
    ]) {
      db.exec(readFileSync(new URL(`../migrations/${migrationName}`, import.meta.url), "utf8"));
    }
    db.exec("INSERT INTO users(id) VALUES ('merchant-1'),('merchant-parent'),('merchant-replacement'),('customer-1')");
    db.exec(`INSERT INTO orders(
      id,status,merchant_id,customer_user_id,referral_tree_rule_version,referral_distribution_policy_version
    ) VALUES (
      'order-1','fulfilled','merchant-1','customer-1',
      'registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels'
    )`);
    db.exec(`INSERT INTO commission_allocations(
      id,order_id,rule_version,currency,referral_share_minor,referral_tree_share_minor,
      transaction_referral_share_minor,referral_channel_rule_version,referral_tree_rule_version,
      referral_distribution_policy_version
    ) VALUES (
      'allocation-1','order-1','commission-split-v2-50-20-20-10','EGP',1000,1000,0,
      'referral-channel-v2-full-share-to-sole-verified-path',
      'registration-tree-v1-child-double-parent',
      'referral-distribution-v2-dual-vertical-independent-channels'
    )`);
    db.exec("INSERT INTO referral_tree_edges(id,parent_user_id,child_user_id,status) VALUES ('edge-merchant','merchant-parent','merchant-1','verified')");
    const plan = await buildReferralV2VerticalEvidenceInsertPlan(input);
    if (!plan) throw new Error("expected a valid fulfillment evidence snapshot");
    db.prepare(plan.sql).run(...(plan.values as never[]));

    // The live edge is reversed after fulfillment and before the first settlement read.
    // Its original parent identity remains immutable, but its current eligibility state changes.
    db.query("UPDATE referral_tree_edges SET status='reversed' WHERE id='edge-merchant'").run();
    const liveEdge = db.query("SELECT parent_user_id,status FROM referral_tree_edges WHERE child_user_id='merchant-1'")
      .get() as {parent_user_id:string;status:string};
    expect(liveEdge).toEqual({parent_user_id:"merchant-parent",status:"reversed"});

    const adapter: ReferralV2VerticalEvidenceDb = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async all<T>() {
                return { results: db.query(sql).all(...values) as T[] };
              },
            };
          },
        };
      },
    };
    const loaded = await loadReferralV2VerticalEvidenceSnapshot(adapter, {
      orderId: input.orderId,
      allocationId: input.allocationId,
      merchantId: input.merchantId,
      customerId: input.customerId,
      treeRuleVersion: input.treeRuleVersion,
      distributionPolicyVersion: input.distributionPolicyVersion,
    });
    expect(loaded?.merchant.beneficiaryIdsRootToLeaf).toEqual(["merchant-parent"]);
    expect(loaded?.customer.evidence.state).toBe("verified_absent");

    // Feed the immutable, post-fulfillment readback directly into the existing
    // consolidated settlement planner. The reversed live edge must not erase
    // the beneficiary or redirect the merchant-side pool.
    if (!loaded) throw new Error("expected the immutable V2 fulfillment snapshot");
    const toVerifiedAncestry = (result: typeof loaded.merchant) =>
      result.evidence.state === "verified_present"
        ? {
            ok: true as const,
            rootToLeafUserIds: result.beneficiaryIdsRootToLeaf,
            edgeIdsRootToLeaf: result.edgeIdsRootToLeaf,
            ruleVersions: result.ruleVersions,
          }
        : {
            ok: false as const,
            reason: "no_referral_attribution" as const,
            rootToLeafUserIds: [] as [],
            edgeIdsRootToLeaf: [] as [],
            ruleVersions: [] as [],
          };
    const settlementPlan = buildVersionedVerifiedReferralAttributionPlan({
      allocationReferralShareMinor: 1000,
      referralTreeShareMinor: 1000,
      transactionReferralShareMinor: 0,
      ancestry: toVerifiedAncestry(loaded.customer),
      merchantAncestry: toVerifiedAncestry(loaded.merchant),
      fulfilledJourneyHops: [],
      treeWeightingRuleVersion: input.treeRuleVersion,
      excludedPrincipalUserIds: ["merchant-1", "customer-1"],
    });
    expect(settlementPlan.treeRewards.map(({ userId, treePath, amountMinor }) => ({
      userId, treePath, amountMinor,
    }))).toEqual([{ userId: "merchant-parent", treePath: "merchant", amountMinor: 1000 }]);
    expect(settlementPlan.totalReclassifiedMinor).toBe(1000);

    const destinations = buildReferralSettlementDestinations({
      orderId: input.orderId,
      allocationId: input.allocationId,
      currency: "EGP",
      ruleVersion: "commission-split-v2-50-20-20-10",
      customerUserId: input.customerId,
      executingMerchantId: input.merchantId,
      evidenceSha256: plan.expected.snapshot_sha256,
      journeySessionId: null,
      journeySnapshotSha256: null,
      ancestry: toVerifiedAncestry(loaded.customer),
      merchantAncestry: toVerifiedAncestry(loaded.merchant),
      merchantAncestryEvidence: loaded.merchant.evidence,
      customerAncestryEvidence: loaded.customer.evidence,
      fulfilledJourneyHops: [],
      plan: settlementPlan,
    });
    expect(destinations.treeRewards).toHaveLength(1);
    expect(destinations.treeRewards[0]).toMatchObject({
      beneficiaryUserId: "merchant-parent",
      childUserId: "merchant-1",
      depthFromRoot: 0,
      referralTreeRuleVersion: input.treeRuleVersion,
      amountMinor: 1000,
    });
    expect(JSON.parse(destinations.treeRewards[0]!.ancestrySnapshot)).toMatchObject({
      treePath: "merchant",
      rootToLeafUserIds: ["merchant-parent"],
      edgeIdsRootToLeaf: ["edge-merchant"],
    });
    expect(destinations.totalReclassifiedMinor).toBe(1000);

    // Exercise the same atomic held-entitlement writer used by owner
    // materialization, then verify persisted destination identity and reserve
    // conservation. The live referral edge remains reversed throughout.
    db.query(`INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status)
      VALUES ('reserve-1','allocation-1','referral',1000,'held_for_review','reserved')`).run();

    const treeReward = destinations.treeRewards[0]!;
    const settlementId = "referral-settlement:allocation-1";
    const rewardId = "referral-tree-reward:allocation-1:merchant-parent:0";
    const reclassificationId = "referral-reclass:allocation-1:referral_tree:referral_tree_reward:" + rewardId;
    const materialization = {
      settlementId,
      treeWeightingRuleVersion: input.treeRuleVersion,
      idempotencyKey: "referral-settlement:allocation-1:" + plan.expected.snapshot_sha256,
      attributionSnapshot: JSON.stringify({
        version: "referral-settlement-attribution-v1",
        evidenceSha256: plan.expected.snapshot_sha256,
        treeRewards: [{ ...treeReward, id: rewardId }],
      }),
      reclassifications: [{
        id: reclassificationId,
        componentKey: "referral_tree" as const,
        destinationKind: "referral_tree_reward" as const,
        destinationId: rewardId,
        amountMinor: treeReward.amountMinor,
        currency: "EGP",
        idempotencyKey: "referral-reclass:allocation-1:merchant-parent",
      }],
      treeRewards: [{
        id: rewardId,
        beneficiaryUserId: treeReward.beneficiaryUserId,
        childUserId: treeReward.childUserId,
        depthFromRoot: treeReward.depthFromRoot,
        amountMinor: treeReward.amountMinor,
        currency: "EGP",
        ruleVersion: "commission-split-v2-50-20-20-10",
        referralTreeRuleVersion: treeReward.referralTreeRuleVersion,
        ancestrySnapshot: treeReward.ancestrySnapshot,
        attributionEvidence: treeReward.attributionEvidence,
      }],
      transactionRewards: [],
      surplusDestinations: [],
      heldComponents: [],
    };
    const writerDb = {
      prepare(sql: string) {
        let values: unknown[] = [];
        return {
          bind(...next: unknown[]) { values = next; return this; },
          run() { return db.query(sql).run(...values); },
        };
      },
      async batch(statements: Array<{ run(): unknown }>) {
        db.transaction(() => statements.map((statement) => statement.run()))();
      },
    };
    await writeReferralSettlementMaterialization(writerDb as never, {
      allocationId: input.allocationId,
      orderId: input.orderId,
      reserveId: "reserve-1",
      currency: "EGP",
      referralDistributionPolicyVersion: input.distributionPolicyVersion,
    }, materialization);

    const readbackDb = {
      prepare(sql: string) {
        let values: unknown[] = [];
        return {
          bind(...next: unknown[]) { values = next; return this; },
          async first<T>() { return (db.query(sql).get(...(values as never[])) as T | null) ?? null; },
          async all<T>() { return { results: db.query(sql).all(...(values as never[])) as T[] }; },
        };
      },
    };
    const readbackContext = {
      allocationId: input.allocationId,
      orderId: input.orderId,
      reserveId: "reserve-1",
      currency: "EGP",
      referralDistributionPolicyVersion: input.distributionPolicyVersion,
    };
    expect(await verifyReferralSettlementMaterialization(
      readbackDb as never, readbackContext, materialization,
    )).toBe(true);

    expect(db.query(`SELECT id,status,referral_tree_rule_version,referral_distribution_policy_version
      FROM commission_referral_settlements WHERE allocation_id='allocation-1'`).get()).toEqual({
      id: settlementId,
      status: "committed",
      referral_tree_rule_version: input.treeRuleVersion,
      referral_distribution_policy_version: input.distributionPolicyVersion,
    });
    expect(db.query(`SELECT beneficiary_user_id,child_user_id,depth_from_root,amount_minor,status
      FROM referral_tree_rewards WHERE allocation_id='allocation-1'`).get()).toEqual({
      beneficiary_user_id: "merchant-parent",
      child_user_id: "merchant-1",
      depth_from_root: 0,
      amount_minor: 1000,
      status: "held",
    });

    for (const mutation of [
      "UPDATE referral_tree_rewards SET id='reward-reassigned' WHERE id='" + rewardId + "'",
      "UPDATE referral_tree_rewards SET beneficiary_user_id='merchant-replacement' WHERE id='" + rewardId + "'",
      "UPDATE referral_tree_rewards SET child_user_id='customer-1' WHERE id='" + rewardId + "'",
      "UPDATE referral_tree_rewards SET depth_from_root=1 WHERE id='" + rewardId + "'",
      "UPDATE referral_tree_rewards SET rule_version='other-rule' WHERE id='" + rewardId + "'",
      "UPDATE referral_tree_rewards SET ancestry_snapshot='{}' WHERE id='" + rewardId + "'",
      "UPDATE referral_tree_rewards SET attribution_evidence='{}' WHERE id='" + rewardId + "'",
    ]) {
      expect(() => db.exec(mutation)).toThrow(/immutable/);
    }
    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-1'").get())
      .toEqual({ amount_minor: 1000, status: "reserved" });
    const persistedReclasses = db.query(`SELECT component_key,amount_minor
      FROM commission_reserve_reclassifications WHERE allocation_id='allocation-1'`).all() as Array<{
        component_key: "referral_tree" | "transaction_referral";
        amount_minor: number;
      }>;
    const persistedTreeRewards = db.query("SELECT status FROM referral_tree_rewards WHERE allocation_id='allocation-1'").all() as Array<{status:string}>;
    const persistedTransactionRewards = db.query("SELECT status FROM transaction_referral_rewards WHERE allocation_id='allocation-1'").all() as Array<{status:string}>;
    expect(reconcileHeldReferralSettlement({
      expectedReferralShareMinor: 1000,
      reserve: { amount_minor: 1000, status: "reserved" },
      reclassifications: persistedReclasses,
      treeRewards: persistedTreeRewards,
      transactionRewards: persistedTransactionRewards,
    })).toMatchObject({ conserved: true, reclassifiedMinor: 1000 });

    // Seed a second, separately valid allocation so the injected failure
    // can occur after its own header and reclassification INSERTs. The first
    // settlement is unique per allocation and must remain untouched.
    db.exec(`INSERT INTO orders(
      id,status,merchant_id,customer_user_id,referral_tree_rule_version,referral_distribution_policy_version
    ) VALUES (
      'order-rollback','fulfilled','merchant-1','customer-1',
      'registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels'
    )`);
    db.exec(`INSERT INTO commission_allocations(
      id,order_id,rule_version,currency,referral_share_minor,referral_tree_share_minor,
      transaction_referral_share_minor,referral_channel_rule_version,referral_tree_rule_version,
      referral_distribution_policy_version
    ) VALUES (
      'allocation-rollback','order-rollback','commission-split-v2-50-20-20-10','EGP',1000,1000,0,
      'referral-channel-v2-full-share-to-sole-verified-path',
      'registration-tree-v1-child-double-parent',
      'referral-distribution-v2-dual-vertical-independent-channels'
    )`);
    db.query(`INSERT INTO commission_reserves(id,allocation_id,bucket_key,amount_minor,reason,status)
      VALUES ('reserve-rollback','allocation-rollback','referral',1000,'held_for_review','reserved')`).run();

    // Inject a failure after the header and reclassification INSERTs have
    // executed. The atomic writer batch must roll both earlier writes back.
    db.exec(`
      CREATE TRIGGER reject_injected_tree_reward
      BEFORE INSERT ON referral_tree_rewards
      WHEN NEW.id='reward-rollback'
      BEGIN SELECT RAISE(ABORT,'injected destination write failure'); END;
    `);
    const failingMaterialization = {
      ...materialization,
      settlementId: "referral-settlement:allocation-rollback",
      idempotencyKey: "referral-settlement:allocation-rollback",
      reclassifications: materialization.reclassifications.map((item) => ({
        ...item,
        id: "reclass-rollback",
        destinationId: "reward-rollback",
        idempotencyKey: "reclass-rollback",
      })),
      treeRewards: materialization.treeRewards.map((item) => ({
        ...item,
        id: "reward-rollback",
      })),
    };
    await expect(writeReferralSettlementMaterialization(writerDb as never, {
      allocationId: "allocation-rollback",
      orderId: "order-rollback",
      reserveId: "reserve-rollback",
      currency: "EGP",
      referralDistributionPolicyVersion: input.distributionPolicyVersion,
    }, failingMaterialization)).rejects.toThrow(/injected destination write failure/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE id='referral-settlement:allocation-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE id='reclass-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id='reward-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-rollback'").get())
      .toEqual({ amount_minor: 1000, status: "reserved" });
    db.exec("DROP TRIGGER reject_injected_tree_reward");

    // A duplicate writer batch must also preserve the already committed header
    // and exact destination row count.
    await expect(writeReferralSettlementMaterialization(writerDb as never, {
      allocationId: input.allocationId,
      orderId: input.orderId,
      reserveId: "reserve-1",
      currency: "EGP",
      referralDistributionPolicyVersion: input.distributionPolicyVersion,
    }, materialization)).rejects.toThrow();
    // Model a lost acknowledgement: the repeated write is rejected, but exact
    // read-back proves the first atomic commit is complete and safe to replay.
    expect(await verifyReferralSettlementMaterialization(
      readbackDb as never, readbackContext, materialization,
    )).toBe(true);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements").get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards").get()).toEqual({ count: 1 });
    expect(db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-1'").get())
      .toEqual({ amount_minor: 1000, status: "reserved" });
  } finally {
    db.close();
  }
});

test("V2 snapshot rejects a cyclic path even when each edge is individually well formed", async () => {
  const cyclic = {
    ...input.merchantPath,
    edgeFactsRootToLeaf: [
      {
        id: "edge-root",
        parentUserId: "merchant-1",
        childUserId: "merchant-parent",
        ruleVersion: "referral-tree-v1-parent-half-child",
        parentRoleAtCreation: "merchant",
        childRoleAtCreation: "merchant",
      },
      {
        id: "edge-cycle",
        parentUserId: "merchant-parent",
        childUserId: "merchant-1",
        ruleVersion: "referral-tree-v1-parent-half-child",
        parentRoleAtCreation: "merchant",
        childRoleAtCreation: "merchant",
      },
    ],
    edgeIdsRootToLeaf: ["edge-root","edge-cycle"],
    beneficiaryIdsRootToLeaf: ["merchant-1","merchant-parent"],
    ruleVersions: ["referral-tree-v1-parent-half-child"],
    evidence: {
      ...input.merchantPath.evidence,
      evidenceIds: ["edge-root","edge-cycle"],
      beneficiaryIds: ["merchant-1","merchant-parent"],
    },
  };
  expect(await buildReferralV2VerticalEvidenceInsertPlan({
    ...input,
    merchantPath: cyclic,
  })).toBeNull();
});

test("migration 0248 accepts edge provenance distinct from the order weighting rule", async () => {
  const db = new Database(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY);
      CREATE TABLE orders (
        id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL,
        customer_user_id TEXT NOT NULL, referral_tree_rule_version TEXT NOT NULL,
        referral_distribution_policy_version TEXT NOT NULL
      );
      CREATE TABLE commission_allocations (
        id TEXT PRIMARY KEY, order_id TEXT NOT NULL,
        referral_tree_rule_version TEXT NOT NULL,
        referral_distribution_policy_version TEXT NOT NULL,
        referral_channel_rule_version TEXT NOT NULL
      );
    `);
    db.exec("INSERT INTO users(id) VALUES ('merchant-1'),('customer-1')");
    db.exec(`INSERT INTO orders(id,status,merchant_id,customer_user_id,referral_tree_rule_version,referral_distribution_policy_version)
      VALUES ('order-1','fulfilled','merchant-1','customer-1','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels')`);
    db.exec(`INSERT INTO commission_allocations(id,order_id,referral_tree_rule_version,referral_distribution_policy_version,referral_channel_rule_version)
      VALUES ('allocation-1','order-1','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','referral-channel-v2-full-share-to-sole-verified-path')`);
    const migration = readFileSync(new URL("../migrations/0248_referral_v2_vertical_fulfillment_evidence.sql", import.meta.url), "utf8");
    db.exec(migration);
    const plan = await buildReferralV2VerticalEvidenceInsertPlan({
      ...input,
      customerPath: path("customer", "customer-1", "customer-parent"),
    });
    if (!plan) throw new Error("expected a valid snapshot with distinct edge provenance");
    expect(JSON.parse(plan.expected.snapshot_json).treeRuleVersion)
      .not.toBe(JSON.parse(plan.expected.snapshot_json).customerPath.edgeFactsRootToLeaf[0].ruleVersion);
    db.prepare(plan.sql).run(...(plan.values as never[]));
    const count = db.query("SELECT COUNT(*) AS count FROM commission_referral_v2_vertical_evidence_snapshots")
      .get() as { count: number };
    expect(count.count).toBe(1);
    expect(() => db.query("UPDATE commission_referral_v2_vertical_evidence_snapshots SET snapshot_sha256=? WHERE allocation_id=?")
      .run("f".repeat(64), "allocation-1")).toThrow("V2 vertical fulfillment evidence snapshots are immutable");
    expect(() => db.query("DELETE FROM commission_referral_v2_vertical_evidence_snapshots WHERE allocation_id=?")
      .run("allocation-1")).toThrow("V2 vertical fulfillment evidence snapshots are append-only");
  } finally {
    db.close();
  }
});


test("migration 0249 freezes horizontal reward identity and eligibility evidence but preserves status transitions", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE commission_allocations (id TEXT PRIMARY KEY, rule_version TEXT NOT NULL);
      CREATE TABLE referral_tree_rewards (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, beneficiary_user_id TEXT NOT NULL,
        child_user_id TEXT NOT NULL, depth_from_root INTEGER NOT NULL, rule_version TEXT NOT NULL,
        ancestry_snapshot TEXT NOT NULL, attribution_evidence TEXT NOT NULL
      );
      CREATE TABLE transaction_referral_rewards (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, beneficiary_merchant_id TEXT NOT NULL,
        referred_to_merchant_id TEXT NOT NULL, rule_version TEXT NOT NULL,
        eligibility_snapshot TEXT NOT NULL, status TEXT NOT NULL
      );
      INSERT INTO commission_allocations(id,rule_version)
        VALUES ('allocation-horizontal','commission-split-v2-50-20-20-10');
      INSERT INTO transaction_referral_rewards(
        id,allocation_id,beneficiary_merchant_id,referred_to_merchant_id,rule_version,eligibility_snapshot,status
      ) VALUES (
        'horizontal-reward','allocation-horizontal','merchant-referrer','merchant-executor',
        'commission-split-v2-50-20-20-10','{"eligibility":"verified"}','held'
      );
    `);
    db.exec(readFileSync(new URL("../migrations/0249_referral_reward_attribution_facts_immutable.sql", import.meta.url), "utf8"));

    for (const mutation of [
      "UPDATE transaction_referral_rewards SET id='other-horizontal-reward' WHERE id='horizontal-reward'",
      "UPDATE transaction_referral_rewards SET beneficiary_merchant_id='merchant-other' WHERE id='horizontal-reward'",
      "UPDATE transaction_referral_rewards SET referred_to_merchant_id='merchant-other' WHERE id='horizontal-reward'",
      "UPDATE transaction_referral_rewards SET rule_version='other-rule' WHERE id='horizontal-reward'",
      "UPDATE transaction_referral_rewards SET eligibility_snapshot='{}' WHERE id='horizontal-reward'",
    ]) {
      expect(() => db.exec(mutation)).toThrow(/immutable/);
    }
    db.exec("UPDATE transaction_referral_rewards SET status='paid' WHERE id='horizontal-reward'");
    expect(db.query("SELECT status,beneficiary_merchant_id,referred_to_merchant_id,eligibility_snapshot FROM transaction_referral_rewards")
      .get()).toEqual({
        status: "paid",
        beneficiary_merchant_id: "merchant-referrer",
        referred_to_merchant_id: "merchant-executor",
        eligibility_snapshot: '{"eligibility":"verified"}',
      });
  } finally {
    db.close();
  }
});

test("unverified fulfillment evidence cannot be downgraded to absence for settlement", async () => {
  const unverifiedInput = {
    ...input,
    merchantPath: {
      ...input.merchantPath,
      evidence: {
        ...input.merchantPath.evidence,
        state: "unverified" as const,
        source: "referral_tree_edges.role_bound.merchant",
        authoritativeComplete: false,
        snapshotDigest: null,
        evidenceIds: ["partial-edge-read"],
        beneficiaryIds: [],
      },
      beneficiaryIdsRootToLeaf: [],
      edgeIdsRootToLeaf: [],
      ruleVersions: [],
      edgeFactsRootToLeaf: [],
    },
  };
  const snapshot = await buildReferralV2VerticalEvidenceInsertPlan(unverifiedInput);
  expect(snapshot).not.toBeNull();
  expect(JSON.parse(snapshot!.expected.snapshot_json).merchantPath.evidence.state).toBe("unverified");
  expect(() => buildVersionedVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 1000,
    referralTreeShareMinor: 1000,
    transactionReferralShareMinor: 0,
    ancestry: {
      ok: false, reason: "invalid_ancestry",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    },
    merchantAncestry: {
      ok: false, reason: "invalid_ancestry",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    },
    fulfilledJourneyHops: [],
    treeWeightingRuleVersion: input.treeRuleVersion,
    excludedPrincipalUserIds: ["merchant-1", "customer-1"],
  })).toThrow(/unverified|invalid/);
});

test("migration 0251 accepts a bound unverified V2 snapshot without creating a false absence", async () => {
  const db = new Database(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec(`
      CREATE TABLE users(id TEXT PRIMARY KEY);
      CREATE TABLE orders(
        id TEXT PRIMARY KEY, status TEXT NOT NULL, merchant_id TEXT NOT NULL,
        customer_user_id TEXT NOT NULL, referral_tree_rule_version TEXT NOT NULL,
        referral_distribution_policy_version TEXT NOT NULL
      );
      CREATE TABLE commission_allocations(
        id TEXT PRIMARY KEY, order_id TEXT NOT NULL,
        referral_tree_rule_version TEXT NOT NULL,
        referral_distribution_policy_version TEXT NOT NULL,
        referral_channel_rule_version TEXT NOT NULL
      );
    `);
    const migrationDir = new URL("../migrations/", import.meta.url);
    for (const name of [
      "0248_referral_v2_vertical_fulfillment_evidence.sql",
      "0251_referral_v2_unverified_vertical_hold.sql",
    ]) {
      const sql = readFileSync(new URL(name, migrationDir), "utf8");
      applyTestMigration(db, name, sql);
    }
    db.exec(`
      INSERT INTO users(id) VALUES ('merchant-1'),('customer-1');
      INSERT INTO orders VALUES (
        'order-1','fulfilled','merchant-1','customer-1',
        'registration-tree-v1-child-double-parent',
        'referral-distribution-v2-dual-vertical-independent-channels'
      );
      INSERT INTO commission_allocations VALUES (
        'allocation-1','order-1','registration-tree-v1-child-double-parent',
        'referral-distribution-v2-dual-vertical-independent-channels',
        'referral-channel-v2-full-share-to-sole-verified-path'
      );
    `);
    const unverifiedInput = {
      ...input,
      merchantPath: {
        ...input.merchantPath,
        evidence: {
          ...input.merchantPath.evidence,
          state: "unverified" as const,
          source: "referral_tree_edges.role_bound.merchant",
          authoritativeComplete: false,
          snapshotDigest: null,
          evidenceIds: ["partial-edge-read"],
          beneficiaryIds: [],
        },
        beneficiaryIdsRootToLeaf: [],
        edgeIdsRootToLeaf: [],
        ruleVersions: [],
        edgeFactsRootToLeaf: [],
      },
    };
    const plan = await buildReferralV2VerticalEvidenceInsertPlan(unverifiedInput);
    if (!plan) throw new Error("expected unverified snapshot plan");
    db.prepare(plan.sql).run(...(plan.values as never[]));
    const stored = db.query(
      "SELECT snapshot_json FROM commission_referral_v2_vertical_evidence_snapshots WHERE allocation_id='allocation-1'",
    ).get() as { snapshot_json: string };
    expect(JSON.parse(stored.snapshot_json).merchantPath.evidence.state).toBe("unverified");
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v2_vertical_evidence_snapshots").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("V2 snapshot loader retains unverified state and never upgrades it to verified absence", async () => {
  const unverifiedInput = {
    ...input,
    customerPath: {
      ...input.customerPath,
      evidence: {
        ...input.customerPath.evidence,
        state: "unverified" as const,
        source: "referral_tree_edges.role_bound.customer",
        authoritativeComplete: false,
        snapshotDigest: null,
        evidenceIds: ["partial-customer-edge"],
        beneficiaryIds: [],
      },
      beneficiaryIdsRootToLeaf: [],
      edgeIdsRootToLeaf: [],
      ruleVersions: [],
      edgeFactsRootToLeaf: [],
    },
  };
  const plan = await buildReferralV2VerticalEvidenceInsertPlan(unverifiedInput);
  if (!plan) throw new Error("expected unverified evidence insert plan");
  const db: ReferralV2VerticalEvidenceDb = {
    prepare() {
      return {
        bind() { return this; },
        async all<T>() { return { results: [plan.expected] as T[] }; },
      };
    },
  };
  const loaded = await loadReferralV2VerticalEvidenceSnapshot(db, {
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: input.distributionPolicyVersion,
  });
  expect(loaded?.customer.evidence.state).toBe("unverified");
  expect(loaded?.customer.evidence.authoritativeComplete).toBe(false);
  expect(loaded?.customer.evidence.source).toBe("referral_tree_edges.role_bound.customer.fulfilled_order");
});


test("migration 0252 installs the append-only V2 held-component ledger and component balance view", () => {
  const db = createMigratedDatabase("0252_referral_v2_vertical_held_component_ledger.sql");
  try {
    const table = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='table' AND name=?",
    ).get("commission_referral_held_components") as { sql: string } | null;
    expect(table).not.toBeNull();
    expect(table!.sql).toContain("component_key='referral_tree'");
    expect(table!.sql).toContain("reason='unverified_ancestry'");
    expect(table!.sql).toContain("UNIQUE(settlement_id,component_key)");
    expect(table!.sql).toContain("UNIQUE(allocation_id,component_key)");
    expect(table!.sql).toContain("amount_minor>0");

    const settlementTable = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='table' AND name=?",
    ).get("commission_referral_settlements") as { sql: string } | null;
    expect(settlementTable).not.toBeNull();
    for (const column of ["allocation_id", "order_id", "reserve_id", "idempotency_key"]) {
      expect(settlementTable!.sql).toMatch(new RegExp(column + "\\s+TEXT\\s+NOT\\s+NULL\\s+UNIQUE"));
    }

    const view = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='view' AND name=?",
    ).get("commission_referral_held_component_balances") as { sql: string } | null;
    expect(view?.sql).toContain("SUM(amount_minor)");
    expect(view?.sql).toContain("GROUP BY reserve_id,allocation_id");

    const triggers = db.query(
      "SELECT name,sql FROM sqlite_schema WHERE type='trigger' AND name IN (?,?,?,?) ORDER BY name",
    ).all(
      "trg_commission_referral_held_component_insert_guard",
      "trg_commission_referral_reclassification_excludes_held_component",
      "trg_commission_referral_held_components_immutable",
      "trg_commission_referral_held_components_no_delete",
    ) as Array<{ name: string; sql: string }>;
    expect(triggers.map((trigger) => trigger.name)).toEqual([
      "trg_commission_referral_held_component_insert_guard",
      "trg_commission_referral_held_components_immutable",
      "trg_commission_referral_held_components_no_delete",
      "trg_commission_referral_reclassification_excludes_held_component",
    ]);    const insertGuard = triggers.find((trigger) => trigger.name === "trg_commission_referral_held_component_insert_guard")!;
    expect(insertGuard.sql).toContain("referral-distribution-v2-dual-vertical-independent-channels");
    expect(insertGuard.sql).toContain("unverified");
    expect(insertGuard.sql).toContain("referral_tree_share_minor=NEW.amount_minor");
    const commitGuard = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?",
    ).get("trg_commission_referral_settlement_commit_guard") as { sql: string } | null;
    expect(commitGuard?.sql).toContain("commission_referral_held_components");
    expect(commitGuard?.sql).toContain("referral_tree_share_minor");
    expect(commitGuard?.sql).toContain("transaction_referral_share_minor");
    expect(commitGuard?.sql).toContain("referral_share_minor");
  } finally {
    db.close();
  }
});

test("migration 0252 commits a held vertical pool alongside a separately reclassified horizontal reward", async () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders(id TEXT PRIMARY KEY, status TEXT NOT NULL);
      CREATE TABLE commission_allocations(
        id TEXT PRIMARY KEY, order_id TEXT NOT NULL, rule_version TEXT NOT NULL,
        currency TEXT NOT NULL, referral_share_minor INTEGER NOT NULL,
        referral_tree_share_minor INTEGER NOT NULL, transaction_referral_share_minor INTEGER NOT NULL,
        referral_distribution_policy_version TEXT NOT NULL
      );
      CREATE TABLE commission_reserves(
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL,
        reason TEXT NOT NULL, status TEXT NOT NULL, amount_minor INTEGER NOT NULL
      );
      CREATE TABLE commission_referral_settlements(
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL UNIQUE, order_id TEXT NOT NULL UNIQUE,
        reserve_id TEXT NOT NULL UNIQUE, idempotency_key TEXT NOT NULL UNIQUE, currency TEXT NOT NULL,
        attribution_snapshot TEXT NOT NULL, status TEXT NOT NULL, committed_at TEXT,
        referral_tree_rule_version TEXT NOT NULL, referral_distribution_policy_version TEXT NOT NULL
      );
      CREATE TABLE commission_reserve_reclassifications(
        id TEXT PRIMARY KEY, settlement_id TEXT NOT NULL, allocation_id TEXT NOT NULL,
        reserve_id TEXT NOT NULL, component_key TEXT NOT NULL, destination_kind TEXT NOT NULL,
        destination_id TEXT NOT NULL, amount_minor INTEGER NOT NULL, currency TEXT NOT NULL,
        idempotency_key TEXT NOT NULL
      );
      CREATE TABLE referral_tree_rewards(
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
        beneficiary_user_id TEXT, child_user_id TEXT, depth_from_root INTEGER,
        amount_minor INTEGER NOT NULL, currency TEXT NOT NULL, rule_version TEXT,
        referral_tree_rule_version TEXT, ancestry_snapshot TEXT, attribution_evidence TEXT,
        status TEXT NOT NULL
      );
      CREATE TABLE transaction_referral_rewards(
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
        beneficiary_merchant_id TEXT NOT NULL, referred_to_merchant_id TEXT NOT NULL,
        amount_minor INTEGER NOT NULL, currency TEXT NOT NULL, rule_version TEXT NOT NULL,
        eligibility_snapshot TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'held'
      );
      CREATE TABLE budget_surplus_entries(
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL,
        amount_minor INTEGER NOT NULL, currency TEXT NOT NULL, reason TEXT NOT NULL,
        idempotency_key TEXT NOT NULL
      );
    `);
    applyTestMigration(
      db,
      "0252_referral_v2_vertical_held_component_ledger.sql",
      readFileSync(new URL("../migrations/0252_referral_v2_vertical_held_component_ledger.sql", import.meta.url), "utf8"),
    );
    const evidenceSha256 = "a".repeat(64);
    const policy = "referral-distribution-v2-dual-vertical-independent-channels";
    db.exec(`
      INSERT INTO orders(id,status) VALUES ('order-held-horizontal','fulfilled');
      INSERT INTO commission_allocations(
        id,order_id,rule_version,currency,referral_share_minor,referral_tree_share_minor,
        transaction_referral_share_minor,referral_distribution_policy_version
      ) VALUES (
        'allocation-held-horizontal','order-held-horizontal','commission-split-v2-50-20-20-10',
        'EGP',400,200,200,'${policy}'
      );
      INSERT INTO commission_reserves(
        id,allocation_id,bucket_key,reason,status,amount_minor
      ) VALUES (
        'reserve-held-horizontal','allocation-held-horizontal','referral','held_for_review','reserved',400
      );
    `);
    const materialization = {
      settlementId: "settlement-held-horizontal",
      treeWeightingRuleVersion: "registration-tree-v1-child-double-parent" as const,
      idempotencyKey: "settlement-held-horizontal-idempotency",
      attributionSnapshot: JSON.stringify({
        evidenceSha256,
        evidenceSnapshot: {
          attribution: {
            merchantAncestryEvidence: { state: "unverified" },
            customerAncestryEvidence: { state: "verified_absent" },
          },
        },
      }),
      reclassifications: [{
        id: "reclass-horizontal-held",
        componentKey: "transaction_referral" as const,
        destinationKind: "transaction_referral_reward" as const,
        destinationId: "horizontal-reward-held",
        amountMinor: 200,
        currency: "EGP",
        idempotencyKey: "reclass-horizontal-held-idempotency",
      }],
      treeRewards: [],
      transactionRewards: [{
        id: "horizontal-reward-held",
        beneficiaryMerchantId: "merchant-referrer",
        referredToMerchantId: "merchant-executor",
        amountMinor: 200,
        currency: "EGP",
        ruleVersion: "commission-split-v2-50-20-20-10",
        eligibilitySnapshot: "{}",
      }],
      surplusDestinations: [],
      heldComponents: [{
        id: "held-vertical-component",
        componentKey: "referral_tree" as const,
        amountMinor: 200,
        currency: "EGP",
        reason: "unverified_ancestry" as const,
        evidenceSha256,
        idempotencyKey: "referral-held-component:allocation-held-horizontal:referral_tree:" + evidenceSha256,
      }],
    };
    let loseNextBatchAcknowledgement = false;
    const writerDb = {
      prepare(sql: string) {
        let values: unknown[] = [];
        return {
          bind(...next: unknown[]) { values = next; return this; },
          run() { return db.query(sql).run(...(values as never[])); },
          first<T>() { return db.query(sql).get(...(values as never[])) as T | null; },
          all<T>() { return { results: db.query(sql).all(...(values as never[])) as T[] }; },
        };
      },
      async batch(statements: Array<{ run(): unknown }>) {
        db.transaction(() => statements.map((statement) => statement.run()))();
        if (loseNextBatchAcknowledgement) {
          loseNextBatchAcknowledgement = false;
          throw new Error("simulated lost D1 batch acknowledgement");
        }
      },
    };
    const context = {
      allocationId: "allocation-held-horizontal",
      orderId: "order-held-horizontal",
      reserveId: "reserve-held-horizontal",
      currency: "EGP",
      referralDistributionPolicyVersion: policy,
    };
    const invalidMaterialization = {
      ...materialization,
      heldComponents: [{
        ...materialization.heldComponents[0],
        amountMinor: 0,
      }],
    };
    await expect(writeReferralSettlementMaterialization(
      writerDb as never,
      context,
      invalidMaterialization,
    )).rejects.toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements")
      .get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_held_components")
      .get()).toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications")
      .get()).toEqual({ count: 0 });

    // Start two write attempts together. This in-memory SQLite adapter
    // serializes each transaction body synchronously: the first commits but
    // loses its acknowledgement, and the second hits the unique settlement
    // key. This proves ambiguous-ack/duplicate-replay read-back behavior; it
    // does not simulate true concurrent D1 transaction interleaving.
    loseNextBatchAcknowledgement = true;
    const attemptOwnerMaterialization = async () => {
      let batchFailed = false;
      try {
        await writeReferralSettlementMaterialization(writerDb as never, context, materialization);
      } catch {
        batchFailed = true;
      }
      const verified = await verifyReferralSettlementMaterialization(
        writerDb as never,
        context,
        materialization,
      );
      return { batchFailed, verified };
    };
    const [firstAttempt, secondAttempt] = await Promise.all([
      attemptOwnerMaterialization(),
      attemptOwnerMaterialization(),
    ]);
    expect(firstAttempt).toEqual({ batchFailed: true, verified: true });
    expect(secondAttempt).toEqual({ batchFailed: true, verified: true });
    const conflictingReplay = {
      ...materialization,
      transactionRewards: [{
        ...materialization.transactionRewards[0],
        amountMinor: 199,
      }],
    };
    await expect(writeReferralSettlementMaterialization(
      writerDb as never,
      context,
      conflictingReplay,
    )).rejects.toThrow();
    expect(await verifyReferralSettlementMaterialization(
      writerDb as never,
      context,
      conflictingReplay,
    )).toBe(false);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements")
      .get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_held_components")
      .get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications")
      .get()).toEqual({ count: 1 });
    expect(db.query("SELECT status FROM commission_referral_settlements WHERE id=?")
      .get(materialization.settlementId)).toEqual({ status: "committed" });
    expect(db.query("SELECT component_key,amount_minor FROM commission_referral_held_components")
      .get()).toEqual({ component_key: "referral_tree", amount_minor: 200 });
    expect(db.query("SELECT component_key,amount_minor FROM commission_reserve_reclassifications")
      .get()).toEqual({ component_key: "transaction_referral", amount_minor: 200 });
    expect(() => db.exec(`
      INSERT INTO commission_reserve_reclassifications(
        id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
        destination_id,amount_minor,currency,idempotency_key
      ) VALUES (
        'forbidden-vertical-reclass','settlement-held-horizontal','allocation-held-horizontal',
        'reserve-held-horizontal','referral_tree','budget_surplus','surplus-1',200,'EGP','forbidden'
      )
    `)).toThrow(/already held/);
    expect(() => db.exec("UPDATE commission_referral_held_components SET amount_minor=1"))
      .toThrow(/immutable/);
    expect(() => db.exec("DELETE FROM commission_referral_held_components"))
      .toThrow(/append-only/);
  } finally {
    db.close();
  }
});

test("V2 replay loader rejects re-hashed snapshots bound to another merchant or customer", async () => {
  const plan = await buildReferralV2VerticalEvidenceInsertPlan(input);
  if (!plan) throw new Error("expected a valid insert plan");
  const args = {
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: input.distributionPolicyVersion,
  };
  for (const [field, value] of [["merchantId", "merchant-attacker"], ["customerId", "customer-attacker"]] as const) {
    const snapshot = JSON.parse(plan.expected.snapshot_json);
    snapshot[field] = value;
    const snapshotJson = JSON.stringify(snapshot);
    const tamperedRow = {
      ...plan.expected,
      snapshot_json: snapshotJson,
      snapshot_sha256: await sha256Hex(snapshotJson),
    };
    const db: ReferralV2VerticalEvidenceDb = {
      prepare() {
        return {
          bind() { return this; },
          async all<T>() { return { results: [tamperedRow] as T[] }; },
        };
      },
    };
    expect(await loadReferralV2VerticalEvidenceSnapshot(db, args)).toBeNull();
  }
});

test("V2 replay loader rejects re-hashed snapshots for another order or allocation", async () => {
  const plan = await buildReferralV2VerticalEvidenceInsertPlan(input);
  if (!plan) throw new Error("expected a valid insert plan");
  const args = {
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: input.distributionPolicyVersion,
  };
  for (const [field, value] of [["orderId", "order-attacker"], ["allocationId", "allocation-attacker"]] as const) {
    const snapshot = JSON.parse(plan.expected.snapshot_json);
    snapshot[field] = value;
    const snapshotJson = JSON.stringify(snapshot);
    const tamperedRow = {
      ...plan.expected,
      snapshot_json: snapshotJson,
      snapshot_sha256: await sha256Hex(snapshotJson),
    };
    const db: ReferralV2VerticalEvidenceDb = {
      prepare() {
        return {
          bind() { return this; },
          async all<T>() { return { results: [tamperedRow] as T[] }; },
        };
      },
    };
    expect(await loadReferralV2VerticalEvidenceSnapshot(db, args)).toBeNull();
  }
});

test("V2 replay loader binds the complete order, allocation, principal and policy identity to SQL", async () => {
  const plan = await buildReferralV2VerticalEvidenceInsertPlan(input);
  if (!plan) throw new Error("expected a valid insert plan");
  let observedSql = "";
  let observedValues: unknown[] = [];
  const db: ReferralV2VerticalEvidenceDb = {
    prepare(sql: string) {
      observedSql = sql;
      return {
        bind(...values: unknown[]) { observedValues = values; return this; },
        async all<T>() { return { results: [plan.expected] as T[] }; },
      };
    },
  };
  const loaded = await loadReferralV2VerticalEvidenceSnapshot(db, {
    orderId: input.orderId,
    allocationId: input.allocationId,
    merchantId: input.merchantId,
    customerId: input.customerId,
    treeRuleVersion: input.treeRuleVersion,
    distributionPolicyVersion: input.distributionPolicyVersion,
  });
  expect(loaded).not.toBeNull();
  expect(observedValues).toEqual([
    input.orderId, input.allocationId, input.merchantId, input.customerId,
    input.treeRuleVersion, input.distributionPolicyVersion,
    input.treeRuleVersion, input.distributionPolicyVersion,
  ]);
  expect(observedSql).toContain("o.status='fulfilled'");
  expect(observedSql).toContain("o.merchant_id=? AND o.customer_user_id=?");
  expect(observedSql).toContain("LIMIT 2");
});

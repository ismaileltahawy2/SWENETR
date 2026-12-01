import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadVerifiedReferralSettlementAttribution } from "../src/lib/commerce/referral-settlement-attribution";
import { buildReferralSettlementAttributionSnapshot } from "../src/lib/commerce/referral-settlement-snapshot";
import { settleHeldReferralReserve } from "../src/lib/commerce/referral-settlement-writer";
import type { D1Database } from "@cloudflare/workers-types";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name)
      && name !== "0171_commission_allocation_current_policy_admission.sql")
    .sort()) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim()) db.exec(migration);
  }
  return db;
}

function insertUser(db: Database, id: string, role: "merchant" | "customer") {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.invalid`, "hash", "salt", role);
}

function insertOrder(db: Database, input: {
  id: string;
  productId: string;
  merchantId: string;
  customerUserId?: string | null;
  status?: "pending" | "accepted" | "fulfilled";
}) {
  db.query(
    `INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
       referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
     VALUES (?,?,?,?,?,?,1,10000,10000,10000,'EGP',?,NULL,'not_applicable',
       'canonical-1',?,?)`,
  ).run(
    input.id,
    input.productId,
    input.merchantId,
    "Fixture Customer",
    "01000000000",
    "Fixture Address",
    input.status ?? "pending",
    `order-key-${input.id}`,
    input.customerUserId ?? null,
  );
}

function fulfillOrder(db: Database, orderId: string) {
  db.query("UPDATE orders SET status='accepted' WHERE id=?").run(orderId);
  db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
}

function insertAllocation(db: Database, input: {
  id: string;
  orderId: string;
  ruleVersion: "commission-split-v1-50-40-10" | "commission-split-v2-50-20-20-10";
}) {
  db.query(
    `INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version,
       commission_rate_basis_points,commission_rate_version)
     VALUES (?,?,?,'EGP',10000,250,125,100,25,?,?,?,250,'commission-rate-v2-250bp')`,
  ).run(
    input.id,
    input.orderId,
    `allocation-key-${input.id}`,
    input.ruleVersion === "commission-split-v2-50-20-20-10" ? 50 : 20,
    input.ruleVersion === "commission-split-v2-50-20-20-10" ? 50 : 20,
    input.ruleVersion,
  );
}

function insertRoute(db: Database, input: {
  id: string;
  receiverProductId: string;
  receiverMerchantId: string;
  attempt: number;
}) {
  db.query(
    `INSERT INTO stockout_referral_routes
      (id,original_product_id,original_merchant_id,receiving_product_id,
       receiving_merchant_id,canonical_product_id,manufacturing_year,
       confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
       attempt_no,idempotency_key,source_restock_epoch)
     VALUES (?,?,?,?,?,'canonical-1','2025',3,1,0,?,?,0)`,
  ).run(
    input.id,
    "origin-product",
    "origin-merchant",
    input.receiverProductId,
    input.receiverMerchantId,
    input.attempt,
    `route-key-${input.id}`,
  );
  for (const [suffix, userId] of [
    ["origin", "origin-merchant"],
    ["receiver", input.receiverMerchantId],
  ] as const) {
    db.query(
      `INSERT INTO user_notifications
        (id,user_id,kind,route_id,title,message)
       VALUES (?,?,'stockout_referral',?,'Route notice','A stockout route was recorded.')`,
    ).run(`notice-${input.id}-${suffix}`, userId, input.id);
  }
  db.query("UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id=?")
    .run(input.id);
}

function insertRouteOrderEvidence(db: Database, input: {
  routeId: string;
  orderId: string;
  allocationId: string;
  intentId: string;
  receiverProductId: string;
  receiverMerchantId: string;
}) {
  insertOrder(db, {
    id: input.orderId,
    productId: input.receiverProductId,
    merchantId: input.receiverMerchantId,
    customerUserId: input.orderId === "order-route-2" ? "customer-1" : null,
  });
  db.query(
    `INSERT INTO stockout_route_order_intents
      (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
       receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
     VALUES (?,?,?,?,?,'origin-merchant',?,?,'canonical-1','2025')`,
  ).run(
    input.intentId,
    input.routeId,
    input.orderId,
    `order-key-${input.orderId}`,
    "origin-product",
    input.receiverProductId,
    input.receiverMerchantId,
  );
  fulfillOrder(db, input.orderId);
  insertAllocation(db, {
    id: input.allocationId,
    orderId: input.orderId,
    ruleVersion: input.orderId === "order-route-2"
      ? "commission-split-v2-50-20-20-10"
      : "commission-split-v1-50-40-10",
  });
  db.query(
    `INSERT INTO stockout_route_fulfilled_evidence
      (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
       receiving_product_id,receiving_merchant_id)
     VALUES (?,?,?,?,?,'canonical-1',?,?)`,
  ).run(
    `evidence-${input.orderId}`,
    input.routeId,
    input.orderId,
    input.allocationId,
    input.intentId,
    input.receiverProductId,
    input.receiverMerchantId,
  );
}

function sqliteReader(db: Database) {
  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              return { results: db.query(sql).all(...(values as never[])) as T[] };
            },
          };
        },
      };
    },
  };
}

test("read-only attribution resolver executes against the full migrated SQLite schema", async () => {
  const db = createDatabase();
  try {
    for (const [id, role] of [
      ["origin-merchant", "merchant"],
      ["merchant-b", "merchant"],
      ["merchant-c", "merchant"],
      ["merchant-d", "merchant"],
      ["seller-root", "merchant"],
      ["seller-middle", "merchant"],
      ["root-user", "customer"],
      ["middle-user", "customer"],
      ["customer-1", "customer"],
    ] as const) insertUser(db, id, role);

    db.query(
      `INSERT INTO canonical_product_identities
        (id,brand,model,condition,canonical_key,verification_status,verified_at)
       VALUES ('canonical-1','Fixture','Model','new',
         '[\"fixture\",\"model\",\"2025\",\"\",\"\",\"\",\"\",\"new\",\"\",\"\"]',
         'verified','2026-10-30T00:00:00Z')`,
    ).run();

    for (const [id, ownerId, stock] of [
      ["origin-product", "origin-merchant", 0],
      ["receiver-product-b", "merchant-b", 5],
      ["receiver-product-c", "merchant-c", 5],
      ["receiver-product-d", "merchant-d", 5],
      ["receiver-product-b-terminal", "merchant-b", 5],
      ["product-without-route", "merchant-a", 5],
    ] as const) {
      db.query(
        `INSERT INTO products
          (id,owner_id,title,price_minor,stock,status,canonical_product_id)
         VALUES (?,?,?,10000,?,'active','canonical-1')`,
      ).run(id, ownerId, id, stock);
    }

    for (let index = 1; index <= 3; index += 1) {
      insertOrder(db, {
        id: `origin-sale-${index}`,
        productId: "origin-product",
        merchantId: "origin-merchant",
      });
      fulfillOrder(db, `origin-sale-${index}`);
    }

    db.query(
      `INSERT INTO referral_tree_edges
        (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version)
       VALUES ('edge-root-middle','root-user','middle-user','root-code','verified','tree-v1'),
              ('edge-middle-customer','middle-user','customer-1','middle-code','verified','tree-v1'),
              ('edge-seller-root','seller-root','seller-middle','seller-root-code','verified','tree-v1'),
              ('edge-seller-middle','seller-middle','merchant-c','seller-middle-code','verified','tree-v1')`,
    ).run();

    insertRoute(db, {
      id: "route-1",
      receiverProductId: "receiver-product-b",
      receiverMerchantId: "merchant-b",
      attempt: 1,
    });
    insertRouteOrderEvidence(db, {
      routeId: "route-1",
      orderId: "order-route-1",
      allocationId: "allocation-route-1",
      intentId: "intent-route-1",
      receiverProductId: "receiver-product-b",
      receiverMerchantId: "merchant-b",
    });

    insertRoute(db, {
      id: "route-2",
      receiverProductId: "receiver-product-c",
      receiverMerchantId: "merchant-c",
      attempt: 2,
    });
    insertRouteOrderEvidence(db, {
      routeId: "route-2",
      orderId: "order-route-2",
      allocationId: "allocation-route-2",
      intentId: "intent-route-2",
      receiverProductId: "receiver-product-c",
      receiverMerchantId: "merchant-c",
    });
    db.query(
      `INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason)
       VALUES ('reserve-route-2','allocation-route-2','referral',40,'held_for_review')`,
    ).run();

    // A later fulfilled attempt must not be pulled backward into an earlier
    // allocation's candidate set.
    insertRoute(db, {
      id: "route-3",
      receiverProductId: "receiver-product-d",
      receiverMerchantId: "merchant-d",
      attempt: 3,
    });
    insertRouteOrderEvidence(db, {
      routeId: "route-3",
      orderId: "order-route-3",
      allocationId: "allocation-route-3",
      intentId: "intent-route-3",
      receiverProductId: "receiver-product-d",
      receiverMerchantId: "merchant-d",
    });

    const result = await loadVerifiedReferralSettlementAttribution(
      sqliteReader(db),
      "allocation-route-2",
    );
    expect(result).toMatchObject({
      ok: true,
      allocationId: "allocation-route-2",
      orderId: "order-route-2",
      reserveId: "reserve-route-2",
      currency: "EGP",
      allocationReferralShareMinor: 40,
      referralTreeShareMinor: 20,
      transactionReferralShareMinor: 20,
      rootToLeafUserIds: ["root-user", "middle-user"],
      ancestryEdgeIdsRootToLeaf: ["edge-root-middle", "edge-middle-customer"],
      sellerMerchantId: "merchant-c",
      merchantAncestries: [{ merchantId: "merchant-b", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] }, { merchantId: "merchant-c", rootToLeafUserIds: ["seller-root", "seller-middle"], edgeIdsRootToLeaf: ["edge-seller-root", "edge-seller-middle"], ruleVersions: ["tree-v1", "tree-v1"] }, { merchantId: "origin-merchant", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] }],
      hasMerchantRegistrationAttribution: true,
      eligibleMerchantIds: ["origin-merchant"],
      routeIds: ["route-1", "route-2"],
      hasRegistrationAttribution: true,
      hasTransactionAttribution: true,
    });

    // Simulate a legacy/corrupt snapshot that bypassed the insert-time
    // immutability trigger. The resolver must not attribute this route to
    // the original merchant/product chain when its intent no longer matches.
    db.exec("DROP TRIGGER trg_stockout_route_intent_immutable");
    db.query(
      "UPDATE stockout_route_order_intents SET original_merchant_id='merchant-d' WHERE id='intent-route-1'",
    ).run();
    const crossBoundResult = await loadVerifiedReferralSettlementAttribution(
      sqliteReader(db),
      "allocation-route-2",
    );
    expect(crossBoundResult).toMatchObject({
      ok: true,
      eligibleMerchantIds: ["origin-merchant"],
      routeIds: ["route-2"],
      hasTransactionAttribution: true,
    });

    db.query(
      "UPDATE stockout_route_order_intents SET original_merchant_id='origin-merchant', receiving_merchant_id='merchant-d' WHERE id='intent-route-1'",
    ).run();
    const receivingMerchantMismatch = await loadVerifiedReferralSettlementAttribution(
      sqliteReader(db),
      "allocation-route-2",
    );
    expect(receivingMerchantMismatch).toMatchObject({
      ok: true,
      eligibleMerchantIds: ["origin-merchant"],
      routeIds: ["route-2"],
      hasTransactionAttribution: true,
    });
  } finally {
    db.close();
  }
});



test("replans a real losing settlement after competing rewards consume both third entitlement slots", async () => {
  const db = createDatabase();
  try {
    for (const id of ["merchant-a", "merchant-b", "merchant-c"]) insertUser(db, id, "merchant");
    db.query(`
      INSERT INTO canonical_product_identities
        (id,brand,model,condition,canonical_key,verification_status,verified_at)
      VALUES ('canonical-1','Fixture','Model','new',
        '["fixture","model","2025","","","","","new","",""]',
        'verified','2026-11-03T00:00:00Z')
    `).run();

    for (const [id, owner, stock] of [
      ["origin-product", "merchant-a", 0],
      ["receiver-product-b", "merchant-b", 5],
      ["receiver-product-c", "merchant-c", 5],
    ] as const) {
      db.query(`
        INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id)
        VALUES (?,?,?,10000,?,'active','canonical-1')
      `).run(id, owner, id, stock);
    }

    for (const [merchantId, productId] of [
      ["merchant-a", "origin-product"],
      ["merchant-b", "receiver-product-b"],
    ] as const) {
      for (let index = 1; index <= 3; index += 1) {
        const orderId = `sales-${merchantId}-${index}`;
        insertOrder(db, { id: orderId, productId, merchantId });
        fulfillOrder(db, orderId);
      }
    }

    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         created_by_user_id,creation_source,idempotency_key)
      VALUES ('race-chain','origin-product','merchant-a','canonical-1','2025',
              'merchant-a','manual','race-chain-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch)
      VALUES ('race-hop-a-b','race-chain',1,NULL,'origin-product','merchant-a',
              'receiver-product-b','merchant-b','canonical-1','2025',
              'merchant-a','manual','race-hop-a-b-key',0)
    `).run();
    db.query("UPDATE products SET stock=0 WHERE id='receiver-product-b'").run();
    db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch)
      VALUES ('race-hop-b-c','race-chain',2,'race-hop-a-b','receiver-product-b','merchant-b',
              'receiver-product-c','merchant-c','canonical-1','2025',
              'merchant-b','system_recommended','race-hop-b-c-key',0)
    `).run();

    for (const [id, sourceProduct, sourceMerchant, receiverProduct, receiverMerchant, attempt] of [
      ["race-legacy-a-b", "origin-product", "merchant-a", "receiver-product-b", "merchant-b", 1],
      ["race-legacy-b-c", "receiver-product-b", "merchant-b", "receiver-product-c", "merchant-c", 2],
    ] as const) {
      db.query(`
        INSERT INTO stockout_referral_routes
          (id,original_product_id,original_merchant_id,receiving_product_id,
           receiving_merchant_id,canonical_product_id,manufacturing_year,
           confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
           attempt_no,idempotency_key,source_restock_epoch)
        VALUES (?,?,?,?,?,'canonical-1','2025',3,1,0,?,?,0)
      `).run(id, sourceProduct, sourceMerchant, receiverProduct, receiverMerchant, attempt, `${id}-key`);
      db.query("UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id=?").run(id);
    }
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('race-legacy-a-b','race-chain','race-hop-a-b'),
             ('race-legacy-b-c','race-chain','race-hop-b-c')
    `).run();

    const createRoutedAllocation = (suffix: string) => {
      const orderId = `race-order-${suffix}`;
      const allocationId = `race-allocation-${suffix}`;
      const snapshotId = `race-snapshot-${suffix}`;
      const fulfillmentId = `race-fulfillment-${suffix}`;
      insertOrder(db, { id: orderId, productId: "receiver-product-c", merchantId: "merchant-c" });
      db.query(`
        INSERT INTO stockout_route_order_snapshots
          (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
           root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
        VALUES (?,?,'race-chain','race-hop-b-c',2,'origin-product','merchant-a',
                'canonical-1','2025',?)
      `).run(snapshotId, orderId, `${snapshotId}-key`);
      db.query(`
        INSERT INTO stockout_route_order_snapshot_hops
          (order_id,sequence_no,snapshot_id,chain_id,hop_id)
        VALUES (?,1,?,'race-chain','race-hop-a-b'),
              (?,2,?,'race-chain','race-hop-b-c')
      `).run(orderId, snapshotId, orderId, snapshotId);
      insertAllocation(db, {
        id: allocationId,
        orderId,
        ruleVersion: "commission-split-v2-50-20-20-10",
      });
      fulfillOrder(db, orderId);
      db.query(`
        INSERT INTO stockout_route_order_fulfillment_evidence
          (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
        VALUES (?,?,?,?,'race-chain','race-hop-b-c',2)
      `).run(fulfillmentId, snapshotId, orderId, allocationId);
      return { orderId, allocationId };
    };

    const seedOne = createRoutedAllocation("seed-one");
    const seedTwo = createRoutedAllocation("seed-two");
    const competitor = createRoutedAllocation("competitor");
    const loser = createRoutedAllocation("loser");

    for (const seed of [seedOne, seedTwo]) {
      for (const [merchantId, receiverId] of [
        ["merchant-a", "merchant-b"],
        ["merchant-b", "merchant-c"],
      ] as const) {
        db.query(`
          INSERT INTO transaction_referral_rewards
            (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
             amount_minor,currency,rule_version,eligibility_snapshot,status)
          VALUES (?,?,?, ?,?,1,'EGP','commission-split-v2-50-20-20-10',?,'held')
        `).run(
          `seed-reward-${seed.allocationId}-${merchantId}`,
          seed.allocationId,
          seed.orderId,
          merchantId,
          receiverId,
          JSON.stringify({ horizontalEntitlementRequired: true }),
        );
      }
    }
    db.query(`
      INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason)
      VALUES ('race-loser-reserve',?,'referral',100,'held_for_review')
    `).run(loser.allocationId);

    const before = await loadVerifiedReferralSettlementAttribution(sqliteReader(db), loser.allocationId);
    expect(before).toMatchObject({ ok: true, eligibleMerchantIds: ["merchant-a", "merchant-b"] });
    if (!before.ok) throw new Error("Expected both source merchants to be eligible before contention.");

    let competingCommitCount = 0;
    let writerAttributionReadCount = 0;
    const adapter = {
      prepare(sql: string) {
        if (sql.includes("existing_horizontal_entitlements")) writerAttributionReadCount += 1;
        let values: unknown[] = [];
        return {
          bind(...next: unknown[]) { values = next; return this; },
          async first<T>() { return (db.query(sql).get(...(values as never[])) as T | undefined) ?? null; },
          async all<T>() { return { results: db.query(sql).all(...(values as never[])) as T[] }; },
          runSync() { return db.query(sql).run(...(values as never[])); },
        };
      },
      async batch(statements: Array<{ runSync(): { changes: number } }>) {
        if (competingCommitCount === 0) {
          competingCommitCount += 1;
          const commitCompetitor = db.transaction(() => {
            for (const [merchantId, receiverId] of [
              ["merchant-a", "merchant-b"],
              ["merchant-b", "merchant-c"],
            ] as const) {
              db.query(`
                INSERT INTO transaction_referral_rewards
                  (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
                   amount_minor,currency,rule_version,eligibility_snapshot,status)
                VALUES (?,?,?, ?,?,1,'EGP','commission-split-v2-50-20-20-10',?,'held')
              `).run(
                `competitor-reward-${merchantId}`,
                competitor.allocationId,
                competitor.orderId,
                merchantId,
                receiverId,
                JSON.stringify({ horizontalEntitlementRequired: true }),
              );
            }
          });
          commitCompetitor();
        }
        const commitLosingBatch = db.transaction(() => statements.map((statement) => statement.runSync()));
        const results = commitLosingBatch();
        return results.map((result) => ({ meta: { changes: result.changes } }));
      },
    } as unknown as D1Database;

    const settled = await settleHeldReferralReserve(
      adapter,
      { id: "merchant-c", role: "merchant" },
      loser.allocationId,
    );
    expect(competingCommitCount).toBe(1);
    expect(writerAttributionReadCount).toBe(2);
    expect(settled).toMatchObject({
      ok: true,
      repeated: false,
      transactionRewardCount: 0,
      surplusEntryCount: 1,
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_horizontal_entitlements WHERE allocation_id=?",
    ).get(competitor.allocationId)).toEqual({ count: 2 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_horizontal_entitlements WHERE allocation_id=?",
    ).get(loser.allocationId)).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE allocation_id=?",
    ).get(loser.allocationId)).toEqual({ count: 0 });
    expect(db.query(
      "SELECT amount_minor,reason FROM budget_surplus_entries WHERE allocation_id=? AND bucket_key='referral'",
    ).get(loser.allocationId)).toEqual({ amount_minor: 100, reason: "no_referral_attribution" });
    expect(db.query(
      "SELECT status FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(loser.allocationId)).toEqual({ status: "committed" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlement_audit_events WHERE allocation_id=?",
    ).get(loser.allocationId)).toEqual({ count: 1 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id=?",
    ).get(loser.allocationId)).toEqual({ count: 2 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE allocation_id=?",
    ).get(loser.allocationId)).toEqual({ count: 0 });
    expect(db.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='race-loser-reserve'",
    ).get()).toEqual({ gross_minor: 100, consumed_minor: 100, pending_minor: 0 });

    const retry = await settleHeldReferralReserve(
      adapter,
      { id: "merchant-c", role: "merchant" },
      loser.allocationId,
    );
    expect(retry).toMatchObject({ ok: true, repeated: true });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id=?",
    ).get(loser.allocationId)).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("v2 sequential A-to-B-to-C resolver snapshot is accepted by the settlement database guard", async () => {
  const db = createDatabase();
  try {
    for (const id of ["merchant-a", "merchant-b", "merchant-c", "merchant-d"]) insertUser(db, id, "merchant");
    db.query(
      `INSERT INTO canonical_product_identities
        (id,brand,model,condition,canonical_key,verification_status,verified_at)
       VALUES ('canonical-1','Fixture','Model','new',
         '[\"fixture\",\"model\",\"2025\",\"\",\"\",\"\",\"\",\"new\",\"\",\"\"]',
         'verified','2026-11-03T00:00:00Z')`,
    ).run();

    for (const [id, ownerId, stock] of [
      ["origin-product", "merchant-a", 0],
      ["origin-product-other", "merchant-a", 0],
      ["origin-product-terminal", "merchant-a", 0],
      ["receiver-product-b", "merchant-b", 5],
      ["receiver-product-c", "merchant-c", 5],
      ["receiver-product-d", "merchant-d", 5],
    ] as const) {
      db.query(
        `INSERT INTO products
          (id,owner_id,title,price_minor,stock,status,canonical_product_id)
         VALUES (?,?,?,10000,?,'active','canonical-1')`,
      ).run(id, ownerId, id, stock);
    }

    // The database entitlement trigger independently verifies three real
    // fulfilled sales for every source merchant, including an intermediate hop.
    for (let index = 1; index <= 3; index += 1) {
      insertOrder(db, {
        id: `merchant-b-sale-${index}`,
        productId: "receiver-product-b",
        merchantId: "merchant-b",
      });
      fulfillOrder(db, `merchant-b-sale-${index}`);
    }

    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-a-b-c','origin-product','merchant-a','canonical-1','2025',
              'merchant-a','manual','chain-key-a-b-c')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch) VALUES ('hop-a-b','chain-a-b-c',1,NULL,'origin-product','merchant-a',
              'receiver-product-b','merchant-b','canonical-1','2025',
              'merchant-a','manual','hop-key-a-b',0)
    `).run();

    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-a-d-other','origin-product-other','merchant-a','canonical-1','2025',
              'merchant-a','manual','chain-key-a-d-other')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch) VALUES ('hop-a-d-other','chain-a-d-other',1,NULL,'origin-product-other','merchant-a',
              'receiver-product-d','merchant-d','canonical-1','2025',
              'merchant-a','manual','hop-key-a-d-other',0)
    `).run();
    db.query("UPDATE products SET stock=0 WHERE id='receiver-product-b'").run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch) VALUES ('hop-b-c','chain-a-b-c',2,'hop-a-b','receiver-product-b','merchant-b',
              'receiver-product-c','merchant-c','canonical-1','2025',
              'merchant-b','system_recommended','hop-key-b-c',0)
    `).run();

    insertOrder(db, {
      id: "order-a-b-c",
      productId: "receiver-product-c",
      merchantId: "merchant-c",
      status: "pending",
    });
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-a-b-c','order-a-b-c','chain-a-b-c','hop-b-c',2,
              'origin-product','merchant-a','canonical-1','2025','snapshot-key-a-b-c')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-a-b-c',1,'snapshot-a-b-c','chain-a-b-c','hop-a-b')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-a-b-c',2,'snapshot-a-b-c','chain-a-b-c','hop-b-c')
    `).run();

    insertAllocation(db, {
      id: "allocation-a-b-c",
      orderId: "order-a-b-c",
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
    fulfillOrder(db, "order-a-b-c");
    db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('fulfillment-a-b-c','snapshot-a-b-c','order-a-b-c',
              'allocation-a-b-c','chain-a-b-c','hop-b-c',2)
    `).run();
    db.query(`
      INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason)
      VALUES ('reserve-a-b-c','allocation-a-b-c','referral',100,'held_for_review')
    `).run();

    const attribution = await loadVerifiedReferralSettlementAttribution(
      sqliteReader(db),
      "allocation-a-b-c",
    );
    expect(attribution).toMatchObject({
      ok: true,
      orderId: "order-a-b-c",
      eligibleMerchantIds: ["merchant-a", "merchant-b"],
      routeIds: ["hop-a-b", "hop-b-c"],
      routeParticipants: [
        { evidenceId: "fulfillment-a-b-c:hop-a-b", routeId: "hop-a-b", attemptNo: 1 },
        { evidenceId: "fulfillment-a-b-c:hop-b-c", routeId: "hop-b-c", attemptNo: 2 },
      ],
    });
    if (!attribution.ok) throw new Error("Expected verified v2 route attribution.");

    const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
    expect(snapshot.transactionReferral.beneficiaryMerchantIds)
      .toEqual(["merchant-a", "merchant-b"]);

    // The final executing merchant remains route evidence but cannot be added
    // to the horizontal reward cohort by forging the immutable snapshot.
    const terminalBeneficiarySnapshot = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        beneficiaryMerchantIds: ["merchant-a", "merchant-b", "merchant-c"],
      },
    };
    expect(() => db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      "settlement-a-b-c",
      "allocation-a-b-c",
      "order-a-b-c",
      "reserve-a-b-c",
      "settlement-key-a-b-c",
      "EGP",
      JSON.stringify(terminalBeneficiarySnapshot),
      "preparing",
      null,
    )).toThrow(/horizontal referral beneficiaries must equal verified source merchants and exclude the terminal executor/);

    // A valid v2 route snapshot must still fail closed if a caller injects
    // customer registration ancestry into the legacy ancestry slot.
    const customerAncestrySnapshot = {
      ...snapshot,
      ancestry: {
        userIds: ["customer-user"],
        edgeIds: ["customer-registration-edge"],
        ruleVersions: ["tree-v1"],
      },
    };
    expect(() => db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      "settlement-a-b-c",
      "allocation-a-b-c",
      "order-a-b-c",
      "reserve-a-b-c",
      "settlement-key-a-b-c",
      "EGP",
      JSON.stringify(customerAncestrySnapshot),
      "preparing",
      null,
    )).toThrow(/new referral settlement snapshots must exclude customer registration ancestry/);
    expect(snapshot.transactionReferral.routeParticipants).toMatchObject([
      {
        fulfillmentEvidenceId: "fulfillment-a-b-c",
        orderSnapshotId: "snapshot-a-b-c",
        chainId: "chain-a-b-c",
        hopId: "hop-a-b",
        sequenceNo: 1,
      },
      {
        fulfillmentEvidenceId: "fulfillment-a-b-c",
        orderSnapshotId: "snapshot-a-b-c",
        chainId: "chain-a-b-c",
        hopId: "hop-b-c",
        sequenceNo: 2,
      },
    ]);

    expect(() => db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      "settlement-a-b-c",
      "allocation-a-b-c",
      "order-a-b-c",
      "reserve-a-b-c",
      "settlement-key-a-b-c",
      "EGP",
      JSON.stringify(snapshot),
      "preparing",
      null,
    )).not.toThrow();


    const stored = db.query(
      "SELECT attribution_snapshot FROM commission_referral_settlements WHERE id='settlement-a-b-c'",
    ).get() as { attribution_snapshot: string };
    expect(JSON.parse(stored.attribution_snapshot)).toEqual(snapshot);

    const insertReclassification = db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    );
    const insertReward = db.query(
      `INSERT INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot,status)
       VALUES (?,?,?,?,?,?,?,?,?,'held')`,
    );
    const rewards = [
      { id: "reward-a", beneficiary: "merchant-a", target: "merchant-b", amount: 10 },
      { id: "reward-b", beneficiary: "merchant-b", target: "merchant-c", amount: 10 },
    ];
    for (const reward of rewards) {
      insertReclassification.run(
        `reclass-${reward.id}`,
        "settlement-a-b-c",
        "allocation-a-b-c",
        "reserve-a-b-c",
        "transaction_referral",
        "transaction_referral_reward",
        reward.id,
        reward.amount,
        "EGP",
        `reclass-key-${reward.id}`,
      );
    }
    const eligibilitySnapshot = JSON.stringify({
      ...snapshot,
      horizontalEntitlementRequired: true,
    });
    expect(() => insertReward.run(
      "reward-a", "allocation-a-b-c", "order-a-b-c", "merchant-a",
      "merchant-c", 7, "EGP", "commission-split-v2-50-20-20-10", eligibilitySnapshot,
    )).toThrow(/first outgoing receiver/);
    for (const reward of rewards) {
      expect(() => insertReward.run(
        reward.id,
        "allocation-a-b-c",
        "order-a-b-c",
        reward.beneficiary,
        reward.target,
        reward.amount,
        "EGP",
        "commission-split-v2-50-20-20-10",
        eligibilitySnapshot,
      )).not.toThrow();
    }
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE allocation_id='allocation-a-b-c' AND beneficiary_merchant_id='merchant-c'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      `SELECT beneficiary_merchant_id,canonical_product_id,restock_epoch,source_product_id
       FROM stockout_horizontal_entitlements
       WHERE allocation_id='allocation-a-b-c'
       ORDER BY beneficiary_merchant_id`,
    ).all()).toEqual([
      {
        beneficiary_merchant_id: "merchant-a",
        canonical_product_id: "canonical-1",
        restock_epoch: 0,
        source_product_id: "origin-product",
      },
      {
        beneficiary_merchant_id: "merchant-b",
        canonical_product_id: "canonical-1",
        restock_epoch: 0,
        source_product_id: "receiver-product-b",
      },
    ]);

    // Two independent allocations now consume the remaining merchant-a
    // entitlements for this same canonical product and restock epoch. Their
    // route evidence reuses the immutable chain/hops but has distinct orders,
    // snapshots, allocations and fulfillment-evidence identities.
    for (const suffix of ["2", "3"]) {
      const orderId = `order-competing-${suffix}`;
      const allocationId = `allocation-competing-${suffix}`;
      const snapshotId = `snapshot-competing-${suffix}`;
      const fulfillmentId = `fulfillment-competing-${suffix}`;
      insertOrder(db, {
        id: orderId,
        productId: "receiver-product-c",
        merchantId: "merchant-c",
      });
      fulfillOrder(db, orderId);
      insertAllocation(db, {
        id: allocationId,
        orderId,
        ruleVersion: "commission-split-v2-50-20-20-10",
      });
      db.query(`
        INSERT INTO stockout_route_order_snapshots
          (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
           root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
        VALUES (?,?,'chain-a-b-c','hop-b-c',2,'origin-product','merchant-a',
                'canonical-1','2025',?)
      `).run(snapshotId, orderId, `snapshot-key-${suffix}`);
      db.query(`
        INSERT INTO stockout_route_order_snapshot_hops
          (order_id,sequence_no,snapshot_id,chain_id,hop_id)
        VALUES (?,1,?,'chain-a-b-c','hop-a-b'),
              (?,2,?,'chain-a-b-c','hop-b-c')
      `).run(orderId, snapshotId, orderId, snapshotId);
      db.query(`
        INSERT INTO stockout_route_order_fulfillment_evidence
          (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
        VALUES (?,?,?,?,'chain-a-b-c','hop-b-c',2)
      `).run(fulfillmentId, snapshotId, orderId, allocationId);
      db.query(`
        INSERT INTO transaction_referral_rewards
          (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
           amount_minor,currency,rule_version,eligibility_snapshot,status)
        VALUES (?,?,?,'merchant-a','merchant-b',1,'EGP',
                'commission-split-v2-50-20-20-10',?,'held')
      `).run(
        `reward-competing-${suffix}`,
        allocationId,
        orderId,
        JSON.stringify({ horizontalEntitlementRequired: true }),
      );
    }

    expect(db.query(
      `SELECT allocation_id,beneficiary_merchant_id,canonical_product_id,restock_epoch
       FROM stockout_horizontal_entitlements
       WHERE beneficiary_merchant_id='merchant-a'
       ORDER BY allocation_id`,
    ).all()).toHaveLength(3);

    // A fourth independent allocation has complete route evidence but must
    // be rejected at reward admission; no reward or entitlement may persist.
    insertOrder(db, {
      id: "order-competing-4",
      productId: "receiver-product-c",
      merchantId: "merchant-c",
    });
    fulfillOrder(db, "order-competing-4");
    insertAllocation(db, {
      id: "allocation-competing-4",
      orderId: "order-competing-4",
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-competing-4','order-competing-4','chain-a-b-c','hop-b-c',2,
              'origin-product','merchant-a','canonical-1','2025','snapshot-key-4')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-competing-4',1,'snapshot-competing-4','chain-a-b-c','hop-a-b'),
             ('order-competing-4',2,'snapshot-competing-4','chain-a-b-c','hop-b-c')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('fulfillment-competing-4','snapshot-competing-4','order-competing-4',
              'allocation-competing-4','chain-a-b-c','hop-b-c',2)
    `).run();
    expect(() => db.query(`
      INSERT INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot,status)
      VALUES ('reward-competing-4','allocation-competing-4','order-competing-4',
              'merchant-a','merchant-b',1,'EGP',
              'commission-split-v2-50-20-20-10',?,'held')
    `).run(JSON.stringify({ horizontalEntitlementRequired: true }))
    ).toThrow(/three-entitlement cap/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id='reward-competing-4'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_horizontal_entitlements WHERE beneficiary_merchant_id='merchant-a'",
    ).get()).toEqual({ count: 3 });

    const afterCrossAllocationEntitlements = await loadVerifiedReferralSettlementAttribution(
      sqliteReader(db),
      "allocation-a-b-c",
    );
    expect(afterCrossAllocationEntitlements).toMatchObject({
      ok: true,
      eligibleMerchantIds: ["merchant-b"],
      routeIds: ["hop-a-b", "hop-b-c"],
      hasTransactionAttribution: true,
    });
    if (afterCrossAllocationEntitlements.ok) {
      const cappedSnapshot = buildReferralSettlementAttributionSnapshot(afterCrossAllocationEntitlements);
      expect(cappedSnapshot.transactionReferral.beneficiaryMerchantIds).toEqual(["merchant-b"]);
      expect(cappedSnapshot.transactionReferral.routeParticipants).toHaveLength(2);
    }

    const insertRouteRole = db.query(
      `INSERT INTO transaction_referral_reward_route_participants
        (id,reward_id,settlement_id,allocation_id,order_id,beneficiary_merchant_id,
         order_snapshot_id,chain_id,fulfillment_evidence_id,hop_id,sequence_no,
         participant_role,source_merchant_id,receiving_merchant_id,rule_version,
         evidence_snapshot_json,path_identity,idempotency_key)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    const addRole = (
      id: string,
      rewardId: string,
      beneficiaryMerchantId: string,
      participant: (typeof snapshot.transactionReferral.routeParticipants)[number],
      participantRole: "source" | "receiver",
    ) => {
      const pathIdentity = JSON.stringify([
        rewardId,
        participant.orderSnapshotId,
        participant.hopId,
        participantRole,
        beneficiaryMerchantId,
      ]);
      const evidenceSnapshot = JSON.stringify({
        schemaVersion: 1,
        orderSnapshotId: participant.orderSnapshotId,
        chainId: participant.chainId,
        fulfillmentEvidenceId: participant.fulfillmentEvidenceId,
        hopId: participant.hopId,
        sequenceNo: participant.sequenceNo,
        participantRole,
        beneficiaryMerchantId,
        orderId: participant.orderId,
        allocationId: participant.allocationId,
        sourceMerchantId: participant.originalMerchantId,
        receivingMerchantId: participant.receivingMerchantId,
      });
      insertRouteRole.run(
        id,
        rewardId,
        "settlement-a-b-c",
        "allocation-a-b-c",
        "order-a-b-c",
        beneficiaryMerchantId,
        participant.orderSnapshotId,
        participant.chainId,
        participant.fulfillmentEvidenceId,
        participant.hopId,
        participant.sequenceNo,
        participantRole,
        participant.originalMerchantId,
        participant.receivingMerchantId,
        "commission-split-v2-50-20-20-10",
        evidenceSnapshot,
        pathIdentity,
        pathIdentity,
      );
    };
    const [hopAB, hopBC] = snapshot.transactionReferral.routeParticipants;
    addRole("role-a-source", "reward-a", "merchant-a", hopAB, "source");
    addRole("role-b-receiver", "reward-b", "merchant-b", hopAB, "receiver");
    addRole("role-b-source", "reward-b", "merchant-b", hopBC, "source");
    expect(db.query(
      `SELECT beneficiary_merchant_id,participant_role,hop_id
       FROM transaction_referral_reward_route_participants
       ORDER BY beneficiary_merchant_id,sequence_no`,
    ).all()).toEqual([
      { beneficiary_merchant_id: "merchant-a", participant_role: "source", hop_id: "hop-a-b" },
      { beneficiary_merchant_id: "merchant-b", participant_role: "receiver", hop_id: "hop-a-b" },
      { beneficiary_merchant_id: "merchant-b", participant_role: "source", hop_id: "hop-b-c" },
    ]);
    expect(() => db.query(
      "DELETE FROM transaction_referral_reward_route_participants WHERE id='role-b-source'",
    ).run()).toThrow(/append-only/);


    const forgedSnapshot = JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
    forgedSnapshot.transactionReferral.routeParticipants =
      forgedSnapshot.transactionReferral.routeParticipants.map((participant, index) =>
        index === 0 ? { ...participant, evidenceId: "unrelated-fulfillment:hop-a-b" } : participant);
    const insertRejectedSnapshot = (candidate: typeof snapshot, suffix: string) => {
      expect(() => db.query(
        `INSERT INTO commission_referral_settlements
          (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      ).run(
        `settlement-a-b-c-rejected-${suffix}`,
        "allocation-a-b-c",
        "order-a-b-c",
        "reserve-a-b-c",
        `settlement-key-a-b-c-rejected-${suffix}`,
        "EGP",
        JSON.stringify(candidate),
        "preparing",
        null,
      )).toThrow(/referral settlement attribution snapshot must be valid versioned JSON matching its source/);
    };

    insertRejectedSnapshot(forgedSnapshot, "forged-evidence");

    const missingHopSnapshot = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeParticipants: snapshot.transactionReferral.routeParticipants.slice(0, 1),
      },
    };
    insertRejectedSnapshot(missingHopSnapshot, "missing-hop");

    const reorderedRouteSnapshot = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeIds: [...snapshot.transactionReferral.routeIds].reverse(),
        routeParticipants: [...snapshot.transactionReferral.routeParticipants].reverse(),
      },
    };
    insertRejectedSnapshot(reorderedRouteSnapshot, "reordered-route-chain");

    const reorderedRouteIdsSnapshot = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeIds: [...snapshot.transactionReferral.routeIds].reverse(),
      },
    };
    insertRejectedSnapshot(reorderedRouteIdsSnapshot, "reordered-route-ids");

    const unrelatedOrderSnapshot = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeParticipants: snapshot.transactionReferral.routeParticipants.map((participant) => ({
          ...participant,
          orderId: "unrelated-order",
        })),
      },
    };
    insertRejectedSnapshot(unrelatedOrderSnapshot, "unrelated-order");

    const wrongAllocationSnapshot = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeParticipants: snapshot.transactionReferral.routeParticipants.map((participant) => ({
          ...participant,
          allocationId: "unrelated-allocation",
        })),
      },
    };
    insertRejectedSnapshot(wrongAllocationSnapshot, "wrong-allocation");

    const wrongChainSnapshot = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeParticipants: snapshot.transactionReferral.routeParticipants.map((participant, index) =>
          index === 0
            ? {
                ...participant,
                evidenceId: "fulfillment-a-b-c:hop-a-d-other",
                routeId: "hop-a-d-other",
                receivingMerchantId: "merchant-d",
              }
            : participant),
      },
    };
    insertRejectedSnapshot(wrongChainSnapshot, "wrong-chain-hop");

    const insertRejectedExplicitIdentitySnapshot = (candidate: unknown, suffix: string) => {
      expect(() => db.query(
        `INSERT INTO commission_referral_settlements
          (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      ).run(
        `settlement-a-b-c-explicit-rejected-${suffix}`,
        "allocation-a-b-c",
        "order-a-b-c",
        "reserve-a-b-c",
        `settlement-key-a-b-c-explicit-rejected-${suffix}`,
        "EGP",
        JSON.stringify(candidate),
        "preparing",
        null,
      )).toThrow(/exact explicit chain, order snapshot, hop, and sequence identities/);
    };

    const missingSnapshotIdentity = structuredClone(snapshot);
    delete (missingSnapshotIdentity.transactionReferral.routeParticipants[0] as Partial<
      (typeof snapshot.transactionReferral.routeParticipants)[number]
    >).orderSnapshotId;
    insertRejectedExplicitIdentitySnapshot(missingSnapshotIdentity, "missing-order-snapshot");

    const wrongSnapshotIdentity = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeParticipants: snapshot.transactionReferral.routeParticipants.map((participant, index) =>
          index === 0 ? { ...participant, orderSnapshotId: "unrelated-snapshot" } : participant),
      },
    };
    insertRejectedExplicitIdentitySnapshot(wrongSnapshotIdentity, "wrong-order-snapshot");

    const wrongExplicitChain = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeParticipants: snapshot.transactionReferral.routeParticipants.map((participant, index) =>
          index === 0 ? { ...participant, chainId: "unrelated-chain" } : participant),
      },
    };
    insertRejectedExplicitIdentitySnapshot(wrongExplicitChain, "wrong-chain");

    const wrongExplicitHop = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeParticipants: snapshot.transactionReferral.routeParticipants.map((participant, index) =>
          index === 0 ? { ...participant, hopId: "hop-b-c" } : participant),
      },
    };
    insertRejectedExplicitIdentitySnapshot(wrongExplicitHop, "wrong-hop");

    const wrongExplicitSequence = {
      ...snapshot,
      transactionReferral: {
        ...snapshot.transactionReferral,
        routeParticipants: snapshot.transactionReferral.routeParticipants.map((participant, index) =>
          index === 0 ? { ...participant, sequenceNo: 2 } : participant),
      },
    };
    insertRejectedExplicitIdentitySnapshot(wrongExplicitSequence, "wrong-sequence");

    // A separate order whose route ends at B must be accepted as a one-hop chain.
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-a-b-terminal','origin-product-terminal','merchant-a','canonical-1','2025',
              'merchant-a','manual','chain-key-a-b-terminal')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch) VALUES ('hop-a-b-terminal','chain-a-b-terminal',1,NULL,'origin-product-terminal','merchant-a',
              'receiver-product-b-terminal','merchant-b','canonical-1','2025',
              'merchant-a','manual','hop-key-a-b-terminal',0)
    `).run();
    insertOrder(db, {
      id: "order-a-b-terminal",
      productId: "receiver-product-b-terminal",
      merchantId: "merchant-b",
      status: "pending",
    });
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-a-b-terminal','order-a-b-terminal','chain-a-b-terminal',
              'hop-a-b-terminal',1,'origin-product-terminal','merchant-a','canonical-1',
              '2025','snapshot-key-a-b-terminal')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-a-b-terminal',1,'snapshot-a-b-terminal',
              'chain-a-b-terminal','hop-a-b-terminal')
    `).run();
    fulfillOrder(db, "order-a-b-terminal");
    insertAllocation(db, {
      id: "allocation-a-b-terminal",
      orderId: "order-a-b-terminal",
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
    db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('fulfillment-a-b-terminal','snapshot-a-b-terminal',
              'order-a-b-terminal','allocation-a-b-terminal',
              'chain-a-b-terminal','hop-a-b-terminal',1)
    `).run();
    db.query(`
      INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason)
      VALUES ('reserve-a-b-terminal','allocation-a-b-terminal','referral',40,'held_for_review')
    `).run();

    const terminalBAttribution = await loadVerifiedReferralSettlementAttribution(
      sqliteReader(db),
      "allocation-a-b-terminal",
    );
    expect(terminalBAttribution).toMatchObject({
      ok: true,
      orderId: "order-a-b-terminal",
      eligibleMerchantIds: ["merchant-a"],
      routeIds: ["hop-a-b-terminal"],
      routeParticipants: [{
        evidenceId: "fulfillment-a-b-terminal:hop-a-b-terminal",
        routeId: "hop-a-b-terminal",
        originalMerchantId: "merchant-a",
        receivingMerchantId: "merchant-b",
        attemptNo: 1,
      }],
    });
    if (!terminalBAttribution.ok) throw new Error("Expected terminal-B route attribution.");
    const terminalBSnapshot = buildReferralSettlementAttributionSnapshot(terminalBAttribution);
    expect(() => db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      "settlement-a-b-terminal",
      "allocation-a-b-terminal",
      "order-a-b-terminal",
      "reserve-a-b-terminal",
      "settlement-key-a-b-terminal",
      "EGP",
      JSON.stringify(terminalBSnapshot),
      "preparing",
      null,
    )).not.toThrow();

    // A fulfilled ordinary sale without route evidence must produce explicit empty route attribution.
    insertOrder(db, {
      id: "order-without-route",
      productId: "product-without-route",
      merchantId: "merchant-a",
      status: "pending",
    });
    fulfillOrder(db, "order-without-route");
    insertAllocation(db, {
      id: "allocation-without-route",
      orderId: "order-without-route",
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
    db.query(`
      INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason)
      VALUES ('reserve-without-route','allocation-without-route','referral',40,'held_for_review')
    `).run();

    const noRouteAttribution = await loadVerifiedReferralSettlementAttribution(
      sqliteReader(db),
      "allocation-without-route",
    );
    expect(noRouteAttribution).toMatchObject({
      ok: true,
      orderId: "order-without-route",
      eligibleMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
      hasTransactionAttribution: false,
    });
    if (!noRouteAttribution.ok) throw new Error("Expected explicit empty route attribution.");
    const noRouteSnapshot = buildReferralSettlementAttributionSnapshot(noRouteAttribution);
    expect(noRouteSnapshot.transactionReferral).toMatchObject({
      merchantIds: [],
      beneficiaryMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
    });
    expect(() => db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      "settlement-without-route",
      "allocation-without-route",
      "order-without-route",
      "reserve-without-route",
      "settlement-key-without-route",
      "EGP",
      JSON.stringify(noRouteSnapshot),
      "preparing",
      null,
    )).not.toThrow();

    // Settlement attribution must independently reject a broken parent pointer,
    // even if the immutable hop guard is bypassed in this isolated fixture.
    db.exec("DROP TRIGGER trg_stockout_route_hop_immutable");
    db.query("UPDATE stockout_route_hops SET parent_hop_id='hop-b-c' WHERE id='hop-b-c'").run();
    const corruptedAttribution = await loadVerifiedReferralSettlementAttribution(
      sqliteReader(db),
      "allocation-a-b-c",
    );
    expect(corruptedAttribution).toMatchObject({
      ok: false,
      reason: "invalid_route_evidence",
    });
  } finally {
    db.close();
  }
});


test("refuses to commit a horizontal reward when its entitlement materialization trigger is absent", async () => {
  const db = createDatabase();
  try {
    for (const id of ["origin-merchant", "merchant-b"]) insertUser(db, id, "merchant");
    db.query(
      `INSERT INTO canonical_product_identities
        (id,brand,model,condition,canonical_key,verification_status,verified_at)
       VALUES ('canonical-1','Fixture','Model','new',
         '[\"fixture\",\"model\",\"2025\",\"\",\"\",\"\",\"\",\"new\",\"\",\"\"]',
         'verified','2026-11-03T00:00:00Z')`,
    ).run();
    db.query(
      `INSERT INTO products
        (id,owner_id,title,price_minor,stock,status,canonical_product_id)
       VALUES ('origin-product','origin-merchant','Origin',10000,0,'active','canonical-1'),
              ('receiver-product-b','merchant-b','Receiver',10000,5,'active','canonical-1')`,
    ).run();

    for (let index = 1; index <= 3; index += 1) {
      insertOrder(db, {
        id: `origin-sale-${index}`,
        productId: "origin-product",
        merchantId: "origin-merchant",
      });
      fulfillOrder(db, `origin-sale-${index}`);
    }

    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-a-b','origin-product','origin-merchant','canonical-1','2025',
              'origin-merchant','manual','chain-a-b-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch)
      VALUES ('hop-a-b','chain-a-b',1,NULL,'origin-product','origin-merchant',
              'receiver-product-b','merchant-b','canonical-1','2025',
              'origin-merchant','manual','hop-a-b-key',0)
    `).run();
    insertRoute(db, {
      id: "legacy-route-a-b",
      receiverProductId: "receiver-product-b",
      receiverMerchantId: "merchant-b",
      attempt: 1,
    });
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('legacy-route-a-b','chain-a-b','hop-a-b')
    `).run();

    insertOrder(db, {
      id: "order-a-b",
      productId: "receiver-product-b",
      merchantId: "merchant-b",
    });
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-a-b','order-a-b','chain-a-b','hop-a-b',1,
              'origin-product','origin-merchant','canonical-1','2025','snapshot-a-b-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-a-b',1,'snapshot-a-b','chain-a-b','hop-a-b')
    `).run();
    insertAllocation(db, {
      id: "allocation-a-b",
      orderId: "order-a-b",
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
    fulfillOrder(db, "order-a-b");
    db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('fulfillment-a-b','snapshot-a-b','order-a-b',
              'allocation-a-b','chain-a-b','hop-a-b',1)
    `).run();
    db.query(`
      INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason)
      VALUES ('reserve-a-b','allocation-a-b','referral',100,'held_for_review')
    `).run();

    // Prepare a second order on the same immutable route so the first
    // allocation proves the normal exact-readback path and the second exercises
    // the missing-materializer commit barrier.
    insertOrder(db, {
      id: "order-a-b-missing",
      productId: "receiver-product-b",
      merchantId: "merchant-b",
    });
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-a-b-missing','order-a-b-missing','chain-a-b','hop-a-b',1,
              'origin-product','origin-merchant','canonical-1','2025','snapshot-a-b-missing-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-a-b-missing',1,'snapshot-a-b-missing','chain-a-b','hop-a-b')
    `).run();
    insertAllocation(db, {
      id: "allocation-a-b-missing",
      orderId: "order-a-b-missing",
      ruleVersion: "commission-split-v2-50-20-20-10",
    });
    fulfillOrder(db, "order-a-b-missing");
    db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('fulfillment-a-b-missing','snapshot-a-b-missing','order-a-b-missing',
              'allocation-a-b-missing','chain-a-b','hop-a-b',1)
    `).run();
    db.query(`
      INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason)
      VALUES ('reserve-a-b-missing','allocation-a-b-missing','referral',100,'held_for_review')
    `).run();

    const adapter = {
      prepare(sql: string) {
        let values: unknown[] = [];
        return {
          bind(...next: unknown[]) { values = next; return this; },
          async first<T>() { return (db.query(sql).get(...(values as never[])) as T | undefined) ?? null; },
          async all<T>() { return { results: db.query(sql).all(...(values as never[]) as never[]) as T[] }; },
          runSync() { return db.query(sql).run(...(values as never[])); },
        };
      },
      async batch(statements: Array<{ runSync(): { changes: number } }>) {
        const commit = db.transaction(() => statements.map((statement) => statement.runSync()));
        return commit().map((result) => ({ meta: { changes: result.changes } }));
      },
    } as unknown as D1Database;

    const successful = await settleHeldReferralReserve(
      adapter,
      { id: "merchant-b", role: "merchant" },
      "allocation-a-b",
    );
    expect(successful).toMatchObject({
      ok: true,
      repeated: false,
      transactionRewardCount: 1,
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_horizontal_entitlements WHERE allocation_id='allocation-a-b'",
    ).get()).toEqual({ count: 1 });

    // A reward status alone is not a compensating financial event. Until the
    // approved reversal writer exists, direct cancellation/reversal is blocked,
    // and the already-consumed restock-epoch entitlement remains immutable.
    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET status='reversed' WHERE allocation_id='allocation-a-b'",
    ).run()).toThrow(/compensating workflow/);
    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET status='cancelled' WHERE allocation_id='allocation-a-b'",
    ).run()).toThrow(/compensating workflow/);
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE allocation_id='allocation-a-b'",
    ).get()).toEqual({ status: "held" });

    // Simulate a pre-existing legacy terminal state, then verify that it
    // cannot be reopened by a status-only update.
    db.exec("DROP TRIGGER trg_transaction_referral_reward_reversal_requires_compensation_workflow");
    db.query(
      "UPDATE transaction_referral_rewards SET status='reversed' WHERE allocation_id='allocation-a-b'",
    ).run();
    expect(() => db.query(
      "UPDATE transaction_referral_rewards SET status='held' WHERE allocation_id='allocation-a-b'",
    ).run()).toThrow(/terminal and immutable/);
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE allocation_id='allocation-a-b'",
    ).get()).toEqual({ status: "reversed" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_horizontal_entitlements WHERE allocation_id='allocation-a-b'",
    ).get()).toEqual({ count: 1 });
    expect(() => db.query(`
      INSERT INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot,status)
      SELECT 'horizontal-reversal-insert',allocation_id,order_id,beneficiary_merchant_id,
             referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,
             'reversed'
      FROM transaction_referral_rewards WHERE allocation_id='allocation-a-b'
    `).run()).toThrow(/compensating workflow/);

    // Simulate a partially applied/drifted migration: reward admission still
    // validates the route, but its AFTER INSERT entitlement writer is missing.
    db.exec("DROP TRIGGER trg_transaction_referral_reward_record_horizontal_entitlement");
    const result = await settleHeldReferralReserve(
      adapter,
      { id: "merchant-b", role: "merchant" },
      "allocation-a-b-missing",
    );
    expect(result).toMatchObject({ ok: false });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE allocation_id='allocation-a-b-missing'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE allocation_id='allocation-a-b-missing'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_horizontal_entitlements WHERE allocation_id='allocation-a-b-missing'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE allocation_id='allocation-a-b-missing'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='reserve-a-b-missing'",
    ).get()).toEqual({ gross_minor: 100, consumed_minor: 0, pending_minor: 0 });
  } finally {
    db.close();
  }
});

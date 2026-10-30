import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const migrationDir = join(import.meta.dir, "../migrations");
const migrationFiles = readdirSync(migrationDir)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();

function applyMigrations(db: Database, includePartyFeeFoundation = true) {
  for (const file of migrationFiles) {
    if (!includePartyFeeFoundation && file >= "0136_party_fee_v2_foundation.sql") continue;
    db.exec(readFileSync(join(migrationDir, file), "utf8"));
  }
}

function makeDb(includePartyFeeFoundation = true) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  applyMigrations(db, includePartyFeeFoundation);
  return db;
}

function seedActors(db: Database) {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("fee-seller", "Fee Seller", "fee-seller@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("fee-customer", "Fee Customer", "fee-customer@example.invalid", "hash", "salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("fee-product", "fee-seller", "Fee Product", 10_000, 5);
}

const POLICY = "party-fee-v1-standard-250bps-auction-1000bps";

function insertQuotedOrder(db: Database, orderId: string, transactionType: "standard" | "auction" = "standard") {
  const gross = 10_000;
  const rate = transactionType === "auction" ? 1_000 : 250;
  const totalFee = Math.floor((gross * rate + 5_000) / 10_000);
  const sellerFee = Math.floor(totalFee / 2);
  const buyerFee = totalFee - sellerFee;
  db.query(
    "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_policy_version,commission_transaction_type,buyer_fee_quote_minor,seller_fee_quote_minor,total_commission_quote_minor,buyer_payable_total_quote_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted',?,?,?,?,?,?)",
  ).run(
    orderId, "fee-product", "fee-seller", "Fee Customer", "01000000000", "Test address",
    1, gross, gross, gross, "EGP", POLICY, transactionType, buyerFee, sellerFee, totalFee, gross + buyerFee,
  );
  return { gross, totalFee, buyerFee, sellerFee };
}

function insertFeeEvent(db: Database, orderId: string, transactionType: "standard" | "auction" = "standard") {
  const quote = insertQuotedOrder(db, orderId, transactionType);
  const rate = transactionType === "auction" ? 1_000 : 250;
  const partyRate = transactionType === "auction" ? 500 : 125;
  const tahawyTotal = BigInt(quote.gross) * BigInt(transactionType === "auction" ? 10_000_000 : 2_500_000);
  const sellerTahawy = tahawyTotal / 2n;
  const buyerTahawy = tahawyTotal - sellerTahawy;
  db.query(
    "INSERT INTO commission_party_fee_events (id,order_id,idempotency_key,gross_minor,currency,transaction_type,policy_version,total_rate_basis_points,buyer_rate_basis_points,seller_rate_basis_points,total_commission_minor,buyer_fee_minor,seller_fee_minor,total_commission_tahawy,buyer_fee_tahawy,seller_fee_tahawy) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
  ).run(
    "fee-event-" + orderId, orderId, "party-fee:" + orderId, quote.gross, "EGP",
    transactionType, POLICY, rate, partyRate, partyRate, quote.totalFee, quote.buyerFee,
    quote.sellerFee, tahawyTotal.toString(), buyerTahawy.toString(), sellerTahawy.toString(),
  );
  return quote;
}


test("v2 referral tree and transaction rewards enforce verified attribution and shared 20% component caps", () => {
  const db = makeDb();
  try {
    seedActors(db);
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("fee-route-merchant", "Route Merchant", "fee-route@example.invalid", "hash", "salt", "merchant");
    insertFeeEvent(db, "v2-referral-order");
    db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-referral-allocation", "fee-event-v2-referral-order", "v2-referral-order", "v2-referral-allocation-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) VALUES (?,?,?,?,?,?)",
    ).run("v2-edge", "fee-seller", "fee-customer", "SWFEESELLER", "verified", "verified test evidence");

    const treeInsert = db.query(
      "INSERT INTO referral_tree_rewards_v2 (id,allocation_id,order_id,beneficiary_user_id,child_user_id,source_edge_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    treeInsert.run(
      "v2-tree-reward", "v2-referral-allocation", "v2-referral-order", "fee-seller", "fee-customer",
      "v2-edge", 0, 50, "EGP", "referral-tree-v2-parent-half-child", "edge:v2-edge", "verified referral evidence",
    );
    const treeTahawyInsert = db.query(
      "INSERT INTO referral_tree_reward_tahawy_v2 (id,source_reward_id,allocation_id,order_id,beneficiary_user_id,amount_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?)",
    );
    treeTahawyInsert.run(
      "v2-tree-reward-tahawy", "v2-tree-reward", "v2-referral-allocation", "v2-referral-order",
      "fee-seller", "5000000000", "EGP", "referral-tree-v2-parent-half-child",
    );
    expect(() => treeTahawyInsert.run(
      "v2-tree-reward-tahawy-invalid", "v2-tree-reward", "v2-referral-allocation", "v2-referral-order",
      "fee-seller", "5000000001", "EGP", "referral-tree-v2-parent-half-child",
    )).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_reward_tahawy_v2").get()).toEqual({ count: 1 });
    expect(() => db.query(
      "UPDATE referral_tree_rewards_v2 SET status='paid' WHERE id='v2-tree-reward'",
    ).run()).toThrow(/payout remains disabled/);

    const transactionInsert = db.query(
      "INSERT INTO transaction_referral_rewards_v2 (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    expect(() => transactionInsert.run(
      "v2-transaction-reward", "v2-referral-allocation", "v2-referral-order",
      "fee-route-merchant", "fee-seller", 50, "EGP",
      "transaction-referral-v2-equal-route-merchants", "unverified route evidence",
    )).toThrow(/matching fulfilled stockout route evidence/);
    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards_v2").get()).toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards_v2").get()).toEqual({ count: 0 });
    expect(db.query("SELECT name FROM sqlite_schema WHERE type='table' AND name='stockout_route_fulfilled_evidence_v2'").get())
      .toEqual({ name: "stockout_route_fulfilled_evidence_v2" });
  } finally {
    db.close();
  }
});


test("v2 referral settlement refuses an unfulfilled order and has append-only settlement ledgers", () => {
  const db = makeDb();
  try {
    seedActors(db);
    insertFeeEvent(db, "v2-settlement-order");
    db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-allocation", "fee-event-v2-settlement-order", "v2-settlement-order", "v2-settlement-allocation-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO commission_reserves_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run("v2-settlement-reserve", "v2-settlement-allocation", "referral", 100, "EGP", "held_for_review");

    expect(() => db.query(
      "INSERT INTO commission_referral_settlements_v2 (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement", "v2-settlement-allocation", "v2-settlement-order",
      "v2-settlement-reserve", "v2-settlement-key", "EGP", "verified attribution snapshot",
    )).toThrow(/fulfilled allocation and its full held referral reserve/);

    expect(() => db.query(
      "INSERT INTO commission_reserve_reclassifications_v2 (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-reclass-without-settlement", "missing-settlement", "v2-settlement-allocation",
      "v2-settlement-reserve", "referral_tree", "budget_surplus", "missing-surplus",
      50, "EGP", "v2-reclass-without-settlement-key",
    )).toThrow(/source, component cap, or destination identity is invalid/);

    expect(db.query("SELECT name FROM sqlite_schema WHERE type='table' AND name='commission_referral_settlements_v2'").get())
      .toEqual({ name: "commission_referral_settlements_v2" });
    expect(db.query("SELECT name FROM sqlite_schema WHERE type='table' AND name='commission_reserve_reclassifications_v2'").get())
      .toEqual({ name: "commission_reserve_reclassifications_v2" });
  } finally {
    db.close();
  }
});


test("v2 referral settlement schema exposes unique allocation, order, reserve and retry keys", () => {
  const db = makeDb();
  try {
    const uniqueColumns = (table: string) => {
      const indexes = db.query<{ name: string; unique: number }, []>(
        `PRAGMA index_list("${table.replaceAll('"', '""')}")`,
      ).all().filter((index) => index.unique === 1);
      return indexes.map((index) => db.query<{ name: string; seqno: number }, []>(
        `PRAGMA index_info("${index.name.replaceAll('"', '""')}")`,
      ).all().sort((left, right) => left.seqno - right.seqno).map((column) => column.name));
    };

    const settlementUniqueKeys = uniqueColumns("commission_referral_settlements_v2");
    expect(settlementUniqueKeys).toContainEqual(["allocation_id"]);
    expect(settlementUniqueKeys).toContainEqual(["order_id"]);
    expect(settlementUniqueKeys).toContainEqual(["reserve_id"]);
    expect(settlementUniqueKeys).toContainEqual(["idempotency_key"]);

    const reclassificationUniqueKeys = uniqueColumns("commission_reserve_reclassifications_v2");
    expect(reclassificationUniqueKeys).toContainEqual(["idempotency_key"]);
    expect(reclassificationUniqueKeys).toContainEqual(["destination_kind", "destination_id", "component_key"]);
  } finally {
    db.close();
  }
});


test("v2 referral settlement atomically reclassifies a full held reserve into exact surplus destination", () => {
  const db = makeDb();
  try {
    seedActors(db);
    insertFeeEvent(db, "v2-settlement-positive-order");
    db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-positive-allocation", "fee-event-v2-settlement-positive-order",
      "v2-settlement-positive-order", "v2-settlement-positive-allocation-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    // The current global fulfillment invariant still requires a legacy allocation.
    // This fixture proves the isolated v2 settlement schema only; it is not a runtime dual-write.
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-fulfillment-gate", "v2-settlement-positive-order", "legacy-gate:v2-settlement-positive-order",
      "EGP", 10_000, 100, 50, 40, 10, 20, 20,
      "10000000000", "5000000000", "2000000000", "2000000000", "1000000000",
      "tahawy-100000000-per-minor-unit-v1", "commission-split-v2-50-20-20-10", "pending",
    );
    db.query(
      "INSERT INTO commission_reserves_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run(
      "v2-settlement-positive-reserve", "v2-settlement-positive-allocation",
      "referral", 100, "EGP", "held_for_review",
    );
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("v2-settlement-positive-order");

    db.query(
      "INSERT INTO commission_referral_settlements_v2 (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-positive", "v2-settlement-positive-allocation", "v2-settlement-positive-order",
      "v2-settlement-positive-reserve", "v2-settlement-positive-key", "EGP",
      '{"registration":[],"transaction":[],"reason":"no_verified_attribution"}',
    );
    const insertReclass = db.query(
      "INSERT INTO commission_reserve_reclassifications_v2 (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    insertReclass.run(
      "v2-settlement-tree-surplus-reclass", "v2-settlement-positive",
      "v2-settlement-positive-allocation", "v2-settlement-positive-reserve",
      "referral_tree", "budget_surplus", "v2-settlement-referral-surplus",
      50, "EGP", "v2-settlement-tree-surplus-key",
    );
    insertReclass.run(
      "v2-settlement-transaction-surplus-reclass", "v2-settlement-positive",
      "v2-settlement-positive-allocation", "v2-settlement-positive-reserve",
      "transaction_referral", "budget_surplus", "v2-settlement-referral-surplus",
      50, "EGP", "v2-settlement-transaction-surplus-key",
    );
    db.query(
      "INSERT INTO budget_surplus_entries_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-referral-surplus", "v2-settlement-positive-allocation",
      "referral", 100, "EGP", "no_referral_attribution", "v2-settlement-surplus-key",
    );
    db.query(
      "UPDATE commission_referral_settlements_v2 SET status='committed',committed_at=datetime('now') WHERE id=?",
    ).run("v2-settlement-positive");

    expect(db.query("SELECT status,committed_at FROM commission_referral_settlements_v2 WHERE id=?")
      .get("v2-settlement-positive")).toMatchObject({ status: "committed" });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances_v2 WHERE reserve_id=?")
      .get("v2-settlement-positive-reserve")).toEqual({ gross_minor: 100, consumed_minor: 100, pending_minor: 0 });
    expect(() => db.query(
      "UPDATE commission_referral_settlements_v2 SET status='preparing' WHERE id='v2-settlement-positive'",
    ).run()).toThrow(/one immutable preparing-to-committed transition/);
  } finally {
    db.close();
  }
});


test("v2 referral settlement commits a verified tree reward and reclassifies only the unearned transaction share", () => {
  const db = makeDb();
  try {
    seedActors(db);
    insertFeeEvent(db, "v2-settlement-tree-order");
    db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-tree-allocation", "fee-event-v2-settlement-tree-order",
      "v2-settlement-tree-order", "v2-settlement-tree-allocation-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-fulfillment-gate-tree", "v2-settlement-tree-order", "legacy-gate:tree-order",
      "EGP", 10_000, 100, 50, 40, 10, 20, 20,
      "commission-split-v2-50-20-20-10", "pending",
    );
    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) VALUES (?,?,?,?,?,?)",
    ).run("v2-settlement-tree-edge", "fee-seller", "fee-customer", "SWFEESELLER", "verified", "verified ancestry");
    db.query(
      "INSERT INTO commission_reserves_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run("v2-settlement-tree-reserve", "v2-settlement-tree-allocation", "referral", 100, "EGP", "held_for_review");
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("v2-settlement-tree-order");
    db.query(
      "INSERT INTO commission_referral_settlements_v2 (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-tree", "v2-settlement-tree-allocation", "v2-settlement-tree-order",
      "v2-settlement-tree-reserve", "v2-settlement-tree-key", "EGP",
      '{"registration":["fee-seller"],"transaction":[]}',
    );
    const reclass = db.query(
      "INSERT INTO commission_reserve_reclassifications_v2 (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    reclass.run(
      "v2-settlement-tree-reward-reclass", "v2-settlement-tree", "v2-settlement-tree-allocation",
      "v2-settlement-tree-reserve", "referral_tree", "referral_tree_reward", "v2-settlement-tree-reward",
      50, "EGP", "v2-settlement-tree-reward-reclass-key",
    );
    reclass.run(
      "v2-settlement-transaction-surplus-reclass", "v2-settlement-tree", "v2-settlement-tree-allocation",
      "v2-settlement-tree-reserve", "transaction_referral", "budget_surplus", "v2-settlement-tree-surplus",
      50, "EGP", "v2-settlement-transaction-surplus-reclass-key",
    );
    db.query(
      "INSERT INTO referral_tree_rewards_v2 (id,allocation_id,order_id,beneficiary_user_id,child_user_id,source_edge_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-tree-reward", "v2-settlement-tree-allocation", "v2-settlement-tree-order",
      "fee-seller", "fee-customer", "v2-settlement-tree-edge", 0, 50, "EGP",
      "referral-tree-v2-parent-half-child", "edge:v2-settlement-tree-edge", "verified ancestry evidence",
    );
    db.query(
      "INSERT INTO budget_surplus_entries_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-tree-surplus", "v2-settlement-tree-allocation", "referral", 50, "EGP",
      "no_referral_attribution", "v2-settlement-tree-surplus-key",
    );
    db.query(
      "UPDATE commission_referral_settlements_v2 SET status='committed',committed_at=datetime('now') WHERE id=?",
    ).run("v2-settlement-tree");

    expect(db.query("SELECT status FROM commission_referral_settlements_v2 WHERE id=?").get("v2-settlement-tree"))
      .toEqual({ status: "committed" });
    expect(db.query("SELECT amount_minor FROM referral_tree_rewards_v2 WHERE id=?").get("v2-settlement-tree-reward"))
      .toEqual({ amount_minor: 50 });
    expect(db.query("SELECT amount_minor FROM budget_surplus_entries_v2 WHERE id=?").get("v2-settlement-tree-surplus"))
      .toEqual({ amount_minor: 50 });
  } finally {
    db.close();
  }
});


test("v2 stockout evidence resolves and settles an equal-share transaction referral from a fulfilled route", async () => {
  const db = makeDb();
  try {
    seedActors(db);
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("fee-route-merchant", "Route Merchant", "fee-route-positive@example.invalid", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,?,datetime('now'))",
    ).run("route-canonical", "SWENETR", "Verified Model", "new", "swenetr:verified-model", "verified");
    db.query("UPDATE products SET canonical_product_id=?,stock=0 WHERE id='fee-product'")
      .run("route-canonical");
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?)",
    ).run("fee-route-product", "fee-route-merchant", "Route Product", 10_000, "EGP", 5, "active", "route-canonical");
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("fee-route-merchant-2", "Route Merchant Two", "fee-route-two@example.invalid", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,?,?,?)",
    ).run("fee-route-product-2", "fee-route-merchant-2", "Route Product Two", 10_000, "EGP", 5, "active", "route-canonical");

    for (let i = 1; i <= 3; i += 1) {
      const orderId = "route-origin-sale-" + i;
      db.query(
        "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,canonical_product_id,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted',?,?)",
      ).run(orderId, "fee-product", "fee-seller", "Buyer " + i, "0100000000" + i, "Origin address", 1, 10_000, 10_000, 10_000, "EGP", "route-canonical", "origin-key-" + i);
      db.query(
        "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "origin-allocation-" + i, orderId, "origin-commission:" + i, "EGP",
        10_000, 100, 50, 40, 10, 20, 20, "commission-split-v2-50-20-20-10", "pending",
      );
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
    }

    db.query(
      "INSERT INTO stockout_referral_routes_v2 (id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,confirmed_fulfilled_sales,identity_verified,original_stock_at_route,attempt_no,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "route-v2-first", "fee-product", "fee-seller", "fee-route-product-2", "fee-route-merchant-2",
      "route-canonical", "2025", 3, 1, 0, 1, "route-v2-first-key",
    );
    db.query("UPDATE stockout_referral_routes_v2 SET route_status='restock_notified' WHERE id='route-v2-first'").run();
    db.query(
      "INSERT INTO stockout_referral_routes_v2 (id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,confirmed_fulfilled_sales,identity_verified,original_stock_at_route,attempt_no,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "route-v2-positive", "fee-product", "fee-seller", "fee-route-product", "fee-route-merchant",
      "route-canonical", "2025", 3, 1, 0, 2, "route-v2-positive-key",
    );
    db.query("UPDATE stockout_referral_routes_v2 SET route_status='restock_notified' WHERE id='route-v2-positive'").run();

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,canonical_product_id,idempotency_key,customer_user_id,commission_policy_version,commission_transaction_type,buyer_fee_quote_minor,seller_fee_quote_minor,total_commission_quote_minor,buyer_payable_total_quote_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-routed-order-first", "fee-route-product-2", "fee-route-merchant-2", "Routed Buyer First", "01022222222",
      "Routed address first", 1, 10_000, 10_000, 10_000, "EGP", "route-canonical",
      "v2-routed-order-first-key", "fee-customer", POLICY, "standard", 125, 125, 250, 10_125,
    );
    db.query(
      "INSERT INTO stockout_route_order_intents_v2 (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "route-v2-intent-first", "route-v2-first", "v2-routed-order-first", "v2-routed-order-first-key",
      "fee-product", "fee-seller", "fee-route-product-2", "fee-route-merchant-2", "route-canonical", "2025",
    );
    db.query("UPDATE orders SET status='accepted' WHERE id='v2-routed-order-first'").run();
    db.query(
      "INSERT INTO commission_party_fee_events (id,order_id,idempotency_key,gross_minor,currency,transaction_type,policy_version,total_rate_basis_points,buyer_rate_basis_points,seller_rate_basis_points,total_commission_minor,buyer_fee_minor,seller_fee_minor,total_commission_tahawy,buyer_fee_tahawy,seller_fee_tahawy) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-routed-fee-event-first", "v2-routed-order-first", "party-fee:v2-routed-order-first", 10_000, "EGP",
      "standard", POLICY, 250, 125, 125, 250, 125, 125, "25000000000", "12500000000", "12500000000",
    );
    db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-routed-allocation-first", "v2-routed-fee-event-first", "v2-routed-order-first", "v2-routed-allocation-first-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-fulfillment-gate-route-first", "v2-routed-order-first", "legacy-gate:route-order-first", "EGP",
      10_000, 100, 50, 40, 10, 20, 20, "commission-split-v2-50-20-20-10", "pending",
    );
    db.query("UPDATE orders SET status='fulfilled' WHERE id='v2-routed-order-first'").run();
    db.query(
      "INSERT INTO stockout_route_fulfilled_evidence_v2 (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,receiving_product_id,receiving_merchant_id) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "v2-route-fulfilled-evidence-first", "route-v2-first", "v2-routed-order-first", "v2-routed-allocation-first",
      "route-v2-intent-first", "route-canonical", "fee-route-product-2", "fee-route-merchant-2",
    );

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,canonical_product_id,idempotency_key,customer_user_id,commission_policy_version,commission_transaction_type,buyer_fee_quote_minor,seller_fee_quote_minor,total_commission_quote_minor,buyer_payable_total_quote_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-routed-order", "fee-route-product", "fee-route-merchant", "Routed Buyer", "01011111111",
      "Routed address", 1, 10_000, 10_000, 10_000, "EGP", "route-canonical",
      "v2-routed-order-key", "fee-customer", POLICY, "standard", 125, 125, 250, 10_125,
    );
    db.query(
      "INSERT INTO stockout_route_order_intents_v2 (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "route-v2-intent", "route-v2-positive", "v2-routed-order", "v2-routed-order-key",
      "fee-product", "fee-seller", "fee-route-product", "fee-route-merchant", "route-canonical", "2025",
    );
    db.query("UPDATE orders SET status='accepted' WHERE id='v2-routed-order'").run();
    const totalTahawy = "25000000000";
    db.query(
      "INSERT INTO commission_party_fee_events (id,order_id,idempotency_key,gross_minor,currency,transaction_type,policy_version,total_rate_basis_points,buyer_rate_basis_points,seller_rate_basis_points,total_commission_minor,buyer_fee_minor,seller_fee_minor,total_commission_tahawy,buyer_fee_tahawy,seller_fee_tahawy) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-routed-fee-event", "v2-routed-order", "party-fee:v2-routed-order", 10_000, "EGP",
      "standard", POLICY, 250, 125, 125, 250, 125, 125, totalTahawy, "12500000000", "12500000000",
    );
    db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-routed-allocation", "v2-routed-fee-event", "v2-routed-order", "v2-routed-allocation-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-fulfillment-gate-route", "v2-routed-order", "legacy-gate:route-order", "EGP",
      10_000, 100, 50, 40, 10, 20, 20, "commission-split-v2-50-20-20-10", "pending",
    );
    db.query(
      "INSERT INTO commission_reserves_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run("v2-routed-reserve", "v2-routed-allocation", "referral", 100, "EGP", "held_for_review");
    db.query("UPDATE orders SET status='fulfilled' WHERE id='v2-routed-order'").run();
    db.query(
      "INSERT INTO stockout_route_fulfilled_evidence_v2 (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,receiving_product_id,receiving_merchant_id) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "v2-route-fulfilled-evidence", "route-v2-positive", "v2-routed-order", "v2-routed-allocation",
      "route-v2-intent", "route-canonical", "fee-route-product", "fee-route-merchant",
    );

    const reader = {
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
    const { loadVerifiedReferralSettlementAttributionV2 } = await import("../src/lib/commerce/referral-settlement-attribution-v2");
    const attribution = await loadVerifiedReferralSettlementAttributionV2(
      reader as unknown as import("../src/lib/commerce/referral-settlement-attribution-v2").ReferralSettlementAttributionReader,
      "v2-routed-allocation",
    );
    expect(attribution).toMatchObject({
      ok: true,
      allocationId: "v2-routed-allocation",
      eligibleMerchantIds: ["fee-route-merchant-2", "fee-route-merchant"],
      routeIds: ["route-v2-first", "route-v2-positive"],
      hasTransactionAttribution: true,
    });
    if (!attribution.ok) throw new Error("expected verified v2 route attribution");

    db.query(
      "INSERT INTO commission_referral_settlements_v2 (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "v2-routed-settlement", "v2-routed-allocation", "v2-routed-order", "v2-routed-reserve",
      "v2-routed-settlement-key", "EGP", JSON.stringify(attribution),
    );
    const reclass = db.query(
      "INSERT INTO commission_reserve_reclassifications_v2 (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    reclass.run(
      "v2-routed-tree-surplus-reclass", "v2-routed-settlement", "v2-routed-allocation",
      "v2-routed-reserve", "referral_tree", "budget_surplus", "v2-routed-tree-surplus",
      50, "EGP", "v2-routed-tree-surplus-key",
    );
    reclass.run(
      "v2-routed-transaction-reward-reclass-first", "v2-routed-settlement", "v2-routed-allocation",
      "v2-routed-reserve", "transaction_referral", "transaction_referral_reward", "v2-routed-transaction-reward-first",
      25, "EGP", "v2-routed-transaction-reward-first-key",
    );
    reclass.run(
      "v2-routed-transaction-reward-reclass-second", "v2-routed-settlement", "v2-routed-allocation",
      "v2-routed-reserve", "transaction_referral", "transaction_referral_reward", "v2-routed-transaction-reward-second",
      25, "EGP", "v2-routed-transaction-reward-second-key",
    );
    const insertReward = db.query(
      "INSERT INTO transaction_referral_rewards_v2 (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,source_route_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    insertReward.run(
      "v2-routed-transaction-reward-first", "v2-routed-allocation", "v2-routed-order",
      "fee-route-merchant-2", "fee-seller", 25, "EGP",
      "transaction-referral-v2-equal-route-merchants", JSON.stringify(attribution), "route-v2-first",
    );
    insertReward.run(
      "v2-routed-transaction-reward-second", "v2-routed-allocation", "v2-routed-order",
      "fee-route-merchant", "fee-seller", 25, "EGP",
      "transaction-referral-v2-equal-route-merchants", JSON.stringify(attribution), "route-v2-positive",
    );
    db.query(
      "INSERT INTO budget_surplus_entries_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "v2-routed-tree-surplus", "v2-routed-allocation", "referral", 50, "EGP",
      "no_referral_attribution", "v2-routed-tree-surplus-key",
    );
    db.query(
      "UPDATE commission_referral_settlements_v2 SET status='committed',committed_at=datetime('now') WHERE id=?",
    ).run("v2-routed-settlement");

    expect(db.query("SELECT status FROM commission_referral_settlements_v2 WHERE id=?").get("v2-routed-settlement"))
      .toEqual({ status: "committed" });
    expect(db.query("SELECT beneficiary_merchant_id,amount_minor,source_route_id FROM transaction_referral_rewards_v2 ORDER BY beneficiary_merchant_id")
      .all()).toEqual([
        { beneficiary_merchant_id: "fee-route-merchant", amount_minor: 25, source_route_id: "route-v2-positive" },
        { beneficiary_merchant_id: "fee-route-merchant-2", amount_minor: 25, source_route_id: "route-v2-first" },
      ]);
    expect(db.query("SELECT SUM(amount_minor) AS total FROM transaction_referral_rewards_v2 WHERE allocation_id='v2-routed-allocation'")
      .get()).toEqual({ total: 50 });
  } finally {
    db.close();
  }
});


test("v2 referral settlement rolls back earlier destinations when a later destination insert fails", () => {
  const db = makeDb();
  try {
    seedActors(db);
    insertFeeEvent(db, "v2-settlement-late-failure-order");
    db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-late-failure-allocation", "fee-event-v2-settlement-late-failure-order",
      "v2-settlement-late-failure-order", "v2-settlement-late-failure-allocation-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-fulfillment-gate-late-failure", "v2-settlement-late-failure-order",
      "legacy-gate:late-failure-order", "EGP", 10_000, 100, 50, 40, 10, 20, 20,
      "commission-split-v2-50-20-20-10", "pending",
    );
    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) VALUES (?,?,?,?,?,?)",
    ).run(
      "v2-settlement-late-failure-edge", "fee-seller", "fee-customer", "SWFEESELLER",
      "verified", "verified ancestry for rollback test",
    );
    db.query(
      "INSERT INTO commission_reserves_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run(
      "v2-settlement-late-failure-reserve", "v2-settlement-late-failure-allocation",
      "referral", 100, "EGP", "held_for_review",
    );
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("v2-settlement-late-failure-order");

    db.exec(`
      CREATE TRIGGER fail_late_referral_destination
      BEFORE INSERT ON budget_surplus_entries_v2
      BEGIN SELECT RAISE(ABORT, 'injected late destination failure'); END;
    `);

    const failedAttempt = db.transaction(() => {
      db.query(
        "INSERT INTO commission_referral_settlements_v2 (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)",
      ).run(
        "v2-settlement-late-failure", "v2-settlement-late-failure-allocation",
        "v2-settlement-late-failure-order", "v2-settlement-late-failure-reserve",
        "v2-settlement-late-failure-key", "EGP",
        '{"registration":["fee-seller"],"transaction":[]}',
      );
      const insertReclass = db.query(
        "INSERT INTO commission_reserve_reclassifications_v2 (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
      );
      insertReclass.run(
        "v2-settlement-late-failure-tree-reclass", "v2-settlement-late-failure",
        "v2-settlement-late-failure-allocation", "v2-settlement-late-failure-reserve",
        "referral_tree", "referral_tree_reward", "v2-settlement-late-failure-tree-reward",
        50, "EGP", "v2-settlement-late-failure-tree-reclass-key",
      );
      insertReclass.run(
        "v2-settlement-late-failure-surplus-reclass", "v2-settlement-late-failure",
        "v2-settlement-late-failure-allocation", "v2-settlement-late-failure-reserve",
        "transaction_referral", "budget_surplus", "v2-settlement-late-failure-surplus",
        50, "EGP", "v2-settlement-late-failure-surplus-reclass-key",
      );
      db.query(
        "INSERT INTO referral_tree_rewards_v2 (id,allocation_id,order_id,beneficiary_user_id,child_user_id,source_edge_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "v2-settlement-late-failure-tree-reward", "v2-settlement-late-failure-allocation",
        "v2-settlement-late-failure-order", "fee-seller", "fee-customer",
        "v2-settlement-late-failure-edge", 0, 50, "EGP",
        "referral-tree-v2-parent-half-child", "edge:v2-settlement-late-failure-edge",
        "verified ancestry evidence",
      );
      // The injected failure occurs after the first destination has been inserted.
      db.query(
        "INSERT INTO budget_surplus_entries_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
      ).run(
        "v2-settlement-late-failure-surplus", "v2-settlement-late-failure-allocation",
        "referral", 50, "EGP", "no_transaction_referral_attribution",
        "v2-settlement-late-failure-surplus-key",
      );
      db.query(
        "UPDATE commission_referral_settlements_v2 SET status='committed',committed_at=datetime('now') WHERE id=?",
      ).run("v2-settlement-late-failure");
    });

    expect(() => failedAttempt()).toThrow(/injected late destination failure/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements_v2 WHERE id='v2-settlement-late-failure'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications_v2 WHERE settlement_id='v2-settlement-late-failure'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards_v2 WHERE id='v2-settlement-late-failure-tree-reward'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries_v2 WHERE id='v2-settlement-late-failure-surplus'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances_v2 WHERE reserve_id=?")
      .get("v2-settlement-late-failure-reserve"))
      .toEqual({ gross_minor: 100, consumed_minor: 0, pending_minor: 0 });
  } finally {
    db.close();
  }
});


test("v2 referral settlement rolls back all ledger writes when a destination is missing", () => {
  const db = makeDb();
  try {
    seedActors(db);
    insertFeeEvent(db, "v2-settlement-rollback-order");
    db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "v2-settlement-rollback-allocation", "fee-event-v2-settlement-rollback-order",
      "v2-settlement-rollback-order", "v2-settlement-rollback-allocation-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-fulfillment-gate-rollback", "v2-settlement-rollback-order", "legacy-gate:rollback-order",
      "EGP", 10_000, 100, 50, 40, 10, 20, 20,
      "commission-split-v2-50-20-20-10", "pending",
    );
    db.query(
      "INSERT INTO commission_reserves_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run(
      "v2-settlement-rollback-reserve", "v2-settlement-rollback-allocation",
      "referral", 100, "EGP", "held_for_review",
    );
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("v2-settlement-rollback-order");

    const failedAttempt = db.transaction(() => {
      db.query(
        "INSERT INTO commission_referral_settlements_v2 (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot) VALUES (?,?,?,?,?,?,?)",
      ).run(
        "v2-settlement-rollback", "v2-settlement-rollback-allocation", "v2-settlement-rollback-order",
        "v2-settlement-rollback-reserve", "v2-settlement-rollback-key", "EGP", "incomplete destinations",
      );
      const insertReclass = db.query(
        "INSERT INTO commission_reserve_reclassifications_v2 (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
      );
      insertReclass.run(
        "v2-settlement-rollback-tree", "v2-settlement-rollback", "v2-settlement-rollback-allocation",
        "v2-settlement-rollback-reserve", "referral_tree", "budget_surplus", "missing-referral-surplus",
        50, "EGP", "v2-settlement-rollback-tree-key",
      );
      insertReclass.run(
        "v2-settlement-rollback-transaction", "v2-settlement-rollback", "v2-settlement-rollback-allocation",
        "v2-settlement-rollback-reserve", "transaction_referral", "budget_surplus", "missing-referral-surplus",
        50, "EGP", "v2-settlement-rollback-transaction-key",
      );
      db.query(
        "UPDATE commission_referral_settlements_v2 SET status='committed',committed_at=datetime('now') WHERE id=?",
      ).run("v2-settlement-rollback");
    });
    expect(() => failedAttempt()).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_settlements_v2 WHERE id='v2-settlement-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications_v2 WHERE settlement_id='v2-settlement-rollback'").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances_v2 WHERE reserve_id=?")
      .get("v2-settlement-rollback-reserve")).toEqual({ gross_minor: 100, consumed_minor: 0, pending_minor: 0 });
  } finally {
    db.close();
  }
});


test("party-fee foundation installs versioned immutable quote and v2 ledger schema", () => {
  const db = makeDb();
  try {
    const tables = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_schema WHERE type='table'",
    ).all().map((row) => row.name);
    expect(tables).toContain("commission_party_fee_events");
    expect(tables).toContain("commission_allocations_v2");
    const guards = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_schema WHERE type='trigger'",
    ).all().map((row) => row.name);
    expect(guards).toContain("trg_association_reward_tahawy_v2_source_immutable");
    expect(guards).toContain("trg_transaction_referral_rewards_v2_requires_fulfilled_route");
    expect(guards).toContain("trg_commission_referral_settlements_v2_net_reserve_zero");
    expect(db.query("SELECT name FROM sqlite_schema WHERE type='view' AND name='commission_referral_reserve_balances_v2'").get())
      .toEqual({ name: "commission_referral_reserve_balances_v2" });

    const orderColumns = db.query<{ name: string }, []>("PRAGMA table_info(orders)").all().map((row) => row.name);
    for (const column of [
      "commission_policy_version",
      "commission_transaction_type",
      "buyer_fee_quote_minor",
      "seller_fee_quote_minor",
      "total_commission_quote_minor",
      "buyer_payable_total_quote_minor",
    ]) expect(orderColumns).toContain(column);
  } finally {
    db.close();
  }
});

test("standard party-fee quote and event persist exact 1.25% per party", () => {
  const db = makeDb();
  try {
    seedActors(db);
    const quote = insertFeeEvent(db, "standard-fee-order");
    expect(quote).toEqual({ gross: 10_000, totalFee: 250, buyerFee: 125, sellerFee: 125 });
    expect(db.query(
      "SELECT total_commission_minor,buyer_fee_minor,seller_fee_minor,status FROM commission_party_fee_events WHERE order_id=?",
    ).get("standard-fee-order")).toEqual({
      total_commission_minor: 250,
      buyer_fee_minor: 125,
      seller_fee_minor: 125,
      status: "held",
    });
  } finally {
    db.close();
  }
});

test("auction event snapshots 10% total and does not permit standard internal allocation", () => {
  const db = makeDb();
  try {
    seedActors(db);
    const quote = insertFeeEvent(db, "auction-fee-order", "auction");
    expect(quote).toEqual({ gross: 10_000, totalFee: 1_000, buyerFee: 500, sellerFee: 500 });
    expect(() => db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "auction-allocation", "fee-event-auction-fee-order", "auction-fee-order", "auction-allocation-key",
      10_000, 1_000, 500, 200, 200, 400, 100,
      "50000000000", "20000000000", "20000000000", "10000000000",
      "EGP", "commission-split-v2-50-20-20-10",
    )).toThrow(/matching held standard party fee event/);
  } finally {
    db.close();
  }
});

test("standard v2 allocation enforces exact 50/20/20/10 conservation", () => {
  const db = makeDb();
  try {
    seedActors(db);
    insertFeeEvent(db, "v2-allocation-order");
    const insert = db.query(
      "INSERT INTO commission_allocations_v2 (id,fee_event_id,order_id,idempotency_key,gross_minor,commission_minor,project_share_minor,referral_tree_share_minor,transaction_referral_share_minor,referral_share_minor,association_pool_minor,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,currency,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    );
    insert.run(
      "v2-allocation", "fee-event-v2-allocation-order", "v2-allocation-order", "v2-allocation-key",
      10_000, 250, 125, 50, 50, 100, 25,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    );
    expect(() => insert.run(
      "v2-allocation-invalid", "fee-event-v2-allocation-order", "v2-allocation-order", "v2-allocation-invalid-key",
      10_000, 250, 124, 50, 50, 100, 26,
      "12500000000", "5000000000", "5000000000", "2500000000",
      "EGP", "commission-split-v2-50-20-20-10",
    )).toThrow(/fixed 50\/20\/20\/10 split/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations_v2").get()).toEqual({ count: 1 });
    const insertAccrual = db.query(
      "INSERT INTO commission_component_accruals_v2 (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,idempotency_key) VALUES (?,?,?,?,?,?,?,?)",
    );
    for (const [component, amount] of [
      ["project", "12500000000"],
      ["referral_tree", "5000000000"],
      ["transaction_referral", "5000000000"],
      ["association", "2500000000"],
    ]) {
      insertAccrual.run(
        "accrual-" + component, "v2-allocation", "v2-allocation-order",
        component, amount, "EGP", "commission-split-v2-50-20-20-10", "accrual:" + component,
      );
    }
    expect(() => insertAccrual.run(
      "accrual-project-invalid", "v2-allocation", "v2-allocation-order",
      "project", "12500000001", "EGP", "commission-split-v2-50-20-20-10", "accrual:project-invalid",
    )).toThrow(/must match its immutable allocation snapshot/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_component_accruals_v2").get()).toEqual({ count: 4 });
    db.query(
      "INSERT INTO commission_reserves_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run("referral-reserve-v2", "v2-allocation", "referral", 100, "EGP", "held_for_review");
    expect(() => db.query(
      "INSERT INTO budget_surplus_entries_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "referral-surplus-over-cap", "v2-allocation", "referral", 1, "EGP",
      "no_referral_attribution", "surplus:referral-over-cap",
     )).toThrow();

    expect(() => db.query(
      "INSERT INTO association_pool_rewards_v2 (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-ineligible", "v2-allocation", "v2-allocation-order",
      "fee-seller", "fee-product", 1, "EGP", "unverified-fixture",
    )).toThrow(/three fulfilled sales of the exact verified product identity/);

    expect(() => db.query(
      "INSERT INTO budget_surplus_entries_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "association-wrong-reason", "v2-allocation", "association", 1, "EGP",
      "no_referral_attribution", "surplus:association-wrong-reason",
    )).toThrow(/reason does not match its source bucket/);

    db.query(
      "INSERT INTO budget_surplus_entries_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "association-surplus-v2", "v2-allocation", "association", 25, "EGP",
      "no_eligible_merchants", "surplus:association",
    );
    expect(() => db.query(
      "INSERT INTO commission_reserves_v2 (id,allocation_id,bucket_key,amount_minor,currency,reason) VALUES (?,?,?,?,?,?)",
    ).run(
      "association-reserve-over-cap", "v2-allocation", "association", 1, "EGP", "held_for_review",
    )).toThrow();
    expect(() => db.query(
      "UPDATE commission_reserves_v2 SET amount_minor=99 WHERE id='referral-reserve-v2'",
    ).run()).toThrow(/reserves are immutable/);
    expect(() => db.query(
      "DELETE FROM budget_surplus_entries_v2 WHERE id='association-surplus-v2'",
    ).run()).toThrow(/append-only/);

    expect(() => db.query(
      "UPDATE commission_component_accruals_v2 SET status='paid' WHERE id='accrual-project'",
    ).run()).toThrow();

    expect(() => db.query(
      "INSERT INTO association_reward_tahawy_v2 (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "association-reward-ineligible", "v2-allocation", "v2-allocation-order",
      "fee-seller", "fee-product", "2500000000", "EGP",
      "commission-split-v2-50-20-20-10", "unverified-fixture",
    )).toThrow(/exactly mirror its minor-unit reward/);

    const insertSurplus = db.query(
      "INSERT INTO budget_surplus_tahawy_entries_v2 (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key,source_surplus_id) VALUES (?,?,?,?,?,?,?,?)",
    );
    expect(() => insertSurplus.run(
      "surplus-wrong-currency", "v2-allocation", "association", "1", "USD",
      "confirmed_unearned", "surplus:wrong-currency", "association-surplus-v2",
    )).toThrow();
    insertSurplus.run(
      "surplus-valid", "v2-allocation", "association", "2500000000", "EGP",
      "confirmed_unearned", "surplus:valid", "association-surplus-v2",
    );
    expect(() => insertSurplus.run(
      "surplus-duplicate-mirror", "v2-allocation", "association", "2500000000", "EGP",
      "confirmed_unearned", "surplus:duplicate-mirror", "association-surplus-v2",
    )).toThrow();
    expect(() => db.query(
      "UPDATE budget_surplus_tahawy_entries_v2 SET amount_tahawy='2' WHERE id='surplus-valid'",
    ).run()).toThrow(/entries are immutable/);


  } finally {
    db.close();
  }
});

test("party-fee quote snapshots reject wrong arithmetic, partial quotes, and later mutation", () => {
  const db = makeDb();
  try {
    seedActors(db);
    expect(() => db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_policy_version,commission_transaction_type,buyer_fee_quote_minor,seller_fee_quote_minor,total_commission_quote_minor,buyer_payable_total_quote_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted',?,?,?,?,?,?)",
    ).run(
      "bad-quote", "fee-product", "fee-seller", "Buyer", "01000000000", "Address", 1,
      10_000, 10_000, 10_000, "EGP", POLICY, "standard", 124, 126, 250, 10_124,
    )).toThrow(/party fee order quote/);

    insertQuotedOrder(db, "immutable-quote-order");
    expect(() => db.query(
      "UPDATE orders SET buyer_fee_quote_minor=126 WHERE id=?",
    ).run("immutable-quote-order")).toThrow(/quote snapshots are immutable/);
  } finally {
    db.close();
  }
});

test("legacy commission allocations and dependent reserve rows survive the forward migration unchanged", () => {
  const db = makeDb(false);
  try {
    seedActors(db);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')",
    ).run("legacy-v1-order", "fee-product", "fee-seller", "Buyer", "01000000000", "Address", 1, 10_000, 10_000, 10_000, "EGP");
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-allocation", "legacy-v1-order", "legacy-commission:legacy-v1-order", "EGP",
      10_000, 100, 50, 40, 10, 20, 20,
      "10000000000", "5000000000", "2000000000", "2000000000", "1000000000",
      "tahawy-100000000-per-minor-unit-v1", "commission-split-v2-50-20-20-10", "pending",
    );
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run("legacy-v1-reserve", "legacy-v1-allocation", "referral", 40, "held_for_review");
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("legacy-v1-order");
    db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status) VALUES (?,?,?,?,?,?,?,'preparing')",
    ).run(
      "legacy-v1-settlement", "legacy-v1-allocation", "legacy-v1-order", "legacy-v1-reserve",
      "legacy-v1-settlement-key", "EGP", "legacy verified referral attribution snapshot",
    );
    db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-tree-reclassification", "legacy-v1-settlement", "legacy-v1-allocation", "legacy-v1-reserve",
      "referral_tree", "referral_tree_reward", "legacy-v1-tree-reward", 20, "EGP", "legacy-v1-tree-reclassification-key",
    );
    db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-transaction-reclassification", "legacy-v1-settlement", "legacy-v1-allocation", "legacy-v1-reserve",
      "transaction_referral", "transaction_referral_reward", "legacy-v1-transaction-reward", 20, "EGP", "legacy-v1-transaction-reclassification-key",
    );
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("legacy-referrer", "Legacy Referrer", "legacy-referrer@example.invalid", "hash", "salt", "merchant");

    // Preserve a second, fully committed historical settlement as well as the
    // preparing fixture above. This exercises the v1 commit guards before v2 migrations.
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')",
    ).run("legacy-v1-committed-order", "fee-product", "fee-seller", "Committed Buyer", "01000000001", "Committed Address", 1, 10_000, 10_000, 10_000, "EGP");
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,rule_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-committed-allocation", "legacy-v1-committed-order", "legacy-commission:committed-order", "EGP",
      10_000, 100, 50, 40, 10, 20, 20,
      "10000000000", "5000000000", "2000000000", "2000000000", "1000000000",
      "tahawy-100000000-per-minor-unit-v1", "commission-split-v2-50-20-20-10", "pending",
    );
    db.query(
      "INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)",
    ).run("legacy-v1-committed-reserve", "legacy-v1-committed-allocation", "referral", 40, "held_for_review");
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run("legacy-v1-committed-order");
    db.query(
      "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status) VALUES (?,?,?,?,?,?,?,'preparing')",
    ).run(
      "legacy-v1-committed-settlement", "legacy-v1-committed-allocation", "legacy-v1-committed-order",
      "legacy-v1-committed-reserve", "legacy-v1-committed-settlement-key", "EGP",
      "legacy committed referral attribution snapshot",
    );
    db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-committed-tree-reclass", "legacy-v1-committed-settlement", "legacy-v1-committed-allocation",
      "legacy-v1-committed-reserve", "referral_tree", "referral_tree_reward",
      "legacy-v1-committed-tree-reward", 20, "EGP", "legacy-v1-committed-tree-reclass-key",
    );
    db.query(
      "INSERT INTO commission_reserve_reclassifications (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-committed-transaction-reclass", "legacy-v1-committed-settlement", "legacy-v1-committed-allocation",
      "legacy-v1-committed-reserve", "transaction_referral", "transaction_referral_reward",
      "legacy-v1-committed-transaction-reward", 20, "EGP", "legacy-v1-committed-transaction-reclass-key",
    );
    db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,amount_tahawy,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-committed-tree-reward", "legacy-v1-committed-allocation", "legacy-v1-committed-order",
      "fee-seller", "fee-customer", 0, 20, "2000000000", "EGP",
      "referral-tree-v1-parent-half-child", "legacy committed ancestry snapshot", "legacy committed verified evidence",
    );
    db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-committed-transaction-reward", "legacy-v1-committed-allocation", "legacy-v1-committed-order",
      "legacy-referrer", "fee-seller", 20, "EGP", "transaction-referral-v1",
      "legacy committed route eligibility snapshot",
    );
    db.query(
      "UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id=?",
    ).run("legacy-v1-committed-settlement");

    const legacyReferralCode = db.query<{ referral_code: string }, [string]>(
      "SELECT referral_code FROM user_referral_codes WHERE user_id=?",
    ).get("legacy-referrer")!.referral_code;
    db.query(
      "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,rule_version,verified_at) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-referral-edge", "legacy-referrer", "fee-customer", legacyReferralCode,
      "verified", "legacy verified registration evidence", "referral-tree-v1-parent-half-child", "2026-10-01T00:00:00Z",
    );
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("legacy-association-merchant", "Legacy Association Merchant", "legacy-association@example.invalid", "hash", "salt", "merchant");
    db.query(
      "INSERT INTO canonical_product_identities (id,brand,model,variant,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,?,?,?,?,?)",
    ).run("legacy-canonical-product", "Legacy Brand", "Legacy Model", "Standard", "new", "legacy-brand-model-standard-new", "verified", "2026-10-01T00:00:00Z");
    db.query("UPDATE products SET canonical_product_id=? WHERE id=?")
      .run("legacy-canonical-product", "fee-product");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,canonical_product_id) VALUES (?,?,?,?,?,?)")
      .run("legacy-association-product", "legacy-association-merchant", "Legacy Matching Product", 10_000, 5, "legacy-canonical-product");
    db.query("UPDATE orders SET canonical_product_id=? WHERE id=?")
      .run("legacy-canonical-product", "legacy-v1-order");
    db.query(
      "INSERT INTO referral_tree_rewards (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,amount_tahawy,currency,rule_version,ancestry_snapshot,attribution_evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-tree-reward", "legacy-v1-allocation", "legacy-v1-order", "fee-seller", "fee-customer",
      0, 20, "2000000000", "EGP", "referral-tree-v1-parent-half-child", "legacy ancestry snapshot", "legacy verified evidence",
    );
    db.query(
      "INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-association-reward", "legacy-v1-allocation", "legacy-v1-order",
      "legacy-association-merchant", "legacy-association-product", 10, "EGP", "held",
      "verified exact canonical product association fixture",
    );
    db.query(
      "INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot,status) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-association-tahawy", "legacy-v1-allocation", "legacy-v1-order",
      "legacy-association-merchant", "legacy-association-product", "1000000000", "EGP",
      "commission-split-v2-50-20-20-10", "verified exact canonical product association fixture", "held",
    );
    db.query(
      "INSERT INTO transaction_referral_rewards (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-transaction-reward", "legacy-v1-allocation", "legacy-v1-order", "legacy-referrer", "fee-seller",
      20, "EGP", "transaction-referral-v1", "legacy route eligibility snapshot",
    );
    db.query(
      "INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)",
    ).run(
      "legacy-v1-surplus", "legacy-v1-allocation", "association", 10, "EGP", "no_eligible_merchants",
      "legacy-v1-surplus-key",
    );

    const referralCodeBefore = db.query("SELECT * FROM user_referral_codes WHERE user_id=?").get("legacy-referrer");
    const referralEdgeBefore = db.query("SELECT * FROM referral_tree_edges WHERE id=?").get("legacy-v1-referral-edge");
    const allocationBefore = db.query("SELECT * FROM commission_allocations WHERE id=?").get("legacy-v1-allocation");
    const reserveBefore = db.query("SELECT * FROM commission_reserves WHERE id=?").get("legacy-v1-reserve");
    const settlementBefore = db.query("SELECT * FROM commission_referral_settlements WHERE id=?").get("legacy-v1-settlement");
    const treeReclassificationBefore = db.query("SELECT * FROM commission_reserve_reclassifications WHERE id=?").get("legacy-v1-tree-reclassification");
    const transactionReclassificationBefore = db.query("SELECT * FROM commission_reserve_reclassifications WHERE id=?").get("legacy-v1-transaction-reclassification");
    const treeRewardBefore = db.query("SELECT * FROM referral_tree_rewards WHERE id=?").get("legacy-v1-tree-reward");
    const associationRewardBefore = db.query("SELECT * FROM association_pool_rewards WHERE id=?").get("legacy-v1-association-reward");
    const associationTahawyBefore = db.query("SELECT * FROM association_reward_tahawy WHERE id=?").get("legacy-v1-association-tahawy");
    const transactionRewardBefore = db.query("SELECT * FROM transaction_referral_rewards WHERE id=?").get("legacy-v1-transaction-reward");
    const surplusBefore = db.query("SELECT * FROM budget_surplus_entries WHERE id=?").get("legacy-v1-surplus");
    for (const file of migrationFiles) {
      if (file >= "0136_party_fee_v2_foundation.sql") {
        db.exec(readFileSync(join(migrationDir, file), "utf8"));
      }
    }

    expect(db.query("SELECT * FROM user_referral_codes WHERE user_id=?").get("legacy-referrer")).toEqual(referralCodeBefore);
    expect(db.query("SELECT * FROM referral_tree_edges WHERE id=?").get("legacy-v1-referral-edge")).toEqual(referralEdgeBefore);
    expect(db.query("SELECT * FROM commission_allocations WHERE id=?").get("legacy-v1-allocation")).toEqual(allocationBefore);
    expect(db.query("SELECT * FROM commission_reserves WHERE id=?").get("legacy-v1-reserve")).toEqual(reserveBefore);
    expect(db.query("SELECT * FROM commission_referral_settlements WHERE id=?").get("legacy-v1-settlement")).toEqual(settlementBefore);
    expect(db.query("SELECT * FROM commission_reserve_reclassifications WHERE id=?").get("legacy-v1-tree-reclassification")).toEqual(treeReclassificationBefore);
    expect(db.query("SELECT * FROM commission_reserve_reclassifications WHERE id=?").get("legacy-v1-transaction-reclassification")).toEqual(transactionReclassificationBefore);
    expect(db.query("SELECT status,committed_at FROM commission_referral_settlements WHERE id=?").get("legacy-v1-committed-settlement")).toMatchObject({ status: "committed" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id=?").get("legacy-v1-committed-settlement")).toEqual({ count: 2 });
    expect(db.query("SELECT COUNT(*) AS count FROM referral_tree_rewards WHERE id=?").get("legacy-v1-committed-tree-reward")).toMatchObject({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM transaction_referral_rewards WHERE id=?").get("legacy-v1-committed-transaction-reward")).toMatchObject({ count: 1 });
    expect(db.query("SELECT * FROM referral_tree_rewards WHERE id=?").get("legacy-v1-tree-reward")).toEqual(treeRewardBefore);
    expect(db.query("SELECT * FROM association_pool_rewards WHERE id=?").get("legacy-v1-association-reward")).toEqual(associationRewardBefore);
    expect(db.query("SELECT * FROM association_reward_tahawy WHERE id=?").get("legacy-v1-association-tahawy")).toEqual(associationTahawyBefore);
    expect(db.query("SELECT * FROM transaction_referral_rewards WHERE id=?").get("legacy-v1-transaction-reward")).toEqual(transactionRewardBefore);
    expect(db.query("SELECT * FROM budget_surplus_entries WHERE id=?").get("legacy-v1-surplus")).toEqual(surplusBefore);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_party_fee_events").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

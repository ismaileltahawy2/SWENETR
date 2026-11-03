import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";
import { calculateCommissionAllocation, calculateCurrentCommissionFee, calculateFixedCommissionComponents } from "../src/lib/commerce/commission-allocation";

function makeDb() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const dir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(dir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const migration = readFileSync(join(dir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) db.exec(migration);
  }
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("seller-a", "Seller A", "seller-a@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-a", "Customer A", "customer-a@example.invalid", "hash", "salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("product-a", "seller-a", "Product A", 50_000, 3);
  return db;
}

function makeDbBeforeIncludedPriceMigration() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const dir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(dir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && name.localeCompare("0028_included_price_commission_basis.sql") < 0)
    .sort()) {
    const migration = readFileSync(join(dir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) db.exec(migration);
  }
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("seller-old", "Seller Old", "seller-old@example.invalid", "hash", "salt", "merchant");
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("customer-old", "Customer Old", "customer-old@example.invalid", "hash", "salt", "customer");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)")
    .run("product-old", "seller-old", "Old Product", 50_000, 2);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("historical-order", "product-old", "seller-old", "Customer Old", "0000000000", "Historical address", 1, 50_500, 50_500, "accepted");
  db.exec(readFileSync(join(dir, "0028_included_price_commission_basis.sql"), "utf8"));
  return db;
}

function insertAcceptedOrder(db: Database, id: string, explicitBasis?: number, quantity = 1) {
  const payableTotal = 50_500 * quantity;
  if (explicitBasis === undefined) {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run(id, "product-a", "seller-a", "Customer A", "0000000000", "Test address", quantity, 50_500, payableTotal, "accepted");
  } else {
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(id, "product-a", "seller-a", "Customer A", "0000000000", "Test address", quantity, 50_500, payableTotal, explicitBasis, "accepted");
  }
}

function insertAllocation(db: Database, orderId: string, grossMinor: number) {
  const fee = calculateCurrentCommissionFee(grossMinor);
  const split = calculateFixedCommissionComponents(fee.commissionMinor);
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "allocation-" + orderId,
      orderId,
      "key-" + orderId,
      "EGP",
      grossMinor,
      fee.commissionMinor,
      split.projectShareMinor,
      split.referralTreeShareMinor + split.transactionReferralShareMinor,
      split.associationPoolMinor,
      split.referralTreeShareMinor,
      split.transactionReferralShareMinor,
      split.ruleVersion,
      fee.rateBasisPoints,
      fee.rateVersion,
      "pending",
    );
}

function insertLegacyAllocation(db: Database, orderId: string, grossMinor: number) {
  const allocation = calculateCommissionAllocation(grossMinor);
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(
      "allocation-" + orderId,
      orderId,
      "key-" + orderId,
      "EGP",
      grossMinor,
      allocation.commissionMinor,
      allocation.projectShareMinor,
      allocation.referralShareMinor,
      allocation.associationPoolMinor,
      "pending",
    );
}

test("legacy order inserts preserve their previous payable-total commission basis", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "legacy-order");
    expect(db.query("SELECT total_minor,commission_basis_minor FROM orders WHERE id=?").get("legacy-order"))
      .toEqual({ total_minor: 50_500, commission_basis_minor: 50_500 });
  } finally {
    db.close();
  }
});

test("merchant-listed order accepts commission only on the exact listed sale total", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "listed-order", 50_500);
    expect(() => insertAllocation(db, "listed-order", 50_000)).toThrow();
    insertAllocation(db, "listed-order", 50_500);
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id=?").get("listed-order"))
      .toEqual({ gross_minor: 50_500, commission_minor: 1263, project_share_minor: 631, referral_share_minor: 506, association_pool_minor: 126 });
  } finally {
    db.close();
  }
});

test("allocated order's commission basis cannot be rewritten", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "immutable-order", 50_500);
    insertAllocation(db, "immutable-order", 50_500);
    expect(() => db.query("UPDATE orders SET commission_basis_minor=50500 WHERE id='immutable-order'").run()).not.toThrow();
    expect(() => db.query("UPDATE orders SET commission_basis_minor=50499 WHERE id='immutable-order'").run()).toThrow();
  } finally {
    db.close();
  }
});


test("migration backfills a populated pre-migration database without changing historical order totals", () => {
  const db = makeDbBeforeIncludedPriceMigration();
  try {
    expect(db.query("SELECT total_minor,unit_price_minor,commission_basis_minor FROM orders WHERE id=?").get("historical-order"))
      .toEqual({ total_minor: 50_500, unit_price_minor: 50_500, commission_basis_minor: 50_500 });
    insertLegacyAllocation(db, "historical-order", 50_500);
    expect(db.query("SELECT gross_minor FROM commission_allocations WHERE order_id=?").get("historical-order"))
      .toEqual({ gross_minor: 50_500 });
  } finally {
    db.close();
  }
});


test("merchant-listed quantity-three order preserves listed total as commission basis", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "listed-order-qty-three", 151_500, 3);
    expect(db.query("SELECT quantity,unit_price_minor,total_minor,commission_basis_minor FROM orders WHERE id=?").get("listed-order-qty-three"))
      .toEqual({ quantity: 3, unit_price_minor: 50_500, total_minor: 151_500, commission_basis_minor: 151_500 });

    insertAllocation(db, "listed-order-qty-three", 151_500);
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id=?").get("listed-order-qty-three"))
      .toEqual({ gross_minor: 151_500, commission_minor: 3_788, project_share_minor: 1_894, referral_share_minor: 1_515, association_pool_minor: 379 });
  } finally {
    db.close();
  }
});


test("current merchant-listed order SQL records the listed total and allocates commission separately and atomically", () => {
  const db = makeDb();
  try {
    const orderId = "worker-contract-order";
    const orderPrice = calculateMerchantListedOrderPrice(50_000, 3);
    const fee = calculateCurrentCommissionFee(orderPrice.commissionBasisMinor);
    const split = calculateFixedCommissionComponents(fee.commissionMinor);
    const allocation = {
      grossMinor: orderPrice.commissionBasisMinor,
      commissionMinor: fee.commissionMinor,
      projectShareMinor: split.projectShareMinor,
      referralTreeShareMinor: split.referralTreeShareMinor,
      transactionReferralShareMinor: split.transactionReferralShareMinor,
      referralShareMinor: split.referralTreeShareMinor + split.transactionReferralShareMinor,
      associationPoolMinor: split.associationPoolMinor,
      ruleVersion: split.ruleVersion,
      rateBasisPoints: fee.rateBasisPoints,
      rateVersion: fee.rateVersion,
    };

    const completeSale = db.transaction(() => {
      db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
        .run(orderId, "product-a", "seller-a", "Customer A", "0000000000", "Test address", 3, orderPrice.payableUnitMinor, orderPrice.payableTotalMinor, orderPrice.commissionBasisMinor, "EGP");

      const inserted = db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version,referral_user_id,status) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'pending' WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted' AND commission_basis_minor=?) AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")
        .run("worker-contract-allocation", orderId, "commission:" + orderId, "EGP", orderPrice.commissionBasisMinor, allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor, allocation.referralTreeShareMinor, allocation.transactionReferralShareMinor, allocation.ruleVersion, allocation.rateBasisPoints, allocation.rateVersion, orderId, "seller-a", orderPrice.commissionBasisMinor, orderId);
      expect(inserted.changes).toBe(1);

      const fulfilled = db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")
        .run(orderId, "seller-a", "worker-contract-allocation");
      expect(fulfilled.changes).toBe(1);

      return { orderPrice, allocation };
    });

    const result = completeSale();
    expect(result.orderPrice).toEqual({
      baseUnitMinor: 50_000,
      payableUnitMinor: 50_000,
      quantity: 3,
      commissionBasisMinor: 150_000,
      payableTotalMinor: 150_000,
    });
    expect(result.allocation).toMatchObject({
      grossMinor: 150_000,
      commissionMinor: 3_750,
      projectShareMinor: 1_875,
      referralShareMinor: 1_500,
      associationPoolMinor: 375,
    });
    expect(db.query("SELECT status,unit_price_minor,total_minor,commission_basis_minor FROM orders WHERE id=?").get(orderId))
      .toEqual({ status: "fulfilled", unit_price_minor: 50_000, total_minor: 150_000, commission_basis_minor: 150_000 });
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id=?").get(orderId))
      .toEqual({ gross_minor: 150_000, commission_minor: 3_750, project_share_minor: 1_875, referral_share_minor: 1_500, association_pool_minor: 375 });
  } finally {
    db.close();
  }
});



test("current merchant-listed order SQL preserves the listed total and allocates commission separately", () => {
  const db = makeDb();
  try {
    const orderId = "merchant-listed-order";
    const orderPrice = calculateMerchantListedOrderPrice(50_000, 3);
    const fee = calculateCurrentCommissionFee(orderPrice.commissionBasisMinor);
    const split = calculateFixedCommissionComponents(fee.commissionMinor);
    const allocation = {
      grossMinor: orderPrice.commissionBasisMinor,
      commissionMinor: fee.commissionMinor,
      projectShareMinor: split.projectShareMinor,
      referralTreeShareMinor: split.referralTreeShareMinor,
      transactionReferralShareMinor: split.transactionReferralShareMinor,
      referralShareMinor: split.referralTreeShareMinor + split.transactionReferralShareMinor,
      associationPoolMinor: split.associationPoolMinor,
      ruleVersion: split.ruleVersion,
      rateBasisPoints: fee.rateBasisPoints,
      rateVersion: fee.rateVersion,
    };

    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
      .run(orderId, "product-a", "seller-a", "Customer A", "0000000000", "Test address", orderPrice.quantity, orderPrice.payableUnitMinor, orderPrice.payableTotalMinor, orderPrice.commissionBasisMinor, "EGP");

    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("allocation-" + orderId, orderId, "key-" + orderId, "EGP", allocation.grossMinor, allocation.commissionMinor, allocation.projectShareMinor, allocation.referralShareMinor, allocation.associationPoolMinor, allocation.referralTreeShareMinor, allocation.transactionReferralShareMinor, allocation.ruleVersion, allocation.rateBasisPoints, allocation.rateVersion, "pending");

    expect(db.query("SELECT unit_price_minor,total_minor,commission_basis_minor FROM orders WHERE id=?").get(orderId))
      .toEqual({ unit_price_minor: 50_000, total_minor: 150_000, commission_basis_minor: 150_000 });
    expect(db.query("SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE order_id=?").get(orderId))
      .toEqual({ gross_minor: 150_000, commission_minor: 1_500, project_share_minor: 750, referral_share_minor: 600, association_pool_minor: 150 });
  } finally {
    db.close();
  }
});

test("expanded allocated-order attribution trigger replaces the legacy narrow trigger", () => {
  const db = makeDb();
  try {
    const trigger = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_allocated_order_attribution_immutable'",
    ).get() as { sql: string } | null;

    expect(trigger?.sql).toBeTruthy();
    for (const field of [
      "product_id",
      "merchant_id",
      "quantity",
      "unit_price_minor",
      "total_minor",
      "currency",
      "canonical_product_id",
      "referral_code",
    ]) {
      expect(trigger?.sql).toContain(field);
    }
  } finally {
    db.close();
  }
});

test("allocated order payable total and currency remain immutable", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "immutable-total-currency-order", 50_500);
    insertAllocation(db, "immutable-total-currency-order", 50_500);

    expect(() => db.query(
      "UPDATE orders SET total_minor=50501, commission_basis_minor=50501 WHERE id='immutable-total-currency-order'",
    ).run()).toThrow();
    expect(() => db.query(
      "UPDATE orders SET currency='USD' WHERE id='immutable-total-currency-order'",
    ).run()).toThrow();

    expect(db.query(
      "SELECT total_minor,currency,commission_basis_minor FROM orders WHERE id='immutable-total-currency-order'",
    ).get()).toEqual({
      total_minor: 50_500,
      currency: "EGP",
      commission_basis_minor: 50_500,
    });
  } finally {
    db.close();
  }
});

test("allocated order referral attribution cannot be rewritten", () => {
  const db = makeDb();
  try {
    insertAcceptedOrder(db, "immutable-referral-order", 50_500);
    insertAllocation(db, "immutable-referral-order", 50_500);

    expect(() => db.query(
      "UPDATE orders SET referral_code='replacement-referral' WHERE id='immutable-referral-order'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT referral_code FROM orders WHERE id='immutable-referral-order'",
    ).get()).toEqual({ referral_code: null });
  } finally {
    db.close();
  }
});


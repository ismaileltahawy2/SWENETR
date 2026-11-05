import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { COMMISSION_RATE_RULE_VERSION, calculateFixedCommissionComponents } from "../src/lib/commerce/commission-allocation";

function calculateLegacyCommissionAllocation(grossMinor: number) {
  const commissionMinor = Number((BigInt(grossMinor) + 50n) / 100n);
  const weights = [50n, 40n, 10n];
  const parts = weights.map((weight, order) => ({
    order,
    amount: Number((BigInt(commissionMinor) * weight) / 100n),
    remainder: (BigInt(commissionMinor) * weight) % 100n,
  }));
  let left = commissionMinor - parts.reduce((sum, part) => sum + part.amount, 0);
  const priority = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.order - b.order : a.remainder > b.remainder ? -1 : 1
  );
  for (let i = 0; left > 0; i += 1, left -= 1) priority[i].amount += 1;
  const ordered = [...parts].sort((a, b) => a.order - b.order);
  return {
    grossMinor,
    commissionMinor,
    projectShareMinor: ordered[0].amount,
    referralShareMinor: ordered[1].amount,
    associationPoolMinor: ordered[2].amount,
  };
}

function applyCommissionRateMigration(db: Database) {
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const sql = readFileSync(join(migrationDir, "0133_versioned_commission_rate_rebuild.sql"), "utf8");
  db.transaction(() => db.exec(sql))();
}

function createDatabaseWithAcceptedOrder() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && name !== "0133_versioned_commission_rate_rebuild.sql" && name !== "0134_commission_rate_restatement_preview.sql")
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.transaction(() => db.exec(sql))();
  }

  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("commission-basis-merchant", "Commission Basis Merchant", "basis-merchant@example.invalid", "hash", "salt", "merchant");
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run("commission-basis-customer", "Commission Basis Customer", "basis-customer@example.invalid", "hash", "salt", "customer");
  db.query(
    "INSERT INTO products (id,owner_id,title,price_minor,stock) VALUES (?,?,?,?,?)",
  ).run("commission-basis-product", "commission-basis-merchant", "Basis Fixture", 1000, 3);
  db.query(
    "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
  ).run("commission-basis-order", "commission-basis-product", "commission-basis-merchant", "Fixture Customer", "0000000000", "Test fixture", 1, 1000, 1000, "accepted", 1000, "EGP");

  return db;
}

function insertAllocation(
  db: Database,
  id: string,
  values: {
    grossMinor?: number;
    commissionMinor?: number;
    projectShareMinor?: number;
    referralShareMinor?: number;
    associationPoolMinor?: number;
  } = {},
) {
  db.query(
    "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run(
    id,
    "commission-basis-order",
    `commission:${id}`,
    "EGP",
    values.grossMinor ?? 1000,
    values.commissionMinor ?? 10,
    values.projectShareMinor ?? 5,
    values.referralShareMinor ?? 4,
    values.associationPoolMinor ?? 1,
  );
}

test("commission allocation database checks conserve the fee and enforce the 1% basis", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    expect(() => insertAllocation(db, "bad-split", {
      projectShareMinor: 5,
      referralShareMinor: 3,
      associationPoolMinor: 1,
    })).toThrow();

    expect(() => insertAllocation(db, "bad-fee", {
      commissionMinor: 11,
    })).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id IN ('bad-split','bad-fee')",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("an allocated order cannot change its commission basis or payable total", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    insertAllocation(db, "valid-basis-allocation");

    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor = 900 WHERE id = 'commission-basis-order'",
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE orders SET total_minor = 1100, commission_basis_minor = 1100 WHERE id = 'commission-basis-order'",
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE orders SET currency = 'USD' WHERE id = 'commission-basis-order'",
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE orders SET quantity = quantity + 1 WHERE id = 'commission-basis-order'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(() => db.query(
      "UPDATE orders SET unit_price_minor = unit_price_minor + 1 WHERE id = 'commission-basis-order'",
    ).run()).toThrow(/order commercial snapshot is immutable/);

    expect(db.query(
      "SELECT total_minor, commission_basis_minor, currency, quantity, unit_price_minor FROM orders WHERE id = 'commission-basis-order'",
    ).get()).toEqual({
      total_minor: 1000,
      commission_basis_minor: 1000,
      currency: "EGP",
      quantity: 1,
      unit_price_minor: 1000,
    });
  } finally {
    db.close();
  }
});

test("merchant-listed order allocates commission from the exact customer payable total", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    // The customer pays the merchant-listed price directly; commission uses that same sale basis.
    db.query(
      "UPDATE orders SET unit_price_minor = 1000, total_minor = 1000, commission_basis_minor = 1000 WHERE id = 'commission-basis-order'",
    ).run();

    // An allocation may not use a different gross amount, even if its fee rounds to the same minor unit.
    expect(() => insertAllocation(db, "merchant-listed-wrong-basis", {
      grossMinor: 1010,
      commissionMinor: 10,
      projectShareMinor: 5,
      referralShareMinor: 4,
      associationPoolMinor: 1,
    })).toThrow();

    insertAllocation(db, "merchant-listed-allocation", {
      grossMinor: 1000,
      commissionMinor: 10,
      projectShareMinor: 5,
      referralShareMinor: 4,
      associationPoolMinor: 1,
    });

    expect(db.query(
      "SELECT total_minor, commission_basis_minor FROM orders WHERE id = 'commission-basis-order'",
    ).get()).toEqual({ total_minor: 1000, commission_basis_minor: 1000 });
    expect(db.query(
      "SELECT gross_minor, commission_minor FROM commission_allocations WHERE id = 'merchant-listed-allocation'",
    ).get()).toEqual({ gross_minor: 1000, commission_minor: 10 });
  } finally {
    db.close();
  }
});

test("new orders cannot understate the merchant-listed sale total for commission", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor = 900 WHERE id = 'commission-basis-order'",
    ).run()).toThrow();

    expect(() => db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run("understated-basis-order", "commission-basis-product", "commission-basis-merchant", "Fixture Customer", "0000000000", "Test fixture", 1, 1000, 1000, "accepted", 900, "EGP"))
      .toThrow();

    expect(db.query("SELECT commission_basis_minor FROM orders WHERE id='commission-basis-order'").get())
      .toEqual({ commission_basis_minor: 1000 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='understated-basis-order'").get())
      .toEqual({ count: 0 });

    // Legacy inserts that omit the new field still receive the total through the existing default trigger.
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run("default-basis-order", "commission-basis-product", "commission-basis-merchant", "Fixture Customer", "0000000000", "Test fixture", 1, 1000, 1000, "accepted", "EGP");

    expect(db.query(
      "SELECT total_minor, commission_basis_minor FROM orders WHERE id = 'default-basis-order'",
    ).get()).toEqual({ total_minor: 1000, commission_basis_minor: 1000 });
  } finally {
    db.close();
  }
});

test("commission basis must remain positive and cannot exceed the customer payable total", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor = 0 WHERE id = 'commission-basis-order'",
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE orders SET commission_basis_minor = 1001 WHERE id = 'commission-basis-order'",
    ).run()).toThrow();

    expect(db.query(
      "SELECT total_minor, commission_basis_minor FROM orders WHERE id = 'commission-basis-order'",
    ).get()).toEqual({ total_minor: 1000, commission_basis_minor: 1000 });
  } finally {
    db.close();
  }
});


test("database 50/40/10 split trigger agrees with the accounting helper across every minor-unit remainder", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    for (let commissionMinor = 1; commissionMinor <= 99; commissionMinor += 1) {
      const orderId = `split-rule-order-${commissionMinor}`;
      const grossMinor = commissionMinor * 100;
      const allocation = calculateLegacyCommissionAllocation(grossMinor);

      db.query(
        "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        orderId,
        "commission-basis-product",
        "commission-basis-merchant",
        "Fixture Customer",
        "0000000000",
        "Split rule fixture",
        1,
        grossMinor,
        grossMinor,
        "accepted",
        grossMinor,
        "EGP",
      );

      expect(() => db.query(
        "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        `split-rule-allocation-${commissionMinor}`,
        orderId,
        `commission:split-rule-${commissionMinor}`,
        "EGP",
        allocation.grossMinor,
        allocation.commissionMinor,
        allocation.projectShareMinor,
        allocation.referralShareMinor,
        allocation.associationPoolMinor,
      )).not.toThrow();
    }

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id LIKE 'split-rule-allocation-%'").get())
      .toEqual({ count: 99 });
  } finally {
    db.close();
  }
});


test("database 50/40/10 split remains exact at the largest safe application gross amount", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    const grossMinor = Number.MAX_SAFE_INTEGER;
    const allocation = calculateLegacyCommissionAllocation(grossMinor);
    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "split-rule-order-max-safe",
      "commission-basis-product",
      "commission-basis-merchant",
      "Fixture Customer",
      "0000000000",
      "Maximum safe amount fixture",
      1,
      grossMinor,
      grossMinor,
      "accepted",
      grossMinor,
      "EGP",
    );

    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "split-rule-allocation-max-safe",
      "split-rule-order-max-safe",
      "commission:split-rule-max-safe",
      "EGP",
      allocation.grossMinor,
      allocation.commissionMinor,
      allocation.projectShareMinor,
      allocation.referralShareMinor,
      allocation.associationPoolMinor,
    );

    expect(db.query(
      "SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE id='split-rule-allocation-max-safe'",
    ).get()).toEqual({
      gross_minor: grossMinor,
      commission_minor: allocation.commissionMinor,
      project_share_minor: allocation.projectShareMinor,
      referral_share_minor: allocation.referralShareMinor,
      association_pool_minor: allocation.associationPoolMinor,
    });
  } finally {
    db.close();
  }
});


test("database rejects policy-invalid 50/40/10 splits even when the fee total is conserved", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    for (let commissionMinor = 1; commissionMinor <= 99; commissionMinor += 1) {
      const orderId = `invalid-split-order-${commissionMinor}`;
      const grossMinor = commissionMinor * 100;
      const allocation = calculateLegacyCommissionAllocation(grossMinor);
      db.query(
        "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        orderId,
        "commission-basis-product",
        "commission-basis-merchant",
        "Fixture Customer",
        "0000000000",
        "Invalid split fixture",
        1,
        grossMinor,
        grossMinor,
        "accepted",
        grossMinor,
        "EGP",
      );

      // Move one minor unit from the project share to the referral share.
      // The sum remains equal to the fee, but the policy allocation is wrong.
      expect(
        allocation.projectShareMinor + allocation.referralShareMinor + allocation.associationPoolMinor,
      ).toBe(allocation.commissionMinor);
      expect(() => db.query(
        "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        `invalid-split-allocation-${commissionMinor}`,
        orderId,
        `commission:invalid-split-${commissionMinor}`,
        "EGP",
        allocation.grossMinor,
        allocation.commissionMinor,
        allocation.projectShareMinor - 1,
        allocation.referralShareMinor + 1,
        allocation.associationPoolMinor,
      )).toThrow(/does not match its versioned fixed split/);
    }
    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations WHERE id LIKE 'invalid-split-allocation-%'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("commission allocation retries cannot duplicate an order or reuse an idempotency key", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    insertAllocation(db, "idempotency-first-allocation");

    // Retrying the same order with a fresh key must not create a second ledger row.
    expect(() => db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "idempotency-order-replay",
      "commission-basis-order",
      "commission:order-replay-fresh-key",
      "EGP",
      1000,
      10,
      5,
      4,
      1,
    )).toThrow();

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "commission-basis-order-second",
      "commission-basis-product",
      "commission-basis-merchant",
      "Fixture Customer",
      "0000000000",
      "Second test fixture",
      1,
      1000,
      1000,
      "accepted",
      1000,
      "EGP",
    );

    // Reusing the original idempotency key for a different order must also fail.
    expect(() => db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(
      "idempotency-key-replay",
      "commission-basis-order-second",
      "commission:idempotency-first-allocation",
      "EGP",
      1000,
      10,
      5,
      4,
      1,
    )).toThrow();

    expect(db.query("SELECT COUNT(*) AS count FROM commission_allocations").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT id,order_id,idempotency_key FROM commission_allocations").get())
      .toEqual({
        id: "idempotency-first-allocation",
        order_id: "commission-basis-order",
        idempotency_key: "commission:idempotency-first-allocation",
      });
  } finally {
    db.close();
  }
});

test("commission allocation financial facts cannot be edited or deleted", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    insertAllocation(db, "immutable-allocation-facts");

    expect(() => db.query(
      "UPDATE commission_allocations SET gross_minor=999 WHERE id='immutable-allocation-facts'",
    ).run()).toThrow(/commission allocation financial facts are immutable/);

    expect(() => db.query(
      "UPDATE commission_allocations SET created_at='2000-01-01T00:00:00.000Z' WHERE id='immutable-allocation-facts'",
    ).run()).toThrow(/commission allocation financial facts are immutable/);

    expect(() => db.query(
      "DELETE FROM commission_allocations WHERE id='immutable-allocation-facts'",
    ).run()).toThrow(/commission allocations cannot be deleted; use compensating entries/);

    expect(db.query(
      "SELECT gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor FROM commission_allocations WHERE id='immutable-allocation-facts'",
    ).get()).toEqual({
      gross_minor: 1000,
      commission_minor: 10,
      project_share_minor: 5,
      referral_share_minor: 4,
      association_pool_minor: 1,
    });
  } finally {
    db.close();
  }
});

test("commercial order snapshot cannot be rewritten before commission allocation", () => {
  const mutations = [
    {
      sql: "UPDATE orders SET quantity = 2, total_minor = 2000, commission_basis_minor = 2000 WHERE id = 'commission-basis-order'",
    },
    {
      sql: "UPDATE orders SET unit_price_minor = 1100, total_minor = 1100, commission_basis_minor = 1100 WHERE id = 'commission-basis-order'",
    },
    {
      sql: "UPDATE orders SET referral_code = 'rewritten-referral' WHERE id = 'commission-basis-order'",
    },
  ];

  for (const mutation of mutations) {
    const db = createDatabaseWithAcceptedOrder();

    try {
      expect(() => db.query(mutation.sql).run())
        .toThrow(/order commercial snapshot is immutable/);

      expect(db.query(
        "SELECT quantity, unit_price_minor, total_minor, commission_basis_minor, referral_code FROM orders WHERE id = 'commission-basis-order'",
      ).get()).toEqual({
        quantity: 1,
        unit_price_minor: 1000,
        total_minor: 1000,
        commission_basis_minor: 1000,
        referral_code: null,
      });
    } finally {
      db.close();
    }
  }
});


test("database versioned split guard accepts helper-matched 50/20/20/10 allocations", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    applyCommissionRateMigration(db);
    for (let commissionMinor = 1; commissionMinor <= 99; commissionMinor += 1) {
      const orderId = `fixed-split-order-${commissionMinor}`;
      const grossMinor = commissionMinor * 40;
      const components = calculateFixedCommissionComponents(commissionMinor);

      db.query(
        "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        orderId,
        "commission-basis-product",
        "commission-basis-merchant",
        "Fixed split fixture",
        "0000000000",
        "Fixed split guard fixture",
        1,
        grossMinor,
        grossMinor,
        "accepted",
        grossMinor,
        "EGP",
      );

      db.query(
        "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        `fixed-split-allocation-${commissionMinor}`,
        orderId,
        `commission:fixed-split-${commissionMinor}`,
        "EGP",
        grossMinor,
        commissionMinor,
        COMMISSION_RATE_RULE_VERSION,
        components.projectShareMinor,
        components.referralTreeShareMinor + components.transactionReferralShareMinor,
        components.associationPoolMinor,
        components.referralTreeShareMinor,
        components.transactionReferralShareMinor,
        components.ruleVersion,
      );
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id LIKE 'fixed-split-allocation-%'",
    ).get()).toEqual({ count: 99 });
  } finally {
    db.close();
  }
});

test("database versioned split guard rejects policy-invalid 50/20/20/10 allocations", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    applyCommissionRateMigration(db);
    const commissionMinor = 10;
    const grossMinor = commissionMinor * 40;
    const components = calculateFixedCommissionComponents(commissionMinor);

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "fixed-split-invalid-order",
      "commission-basis-product",
      "commission-basis-merchant",
      "Fixed split invalid fixture",
      "0000000000",
      "Invalid fixed split fixture",
      1,
      grossMinor,
      grossMinor,
      "accepted",
      grossMinor,
      "EGP",
    );

    // Preserve the total while shifting one minor unit away from the protected project share.
    expect(() => db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "fixed-split-invalid-allocation",
      "fixed-split-invalid-order",
      "commission:fixed-split-invalid",
      "EGP",
      grossMinor,
      commissionMinor,
      COMMISSION_RATE_RULE_VERSION,
      components.projectShareMinor - 1,
      components.referralTreeShareMinor + components.transactionReferralShareMinor + 1,
      components.associationPoolMinor,
      components.referralTreeShareMinor + 1,
      components.transactionReferralShareMinor,
      components.ruleVersion,
    )).toThrow(/does not match its versioned fixed split/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE id='fixed-split-invalid-allocation'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("a late fulfillment audit failure rolls back the allocation and order transition", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    // Inject a deterministic failure after the allocation and fulfilled transition
    // have executed. The enclosing SQLite transaction must roll all earlier writes back.
    db.exec(`
      CREATE TRIGGER fail_commission_allocated_event
      BEFORE INSERT ON order_events
      WHEN NEW.event_type = 'commission_allocated'
      BEGIN
        SELECT RAISE(ABORT, 'injected fulfillment audit failure');
      END;
    `);

    expect(() => db.transaction(() => {
      insertAllocation(db, "rollback-allocation");
      db.query(
        "UPDATE orders SET status='fulfilled' WHERE id='commission-basis-order' AND status='accepted'",
      ).run();
      db.query(
        "INSERT INTO order_events (id,order_id,event_type,note) VALUES (?,?,?,?)",
      ).run("rollback-commission-event", "commission-basis-order", "commission_allocated", "Injected failure fixture");
    })()).toThrow(/injected fulfillment audit failure/);

    expect(db.query(
      "SELECT status FROM orders WHERE id='commission-basis-order'",
    ).get()).toEqual({ status: "accepted" });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='commission-basis-order'",
    ).get()).toEqual({ count: 0 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM order_events WHERE order_id='commission-basis-order'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("the order and idempotency constraints reject a second commission allocation", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    insertAllocation(db, "first-concurrent-allocation");

    expect(() => insertAllocation(db, "second-concurrent-allocation")).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id='commission-basis-order'",
    ).get()).toEqual({ count: 1 });
    expect(db.query(
      "SELECT id,idempotency_key FROM commission_allocations WHERE order_id='commission-basis-order'",
    ).get()).toEqual({
      id: "first-concurrent-allocation",
      idempotency_key: "commission:first-concurrent-allocation",
    });
  } finally {
    db.close();
  }
});

test("fulfilled and cancelled orders are terminal database states", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    insertAllocation(db, "terminal-order-allocation");
    db.query(
      "UPDATE orders SET status = 'fulfilled' WHERE id = 'commission-basis-order' AND status = 'accepted'",
    ).run();

    expect(db.query(
      "SELECT status FROM orders WHERE id = 'commission-basis-order'",
    ).get()).toEqual({ status: "fulfilled" });

    for (const nextStatus of ["pending", "accepted", "cancelled"]) {
      expect(() => db.query(
        "UPDATE orders SET status = ? WHERE id = 'commission-basis-order'",
      ).run(nextStatus)).toThrow(/invalid order status transition/);
    }

    db.query(
      "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,status,commission_basis_minor,currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "terminal-cancelled-order",
      "commission-basis-product",
      "commission-basis-merchant",
      "Cancelled Fixture",
      "0000000000",
      "Terminal state fixture",
      1,
      1000,
      1000,
      "pending",
      1000,
      "EGP",
    );
    db.query(
      "UPDATE orders SET status = 'cancelled' WHERE id = 'terminal-cancelled-order' AND status = 'pending'",
    ).run();

    for (const nextStatus of ["pending", "accepted", "fulfilled"]) {
      expect(() => db.query(
        "UPDATE orders SET status = ? WHERE id = 'terminal-cancelled-order'",
      ).run(nextStatus)).toThrow(/invalid order status transition/);
    }

    expect(db.query(
      "SELECT status FROM orders WHERE id = 'terminal-cancelled-order'",
    ).get()).toEqual({ status: "cancelled" });
  } finally {
    db.close();
  }
});


test("order event audit history is append-only", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    db.query(
      "INSERT INTO order_events (id,order_id,event_type,note) VALUES (?,?,?,?)",
    ).run("immutable-order-event", "commission-basis-order", "accepted", "Accepted fixture");

    expect(() => db.query(
      "UPDATE order_events SET note = 'rewritten' WHERE id = 'immutable-order-event'",
    ).run()).toThrow(/order events are append-only/);

    expect(() => db.query(
      "DELETE FROM order_events WHERE id = 'immutable-order-event'",
    ).run()).toThrow(/order events are append-only/);

    expect(db.query(
      "SELECT event_type,note FROM order_events WHERE id = 'immutable-order-event'",
    ).get()).toEqual({ event_type: "accepted", note: "Accepted fixture" });
  } finally {
    db.close();
  }
});


test("deleting an order cannot cascade-delete its immutable audit events", () => {
  const db = createDatabaseWithAcceptedOrder();
  try {
    db.query(
      "INSERT INTO order_events (id,order_id,event_type,note) VALUES (?,?,?,?)",
    ).run("retained-order-event", "commission-basis-order", "created", "Retained audit fixture");

    expect(() => db.query(
      "DELETE FROM orders WHERE id = 'commission-basis-order'",
    ).run()).toThrow(/order events are append-only/);

    expect(db.query(
      "SELECT id FROM orders WHERE id = 'commission-basis-order'",
    ).get()).toEqual({ id: "commission-basis-order" });
    expect(db.query(
      "SELECT event_type,note FROM order_events WHERE id = 'retained-order-event'",
    ).get()).toEqual({ event_type: "created", note: "Retained audit fixture" });
  } finally {
    db.close();
  }
});

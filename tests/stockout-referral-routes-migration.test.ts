import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL, ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL } from "../src/lib/commerce/order-placement-idempotency";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createDatabase(maxMigration = Number.POSITIVE_INFINITY) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  for (
    const file of readdirSync(migrationDir)
      .filter((name) => /^\d+_.*\.sql$/.test(name) && Number(name.slice(0, 4)) <= maxMigration)
      .sort()
  ) {
    const migration = readFileSync(join(migrationDir, file), "utf8");

    if (migration.replace(/--.*$/gm, "").trim()) {
      db.exec(migration);
    }
  }

  for (const [id, role] of [
    ["merchant-a", "merchant"],
    ["merchant-b", "merchant"],
    ["merchant-c", "merchant"],
    ["merchant-d", "merchant"],
  ] as const) {
    db.query(
      `INSERT INTO users
        (id, full_name, email, password_hash, password_salt, role)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      id,
      `${id}@example.invalid`,
      "test-hash",
      "test-salt",
      role,
    );
  }

  db.query(
    `INSERT INTO canonical_product_identities
      (id, brand, model, condition, canonical_key,
       verification_status, verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "canonical-1",
    "Fixture",
    "Model",
    "new",
    JSON.stringify(["fixture", "model", "2025", "", "", "", "", "new", "", ""]),
    "verified",
    new Date().toISOString(),
  );

  db.query(
    `INSERT INTO products
      (id, owner_id, title, price_minor, stock, status,
       canonical_product_id, manufacturing_year)
     VALUES (?, ?, ?, ?, ?, ?, ?, '2025')`,
  ).run(
    "origin-product",
    "merchant-a",
    "Origin",
    100,
    0,
    "active",
    "canonical-1",
  );

  db.query(
    `INSERT INTO products
      (id, owner_id, title, price_minor, stock, status,
       canonical_product_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "receiver-product",
    "merchant-b",
    "Receiver",
    100,
    4,
    "active",
    "canonical-1",
  );

  db.query(
    `INSERT INTO products
      (id, owner_id, title, price_minor, stock, status,
       canonical_product_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "receiver-product-c",
    "merchant-c",
    "Receiver C",
    100,
    4,
    "active",
    "canonical-1",
  );

  db.query(
    `INSERT INTO products
      (id, owner_id, title, price_minor, stock, status,
       canonical_product_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "receiver-product-d",
    "merchant-d",
    "Receiver D",
    100,
    4,
    "active",
    "canonical-1",
  );

  for (const [index, id] of ["fulfilled-order-1", "fulfilled-order-2", "fulfilled-order-3"].entries()) {
    db.query(
      `INSERT INTO orders
        (id, product_id, merchant_id, customer_name, customer_phone,
         delivery_address, quantity, unit_price_minor, total_minor,
         commission_basis_minor, currency, canonical_product_id,
         idempotency_key, status)
       VALUES (?, ?, ?, ?, ?, ?, 1, 10000, 10000, 10000, 'EGP', ?, ?, 'accepted')`,
    ).run(
      id,
      "origin-product",
      "merchant-a",
      "Test Customer",
      "01000000000",
      "Test Address",
      "canonical-1",
      `test-fulfilled-idempotency-${index + 1}`,
    );

    db.query(
      `INSERT INTO commission_allocations
        (id, order_id, idempotency_key, currency, gross_minor,
         commission_minor, project_share_minor, referral_share_minor,
         association_pool_minor, rule_version, referral_tree_share_minor, transaction_referral_share_minor,
         commission_rate_basis_points, commission_rate_version)
       VALUES (?, ?, ?, 'EGP', 10000, 250, 125, 100, 25, 'commission-split-v2-50-20-20-10', 50, 50, 250, 'commission-rate-v2-250bp')`,
    ).run(
      `allocation-${index + 1}`,
      id,
      `test-commission-idempotency-${index + 1}`,
    );

    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(id);
  }

  return db;
}

function insertRoute(
  db: Database,
  overrides: Record<string, string | number> = {},
) {
  const route = {
    id: "route-1",
    originalProductId: "origin-product",
    originalMerchantId: "merchant-a",
    receivingProductId: "receiver-product",
    receivingMerchantId: "merchant-b",
    canonicalProductId: "canonical-1",
    manufacturingYear: "2025",
    confirmedFulfilledSales: 3,
    identityVerified: 1,
    originalStockAtRoute: 0,
    attemptNo: 1,
    idempotencyKey: "route-idempotency-1",
    sourceRestockEpoch: 0,
    receivingRestockEpoch: 0,
    ...overrides,
  };

  db.query(
    `INSERT INTO stockout_referral_routes
      (id, original_product_id, original_merchant_id,
       receiving_product_id, receiving_merchant_id,
       canonical_product_id, manufacturing_year,
       confirmed_fulfilled_sales, identity_verified,
       original_stock_at_route, attempt_no, idempotency_key, source_restock_epoch, receiving_restock_epoch)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    route.id,
    route.originalProductId,
    route.originalMerchantId,
    route.receivingProductId,
    route.receivingMerchantId,
    route.canonicalProductId,
    route.manufacturingYear,
    route.confirmedFulfilledSales,
    route.identityVerified,
    route.originalStockAtRoute,
    route.attemptNo,
    route.idempotencyKey,
    route.sourceRestockEpoch,
    route.receivingRestockEpoch,
  );
}

function insertFulfilledSales(db: Database, merchantId: string, productId: string, prefix: string) {
  for (let index = 1; index <= 3; index += 1) {
    const orderId = `${prefix}-order-${index}`;
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES (?,?,?,'Test Customer','01000000000','Test Address',
              1,10000,10000,10000,'EGP','canonical-1',?,'accepted')
    `).run(orderId,productId,merchantId,`${prefix}-order-key-${index}`);
    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,
         commission_rate_basis_points,commission_rate_version)
      VALUES (?,?,?,'EGP',10000,250,125,100,25,'commission-split-v2-50-20-20-10',50,50,250,'commission-rate-v2-250bp')
    `).run(`${prefix}-allocation-${index}`,orderId,`${prefix}-allocation-key-${index}`);
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
  }
}

function markRouteNotified(db: Database, routeId: string) {
  const route = db.query(
    `SELECT original_merchant_id, receiving_merchant_id
     FROM stockout_referral_routes WHERE id=?`,
  ).get(routeId) as {
    original_merchant_id: string;
    receiving_merchant_id: string;
  } | null;
  if (!route) throw new Error(`route not found: ${routeId}`);

  for (const [index, userId] of [
    route.original_merchant_id,
    route.receiving_merchant_id,
  ].entries()) {
    db.query(
      `INSERT INTO user_notifications
        (id,user_id,kind,route_id,title,message)
       VALUES (?,?,'stockout_referral',?,?,?)`,
    ).run(
      `test-notification-${routeId}-${index}`,
      userId,
      routeId,
      "Stockout referral",
      "Test notification",
    );
  }

  db.query(
    "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id=?",
  ).run(routeId);
}



test("durable merchant restock events enforce stock snapshots, epoch sequencing and append-only history", () => {
  const db = createDatabase();
  try {
    const insertEvent = (values: {
      id: string; productId?: string; merchantId?: string; actorId?: string;
      previousStock: number; quantity: number; resultingStock: number;
      kind: string; epoch: number; key: string;
    }) => db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES (?,?,?,?, 'canonical-1', ?,?,?,?,?,?)
    `).run(
      values.id, values.productId ?? "origin-product",
      values.merchantId ?? "merchant-a", values.actorId ?? "merchant-a",
      values.previousStock, values.quantity, values.resultingStock,
      values.kind, values.epoch, values.key,
    );

    expect(() => insertEvent({
      id:"wrong-actor", actorId:"merchant-b", previousStock:0, quantity:5,
      resultingStock:5, kind:"restock_epoch_started", epoch:1, key:"wrong-actor-key",
    })).toThrow(/inventory replenishment must match current merchant-owned product stock and next restock epoch/);

    expect(() => insertEvent({
      id:"wrong-stock-snapshot", previousStock:1, quantity:5,
      resultingStock:6, kind:"inventory_replenished", epoch:0, key:"wrong-stock-key",
    })).toThrow(/inventory replenishment must match current merchant-owned product stock and next restock epoch/);

    expect(() => insertEvent({
      id:"wrong-epoch", previousStock:0, quantity:5,
      resultingStock:5, kind:"restock_epoch_started", epoch:2, key:"wrong-epoch-key",
    })).toThrow(/inventory replenishment must match current merchant-owned product stock and next restock epoch/);

    insertEvent({
      id:"restock-epoch-one", previousStock:0, quantity:5,
      resultingStock:5, kind:"restock_epoch_started", epoch:1, key:"restock-epoch-one-key",
    });
    expect(db.query("SELECT stock FROM products WHERE id='origin-product'").get())
      .toEqual({stock:5});

    insertEvent({
      id:"same-epoch-replenishment", previousStock:5, quantity:3,
      resultingStock:8, kind:"inventory_replenished", epoch:1, key:"same-epoch-key",
    });
    expect(db.query("SELECT stock FROM products WHERE id='origin-product'").get())
      .toEqual({stock:8});

    expect(() => insertEvent({
      id:"stale-stock-snapshot", previousStock:5, quantity:2,
      resultingStock:7, kind:"inventory_replenished", epoch:1, key:"stale-stock-key",
    })).toThrow(/inventory replenishment must match current merchant-owned product stock and next restock epoch/);

    expect(() => db.query(
      "UPDATE product_inventory_restock_events SET quantity_added=4 WHERE id='restock-epoch-one'",
    ).run()).toThrow(/inventory replenishment events are immutable/);
    expect(() => db.query(
      "DELETE FROM product_inventory_restock_events WHERE id='restock-epoch-one'",
    ).run()).toThrow(/inventory replenishment events are append-only/);
  } finally {
    db.close();
  }
});


test("new route rows must snapshot the current durable restock epoch", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES ('origin-restock-1','origin-product','merchant-a','merchant-a','canonical-1',
              0,5,5,'restock_epoch_started',1,'origin-restock-key-1')
    `).run();
    db.query("UPDATE products SET stock=0 WHERE id='origin-product'").run();

    expect(() => insertRoute(db, {
      id: "route-stale-epoch",
      idempotencyKey: "route-stale-epoch-key",
      sourceRestockEpoch: 0,
    })).toThrow(/current durable source restock epoch/);

    insertRoute(db, {
      id: "route-current-epoch",
      idempotencyKey: "route-current-epoch-key",
      sourceRestockEpoch: 1,
    });
    expect(db.query("SELECT source_restock_epoch FROM stockout_referral_routes WHERE id='route-current-epoch'").get())
      .toEqual({ source_restock_epoch: 1 });
  } finally {
    db.close();
  }
});

test("incomplete route notification state rolls back the route batch sentinel", () => {
  const db = createDatabase();

  try {
    const routeId = "route-atomicity-sentinel";
    const insertWithCommitGuard = db.transaction(() => {
      insertRoute(db, {
        id: routeId,
        idempotencyKey: "route-atomicity-sentinel-key",
      });
      db.query(
        `INSERT INTO user_notifications
          (id,user_id,kind,route_id,title,message)
         VALUES (?,?,'stockout_referral',?,?,?)`,
      ).run(
        "origin-only-notification",
        "merchant-a",
        routeId,
        "Route created",
        "Only the origin was notified",
      );

      db.query(
        `INSERT INTO user_notifications (id,user_id,kind,route_id,title,message)
         SELECT ?,NULL,'stockout_referral',?,'route_commit_guard','route commit guard'
         WHERE NOT EXISTS (
           SELECT 1 FROM stockout_referral_routes r
           WHERE r.id=? AND r.route_status='restock_notified'
             AND (SELECT COUNT(*) FROM user_notifications n
                  WHERE n.route_id=r.id AND n.kind='stockout_referral'
                    AND n.user_id IN (?,?))=2
         )`,
      ).run(
        "route-atomicity-sentinel",
        routeId,
        routeId,
        "merchant-a",
        "merchant-b",
      );
    });

    expect(() => insertWithCommitGuard()).toThrow(/NOT NULL constraint failed/);
    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE id=?",
      ).get(routeId),
    ).toEqual({ count: 0 });
    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM user_notifications WHERE route_id=?",
      ).get(routeId),
    ).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("route cannot enter notified state without both recipient notifications", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    expect(() =>
      db.query(
        "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='route-1'",
      ).run(),
    ).toThrow(/both merchants have durable notifications/);

    expect(
      db.query(
        "SELECT route_status FROM stockout_referral_routes WHERE id='route-1'",
      ).get(),
    ).toEqual({ route_status: "created" });
  } finally {
    db.close();
  }
});

test("route notification guard rejects a partial notification pair", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    db.query(
      `INSERT INTO user_notifications
        (id,user_id,kind,route_id,title,message)
       VALUES (?,?,'stockout_referral',?,?,?)`,
    ).run(
      "notification-origin-only",
      "merchant-a",
      "route-1",
      "Stockout referral",
      "Only the origin merchant was notified.",
    );

    expect(() =>
      db.query(
        "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='route-1'",
      ).run(),
    ).toThrow(/both merchants have durable notifications/);

    expect(
      db.query(
        "SELECT route_status FROM stockout_referral_routes WHERE id='route-1'",
      ).get(),
    ).toEqual({ route_status: "created" });
  } finally {
    db.close();
  }
});

test("a later reroute cannot reuse the preceding route's notifications", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    insertRoute(db, {
      id: "route-2",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 2,
      idempotencyKey: "route-idempotency-2",
    });

    expect(() =>
      db.query(
        "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='route-2'",
      ).run(),
    ).toThrow(/both merchants have durable notifications/);

    expect(
      db.query(
        "SELECT route_status FROM stockout_referral_routes WHERE id='route-2'",
      ).get(),
    ).toEqual({ route_status: "created" });
  } finally {
    db.close();
  }
});

test("route notification guard rejects two notifications sent to the wrong recipient pair", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    for (const [id, userId] of [
      ["origin-notification", "merchant-a"],
      ["wrong-recipient-notification", "merchant-c"],
    ] as const) {
      db.query(
        `INSERT INTO user_notifications
          (id,user_id,kind,route_id,title,message)
         VALUES (?,?,'stockout_referral','route-1','Stockout referral','Test notification')`,
      ).run(id, userId);
    }

    expect(() =>
      db.query(
        "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='route-1'",
      ).run(),
    ).toThrow(/both merchants have durable notifications/);

    expect(
      db.query(
        "SELECT route_status FROM stockout_referral_routes WHERE id='route-1'",
      ).get(),
    ).toEqual({ route_status: "created" });
  } finally {
    db.close();
  }
});

test(
  "stockout route ledger accepts an eligible, identity-matched, out-of-stock origin",
  () => {
    const db = createDatabase();

    try {
      insertRoute(db);

      expect(
        db
          .query(
            `SELECT route_status, attempt_no
             FROM stockout_referral_routes
             WHERE id = 'route-1'`,
          )
          .get(),
      ).toEqual({
        route_status: "created",
        attempt_no: 1,
      });

      expect(() =>
        insertRoute(db, {
          id: "route-stocked",
          idempotencyKey: "route-stocked-key",
          originalStockAtRoute: 1,
        }),
      ).toThrow();

      expect(() =>
        insertRoute(db, {
          id: "route-insufficient-sales",
          idempotencyKey: "route-insufficient-sales-key",
          confirmedFulfilledSales: 2,
        }),
      ).toThrow();

      expect(() =>
        insertRoute(db, {
          id: "route-inflated-sales",
          idempotencyKey: "route-inflated-sales-key",
          confirmedFulfilledSales: 4,
        }),
      ).toThrow(/stockout route requires three real fulfilled sales of the exact canonical product/);

      expect(() =>
        insertRoute(db, {
          id: "route-invalid-attempt",
          idempotencyKey: "route-invalid-attempt-key",
          attemptNo: 4,
        }),
      ).toThrow();
    } finally {
      db.close();
    }
  },
);

test("a caller-supplied sales count cannot replace three real fulfilled canonical-product sales", () => {
  const db = createDatabase();

  try {
    db.query(`
      INSERT INTO canonical_product_identities
        (id, brand, model, condition, canonical_key, verification_status, verified_at)
      VALUES ('canonical-no-sales', 'Fixture', 'No Sales', 'new',
        'fixture-no-sales', 'verified', '2026-10-27T00:00:00Z')
    `).run();
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id)
      VALUES ('origin-no-sales', 'merchant-a', 'No Sales Origin', 100, 0, 'active', 'canonical-no-sales')
    `).run();
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id)
      VALUES ('receiver-no-sales', 'merchant-b', 'No Sales Receiver', 100, 4, 'active', 'canonical-no-sales')
    `).run();

    expect(() => insertRoute(db, {
      id: "route-fabricated-sales",
      originalProductId: "origin-no-sales",
      receivingProductId: "receiver-no-sales",
      canonicalProductId: "canonical-no-sales",
      confirmedFulfilledSales: 3,
      idempotencyKey: "route-fabricated-sales-key",
    })).toThrow(/three real fulfilled sales of the exact canonical product/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE id='route-fabricated-sales'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("stockout route recipients must be merchant-owned, not supplier-owned", () => {
  const db = createDatabase();

  try {
    db.query(
      `INSERT INTO users
        (id, full_name, email, password_hash, password_salt, role)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      "supplier-route-recipient",
      "Supplier Recipient",
      "supplier-route-recipient@example.invalid",
      "test-hash",
      "test-salt",
      "supplier",
    );

    db.query(
      `INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "supplier-owned-matching-product",
      "supplier-route-recipient",
      "Supplier Stock",
      100,
      4,
      "active",
      "canonical-1",
    );

    expect(() =>
      insertRoute(db, {
        id: "route-to-supplier",
        receivingProductId: "supplier-owned-matching-product",
        receivingMerchantId: "supplier-route-recipient",
        idempotencyKey: "route-to-supplier-key",
      }),
    ).toThrow(/stockout route receiver must be owned by a merchant account/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE id='route-to-supplier'",
      ).get(),
    ).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("a caller flag cannot substitute for a verified canonical identity", () => {
  const db = createDatabase();

  try {
    db.query(
      `INSERT INTO canonical_product_identities
        (id, brand, model, condition, canonical_key,
         verification_status, verified_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "canonical-unverified",
      "Fixture",
      "Unverified",
      "new",
      "fixture:unverified",
      "unverified",
      null,
    );

    db.query(
      `INSERT INTO products
        (id, owner_id, title, price_minor, stock, status,
         canonical_product_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "origin-unverified",
      "merchant-a",
      "Origin Unverified",
      100,
      0,
      "active",
      "canonical-unverified",
    );

    db.query(
      `INSERT INTO products
        (id, owner_id, title, price_minor, stock, status,
         canonical_product_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "receiver-unverified",
      "merchant-b",
      "Receiver Unverified",
      100,
      4,
      "active",
      "canonical-unverified",
    );

    expect(() =>
      insertRoute(db, {
        id: "route-unverified",
        originalProductId: "origin-unverified",
        receivingProductId: "receiver-unverified",
        canonicalProductId: "canonical-unverified",
        idempotencyKey: "route-unverified-key",
      }),
    ).toThrow();
  } finally {
    db.close();
  }
});

test("each reroute waits for notification of the preceding attempt", () => {
  const db = createDatabase();

  try {
    insertRoute(db);

    expect(() =>
      insertRoute(db, {
        id: "route-attempt-2",
        receivingProductId: "receiver-product-c",
        receivingMerchantId: "merchant-c",
        attemptNo: 2,
        idempotencyKey: "route-attempt-2-key",
      }),
    ).toThrow();

    markRouteNotified(db, "route-1");

    expect(() =>
      insertRoute(db, {
        id: "route-attempt-2",
        receivingProductId: "receiver-product-c",
        receivingMerchantId: "merchant-c",
        attemptNo: 2,
        idempotencyKey: "route-attempt-2-key",
      }),
    ).not.toThrow();
  } finally {
    db.close();
  }
});

test("stockout route ledger rejects skipped attempt numbers", () => {
  const db = createDatabase();

  try {
    expect(() =>
      insertRoute(db, {
        id: "route-skip",
        idempotencyKey: "route-skip-key",
        attemptNo: 2,
      }),
    ).toThrow();

    insertRoute(db);

    expect(
      db
        .query(
          "SELECT COUNT(*) AS count FROM stockout_referral_routes",
        )
        .get(),
    ).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("stockout route ledger prevents duplicate attempts and idempotency reuse", () => {
  const db = createDatabase();

  try {
    insertRoute(db);

    expect(() =>
      insertRoute(db, {
        id: "route-duplicate-attempt",
        idempotencyKey: "different-key",
      }),
    ).toThrow();

    expect(() =>
      insertRoute(db, {
        id: "route-duplicate-key",
        attemptNo: 2,
      }),
    ).toThrow();
  } finally {
    db.close();
  }
});

test("stockout route ledger preserves route identity and forbids deletion", () => {
  const db = createDatabase();

  try {
    insertRoute(db);

    expect(() =>
      db
        .query(
          `UPDATE stockout_referral_routes
           SET receiving_merchant_id = 'merchant-a'
           WHERE id = 'route-1'`,
        )
        .run(),
    ).toThrow();

    expect(() => db.query(
      "UPDATE stockout_referral_routes SET source_restock_epoch=1 WHERE id='route-1'",
    ).run()).toThrow(/restock epochs are immutable/);
    expect(() => db.query(
      "UPDATE stockout_referral_routes SET receiving_restock_epoch=1 WHERE id='route-1'",
    ).run()).toThrow(/restock epochs are immutable/);

    expect(() =>
      db
        .query(
          "DELETE FROM stockout_referral_routes WHERE id = 'route-1'",
        )
        .run(),
    ).toThrow();

    markRouteNotified(db, "route-1");

    expect(() =>
      db.query(
        `UPDATE stockout_referral_routes
         SET route_status = 'listing_hidden'
         WHERE id = 'route-1'`,
      ).run(),
    ).toThrow();

    expect(
      db.query(
        `SELECT route_status FROM stockout_referral_routes WHERE id = 'route-1'`,
      ).get(),
    ).toEqual({ route_status: "restock_notified" });

    expect(() =>
      db
        .query(
          `UPDATE stockout_referral_routes
           SET route_status = 'created'
           WHERE id = 'route-1'`,
        )
        .run(),
    ).toThrow();
  } finally {
    db.close();
  }
});

test("stockout referral notifications are durable and unique per recipient", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    db.query(
      `INSERT INTO user_notifications
        (id,user_id,kind,route_id,title,message)
       VALUES (?,?,'stockout_referral',?,?,?)`,
    ).run(
      "notification-origin",
      "merchant-a",
      "route-1",
      "Stockout referral",
      "A matching merchant has been selected.",
    );
    db.query(
      `INSERT INTO user_notifications
        (id,user_id,kind,route_id,title,message)
       VALUES (?,?,'stockout_referral',?,?,?)`,
    ).run(
      "notification-receiver",
      "merchant-b",
      "route-1",
      "Stockout referral",
      "You have received a matching product referral.",
    );

    expect(
      db.query("SELECT COUNT(*) AS count FROM user_notifications WHERE route_id='route-1'").get(),
    ).toEqual({ count: 2 });

    db.query(
      "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='route-1'",
    ).run();
    insertRoute(db, {
      id: "route-2",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 2,
      idempotencyKey: "route-idempotency-2",
    });

    expect(() =>
      db.query(
        "UPDATE user_notifications SET route_id='route-2' WHERE id='notification-origin'",
      ).run(),
    ).toThrow(/stockout notification audit fields are immutable/);

    expect(() =>
      db.query(
        `INSERT INTO user_notifications
          (id,user_id,kind,route_id,title,message)
         VALUES (?,?,'stockout_referral',?,?,?)`,
      ).run(
        "notification-duplicate",
        "merchant-a",
        "route-1",
        "Duplicate",
        "This must not be duplicated.",
      ),
    ).toThrow();

    expect(() =>
      db.query(
        "UPDATE user_notifications SET user_id='merchant-b' WHERE id='notification-origin'",
      ).run(),
    ).toThrow(/stockout notification audit fields are immutable/);

    expect(() =>
      db.query(
        "DELETE FROM user_notifications WHERE id='notification-origin'",
      ).run(),
    ).toThrow(/audit records cannot be deleted/);

    db.query(
      "UPDATE user_notifications SET read_at=datetime('now') WHERE id='notification-origin' AND user_id='merchant-a'",
    ).run();
    expect(
      db.query("SELECT read_at IS NOT NULL AS is_read FROM user_notifications WHERE id='notification-origin'").get(),
    ).toEqual({ is_read: 1 });
  } finally {
    db.close();
  }
});


test("the third notified referral may hide the listing and no fourth attempt is allowed", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");

    insertRoute(db, {
      id: "route-2",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 2,
      idempotencyKey: "route-idempotency-2",
    });
    markRouteNotified(db, "route-2");

    insertRoute(db, {
      id: "route-3",
      receivingProductId: "receiver-product-d",
      receivingMerchantId: "merchant-d",
      attemptNo: 3,
      idempotencyKey: "route-idempotency-3",
    });

    expect(() =>
      db.query(
        "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-3'",
      ).run(),
    ).toThrow();

    markRouteNotified(db, "route-3");
    db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-3'",
    ).run();

    expect(
      db.query("SELECT route_status FROM stockout_referral_routes WHERE id='route-3'").get(),
    ).toEqual({ route_status: "listing_hidden" });
    expect(
      db.query("SELECT status, deleted_at IS NOT NULL AS is_deleted FROM products WHERE id='origin-product'").get(),
    ).toEqual({ status: "paused", is_deleted: 1 });

    expect(() =>
      insertRoute(db, {
        id: "route-4",
        receivingProductId: "receiver-product-b",
        receivingMerchantId: "merchant-b",
        attemptNo: 4,
        idempotencyKey: "route-idempotency-4",
      }),
    ).toThrow();
  } finally {
    db.close();
  }
});


test("0115 final-route listing pause failure rolls back the route terminal transition", () => {
  const db = createDatabase();

  try {
    insertRoute(db, { id: "route-0115-attempt-1", attemptNo: 1, idempotencyKey: "route-0115-attempt-1-key" });
    markRouteNotified(db, "route-0115-attempt-1");
    insertRoute(db, { id: "route-0115-attempt-2", attemptNo: 2, idempotencyKey: "route-0115-attempt-2-key" });
    markRouteNotified(db, "route-0115-attempt-2");
    insertRoute(db, {
      id: "route-0115-rollback",
      attemptNo: 3,
      idempotencyKey: "route-0115-rollback-key",
    });
    markRouteNotified(db, "route-0115-rollback");

    db.exec(`
      CREATE TRIGGER test_abort_origin_listing_pause
      BEFORE UPDATE OF status, deleted_at ON products
      WHEN OLD.id = 'origin-product'
      BEGIN
        SELECT RAISE(ABORT, 'injected origin listing pause failure');
      END;
    `);

    expect(() => db.query(`
      UPDATE stockout_referral_routes
      SET route_status='listing_hidden'
      WHERE id='route-0115-rollback'
    `).run()).toThrow(/injected origin listing pause failure/);

    expect(db.query(`
      SELECT route_status FROM stockout_referral_routes
      WHERE id='route-0115-rollback'
    `).get()).toEqual({ route_status: "restock_notified" });

    expect(db.query(`
      SELECT status, deleted_at FROM products WHERE id='origin-product'
    `).get()).toEqual({ status: "active", deleted_at: null });
  } finally {
    db.close();
  }
});


test("route order intent requires the exact receiving product and is append-only", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('order-route-1','receiver-product-b','merchant-b','Test Customer','0123456789',
         'Test delivery address',1,100,100,100,'EGP','pending',NULL,'not_applicable',
         'canonical-1','order-route-key-1',NULL)`,
    ).run();

    db.query(
      `INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
       VALUES ('intent-1','route-1','order-route-1','order-route-key-1','origin-product',
         'merchant-a','receiver-product-b','merchant-b','canonical-1','2025')`,
    ).run();

    expect(() =>
      db.query("UPDATE orders SET idempotency_key='rewritten-order-key' WHERE id='order-route-1'").run(),
    ).toThrow(/order idempotency key is immutable after stockout route intent/);
    expect(
      db.query("SELECT idempotency_key FROM orders WHERE id='order-route-1'").get(),
    ).toEqual({ idempotency_key: "order-route-key-1" });

    expect(() =>
      db.query("UPDATE stockout_route_order_intents SET route_id='route-2' WHERE id='intent-1'").run(),
    ).toThrow(/stockout route order intent is immutable/);
    expect(() =>
      db.query("DELETE FROM stockout_route_order_intents WHERE id='intent-1'").run(),
    ).toThrow(/stockout route order intents are append-only/);
  } finally {
    db.close();
  }
});

test("route order intent rejects an idempotency key that differs from the pending order", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('order-route-key-mismatch','receiver-product-b','merchant-b','Test Customer','0123456789',
         'Test delivery address',1,100,100,100,'EGP','pending',NULL,'not_applicable',
         'canonical-1','actual-order-key',NULL)`,
    ).run();

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_order_intents
          (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
           receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
         VALUES ('intent-key-mismatch','route-1','order-route-key-mismatch','different-intent-key',
           'origin-product','merchant-a','receiver-product-b','merchant-b','canonical-1','2025')`,
      ).run(),
    ).toThrow(/stockout route intent requires a matching pending order and verified route/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_route_order_intents WHERE order_id='order-route-key-mismatch'",
      ).get(),
    ).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("route order intent cannot be recorded before the route notification state is valid", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('order-route-unnotified','receiver-product-b','merchant-b','Test Customer','0123456789',
         'Test delivery address',1,100,100,100,'EGP','pending',NULL,'not_applicable',
         'canonical-1','order-route-key-unnotified',NULL)`,
    ).run();

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_order_intents
          (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
           receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
         VALUES ('intent-unnotified','route-1','order-route-unnotified','order-route-key-unnotified',
           'origin-product','merchant-a','receiver-product-b','merchant-b','canonical-1','2025')`,
      ).run(),
    ).toThrow(/stockout route intent requires a matching pending order and verified route/);
  } finally {
    db.close();
  }
});

test("route order intent rejects an order for the origin product", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('order-route-origin','origin-product','merchant-a','Test Customer','0123456789',
         'Test delivery address',1,100,100,100,'EGP','pending',NULL,'not_applicable',
         'canonical-1','order-route-key-origin',NULL)`,
    ).run();

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_order_intents
          (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
           receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
         VALUES ('intent-origin','route-1','order-route-origin','order-route-key-origin',
           'origin-product','merchant-a','receiver-product-b','merchant-b','canonical-1','2025')`,
      ).run(),
    ).toThrow(/stockout route intent requires a matching pending order and verified route/);
  } finally {
    db.close();
  }
});


test("fulfilled route evidence binds the exact route intent, fulfilled order, and allocation", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('order-route-evidence','receiver-product-b','merchant-b','Test Customer','0123456789',
         'Test delivery address',1,4000,4000,4000,'EGP','pending',NULL,'not_applicable',
         'canonical-1','order-route-evidence-key',NULL)`,
    ).run();

    db.query(
      `INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
       VALUES ('intent-evidence','route-1','order-route-evidence','order-route-evidence-key',
         'origin-product','merchant-a','receiver-product-b','merchant-b','canonical-1','2025')`,
    ).run();

    db.query(
      "UPDATE orders SET status='accepted' WHERE id='order-route-evidence'",
    ).run();

    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,commission_rate_basis_points,commission_rate_version)
       VALUES ('allocation-route-evidence','order-route-evidence','allocation-route-evidence-key',
         'EGP',4000,100,50,40,10,'commission-split-v2-50-20-20-10',20,20,250,'commission-rate-v2-250bp')`,
    ).run();
    expect(() =>
      db.query(
        `INSERT INTO stockout_route_fulfilled_evidence
          (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
           receiving_product_id,receiving_merchant_id)
         VALUES ('evidence-before-fulfillment','route-1','order-route-evidence',
           'allocation-route-evidence','intent-evidence','canonical-1',
           'receiver-product-b','merchant-b')`,
      ).run(),
    ).toThrow(/fulfilled route evidence requires matching fulfilled order and allocation/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_route_fulfilled_evidence WHERE order_id='order-route-evidence'",
      ).get(),
    ).toEqual({ count: 0 });

    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('order-route-evidence-other','receiver-product-b','merchant-b','Other Customer','0123456788',
         'Other delivery address',1,4000,4000,4000,'EGP','fulfilled',NULL,'not_applicable',
         'canonical-1','order-route-evidence-other-key',NULL)`,
    ).run();
    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,commission_rate_basis_points,commission_rate_version)
       VALUES ('allocation-route-evidence-other','order-route-evidence-other','allocation-route-evidence-other-key',
         'EGP',4000,100,50,40,10,'commission-split-v2-50-20-20-10',20,20,250,'commission-rate-v2-250bp')`,
    ).run();

    db.query(
      "UPDATE orders SET status='fulfilled' WHERE id='order-route-evidence'",
    ).run();

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_fulfilled_evidence
          (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
           receiving_product_id,receiving_merchant_id)
         VALUES ('evidence-wrong-allocation','route-1','order-route-evidence',
           'allocation-route-evidence-other','intent-evidence','canonical-1',
           'receiver-product-b','merchant-b')`,
      ).run(),
    ).toThrow(/fulfilled route evidence requires matching fulfilled order and allocation/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_route_fulfilled_evidence WHERE id='evidence-wrong-allocation'",
      ).get(),
    ).toEqual({ count: 0 });

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_fulfilled_evidence
          (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
           receiving_product_id,receiving_merchant_id)
         VALUES ('evidence-wrong-recipient','route-1','order-route-evidence',
           'allocation-route-evidence','intent-evidence','canonical-1',
           'receiver-product-b','merchant-a')`,
      ).run(),
    ).toThrow(/fulfilled route evidence requires matching fulfilled order and allocation/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_route_fulfilled_evidence WHERE id='evidence-wrong-recipient'",
      ).get(),
    ).toEqual({ count: 0 });

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_fulfilled_evidence
          (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
           receiving_product_id,receiving_merchant_id)
         VALUES ('evidence-wrong-product','route-1','order-route-evidence',
           'allocation-route-evidence','intent-evidence','canonical-1',
           'origin-product','merchant-b')`,
      ).run(),
    ).toThrow(/fulfilled route evidence requires matching fulfilled order and allocation/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_route_fulfilled_evidence WHERE id='evidence-wrong-product'",
      ).get(),
    ).toEqual({ count: 0 });

    db.query(
      `INSERT INTO stockout_route_fulfilled_evidence
        (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id)
       VALUES ('evidence-route-1','route-1','order-route-evidence',
         'allocation-route-evidence','intent-evidence','canonical-1',
         'receiver-product-b','merchant-b')`,
    ).run();

    expect(
      db.query(
        "SELECT route_id,order_id,allocation_id,route_intent_id FROM stockout_route_fulfilled_evidence WHERE id='evidence-route-1'",
      ).get(),
    ).toEqual({
      route_id: "route-1",
      order_id: "order-route-evidence",
      allocation_id: "allocation-route-evidence",
      route_intent_id: "intent-evidence",
    });

    expect(() =>
      db.query(
        "UPDATE stockout_route_fulfilled_evidence SET receiving_merchant_id='merchant-a' WHERE id='evidence-route-1'",
      ).run(),
    ).toThrow(/fulfilled route evidence is immutable/);
    expect(() =>
      db.query(
        "DELETE FROM stockout_route_fulfilled_evidence WHERE id='evidence-route-1'",
      ).run(),
    ).toThrow(/fulfilled route evidence is append-only/);
  } finally {
    db.close();
  }
});


test("public route options keep earlier alternatives after the third route hides the origin", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    insertRoute(db, {
      id: "route-2",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 2,
      idempotencyKey: "route-idempotency-2",
    });
    markRouteNotified(db, "route-2");
    insertRoute(db, {
      id: "route-3",
      receivingProductId: "receiver-product-d",
      receivingMerchantId: "merchant-d",
      attemptNo: 3,
      idempotencyKey: "route-idempotency-3",
    });
    markRouteNotified(db, "route-3");
    db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='route-3'",
    ).run();

    const options = db.query(
      `SELECT r.id AS route_id
       FROM stockout_referral_routes r
       JOIN products receiving
         ON receiving.id=r.receiving_product_id
        AND receiving.owner_id=r.receiving_merchant_id
        AND receiving.status='active'
        AND receiving.deleted_at IS NULL
        AND receiving.stock>0
       JOIN products origin ON origin.id=r.original_product_id
       JOIN users original_owner
         ON original_owner.id=r.original_merchant_id
        AND original_owner.role='merchant'
       JOIN canonical_product_identities c
         ON c.id=r.canonical_product_id
        AND c.verification_status='verified'
       WHERE r.route_status IN ('restock_notified','listing_hidden')
         AND (
           r.route_status='listing_hidden'
           OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
           OR EXISTS (
             SELECT 1 FROM stockout_referral_routes terminal
             WHERE terminal.original_product_id=r.original_product_id
               AND terminal.route_status='listing_hidden'
           )
         )
       ORDER BY r.receiving_product_id, r.created_at DESC, r.attempt_no ASC`,
    ).all<{ route_id: string }>();

    expect(options.map((row) => row.route_id).sort()).toEqual([
      "route-1",
      "route-2",
      "route-3",
    ]);
  } finally {
    db.close();
  }
});


test("Budget Surplus migration preserves rows and supports referral remainder reasons", () => {
  const db = createDatabase(120);
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  try {
    db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('legacy-referral-surplus','allocation-1','referral',1,'EGP',
         'no_referral_attribution','legacy-referral-surplus-key')`,
    ).run();

    db.exec(readFileSync(
      join(migrationDir, "0121_budget_surplus_referral_remainder_reason.sql"),
      "utf8",
    ));

    expect(
      db.query(
        "SELECT id,amount_minor,reason FROM budget_surplus_entries WHERE id='legacy-referral-surplus'",
      ).get(),
    ).toEqual({
      id: "legacy-referral-surplus",
      amount_minor: 1,
      reason: "no_referral_attribution",
    });

    db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('referral-remainder-surplus','allocation-1','referral',1,'EGP',
         'referral_minor_unit_remainder','referral-remainder-surplus-key')`,
    ).run();

    expect(
      db.query(
        "SELECT COUNT(*) AS count, SUM(amount_minor) AS amount FROM budget_surplus_entries WHERE allocation_id='allocation-1' AND bucket_key='referral'",
      ).get(),
    ).toEqual({ count: 2, amount: 2 });

    expect(() =>
      db.query(
        `INSERT INTO budget_surplus_entries
          (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
         VALUES ('duplicate-remainder-surplus','allocation-1','referral',1,'EGP',
           'referral_minor_unit_remainder','duplicate-remainder-surplus-key')`,
      ).run(),
    ).toThrow();

    expect(() =>
      db.query(
        `INSERT INTO budget_surplus_entries
          (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
         VALUES ('wrong-bucket-remainder','allocation-2','association',1,'EGP',
           'referral_minor_unit_remainder','wrong-bucket-remainder-key')`,
      ).run(),
    ).toThrow(/reason does not match its source bucket/);

    db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('second-allocation-referral-surplus','allocation-2','referral',1,'EGP',
         'no_referral_attribution','second-allocation-referral-surplus-key')`,
    ).run();

    expect(() =>
      db.query(
        `INSERT INTO budget_surplus_entries
          (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
         VALUES ('over-cap-referral-remainder','allocation-2','referral',40,'EGP',
           'referral_minor_unit_remainder','over-cap-referral-remainder-key')`,
      ).run(),
    ).toThrow(/Budget Surplus referral amount exceeds unallocated referral share/);

    expect(() =>
      db.query(
        "UPDATE budget_surplus_entries SET amount_minor=2 WHERE id='legacy-referral-surplus'",
      ).run(),
    ).toThrow(/Budget Surplus entries are immutable/);
    expect(() =>
      db.query(
        "DELETE FROM budget_surplus_entries WHERE id='legacy-referral-surplus'",
      ).run(),
    ).toThrow(/Budget Surplus entries cannot be deleted/);
  } finally {
    db.close();
  }
});


test("referral reserve reclassification schema stays held until destinations reconcile", () => {
  const db = createDatabase();

  try {
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('order-reserve-reclass','receiver-product-b','merchant-b','Test Customer','0123456789',
         'Test delivery address',1,4000,4000,4000,'EGP','accepted',NULL,'not_applicable',
         'canonical-1','order-reserve-reclass-key',NULL)`,
    ).run();

    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,
         referral_tree_share_minor,transaction_referral_share_minor,commission_rate_basis_points,commission_rate_version)
       VALUES ('allocation-reserve-reclass','order-reserve-reclass','allocation-reserve-reclass-key',
         'EGP',4000,100,50,40,10,'commission-split-v2-50-20-20-10',20,20,250,'commission-rate-v2-250bp')`,
    ).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reserve-reclass'").run();
    db.query(
      `INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason)
       VALUES ('reserve-reclass','allocation-reserve-reclass','referral',40,'held_for_review')`,
    ).run();

    db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot)
       VALUES ('settlement-reclass','allocation-reserve-reclass','order-reserve-reclass',
         'reserve-reclass','settlement-reclass-key','EGP','{"source":"verified-test-fixture"}')`,
    ).run();

    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
       VALUES ('reclass-tree','settlement-reclass','allocation-reserve-reclass','reserve-reclass',
         'referral_tree','referral_tree_reward','missing-tree-reward',20,'EGP','reclass-tree-key')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
       VALUES ('reclass-transaction','settlement-reclass','allocation-reserve-reclass','reserve-reclass',
         'transaction_referral','transaction_referral_reward','missing-transaction-reward',20,'EGP','reclass-transaction-key')`,
    ).run();

    expect(() =>
      db.query(
        "UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id='settlement-reclass'",
      ).run(),
    ).toThrow(/referral settlement requires complete conserved held destinations/);
    expect(
      db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-reclass'").get(),
    ).toEqual({ status: "preparing" });

    expect(() =>
      db.query(
        `INSERT INTO commission_reserve_reclassifications
          (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
           destination_id,amount_minor,currency,idempotency_key)
         VALUES ('reclass-tree-over-cap','settlement-reclass','allocation-reserve-reclass','reserve-reclass',
           'referral_tree','referral_tree_reward','another-missing-tree-reward',1,'EGP','reclass-tree-over-cap-key')`,
      ).run(),
    ).toThrow(/referral reserve reclassification source, component cap, or destination identity is invalid/);

    expect(() =>
      db.query(
        "UPDATE commission_reserve_reclassifications SET amount_minor=19 WHERE id='reclass-tree'",
      ).run(),
    ).toThrow(/referral reserve reclassification facts are immutable/);
    expect(() =>
      db.query("DELETE FROM commission_reserve_reclassifications WHERE id='reclass-tree'").run(),
    ).toThrow(/referral reserve reclassifications are append-only/);
    expect(() =>
      db.query(
        "UPDATE commission_referral_settlements SET attribution_snapshot='{}' WHERE id='settlement-reclass'",
      ).run(),
    ).toThrow(/referral settlement header facts are immutable/);
    expect(() =>
      db.query("DELETE FROM commission_referral_settlements WHERE id='settlement-reclass'").run(),
    ).toThrow(/referral settlement records are append-only/);
  } finally {
    db.close();
  }
});


test("full referral reserve can be atomically reclassified to exact held reward destinations", () => {
  const db = createDatabase();

  try {
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('order-reserve-reclass-success','receiver-product-b','merchant-b','Test Customer','0123456789',
         'Test delivery address',1,4000,4000,4000,'EGP','accepted',NULL,'not_applicable',
         'canonical-1','order-reserve-reclass-success-key',NULL)`,
    ).run();

    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,
         referral_tree_share_minor,transaction_referral_share_minor,commission_rate_basis_points,commission_rate_version)
       VALUES ('allocation-reserve-reclass-success','order-reserve-reclass-success',
         'allocation-reserve-reclass-success-key','EGP',4000,100,50,40,10,
         'commission-split-v2-50-20-20-10',20,20,250,'commission-rate-v2-250bp')`,
    ).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reserve-reclass-success'").run();
    db.query(
      `INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason)
       VALUES ('reserve-reclass-success','allocation-reserve-reclass-success','referral',40,'held_for_review')`,
    ).run();

    db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot)
       VALUES ('settlement-reclass-success','allocation-reserve-reclass-success',
         'order-reserve-reclass-success','reserve-reclass-success',
         'settlement-reclass-success-key','EGP','{"source":"verified-test-fixture"}')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
       VALUES ('reclass-tree-success','settlement-reclass-success','allocation-reserve-reclass-success',
         'reserve-reclass-success','referral_tree','referral_tree_reward',
         'tree-reward-reclass-success',20,'EGP','reclass-tree-success-key')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
       VALUES ('reclass-transaction-success','settlement-reclass-success','allocation-reserve-reclass-success',
         'reserve-reclass-success','transaction_referral','transaction_referral_reward',
         'transaction-reward-reclass-success',20,'EGP','reclass-transaction-success-key')`,
    ).run();

    db.query(
      `INSERT INTO referral_tree_rewards
        (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
         amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence)
       VALUES ('tree-reward-reclass-success','allocation-reserve-reclass-success',
         'order-reserve-reclass-success','merchant-a','merchant-b',0,20,'EGP',
         'referral-tree-v1-parent-half-child','{"ancestry":["merchant-a","merchant-b"]}',
         '{"source":"verified-test-fixture"}')`,
    ).run();
    db.query(
      `INSERT INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot)
       VALUES ('transaction-reward-reclass-success','allocation-reserve-reclass-success',
         'order-reserve-reclass-success','merchant-c','merchant-b',20,'EGP',
         'transaction-referral-v1','{"source":"verified-test-fixture"}')`,
    ).run();

    db.query(
      "UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id='settlement-reclass-success'",
    ).run();

    expect(
      db.query("SELECT status FROM commission_referral_settlements WHERE id='settlement-reclass-success'").get(),
    ).toEqual({ status: "committed" });
    expect(
      db.query("SELECT amount_minor,status FROM commission_reserves WHERE id='reserve-reclass-success'").get(),
    ).toEqual({ amount_minor: 40, status: "reserved" });
    expect(
      db.query(
        `SELECT
           (SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id='allocation-reserve-reclass-success') AS tree_minor,
           (SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id='allocation-reserve-reclass-success') AS transaction_minor,
           (SELECT SUM(amount_minor) FROM commission_reserve_reclassifications WHERE settlement_id='settlement-reclass-success') AS reclassified_minor`,
      ).get(),
    ).toEqual({ tree_minor: 20, transaction_minor: 20, reclassified_minor: 40 });

    expect(() =>
      db.query(
        `INSERT INTO transaction_referral_rewards
          (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
           amount_minor,currency,rule_version,eligibility_snapshot)
         VALUES ('transaction-reward-after-commit','allocation-reserve-reclass-success',
           'order-reserve-reclass-success','merchant-d','merchant-b',1,'EGP',
           'transaction-referral-v1','{"source":"late-write"}')`,
      ).run(),
    ).toThrow(/requires an exact reserve reclassification|exceed the aggregate referral share/);
  } finally {
    db.close();
  }
});

test("fulfilled sales for a different canonical product cannot qualify a stockout route", () => {
  const db = createDatabase();

  try {
    db.query(`
      INSERT INTO canonical_product_identities
        (id, brand, model, condition, canonical_key, verification_status, verified_at)
      VALUES ('canonical-different-sales', 'Fixture', 'Different Product', 'new',
        'fixture-different-product', 'verified', '2026-10-28T00:00:00Z')
    `).run();
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id)
      VALUES ('origin-different-sales', 'merchant-a', 'Different Origin', 100, 0, 'active', 'canonical-different-sales')
    `).run();
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id)
      VALUES ('receiver-different-sales', 'merchant-b', 'Different Receiver', 100, 4, 'active', 'canonical-different-sales')
    `).run();

    // The fixture already has three fulfilled orders, but all belong to canonical-1.
    expect(() =>
      insertRoute(db, {
        id: "route-wrong-canonical-sales",
        originalProductId: "origin-different-sales",
        receivingProductId: "receiver-different-sales",
        canonicalProductId: "canonical-different-sales",
        idempotencyKey: "route-wrong-canonical-sales-key",
      }),
    ).toThrow();

    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE id='route-wrong-canonical-sales'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("fulfilled sales by another merchant cannot qualify the origin merchant's stockout route", () => {
  const db = createDatabase();

  try {
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id)
      VALUES ('origin-other-merchant', 'merchant-c', 'Other Merchant Origin', 100, 0, 'active', 'canonical-1')
    `).run();

    expect(() =>
      insertRoute(db, {
        id: "route-other-merchant-sales",
        originalProductId: "origin-other-merchant",
        originalMerchantId: "merchant-c",
        idempotencyKey: "route-other-merchant-sales-key",
      }),
    ).toThrow();

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE id='route-other-merchant-sales'",
      ).get(),
    ).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("canonical fulfilled sales across the origin merchant's matching listings qualify after migration 0124", () => {
  const db = createDatabase();

  try {
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id)
      VALUES ('origin-same-canonical-alt', 'merchant-a', 'Origin Alt Listing', 100, 0, 'active', 'canonical-1')
    `).run();

    // The three fulfilled orders are attached to origin-product, a different
    // listing owned by the same merchant with the exact same canonical identity.
    insertRoute(db, {
      id: "route-canonical-sales-across-listings",
      originalProductId: "origin-same-canonical-alt",
      idempotencyKey: "route-canonical-sales-across-listings-key",
    });

    expect(db.query(
      "SELECT id, route_status FROM stockout_referral_routes WHERE id='route-canonical-sales-across-listings'",
    ).get()).toEqual({ id: "route-canonical-sales-across-listings", route_status: "created" });
  } finally {
    db.close();
  }
});

test("canonical stockout route still rejects a manufacturing year that differs from verified identity", () => {
  const db = createDatabase();

  try {
    expect(() =>
      insertRoute(db, {
        id: "route-wrong-manufacturing-year",
        manufacturingYear: "2024",
        idempotencyKey: "route-wrong-manufacturing-year-key",
      }),
    ).toThrow(/matching verified manufacturing year/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE id='route-wrong-manufacturing-year'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("durable stockout notification recipient cannot be reassigned", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");

    expect(() =>
      db.query(
        "UPDATE user_notifications SET user_id='merchant-c' WHERE id='test-notification-route-1-0'",
      ).run(),
    ).toThrow(/stockout notification audit fields are immutable/);

    expect(
      db.query(
        "SELECT user_id, route_id, kind FROM user_notifications WHERE id='test-notification-route-1-0'",
      ).get(),
    ).toEqual({
      user_id: "merchant-a",
      route_id: "route-1",
      kind: "stockout_referral",
    });
  } finally {
    db.close();
  }
});


test("durable stockout notification content is immutable but read state can change", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");

    expect(() =>
      db.query(
        "UPDATE user_notifications SET message='rewritten audit evidence' WHERE id='test-notification-route-1-0'",
      ).run(),
    ).toThrow(/stockout notification audit fields are immutable/);

    expect(() =>
      db.query(
        "UPDATE user_notifications SET title='rewritten title' WHERE id='test-notification-route-1-0'",
      ).run(),
    ).toThrow(/stockout notification audit fields are immutable/);

    db.query(
      "UPDATE user_notifications SET read_at=datetime('now') WHERE id='test-notification-route-1-0'",
    ).run();

    expect(
      db.query(
        "SELECT title, message, read_at FROM user_notifications WHERE id='test-notification-route-1-0'",
      ).get(),
    ).toMatchObject({
      title: "Stockout referral",
      message: "Test notification",
    });
    expect(
      db.query(
        "SELECT read_at FROM user_notifications WHERE id='test-notification-route-1-0'",
      ).get(),
    ).not.toEqual({ read_at: null });
  } finally {
    db.close();
  }
});

test("durable stockout notification audit evidence cannot be deleted", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");

    expect(() =>
      db.query(
        "DELETE FROM user_notifications WHERE id='test-notification-route-1-0'",
      ).run(),
    ).toThrow(/stockout notification audit evidence cannot be deleted/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM user_notifications WHERE route_id='route-1' AND kind='stockout_referral'",
      ).get(),
    ).toEqual({ count: 2 });
  } finally {
    db.close();
  }
});


test("unrelated notifications remain editable and cannot be reclassified as stockout audit evidence", () => {
  const db = createDatabase();

  try {
    insertRoute(db);
    db.query(
      `INSERT INTO user_notifications
        (id,user_id,kind,title,message)
       VALUES ('general-notification','merchant-a','general','Original title','Original message')`,
    ).run();

    expect(() =>
      db.query(
        `UPDATE user_notifications
         SET title='Updated title', message='Updated message'
         WHERE id='general-notification'`,
      ).run(),
    ).not.toThrow();

    expect(
      db.query(
        "SELECT title, message FROM user_notifications WHERE id='general-notification'",
      ).get(),
    ).toEqual({ title: "Updated title", message: "Updated message" });

    expect(() =>
      db.query(
        `UPDATE user_notifications
         SET kind='stockout_referral', route_id='route-1'
         WHERE id='general-notification'`,
      ).run(),
    ).toThrow(/stockout notification audit fields are immutable/);

    expect(
      db.query(
        "SELECT kind, route_id FROM user_notifications WHERE id='general-notification'",
      ).get(),
    ).toEqual({ kind: "general", route_id: null });
  } finally {
    db.close();
  }
});


test("sequential route chain preserves order-specific terminal snapshot when a later hop is appended", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-a','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','chain-key-a')
    `).run();

    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('hop-a-b','chain-a',1,NULL,'origin-product','merchant-a',
              'receiver-product','merchant-b','canonical-1','2025','merchant-a','manual','hop-key-a-b',0,0)
    `).run();
    insertRoute(db, {
      id: "legacy-route-b",
      idempotencyKey: "legacy-route-b-key",
    });
    db.query("UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='legacy-route-b'").run();
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('legacy-route-b','chain-a','hop-a-b')
    `).run();
    insertFulfilledSales(db, "merchant-b", "receiver-product", "receiver-b-sales");

    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES ('order-terminal-b','receiver-product','merchant-b','Test Customer',
              '0400000000','Test Address',1,4000,4000,4000,'EGP',
              'canonical-1','order-terminal-b-key','pending')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
      VALUES ('intent-b','legacy-route-b','order-terminal-b','order-terminal-b-key',
              'origin-product','merchant-a','receiver-product','merchant-b','canonical-1','2025')
    `).run();

    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-b','order-terminal-b','chain-a','hop-a-b',1,
              'origin-product','merchant-a','canonical-1','2025','order-route-snapshot:order-terminal-b-key')
    `).run();

    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-terminal-b',1,'snapshot-b','chain-a','hop-a-b')
    `).run();

    expect(db.query(`SELECT ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS complete FROM orders o WHERE o.id='order-terminal-b'`).get())
      .toEqual({ complete: 1 });

    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES ('order-wrong-snapshot-key','receiver-product','merchant-b','Wrong Key Customer',
              '01000000004','Wrong Key Address',1,4000,4000,4000,'EGP',
              'canonical-1','order-wrong-snapshot-key','pending')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
      VALUES ('intent-wrong-snapshot-key','legacy-route-b','order-wrong-snapshot-key','order-wrong-snapshot-key',
              'origin-product','merchant-a','receiver-product','merchant-b','canonical-1','2025')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-wrong-key','order-wrong-snapshot-key','chain-a','hop-a-b',1,
              'origin-product','merchant-a','canonical-1','2025','wrong-snapshot-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-wrong-snapshot-key',1,'snapshot-wrong-key','chain-a','hop-a-b')
    `).run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS complete FROM orders o WHERE o.id='order-wrong-snapshot-key'`).get())
      .toEqual({ complete: 0 });

    // Even a structurally complete snapshot is not replay evidence unless it is
    // bound to the exact immutable route intent and legacy-hop compatibility link.
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES ('order-orphan-route','receiver-product','merchant-b','Orphan Customer',
              '01000000003','Orphan Address',1,4000,4000,4000,'EGP',
              'canonical-1','order-orphan-route-key','pending')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-orphan-route','order-orphan-route','chain-a','hop-a-b',1,
              'origin-product','merchant-a','canonical-1','2025','order-route-snapshot:order-orphan-route-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-orphan-route',1,'snapshot-orphan-route','chain-a','hop-a-b')
    `).run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS complete FROM orders o WHERE o.id='order-orphan-route'`).get())
      .toEqual({ complete: 0 });

    // A header without its exact ordered child-hop set must not pass replay readback.
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES ('order-incomplete-snapshot','receiver-product','merchant-b','Third Customer',
              '01000000002','Third Address',1,4000,4000,4000,'EGP',
              'canonical-1','order-incomplete-snapshot-key','pending')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-incomplete','order-incomplete-snapshot','chain-a','hop-a-b',1,
              'origin-product','merchant-a','canonical-1','2025','order-route-snapshot:order-incomplete-snapshot-key')
    `).run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS complete FROM orders o WHERE o.id='order-incomplete-snapshot'`).get())
      .toEqual({ complete: 0 });

    // The receiving merchant B now has no stock and may append the next hop.
    db.query("UPDATE products SET stock=0 WHERE id='receiver-product'").run();
    insertRoute(db, {
      id: "legacy-route-c",
      originalProductId: "receiver-product",
      originalMerchantId: "merchant-b",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      idempotencyKey: "legacy-route-c-key",
    });
    db.query("UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id='legacy-route-c'").run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('hop-b-c','chain-a',2,'hop-a-b','receiver-product','merchant-b',
              'receiver-product-c','merchant-c','canonical-1','2025','merchant-b','system_recommended','hop-key-b-c',0,0)
    `).run();
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('legacy-route-c','chain-a','hop-b-c')
    `).run();

    expect(db.query(`
      SELECT sequence_no,hop_id FROM stockout_route_order_snapshot_hops
      WHERE order_id='order-terminal-b' ORDER BY sequence_no
    `).all()).toEqual([{ sequence_no: 1, hop_id: "hop-a-b" }]);

    // A later order may terminate at C without changing the earlier order's B snapshot.
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES ('order-terminal-c','receiver-product-c','merchant-c','Second Customer',
              '01000000001','Second Address',1,10000,10000,10000,'EGP',
              'canonical-1','order-terminal-c-key','pending')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
      VALUES ('intent-c','legacy-route-c','order-terminal-c','order-terminal-c-key',
              'receiver-product','merchant-b','receiver-product-c','merchant-c','canonical-1','2025')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-c','order-terminal-c','chain-a','hop-b-c',2,
              'origin-product','merchant-a','canonical-1','2025','order-route-snapshot:order-terminal-c-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-terminal-c',1,'snapshot-c','chain-a','hop-a-b')
    `).run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS complete FROM orders o WHERE o.id='order-terminal-c'`).get())
      .toEqual({ complete: 0 });


    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-terminal-c',2,'snapshot-c','chain-a','hop-b-c')
    `).run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS complete FROM orders o WHERE o.id='order-terminal-c'`).get())
      .toEqual({ complete: 1 });


    expect(db.query(`
      SELECT COUNT(*) AS count FROM stockout_route_order_snapshot_hops
      WHERE order_id='order-terminal-b'
    `).get()).toEqual({ count: 1 });
    expect(db.query(`
      SELECT COUNT(*) AS count FROM stockout_route_order_snapshot_hops
      WHERE order_id='order-terminal-c'
    `).get()).toEqual({ count: 2 });

    // Simulate persisted corruption below the normal append-only/insert guards:
    // the child rows still cover sequences 1..2, but point to the opposite hop IDs.
    // Replay evidence must validate hop identity against its own sequence, not counts alone.
    db.exec("DROP TRIGGER trg_stockout_route_snapshot_hop_no_delete");
    db.exec("DROP TRIGGER trg_stockout_route_snapshot_hop_valid_insert");
    db.query("DELETE FROM stockout_route_order_snapshot_hops WHERE order_id='order-terminal-c'").run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-terminal-c',1,'snapshot-c','chain-a','hop-b-c')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-terminal-c',2,'snapshot-c','chain-a','hop-a-b')
    `).run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS complete FROM orders o WHERE o.id='order-terminal-c'`).get())
      .toEqual({ complete: 0 });

    // The independent fulfillment-evidence trigger must reject the same corrupted
    // child lineage, even if a caller bypasses normal snapshot child write guards.
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-terminal-c'").run();
    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,
         referral_tree_share_minor,transaction_referral_share_minor,
         commission_rate_basis_points,commission_rate_version)
      VALUES ('allocation-terminal-c','order-terminal-c','allocation-terminal-c-key',
              'EGP',10000,250,125,100,25,'commission-split-v2-50-20-20-10',
              50,50,250,'commission-rate-v2-250bp')
    `).run();
    expect(() => db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('fulfillment-terminal-c-corrupt','snapshot-c','order-terminal-c',
              'allocation-terminal-c','chain-a','hop-b-c',2)
    `).run()).toThrow(/exact complete order route snapshot and allocation/);

    // Restore the exact child order, then corrupt the immutable hop's parent
    // pointer beneath its normal trigger. Replay must independently reject a cycle.
    db.query("DELETE FROM stockout_route_order_snapshot_hops WHERE order_id='order-terminal-c'").run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-terminal-c',1,'snapshot-c','chain-a','hop-a-b')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-terminal-c',2,'snapshot-c','chain-a','hop-b-c')
    `).run();
    db.exec("DROP TRIGGER trg_stockout_route_hop_immutable");
    db.query("UPDATE stockout_route_hops SET parent_hop_id='hop-b-c' WHERE id='hop-b-c'").run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL} AS complete FROM orders o WHERE o.id='order-terminal-c'`).get())
      .toEqual({ complete: 0 });

    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-terminal-b'").run();
    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,commission_rate_basis_points,commission_rate_version)
      VALUES ('allocation-terminal-b','order-terminal-b','allocation-terminal-b-key',
              'EGP',4000,100,50,40,10,'commission-split-v2-50-20-20-10',20,20,250,'commission-rate-v2-250bp')
    `).run();

    db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('fulfillment-terminal-b','snapshot-b','order-terminal-b',
              'allocation-terminal-b','chain-a','hop-a-b',1)
    `).run();

    expect(db.query(`
      SELECT COUNT(*) AS count FROM stockout_route_order_snapshot_hops
      WHERE order_id='order-terminal-b'
    `).get()).toEqual({ count: 1 });
    expect(db.query(`
      SELECT COUNT(*) AS count FROM stockout_route_order_fulfillment_evidence
      WHERE order_id='order-terminal-b'
    `).get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("sequential route chain rejects wrong parent, skipped sequence, repeated receiver, and fourth hop", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-guards','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','chain-guards-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('guard-hop-1','chain-guards',1,NULL,'origin-product','merchant-a',
              'receiver-product','merchant-b','canonical-1','2025','merchant-a','manual','guard-hop-1-key',0,0)
    `).run();

    db.query("UPDATE products SET stock=0 WHERE id='receiver-product'").run();

    expect(() => db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('guard-hop-skipped','chain-guards',3,'guard-hop-1',
              'receiver-product','merchant-b','receiver-product-c','merchant-c',
              'canonical-1','2025','merchant-b','manual','guard-hop-skipped-key',0,0)
    `).run()).toThrow(/exact previous receiver/);

    expect(() => db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('guard-hop-wrong-parent','chain-guards',2,'missing-parent',
              'receiver-product','merchant-b','receiver-product-c','merchant-c',
              'canonical-1','2025','merchant-b','manual','guard-hop-wrong-parent-key',0,0)
    `).run()).toThrow();

    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('guard-hop-2','chain-guards',2,'guard-hop-1',
              'receiver-product','merchant-b','receiver-product-c','merchant-c',
              'canonical-1','2025','merchant-b','manual','guard-hop-2-key',0,0)
    `).run();

    db.query("UPDATE products SET stock=0 WHERE id='receiver-product-c'").run();

    expect(() => db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('guard-hop-repeat','chain-guards',3,'guard-hop-2',
              'receiver-product-c','merchant-c','receiver-product','merchant-b',
              'canonical-1','2025','merchant-c','manual','guard-hop-repeat-key',0,0)
    `).run()).toThrow();

    expect(() => db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('guard-hop-four','chain-guards',4,'guard-hop-2',
              'receiver-product-c','merchant-c','receiver-product-d','merchant-d',
              'canonical-1','2025','merchant-c','manual','guard-hop-four-key',0,0)
    `).run()).toThrow();
  } finally {
    db.close();
  }
});

test("order route snapshots reject mutation and fulfillment without the complete ordered hop set", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-snapshot-guard','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','chain-snapshot-guard-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('snapshot-guard-hop','chain-snapshot-guard',1,NULL,
              'origin-product','merchant-a','receiver-product','merchant-b',
              'canonical-1','2025','merchant-a','manual','snapshot-guard-hop-key',0,0)
    `).run();
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES ('snapshot-guard-order','receiver-product','merchant-b','Test Customer',
              '0400000000','Test Address',1,4000,4000,4000,'EGP',
              'canonical-1','snapshot-guard-order-key','pending')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-guard-header','snapshot-guard-order','chain-snapshot-guard',
              'snapshot-guard-hop',1,'origin-product','merchant-a',
              'canonical-1','2025','snapshot-guard-header-key')
    `).run();

    // A snapshot cannot claim a different root product even when its terminal hop is valid.
    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES ('snapshot-guard-wrong-root-order','receiver-product','merchant-b','Test Customer',
              '01000000000','Test Address',1,10000,10000,10000,'EGP',
              'canonical-1','snapshot-guard-wrong-root-order-key','pending')
    `).run();
    expect(() => db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-guard-wrong-root-header','snapshot-guard-wrong-root-order',
              'chain-snapshot-guard','snapshot-guard-hop',1,'receiver-product','merchant-a',
              'canonical-1','2025','snapshot-guard-wrong-root-header-key')
    `).run()).toThrow(/complete verified route terminal/);

        db.query("UPDATE orders SET status='fulfilled' WHERE id='snapshot-guard-order'").run();
    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,commission_rate_basis_points,commission_rate_version)
      VALUES ('snapshot-guard-allocation','snapshot-guard-order',
              'snapshot-guard-allocation-key','EGP',4000,100,50,40,10,'commission-split-v2-50-20-20-10',20,20,250,'commission-rate-v2-250bp')
    `).run();

    expect(() => db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('snapshot-guard-evidence','snapshot-guard-header',
              'snapshot-guard-order','snapshot-guard-allocation',
              'chain-snapshot-guard','snapshot-guard-hop',1)
    `).run()).toThrow(/complete order route snapshot and allocation/);

    expect(() => db.query(`
      UPDATE stockout_route_order_snapshots SET hop_count=2
      WHERE id='snapshot-guard-header'
    `).run()).toThrow(/snapshot is immutable/);
  } finally {
    db.close();
  }
});


test("legacy route compatibility link binds only the exact verified sequential hop", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-legacy-link','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','chain-legacy-link-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('legacy-link-hop','chain-legacy-link',1,NULL,
              'origin-product','merchant-a','receiver-product','merchant-b',
              'canonical-1','2025','merchant-a','manual','legacy-link-hop-key',0,0)
    `).run();

    insertRoute(db, { id: "legacy-route-match", idempotencyKey: "legacy-route-match-key" });
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('legacy-route-match','chain-legacy-link','legacy-link-hop')
    `).run();
    markRouteNotified(db, "legacy-route-match");

    insertRoute(db, {
      id: "legacy-route-mismatch",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 2,
      idempotencyKey: "legacy-route-mismatch-key",
    });
    expect(() => db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('legacy-route-mismatch','chain-legacy-link','legacy-link-hop')
    `).run()).toThrow(/exact sequential hop/);
  } finally {
    db.close();
  }
});


test("third sequential chain hop hides the original root listing even when each legacy source attempt is one", () => {
  const db = createDatabase();
  try {
    insertFulfilledSales(db,"merchant-b","receiver-product","merchant-b-sales");
    insertFulfilledSales(db,"merchant-c","receiver-product-c","merchant-c-sales");

    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-three-hop','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','chain-three-hop-key')
    `).run();

    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('three-hop-1','chain-three-hop',1,NULL,'origin-product','merchant-a',
              'receiver-product','merchant-b','canonical-1','2025','merchant-a','manual','three-hop-1-key',0,0)
    `).run();
    insertRoute(db,{id:"three-hop-route-1",idempotencyKey:"three-hop-route-1-key"});
    markRouteNotified(db,"three-hop-route-1");
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('three-hop-route-1','chain-three-hop','three-hop-1')
    `).run();

    db.query("UPDATE products SET stock=0 WHERE id='receiver-product'").run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('three-hop-2','chain-three-hop',2,'three-hop-1',
              'receiver-product','merchant-b','receiver-product-c','merchant-c',
              'canonical-1','2025','merchant-b','manual','three-hop-2-key',0,0)
    `).run();
    insertRoute(db,{
      id:"three-hop-route-2",
      originalProductId:"receiver-product",
      originalMerchantId:"merchant-b",
      receivingProductId:"receiver-product-c",
      receivingMerchantId:"merchant-c",
      attemptNo:1,
      idempotencyKey:"three-hop-route-2-key",
    });
    markRouteNotified(db,"three-hop-route-2");
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('three-hop-route-2','chain-three-hop','three-hop-2')
    `).run();

    db.query("UPDATE products SET stock=0 WHERE id='receiver-product-c'").run();
    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('three-hop-3','chain-three-hop',3,'three-hop-2',
              'receiver-product-c','merchant-c','receiver-product-d','merchant-d',
              'canonical-1','2025','merchant-c','system_recommended','three-hop-3-key',0,0)
    `).run();
    insertRoute(db,{
      id:"three-hop-route-3",
      originalProductId:"receiver-product-c",
      originalMerchantId:"merchant-c",
      receivingProductId:"receiver-product-d",
      receivingMerchantId:"merchant-d",
      attemptNo:1,
      idempotencyKey:"three-hop-route-3-key",
    });
    markRouteNotified(db,"three-hop-route-3");
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('three-hop-route-3','chain-three-hop','three-hop-3')
    `).run();

    expect(() => db.query(`
      UPDATE stockout_referral_routes
      SET route_status='listing_hidden'
      WHERE id='three-hop-route-3' AND route_status='restock_notified'
    `).run()).not.toThrow();

    expect(db.query(`
      SELECT route_status,attempt_no FROM stockout_referral_routes
      WHERE id='three-hop-route-3'
    `).get()).toEqual({ route_status:"listing_hidden",attempt_no:1 });
    expect(db.query(`
      SELECT status,deleted_at,stock FROM products WHERE id='origin-product'
    `).get()).toMatchObject({ status:"paused",stock:0 });
    expect(db.query(`
      SELECT status FROM products WHERE id='receiver-product-c'
    `).get()).toEqual({ status:"active" });
  } finally {
    db.close();
  }
});


test("a product cannot start or join a second route chain", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('exclusive-chain-a','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','exclusive-chain-a-key')
    `).run();

    db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('exclusive-hop-a-b','exclusive-chain-a',1,NULL,
              'origin-product','merchant-a','receiver-product','merchant-b',
              'canonical-1','2025','merchant-a','manual','exclusive-hop-a-b-key',0,0)
    `).run();

    expect(() => db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('exclusive-chain-b','receiver-product','merchant-b','canonical-1','2025',0,'merchant-b','manual','exclusive-chain-b-key')
    `).run()).toThrow(/already belongs to another chain/);

    db.query("UPDATE products SET stock=0 WHERE id='receiver-product-c'").run();
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('exclusive-chain-c','receiver-product-c','merchant-c','canonical-1','2025',0,'merchant-c','manual','exclusive-chain-c-key')
    `).run();

    expect(() => db.query(`
      INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('exclusive-hop-c-b','exclusive-chain-c',1,NULL,
              'receiver-product-c','merchant-c','receiver-product','merchant-b',
              'canonical-1','2025','merchant-c','manual','exclusive-hop-c-b-key',0,0)
    `).run()).toThrow(/cannot fork across chains/);

    expect(db.query("SELECT COUNT(*) AS count FROM stockout_route_chains").get())
      .toEqual({ count: 2 });
    expect(db.query("SELECT COUNT(*) AS count FROM stockout_route_hops").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});


test("0166 rejects INSERT OR REPLACE for referral ancestry and stockout route source facts", () => {
  const db = createDatabase();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    insertRoute(db);

    expect(() => db.query(`INSERT OR REPLACE INTO stockout_referral_routes
      SELECT 'route-replacement',original_product_id,original_merchant_id,
        receiving_product_id,receiving_merchant_id,canonical_product_id,
        manufacturing_year,confirmed_fulfilled_sales,identity_verified,
        original_stock_at_route,attempt_no,idempotency_key,route_status,created_at,
        source_restock_epoch,receiving_restock_epoch
      FROM stockout_referral_routes WHERE id='route-1'`).run())
      .toThrow(/stockout route identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO stockout_referral_routes
      SELECT id,original_product_id,original_merchant_id,receiving_product_id,
        receiving_merchant_id,canonical_product_id,manufacturing_year,
        confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
        attempt_no,idempotency_key,route_status,created_at,
        source_restock_epoch,receiving_restock_epoch
      FROM stockout_referral_routes WHERE id='route-1'`).run())
      .toThrow(/stockout route identities cannot be replaced/);

    db.query(`INSERT INTO stockout_route_chains
      (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
       root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('replace-chain','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','replace-chain-key')`).run();

    expect(() => db.query(`INSERT OR REPLACE INTO stockout_route_chains
      SELECT 'chain-replacement',root_product_id,root_merchant_id,canonical_product_id,
        manufacturing_year,created_by_user_id,creation_source,idempotency_key,created_at,root_restock_epoch
      FROM stockout_route_chains WHERE id='replace-chain'`).run())
      .toThrow(/stockout route chain identities cannot be replaced/);

    db.query(`INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
       receiving_product_id,receiving_merchant_id,canonical_product_id,
       manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('replace-hop','replace-chain',1,NULL,'origin-product','merchant-a',
        'receiver-product','merchant-b','canonical-1','2025','merchant-a','manual',
        'replace-hop-key',0,0)`).run();

    expect(() => db.query(`INSERT OR REPLACE INTO stockout_route_hops
      SELECT 'hop-replacement',chain_id,sequence_no,parent_hop_id,source_product_id,
        source_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,
        manufacturing_year,actor_user_id,creation_source,idempotency_key,created_at,source_restock_epoch,receiving_restock_epoch
      FROM stockout_route_hops WHERE id='replace-hop'`).run())
      .toThrow(/stockout route hop identities cannot be replaced/);

    db.query(`INSERT INTO user_notifications
      (id,user_id,kind,route_id,title,message)
      VALUES ('replace-notification','merchant-a','stockout_referral','route-1',
        'Stockout route','A route notification fixture')`).run();
    expect(() => db.query(`INSERT OR REPLACE INTO user_notifications
      (id,user_id,kind,route_id,title,message)
      SELECT 'notification-replacement',user_id,kind,route_id,title,message
      FROM user_notifications WHERE id='replace-notification'`).run())
      .toThrow(/stockout notification audit identities cannot be replaced/);

    const referralCode = db.query(
      "SELECT referral_code FROM user_referral_codes WHERE user_id='merchant-a'",
    ).get() as { referral_code: string };
    expect(() => db.query(`INSERT OR REPLACE INTO user_referral_codes
      (user_id,referral_code,status,created_at)
      SELECT 'merchant-d',referral_code,status,created_at
      FROM user_referral_codes WHERE user_id='merchant-a'`).run())
      .toThrow(/referral code identities cannot be replaced/);

    db.query(`INSERT INTO referral_tree_edges
      (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence)
      VALUES ('replace-edge','merchant-a','merchant-b',?,'held','test-evidence')`)
      .run(referralCode.referral_code);

    expect(() => db.query(`INSERT OR REPLACE INTO referral_tree_edges
      SELECT 'edge-replacement',parent_user_id,child_user_id,referral_code_snapshot,
        status,verification_evidence,rule_version,created_at,verified_at
      FROM referral_tree_edges WHERE id='replace-edge'`).run())
      .toThrow(/referral ancestry edge identities cannot be replaced/);

    expect(db.query("SELECT id,attempt_no FROM stockout_referral_routes").all())
      .toEqual([{ id: "route-1", attempt_no: 1 }]);
    expect(db.query("SELECT id,sequence_no FROM stockout_route_hops").all())
      .toEqual([{ id: "replace-hop", sequence_no: 1 }]);
    expect(db.query("SELECT id,child_user_id FROM referral_tree_edges").all())
      .toEqual([{ id: "replace-edge", child_user_id: "merchant-b" }]);
    expect(db.query("SELECT user_id,referral_code FROM user_referral_codes WHERE user_id='merchant-a'").get())
      .toEqual({ user_id: "merchant-a", referral_code: referralCode.referral_code });

    const replaceGuards = db.query(`
      SELECT name FROM sqlite_schema
      WHERE type='trigger' AND name IN (
        'trg_user_referral_codes_no_replace',
        'trg_referral_tree_edges_no_replace',
        'trg_stockout_referral_routes_no_replace',
        'trg_stockout_route_order_intents_no_replace',
        'trg_stockout_route_fulfilled_evidence_no_replace',
        'trg_stockout_route_chains_no_replace',
        'trg_stockout_route_hops_no_replace',
        'trg_stockout_route_legacy_hop_links_no_replace',
        'trg_stockout_route_order_snapshots_no_replace',
        'trg_stockout_route_order_snapshot_hops_no_replace',
        'trg_stockout_route_order_fulfillment_evidence_no_replace',
        'trg_canonical_product_identity_events_no_replace',
        'trg_stockout_notifications_no_replace'
      )
    `).all() as Array<{ name: string }>;
    expect(new Set(replaceGuards.map((row) => row.name))).toEqual(new Set([
      'trg_user_referral_codes_no_replace',
      'trg_referral_tree_edges_no_replace',
      'trg_stockout_referral_routes_no_replace',
      'trg_stockout_route_order_intents_no_replace',
      'trg_stockout_route_fulfilled_evidence_no_replace',
      'trg_stockout_route_chains_no_replace',
      'trg_stockout_route_hops_no_replace',
      'trg_stockout_route_legacy_hop_links_no_replace',
      'trg_stockout_route_order_snapshots_no_replace',
      'trg_stockout_route_order_snapshot_hops_no_replace',
      'trg_stockout_route_order_fulfillment_evidence_no_replace',
      'trg_canonical_product_identity_events_no_replace',
      'trg_stockout_notifications_no_replace',
    ]));
  } finally {
    db.close();
  }
});


test("0166 rejects replacement across stockout intent, snapshot, hop-link, fulfillment, and identity-audit evidence", () => {
  const db = createDatabase();
  try {
    db.exec("PRAGMA recursive_triggers = OFF");
    insertRoute(db);
    markRouteNotified(db, "route-1");

    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
       referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
      VALUES ('order-intent-replace','receiver-product','merchant-b','Test Customer',
        '0123456789','Test delivery address',1,400,400,400,'EGP','pending',
        NULL,'not_applicable','canonical-1','order-intent-replace-key',NULL)`).run();

    db.query(`INSERT INTO stockout_route_order_intents
      (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
       receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
      VALUES ('intent-replace','route-1','order-intent-replace','order-intent-replace-key',
        'origin-product','merchant-a','receiver-product','merchant-b','canonical-1','2025')`).run();

    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-intent-replace'").run();
    db.query(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,
       referral_tree_share_minor,transaction_referral_share_minor,rule_version,
       commission_rate_basis_points,commission_rate_version)
      VALUES ('allocation-intent-replace','order-intent-replace',
        'allocation-intent-replace-key','EGP',400,10,5,4,1,2,2,
        'commission-split-v2-50-20-20-10',250,'commission-rate-v2-250bp')`).run();
    db.query(`INSERT INTO stockout_route_fulfilled_evidence
      (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
       receiving_product_id,receiving_merchant_id)
      VALUES ('legacy-fulfilled-evidence','route-1','order-intent-replace',
        'allocation-intent-replace','intent-replace','canonical-1',
        'receiver-product','merchant-b')`).run();

    function isolateNoReplace(table: string, guard: string) {
      const rows = db.query(`
        SELECT name FROM sqlite_schema
        WHERE type='trigger' AND tbl_name=? AND upper(sql) LIKE '%BEFORE INSERT%'
          AND name<>?
      `).all(table, guard) as Array<{ name: string }>;
      for (const row of rows) {
        db.exec(`DROP TRIGGER "${row.name.replace(/"/g, '""')}"`);
      }
    }

    isolateNoReplace("stockout_route_order_intents", "trg_stockout_route_order_intents_no_replace");
    isolateNoReplace("stockout_route_fulfilled_evidence", "trg_stockout_route_fulfilled_evidence_no_replace");
    expect(() => db.query(`INSERT OR REPLACE INTO stockout_route_fulfilled_evidence
      SELECT 'legacy-fulfilled-replacement',route_id,order_id,allocation_id,
        route_intent_id,canonical_product_id,receiving_product_id,
        receiving_merchant_id,evidence_at
      FROM stockout_route_fulfilled_evidence WHERE id='legacy-fulfilled-evidence'`).run())
      .toThrow(/stockout fulfilled route evidence identities cannot be replaced/);

    expect(() => db.query(`INSERT OR REPLACE INTO stockout_route_order_intents
      SELECT 'intent-replacement',route_id,order_id,idempotency_key,original_product_id,
        original_merchant_id,receiving_product_id,receiving_merchant_id,
        canonical_product_id,manufacturing_year,created_at
      FROM stockout_route_order_intents WHERE id='intent-replace'`).run())
      .toThrow(/stockout route order intent identities cannot be replaced/);

    db.query(`INSERT INTO stockout_route_chains
      (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
       root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-replace-evidence','origin-product','merchant-a','canonical-1',
        '2025',0,'merchant-a','manual','chain-replace-evidence-key')`).run();

    db.query(`INSERT INTO stockout_route_hops (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
       receiving_product_id,receiving_merchant_id,canonical_product_id,
       manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch) VALUES ('hop-replace-evidence','chain-replace-evidence',1,NULL,'origin-product',
        'merchant-a','receiver-product','merchant-b','canonical-1','2025','merchant-a','manual','hop-replace-evidence-key',0,0)`).run();

    isolateNoReplace("stockout_route_legacy_hop_links", "trg_stockout_route_legacy_hop_links_no_replace");
    db.query(`INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('route-1','chain-replace-evidence','hop-replace-evidence')`).run();
    expect(() => db.query(`INSERT OR REPLACE INTO stockout_route_legacy_hop_links
      SELECT route_id,chain_id,hop_id FROM stockout_route_legacy_hop_links
      WHERE route_id='route-1'`).run())
      .toThrow(/legacy hop link identities cannot be replaced/);

    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
       canonical_product_id,idempotency_key,status)
      VALUES ('order-snapshot-replace','receiver-product','merchant-b','Test Customer',
        '0400000000','Test Address',1,4000,4000,4000,'EGP','canonical-1',
        'order-snapshot-replace-key','pending')`).run();

    db.query(`INSERT INTO stockout_route_order_snapshots
      (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
       root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('snapshot-replace','order-snapshot-replace','chain-replace-evidence',
        'hop-replace-evidence',1,'origin-product','merchant-a','canonical-1',
        '2025','snapshot-replace-key')`).run();

    isolateNoReplace("stockout_route_order_snapshots", "trg_stockout_route_order_snapshots_no_replace");
    expect(() => db.query(`INSERT OR REPLACE INTO stockout_route_order_snapshots
      SELECT 'snapshot-replacement',order_id,chain_id,terminal_hop_id,hop_count,
        root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
        idempotency_key,created_at
      FROM stockout_route_order_snapshots WHERE id='snapshot-replace'`).run())
      .toThrow(/stockout order snapshot identities cannot be replaced/);

    db.query(`INSERT INTO stockout_route_order_snapshot_hops
      (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('order-snapshot-replace',1,'snapshot-replace',
        'chain-replace-evidence','hop-replace-evidence')`).run();

    isolateNoReplace("stockout_route_order_snapshot_hops", "trg_stockout_route_order_snapshot_hops_no_replace");
    expect(() => db.query(`INSERT OR REPLACE INTO stockout_route_order_snapshot_hops
      SELECT order_id,sequence_no,snapshot_id,chain_id,hop_id,created_at
      FROM stockout_route_order_snapshot_hops
      WHERE order_id='order-snapshot-replace'`).run())
      .toThrow(/snapshot hop identities cannot be replaced/);

    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-snapshot-replace'").run();
    db.query(`INSERT INTO commission_allocations
      (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
       project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,commission_rate_basis_points,commission_rate_version)
      VALUES ('allocation-snapshot-replace','order-snapshot-replace',
        'allocation-snapshot-replace-key','EGP',4000,100,50,40,10,'commission-split-v2-50-20-20-10',20,20,250,'commission-rate-v2-250bp')`).run();

    db.query(`INSERT INTO stockout_route_order_fulfillment_evidence
      (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('fulfillment-replace','snapshot-replace','order-snapshot-replace',
        'allocation-snapshot-replace','chain-replace-evidence',
        'hop-replace-evidence',1)`).run();

    isolateNoReplace("stockout_route_order_fulfillment_evidence",
      "trg_stockout_route_order_fulfillment_evidence_no_replace");
    expect(() => db.query(`INSERT OR REPLACE INTO stockout_route_order_fulfillment_evidence
      SELECT 'fulfillment-replacement',snapshot_id,order_id,allocation_id,chain_id,
        terminal_hop_id,hop_count,evidence_at
      FROM stockout_route_order_fulfillment_evidence WHERE id='fulfillment-replace'`).run())
      .toThrow(/stockout route fulfillment evidence identities cannot be replaced/);

    db.query(`INSERT INTO canonical_product_identity_events
      (id,canonical_product_id,actor_user_id,previous_status,new_status,note)
      VALUES ('canonical-event-replace','canonical-1','merchant-a',
        'verified','held','test identity review event')`).run();

    isolateNoReplace("canonical_product_identity_events",
      "trg_canonical_product_identity_events_no_replace");
    expect(() => db.query(`INSERT OR REPLACE INTO canonical_product_identity_events
      SELECT id,canonical_product_id,actor_user_id,
        previous_status,new_status,note,created_at
      FROM canonical_product_identity_events WHERE id='canonical-event-replace'`).run())
      .toThrow(/canonical product identity audit events cannot be replaced/);

    expect(db.query("SELECT id,order_id FROM stockout_route_order_intents").all())
      .toEqual([{ id: "intent-replace", order_id: "order-intent-replace" }]);
    expect(db.query("SELECT route_id,hop_id FROM stockout_route_legacy_hop_links").all())
      .toEqual([{ route_id: "route-1", hop_id: "hop-replace-evidence" }]);
    expect(db.query("SELECT id,order_id FROM stockout_route_order_snapshots").all())
      .toEqual([{ id: "snapshot-replace", order_id: "order-snapshot-replace" }]);
    expect(db.query("SELECT order_id,sequence_no,hop_id FROM stockout_route_order_snapshot_hops").all())
      .toEqual([{ order_id: "order-snapshot-replace", sequence_no: 1, hop_id: "hop-replace-evidence" }]);
    expect(db.query("SELECT id,allocation_id FROM stockout_route_order_fulfillment_evidence").all())
      .toEqual([{ id: "fulfillment-replace", allocation_id: "allocation-snapshot-replace" }]);
    expect(db.query("SELECT id,note FROM canonical_product_identity_events").all())
      .toEqual([{ id: "canonical-event-replace", note: "test identity review event" }]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});


test("order replay accepts exactly one creation audit event and rejects duplicates", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO order_events (id,order_id,event_type,note)
      VALUES ('created-event-1','fulfilled-order-1','created','created')
    `).run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL} AS exact FROM orders o WHERE o.id='fulfilled-order-1'`).get())
      .toEqual({ exact: 1 });

    db.query(`
      INSERT INTO order_events (id,order_id,event_type,note)
      VALUES ('created-event-2','fulfilled-order-1','created','duplicate')
    `).run();
    expect(db.query(`SELECT ${ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL} AS exact FROM orders o WHERE o.id='fulfilled-order-1'`).get())
      .toEqual({ exact: 0 });
  } finally {
    db.close();
  }
});


test("database requires three real fulfilled canonical-product sales for both merchants on a route hop", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('chain-sales-threshold','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','chain-sales-threshold-key')
    `).run();

    const insertHop = () => db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch)
      VALUES ('hop-sales-threshold','chain-sales-threshold',1,NULL,
        'origin-product','merchant-a','receiver-product','merchant-b',
        'canonical-1','2025','merchant-a','manual','hop-sales-threshold-key',0,0)
    `).run();

    db.query("UPDATE orders SET status='pending' WHERE id='fulfilled-order-3'").run();
    expect(insertHop).toThrow(
      /stockout route hop requires three real fulfilled sales of the exact canonical product/,
    );
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_route_hops WHERE chain_id='chain-sales-threshold'",
    ).get()).toEqual({ count: 0 });

    db.query("UPDATE orders SET status='fulfilled' WHERE id='fulfilled-order-3'").run();
    insertFulfilledSales(db, "merchant-b", "receiver-product", "receiver-sales-threshold");
    db.query("UPDATE orders SET status='pending' WHERE id='receiver-sales-threshold-order-3'").run();

    expect(insertHop).toThrow(
      /stockout route hop requires three real fulfilled sales of the exact canonical product/,
    );
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_route_hops WHERE chain_id='chain-sales-threshold'",
    ).get()).toEqual({ count: 0 });

    db.query("UPDATE orders SET status='fulfilled' WHERE id='receiver-sales-threshold-order-3'").run();
    expect(insertHop).not.toThrow();
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_route_hops WHERE chain_id='chain-sales-threshold'",
    ).get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("route attempts restart at one only after both source and receiver restock epochs advance", () => {
  const db = createDatabase();
  try {
    insertRoute(db, {
      id: "route-epoch-zero",
      attemptNo: 1,
      sourceRestockEpoch: 0,
      receivingRestockEpoch: 0,
      idempotencyKey: "route-epoch-zero-key",
    });

    db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES ('origin-restock-epoch-one','origin-product','merchant-a','merchant-a','canonical-1',
              0,5,5,'restock_epoch_started',1,'origin-restock-epoch-one-key')
    `).run();
    db.query("UPDATE products SET stock=0 WHERE id='origin-product'").run();

    db.query("UPDATE products SET stock=0 WHERE id='receiver-product-c'").run();
    db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES ('receiver-restock-epoch-one','receiver-product-c','merchant-c','merchant-c','canonical-1',
              0,5,5,'restock_epoch_started',1,'receiver-restock-epoch-one-key')
    `).run();

    expect(() => insertRoute(db, {
      id: "route-epoch-one-stale-receiver",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 1,
      sourceRestockEpoch: 1,
      receivingRestockEpoch: 0,
      idempotencyKey: "route-epoch-one-stale-receiver-key",
    })).toThrow(/current durable source and receiving merchant restock epochs/);

    insertRoute(db, {
      id: "route-epoch-one",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 1,
      sourceRestockEpoch: 1,
      receivingRestockEpoch: 1,
      idempotencyKey: "route-epoch-one-key",
    });

    expect(db.query(
      "SELECT id,source_restock_epoch,receiving_restock_epoch,attempt_no FROM stockout_referral_routes ORDER BY id",
    ).all()).toEqual([
      { id: "route-epoch-one", source_restock_epoch: 1, receiving_restock_epoch: 1, attempt_no: 1 },
      { id: "route-epoch-zero", source_restock_epoch: 0, receiving_restock_epoch: 0, attempt_no: 1 },
    ]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("a pre-epoch legacy route chain with unknown NULL membership epochs cannot be reused after restock", () => {
  const db = createDatabase(172);
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         created_by_user_id,creation_source,idempotency_key)
      VALUES ('legacy-null-chain','origin-product','merchant-a','canonical-1','2025',
              'merchant-a','manual','legacy-null-chain-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key)
      VALUES ('legacy-null-hop','legacy-null-chain',1,NULL,'origin-product','merchant-a',
              'receiver-product','merchant-b','canonical-1','2025',
              'merchant-a','manual','legacy-null-hop-key')
    `).run();

    const migrationDir = new URL("../migrations/", import.meta.url).pathname;
    for (const file of readdirSync(migrationDir)
      .filter((name) => /^\d+_.*\.sql$/.test(name)
        && Number(name.slice(0, 4)) > 172
        && Number(name.slice(0, 4)) <= 221)
      .sort()) {
      const migration = readFileSync(join(migrationDir, file), "utf8");
      if (migration.replace(/--.*$/gm, "").trim()) db.exec(migration);
    }

    expect(db.query(
      "SELECT root_restock_epoch FROM stockout_route_chains WHERE id='legacy-null-chain'",
    ).get()).toEqual({ root_restock_epoch: null });
    expect(db.query(
      "SELECT source_restock_epoch,receiving_restock_epoch FROM stockout_route_hops WHERE id='legacy-null-hop'",
    ).get()).toEqual({ source_restock_epoch: null, receiving_restock_epoch: null });

    db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES ('legacy-chain-source-restock','origin-product','merchant-a','merchant-a','canonical-1',
              0,5,5,'restock_epoch_started',1,'legacy-chain-source-restock-key')
    `).run();
    db.query("UPDATE products SET stock=0 WHERE id='origin-product'").run();

    expect(() => db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('renewed-legacy-chain','origin-product','merchant-a','canonical-1','2025',
              1,'merchant-a','manual','renewed-legacy-chain-key')
    `).run()).toThrow(/unknown legacy epoch/);

    expect(db.query("SELECT COUNT(*) AS count FROM stockout_route_chains WHERE root_product_id='origin-product'").get())
      .toEqual({ count: 1 });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("a historical NULL route epoch remains non-renewable after the epoch-scoped route rebuild", () => {
  const db = createDatabase(221);
  try {
    db.exec("DROP TRIGGER trg_stockout_route_legacy_restock_epoch_valid");
    db.query(`
      INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
         attempt_no,idempotency_key,source_restock_epoch)
      VALUES ('legacy-null-epoch-route','origin-product','merchant-a','receiver-product',
              'merchant-b','canonical-1','2025',3,1,0,1,'legacy-null-epoch-route-key',NULL)
    `).run();

    const migrationDir = new URL("../migrations/", import.meta.url).pathname;
    db.exec(readFileSync(join(migrationDir,
      "0222_stockout_route_attempts_scoped_to_restock_epoch.sql"), "utf8"));

    expect(db.query(
      "SELECT source_restock_epoch,receiving_restock_epoch FROM stockout_referral_routes WHERE id='legacy-null-epoch-route'",
    ).get()).toEqual({ source_restock_epoch: null, receiving_restock_epoch: null });

    db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES ('legacy-null-source-restock','origin-product','merchant-a','merchant-a','canonical-1',
              0,5,5,'restock_epoch_started',1,'legacy-null-source-restock-key')
    `).run();
    db.query("UPDATE products SET stock=0 WHERE id='origin-product'").run();

    expect(() => insertRoute(db, {
      id: "must-not-renew-legacy-route",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      sourceRestockEpoch: 1,
      receivingRestockEpoch: 0,
      attemptNo: 1,
      idempotencyKey: "must-not-renew-legacy-route-key",
    })).toThrow(/sequential within its restock epoch/);

    expect(db.query("SELECT COUNT(*) AS count FROM stockout_referral_routes").get())
      .toEqual({ count: 1 });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("route and chain schemas scope membership and attempt uniqueness to restock epochs", () => {
  const db = createDatabase();
  try {
    const chainColumns = db.query("PRAGMA table_info(stockout_route_chains)").all() as Array<{ name: string }>;
    const hopColumns = db.query("PRAGMA table_info(stockout_route_hops)").all() as Array<{ name: string }>;
    expect(chainColumns.map((column) => column.name)).toContain("root_restock_epoch");
    expect(hopColumns.map((column) => column.name)).toContain("source_restock_epoch");
    expect(hopColumns.map((column) => column.name)).toContain("receiving_restock_epoch");

    const globalRootIndex = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='index' AND name='idx_stockout_route_chains_one_root_product'",
    ).get() as { sql: string } | null;
    expect(globalRootIndex).toBeNull();
    expect(db.query("SELECT sql FROM sqlite_schema WHERE type='index' AND name='idx_stockout_route_chains_one_root_product_epoch'").get()).toBeTruthy();

    const globalRootConstraint = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='table' AND name='stockout_referral_routes'",
    ).get() as { sql: string };
    expect(globalRootConstraint.sql).not.toContain("UNIQUE (original_product_id, attempt_no)");
    expect(db.query("SELECT sql FROM sqlite_schema WHERE type='index' AND name='idx_stockout_routes_product_epoch_attempt'").get()).toBeTruthy();
    expect(db.query("SELECT sql FROM sqlite_schema WHERE type='index' AND name='idx_stockout_routes_legacy_product_attempt'").get()).toBeTruthy();
    expect(db.query("PRAGMA table_info(stockout_referral_routes)").all().map((column: any) => column.name))
      .toContain("receiving_restock_epoch");
  } finally {
    db.close();
  }
});

test("a new durable root restock epoch can start a fresh route chain without reusing an occupied receiver epoch", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('epoch-zero-chain','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','epoch-zero-chain-key')
    `).run();

    db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch)
      VALUES ('epoch-zero-hop','epoch-zero-chain',1,NULL,'origin-product','merchant-a',
              'receiver-product','merchant-b','canonical-1','2025','merchant-a','manual','epoch-zero-hop-key',0,0)
    `).run();

    db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES ('origin-restock-epoch-one','origin-product','merchant-a','merchant-a','canonical-1',
              0,5,5,'restock_epoch_started',1,'origin-restock-epoch-one-key')
    `).run();

    db.query("UPDATE products SET stock=0 WHERE id='origin-product'").run();
    insertFulfilledSales(db, "merchant-c", "receiver-product-c", "epoch-one-receiver-sales");
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('epoch-one-chain','origin-product','merchant-a','canonical-1','2025',1,'merchant-a','manual','epoch-one-chain-key')
    `).run();
    expect(() => db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch)
      VALUES ('epoch-one-hop-reused-receiver','epoch-one-chain',1,NULL,'origin-product','merchant-a',
              'receiver-product','merchant-b','canonical-1','2025',
              'merchant-a','manual','epoch-one-hop-reused-receiver-key',1,0)
    `).run()).toThrow(/stockout route products cannot fork across chains in the same or unknown restock epoch/);

    db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch)
      VALUES ('epoch-one-hop','epoch-one-chain',1,NULL,'origin-product','merchant-a',
              'receiver-product-c','merchant-c','canonical-1','2025',
              'merchant-a','manual','epoch-one-hop-key',1,0)
    `).run();

    expect(db.query("SELECT root_restock_epoch FROM stockout_route_chains WHERE root_product_id='origin-product' ORDER BY root_restock_epoch").all())
      .toEqual([{ root_restock_epoch: 0 }, { root_restock_epoch: 1 }]);
    expect(db.query("SELECT source_restock_epoch,receiving_restock_epoch FROM stockout_route_hops WHERE id='epoch-one-hop'").get())
      .toEqual({ source_restock_epoch: 1, receiving_restock_epoch: 0 });
    expect(db.query("SELECT MAX(restock_epoch) AS epoch FROM product_inventory_restock_events WHERE product_id='origin-product'").get())
      .toEqual({ epoch: 1 });
  } finally {
    db.close();
  }
});


test("root-chain exclusivity is merchant-and-canonical-epoch scoped across separate product listings", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('root-identity-chain','origin-product','merchant-a','canonical-1','2025',
              0,'merchant-a','manual','root-identity-chain-key')
    `).run();

    db.query(`
      INSERT INTO products
        (id,owner_id,title,price_minor,stock,status,canonical_product_id,manufacturing_year)
      VALUES ('origin-product-alt','merchant-a','Origin alternate listing',100,0,'active','canonical-1','2025')
    `).run();

    expect(() => db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('root-identity-chain-duplicate','origin-product-alt','merchant-a','canonical-1','2025',
              0,'merchant-a','manual','root-identity-chain-duplicate-key')
    `).run()).toThrow(/UNIQUE constraint failed: stockout_route_chains.root_merchant_id, stockout_route_chains.canonical_product_id, stockout_route_chains.root_restock_epoch/);

    db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES ('root-identity-restock-epoch-one','origin-product-alt','merchant-a','merchant-a','canonical-1',
              0,5,5,'restock_epoch_started',1,'root-identity-restock-epoch-one-key')
    `).run();

    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('root-identity-chain-epoch-one','origin-product-alt','merchant-a','canonical-1','2025',
              1,'merchant-a','manual','root-identity-chain-epoch-one-key')
    `).run();

    expect(db.query(
      "SELECT root_restock_epoch FROM stockout_route_chains WHERE root_merchant_id='merchant-a' AND canonical_product_id='canonical-1' ORDER BY root_restock_epoch",
    ).all()).toEqual([{ root_restock_epoch: 0 }, { root_restock_epoch: 1 }]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("a route hop must snapshot the receiving merchant's current restock epoch", () => {
  const db = createDatabase();
  try {
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('receiver-epoch-chain','origin-product','merchant-a','canonical-1','2025',
              0,'merchant-a','manual','receiver-epoch-chain-key')
    `).run();

    db.query("UPDATE products SET stock=0 WHERE id='receiver-product'").run();
    db.query(`
      INSERT INTO product_inventory_restock_events
        (id,product_id,merchant_id,actor_user_id,canonical_product_id,
         previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
      VALUES ('receiver-restock-epoch-one','receiver-product','merchant-b','merchant-b','canonical-1',
              0,5,5,'restock_epoch_started',1,'receiver-restock-epoch-one-key')
    `).run();
    insertFulfilledSales(db, "merchant-b", "receiver-product", "receiver-epoch-sales");

    const insertHop = (receiverEpoch: number) => db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,
         source_restock_epoch,receiving_restock_epoch)
      VALUES ('receiver-epoch-hop','receiver-epoch-chain',1,NULL,
              'origin-product','merchant-a','receiver-product','merchant-b','canonical-1',
              '2025','merchant-a','manual','receiver-epoch-hop-key',0,?)
    `).run(receiverEpoch);

    expect(() => insertHop(0)).toThrow(/current durable receiving merchant restock epoch/);
    expect(db.query("SELECT COUNT(*) AS count FROM stockout_route_hops WHERE chain_id='receiver-epoch-chain'").get())
      .toEqual({ count: 0 });

    insertHop(1);
    expect(db.query("SELECT source_restock_epoch,receiving_restock_epoch FROM stockout_route_hops WHERE id='receiver-epoch-hop'").get())
      .toEqual({ source_restock_epoch: 0, receiving_restock_epoch: 1 });
  } finally {
    db.close();
  }
});

test("populated route, hop, legacy link, order intent and order snapshot survive a child-first DDL rebuild", () => {
  const db = createDatabase();
  const graphTables = [
    "stockout_referral_routes",
    "stockout_route_chains",
    "stockout_route_hops",
    "stockout_route_legacy_hop_links",
    "stockout_route_order_intents",
    "stockout_route_fulfilled_evidence",
    "stockout_route_order_snapshots",
    "stockout_route_order_snapshot_hops",
    "stockout_route_order_fulfillment_evidence",
    "stockout_horizontal_entitlements",
  ] as const;
  const dropOrder = [
    "stockout_horizontal_entitlements",
    "stockout_route_order_fulfillment_evidence",
    "stockout_route_fulfilled_evidence",
    "stockout_route_order_snapshot_hops",
    "stockout_route_order_snapshots",
    "stockout_route_order_intents",
    "stockout_route_legacy_hop_links",
    "stockout_route_hops",
    "stockout_route_chains",
    "stockout_referral_routes",
  ] as const;

  try {
    insertRoute(db);
    db.query(`
      INSERT INTO stockout_route_chains
        (id,root_product_id,root_merchant_id,canonical_product_id,manufacturing_year,
         root_restock_epoch,created_by_user_id,creation_source,idempotency_key)
      VALUES ('rebuild-chain','origin-product','merchant-a','canonical-1','2025',0,'merchant-a','manual','rebuild-chain-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_hops
        (id,chain_id,sequence_no,parent_hop_id,source_product_id,source_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,
         manufacturing_year,actor_user_id,creation_source,idempotency_key,source_restock_epoch,receiving_restock_epoch)
      VALUES ('rebuild-hop','rebuild-chain',1,NULL,'origin-product','merchant-a',
              'receiver-product','merchant-b','canonical-1','2025','merchant-a','manual','rebuild-hop-key',0,0)
    `).run();
    markRouteNotified(db, "route-1");
    db.query(`
      INSERT INTO stockout_route_legacy_hop_links (route_id,chain_id,hop_id)
      VALUES ('route-1','rebuild-chain','rebuild-hop')
    `).run();

    db.query(`
      INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
         canonical_product_id,idempotency_key,status)
      VALUES ('rebuild-order','receiver-product','merchant-b','Test Customer',
              '01000000000','Test Address',1,10000,10000,10000,'EGP',
              'canonical-1','rebuild-order-key','pending')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
      VALUES ('rebuild-intent','route-1','rebuild-order','rebuild-order-key',
              'origin-product','merchant-a','receiver-product','merchant-b','canonical-1','2025')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshots
        (id,order_id,chain_id,terminal_hop_id,hop_count,root_product_id,
         root_merchant_id,canonical_product_id,manufacturing_year,idempotency_key)
      VALUES ('rebuild-snapshot','rebuild-order','rebuild-chain','rebuild-hop',1,
              'origin-product','merchant-a','canonical-1','2025',
              'order-route-snapshot:rebuild-order-key')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_snapshot_hops
        (order_id,sequence_no,snapshot_id,chain_id,hop_id)
      VALUES ('rebuild-order',1,'rebuild-snapshot','rebuild-chain','rebuild-hop')
    `).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='rebuild-order'").run();
    db.query(`
      INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         project_share_minor,referral_share_minor,association_pool_minor,rule_version,
         referral_tree_share_minor,transaction_referral_share_minor,
         commission_rate_basis_points,commission_rate_version)
      VALUES ('rebuild-allocation','rebuild-order','rebuild-allocation-key',
              'EGP',10000,250,125,100,25,'commission-split-v2-50-20-20-10',
              50,50,250,'commission-rate-v2-250bp')
    `).run();
    db.query(`
      INSERT INTO stockout_route_fulfilled_evidence
        (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id)
      VALUES ('rebuild-route-fulfilled','route-1','rebuild-order','rebuild-allocation',
              'rebuild-intent','canonical-1','receiver-product','merchant-b')
    `).run();
    db.query(`
      INSERT INTO stockout_route_order_fulfillment_evidence
        (id,snapshot_id,order_id,allocation_id,chain_id,terminal_hop_id,hop_count)
      VALUES ('rebuild-order-fulfillment','rebuild-snapshot','rebuild-order',
              'rebuild-allocation','rebuild-chain','rebuild-hop',1)
    `).run();

    db.query(`
      INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason)
      VALUES ('rebuild-referral-reserve','rebuild-allocation','referral',100,'held_for_review')
    `).run();
    db.query(`
      INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot)
      VALUES ('rebuild-referral-settlement','rebuild-allocation','rebuild-order',
              'rebuild-referral-reserve','rebuild-referral-settlement-key','EGP',
              '{"source":"populated-stockout-rebuild-fixture"}')
    `).run();
    db.query(`
      INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
      VALUES ('rebuild-tree-reclass','rebuild-referral-settlement','rebuild-allocation',
              'rebuild-referral-reserve','referral_tree','referral_tree_reward',
              'rebuild-tree-reward',50,'EGP','rebuild-tree-reclass-key')
    `).run();
    db.query(`
      INSERT INTO referral_tree_rewards
        (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
         amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence)
      VALUES ('rebuild-tree-reward','rebuild-allocation','rebuild-order',
              'merchant-a','merchant-b',0,50,'EGP','referral-tree-v1-parent-half-child',
              '{"ancestry":["merchant-a","merchant-b"]}','{"source":"populated-stockout-rebuild-fixture"}')
    `).run();
    db.query(`
      INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
      VALUES ('rebuild-referral-reclass','rebuild-referral-settlement','rebuild-allocation',
              'rebuild-referral-reserve','transaction_referral','transaction_referral_reward',
              'rebuild-horizontal-reward',50,'EGP','rebuild-referral-reclass-key')
    `).run();
    const horizontalEligibility = JSON.stringify({
      horizontalEntitlementRequired: 1,
      routeParticipants: [{
        originalMerchantId: "merchant-a",
        orderId: "rebuild-order",
        allocationId: "rebuild-allocation",
        legacyRouteId: "route-1",
        sourceProductId: "origin-product",
        canonicalProductId: "canonical-1",
        sourceRestockEpoch: 0,
        chainId: "rebuild-chain",
        hopId: "rebuild-hop",
        sequenceNo: 1,
        orderSnapshotId: "rebuild-snapshot",
        fulfillmentEvidenceId: "rebuild-order-fulfillment",
      }],
    });
    db.query(`
      INSERT INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot)
      VALUES ('rebuild-horizontal-reward','rebuild-allocation','rebuild-order',
              'merchant-a','merchant-b',50,'EGP','transaction-referral-v1',?)
    `).run(horizontalEligibility);
    expect(db.query(
      "SELECT reward_id,allocation_id,order_id,beneficiary_merchant_id,source_product_id,canonical_product_id,restock_epoch,route_id,chain_id,hop_id,order_snapshot_id,fulfillment_evidence_id FROM stockout_horizontal_entitlements WHERE reward_id='rebuild-horizontal-reward'",
    ).get()).toEqual({
      reward_id: "rebuild-horizontal-reward",
      allocation_id: "rebuild-allocation",
      order_id: "rebuild-order",
      beneficiary_merchant_id: "merchant-a",
      source_product_id: "origin-product",
      canonical_product_id: "canonical-1",
      restock_epoch: 0,
      route_id: "route-1",
      chain_id: "rebuild-chain",
      hop_id: "rebuild-hop",
      order_snapshot_id: "rebuild-snapshot",
      fulfillment_evidence_id: "rebuild-order-fulfillment",
    });

    // Capture the external order and financial evidence that the route-graph
    // rebuild references. These rows are not part of the rebuilt table set, but
    // must remain exactly unchanged across the DDL round-trip.
    const orderBefore = db.query("SELECT * FROM orders WHERE id='rebuild-order'").get();
    const allocationBefore = db.query("SELECT * FROM commission_allocations WHERE id='rebuild-allocation'").get();
    const reserveBefore = db.query("SELECT * FROM commission_reserves WHERE id='rebuild-referral-reserve'").get();
    const settlementBefore = db.query("SELECT * FROM commission_referral_settlements WHERE id='rebuild-referral-settlement'").get();
    const reclassificationsBefore = db.query(
      "SELECT * FROM commission_reserve_reclassifications WHERE settlement_id='rebuild-referral-settlement' ORDER BY id",
    ).all();
    const treeRewardBefore = db.query("SELECT * FROM referral_tree_rewards WHERE id='rebuild-tree-reward'").get();
    const transactionRewardBefore = db.query(
      "SELECT * FROM transaction_referral_rewards WHERE id='rebuild-horizontal-reward'",
    ).get();

    const before = new Map<string, Array<Record<string, unknown>>>();
    const ddl = new Map<string, string>();
    for (const table of graphTables) {
      before.set(table, db.query(`SELECT * FROM "${table}" ORDER BY rowid`).all() as Array<Record<string, unknown>>);
      const definition = db.query(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name=?",
      ).get(table) as { sql: string } | null;
      expect(definition?.sql, table).toBeTruthy();
      ddl.set(table, definition!.sql);
    }
    const schemaObjects = db.query(
      `SELECT type,name,tbl_name,sql FROM sqlite_master
       WHERE type IN ('index','trigger') AND sql IS NOT NULL
         AND tbl_name IN (${graphTables.map(() => "?").join(",")})
       ORDER BY type,name`,
    ).all(...graphTables);

    db.exec("BEGIN");
    try {
      for (const table of dropOrder) db.exec(`DROP TABLE "${table}"`);
      for (const table of [...dropOrder].reverse()) db.exec(ddl.get(table)!);
      for (const table of [...dropOrder].reverse()) {
        for (const row of before.get(table)!) {
          const columns = Object.keys(row);
          db.query(
            `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(",")})
             VALUES (${columns.map(() => "?").join(",")})`,
          ).run(...columns.map((column) => row[column]) as Array<string | number | bigint | boolean | Uint8Array | null>);
        }
      }
      for (const object of schemaObjects as Array<{ sql: string }>) db.exec(object.sql);
      expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    for (const table of graphTables) {
      expect(db.query(`SELECT * FROM "${table}" ORDER BY rowid`).all()).toEqual(before.get(table));
    }
    expect(db.query("SELECT * FROM orders WHERE id='rebuild-order'").get()).toEqual(orderBefore);
    expect(db.query("SELECT * FROM commission_allocations WHERE id='rebuild-allocation'").get()).toEqual(allocationBefore);
    expect(db.query("SELECT * FROM commission_reserves WHERE id='rebuild-referral-reserve'").get()).toEqual(reserveBefore);
    expect(db.query("SELECT * FROM commission_referral_settlements WHERE id='rebuild-referral-settlement'").get())
      .toEqual(settlementBefore);
    expect(db.query(
      "SELECT * FROM commission_reserve_reclassifications WHERE settlement_id='rebuild-referral-settlement' ORDER BY id",
    ).all()).toEqual(reclassificationsBefore);
    expect(db.query("SELECT * FROM referral_tree_rewards WHERE id='rebuild-tree-reward'").get()).toEqual(treeRewardBefore);
    expect(db.query("SELECT * FROM transaction_referral_rewards WHERE id='rebuild-horizontal-reward'").get())
      .toEqual(transactionRewardBefore);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(db.query(
      "SELECT reward_id,allocation_id,order_id,beneficiary_merchant_id,source_product_id,canonical_product_id,restock_epoch,route_id,chain_id,hop_id,order_snapshot_id,fulfillment_evidence_id FROM stockout_horizontal_entitlements WHERE reward_id='rebuild-horizontal-reward'",
    ).get()).toEqual({
      reward_id: "rebuild-horizontal-reward",
      allocation_id: "rebuild-allocation",
      order_id: "rebuild-order",
      beneficiary_merchant_id: "merchant-a",
      source_product_id: "origin-product",
      canonical_product_id: "canonical-1",
      restock_epoch: 0,
      route_id: "route-1",
      chain_id: "rebuild-chain",
      hop_id: "rebuild-hop",
      order_snapshot_id: "rebuild-snapshot",
      fulfillment_evidence_id: "rebuild-order-fulfillment",
    });
    const entitlementDeleteGuard = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_horizontal_entitlement_no_delete'",
    ).get() as { sql: string };
    db.exec("DROP TRIGGER trg_stockout_horizontal_entitlement_no_delete");
    db.query("DELETE FROM stockout_horizontal_entitlements WHERE reward_id='rebuild-horizontal-reward'").run();
    expect(() => db.query(
      "UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id='rebuild-referral-settlement'",
    ).run()).toThrow(/referral settlement cannot commit without the exact horizontal restock-epoch entitlement/);
    expect(db.query(
      "SELECT status FROM commission_referral_settlements WHERE id='rebuild-referral-settlement'",
    ).get()).toEqual({ status: "preparing" });
    db.query(`
      INSERT INTO stockout_horizontal_entitlements
        (id,reward_id,allocation_id,order_id,beneficiary_merchant_id,
         source_product_id,canonical_product_id,restock_epoch,route_id,
         chain_id,hop_id,order_snapshot_id,fulfillment_evidence_id)
      VALUES ('horizontal-entitlement:rebuild-horizontal-reward','rebuild-horizontal-reward',
        'rebuild-allocation','rebuild-order','merchant-a','origin-product','canonical-1',0,
        'route-1','rebuild-chain','rebuild-hop','rebuild-snapshot','rebuild-order-fulfillment')
    `).run();
    db.exec(entitlementDeleteGuard.sql);
    db.query(
      "UPDATE commission_referral_settlements SET status='committed',committed_at=datetime('now') WHERE id='rebuild-referral-settlement'",
    ).run();
    expect(db.query(
      "SELECT status FROM commission_referral_settlements WHERE id='rebuild-referral-settlement'",
    ).get()).toEqual({ status: "committed" });
    expect(() => db.query(
      "UPDATE stockout_horizontal_entitlements SET restock_epoch=1 WHERE reward_id='rebuild-horizontal-reward'",
    ).run()).toThrow(/horizontal referral entitlement evidence is immutable/);
    expect(() => db.query(
      "DELETE FROM stockout_horizontal_entitlements WHERE reward_id='rebuild-horizontal-reward'",
    ).run()).toThrow(/horizontal referral entitlement evidence is append-only/);
    expect(db.query(
      "SELECT chain_id,hop_id FROM stockout_route_legacy_hop_links WHERE route_id='route-1'",
    ).get()).toEqual({ chain_id: "rebuild-chain", hop_id: "rebuild-hop" });
    expect(db.query(
      "SELECT id,order_id,chain_id,terminal_hop_id FROM stockout_route_order_snapshots WHERE id='rebuild-snapshot'",
    ).get()).toEqual({
      id: "rebuild-snapshot",
      order_id: "rebuild-order",
      chain_id: "rebuild-chain",
      terminal_hop_id: "rebuild-hop",
    });
    expect(() => db.query(
      "UPDATE stockout_route_chains SET root_merchant_id='merchant-b' WHERE id='rebuild-chain'",
    ).run()).toThrow(/stockout route chain identity is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_chains SET root_restock_epoch=1 WHERE id='rebuild-chain'",
    ).run()).toThrow(/stockout route chain identity is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_hops SET receiving_merchant_id='merchant-a' WHERE id='rebuild-hop'",
    ).run()).toThrow(/stockout route hop identity is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_hops SET receiving_restock_epoch=1 WHERE id='rebuild-hop'",
    ).run()).toThrow(/stockout route hop identity is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_hops SET source_restock_epoch=1 WHERE id='rebuild-hop'",
    ).run()).toThrow(/stockout route hop identity is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_order_intents SET route_id='another-route' WHERE id='rebuild-intent'",
    ).run()).toThrow(/stockout route order intent is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_order_snapshots SET hop_count=2 WHERE id='rebuild-snapshot'",
    ).run()).toThrow(/stockout order route snapshot is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_order_snapshot_hops SET sequence_no=2 WHERE order_id='rebuild-order'",
    ).run()).toThrow(/stockout order snapshot hop is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_fulfilled_evidence SET receiving_merchant_id='merchant-a' WHERE id='rebuild-route-fulfilled'",
    ).run()).toThrow(/fulfilled route evidence is immutable/);
    expect(() => db.query(
      "UPDATE stockout_route_order_fulfillment_evidence SET hop_count=2 WHERE id='rebuild-order-fulfillment'",
    ).run()).toThrow(/stockout route fulfillment evidence is immutable/);
  } finally {
    db.close();
  }
});

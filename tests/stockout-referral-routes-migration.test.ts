import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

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
      applyTestMigration(db, file, migration);
    }
  }

  const requiredTables = [
    "stockout_referral_routes",
    "stockout_route_order_intents",
    "stockout_route_fulfilled_evidence",
    ...(maxMigration >= 136
      ? ["stockout_route_chain_sessions", "stockout_route_chain_hops", "stockout_route_chain_events"]
      : []),
  ];
  const existingTables = new Set(
    (db.query("SELECT name FROM sqlite_schema WHERE type='table'").all() as Array<{ name: string }>)
      .map(({ name }) => name),
  );
  const missingTables = requiredTables.filter((name) => !existingTables.has(name));
  if (missingTables.length > 0) {
    throw new Error(
      `Stockout migration test setup is incomplete; missing tables: ${missingTables.join(", ")}`,
    );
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
       canonical_product_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
    "receiver-product-b",
    "merchant-b",
    "Receiver B",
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
    const orderIdempotencyKey = `test-fulfilled-idempotency-${index + 1}`;
    const orderValues = [
      id, "origin-product", "merchant-a", "Test Customer", "01000000000",
      "Test Address", "canonical-1", orderIdempotencyKey,
    ];
    if (maxMigration >= 280) {
      db.query(
        `INSERT INTO orders
          (id, product_id, merchant_id, customer_name, customer_phone,
           delivery_address, quantity, unit_price_minor, total_minor,
           commission_basis_minor, currency, canonical_product_id,
           idempotency_key, status, commission_snapshot_required,
           commission_policy_version, commission_transaction_kind,
           commission_rate_rule_version, commission_rate_basis_points,
           commission_payer_rule_version, commission_payer,
           commission_split_rule_version, commission_total_minor,
           buyer_commission_minor, seller_commission_minor,
           buyer_payable_total_minor, seller_net_minor,
           commission_destination_policy_version)
         VALUES (?, ?, ?, ?, ?, ?, 1, 10000, 10000, 10000, 'EGP', ?, ?, 'accepted',
           1, 'commission-policy-v5-ordinary-250bp-shared-payers', 'ordinary_sale',
           'commission-rate-v2-250bp', 250, 'commission-payer-v2-shared-125bp',
           'shared', 'commission-split-v2-50-20-20-10', 250, 125, 125, 10125, 9875,
           'commission-destination-v2-project50-association10-horizontal20-vertical20')`,
      ).run(...orderValues);
    } else if (maxMigration >= 153) {
      db.query(
        `INSERT INTO orders
          (id, product_id, merchant_id, customer_name, customer_phone,
           delivery_address, quantity, unit_price_minor, total_minor,
           commission_basis_minor, currency, canonical_product_id,
           idempotency_key, status, commission_snapshot_required,
           commission_policy_version, commission_transaction_kind,
           commission_rate_rule_version, commission_rate_basis_points,
           commission_payer_rule_version, commission_payer,
           commission_split_rule_version, commission_total_minor,
           buyer_commission_minor, seller_commission_minor,
           buyer_payable_total_minor, seller_net_minor)
         VALUES (?, ?, ?, ?, ?, ?, 1, 10000, 10000, 10000, 'EGP', ?, ?, 'accepted',
           1, 'commission-policy-v4-ordinary-250bp-buyer-pays', 'ordinary_sale',
           'commission-rate-v2-250bp', 250, 'commission-payer-v1-buyer-full-fee',
           'buyer', 'commission-split-v2-50-20-20-10', 250, 250, 0, 10250, 10000)`,
      ).run(...orderValues);
    } else {
      db.query(
        `INSERT INTO orders
          (id, product_id, merchant_id, customer_name, customer_phone,
           delivery_address, quantity, unit_price_minor, total_minor,
           commission_basis_minor, currency, canonical_product_id,
           idempotency_key, status)
         VALUES (?, ?, ?, ?, ?, ?, 1, 10000, 10000, 10000, 'EGP', ?, ?, 'accepted')`,
      ).run(...orderValues);
    }

    const allocationValues = [
      `allocation-${index + 1}`, id, `test-commission-idempotency-${index + 1}`,
    ];
    if (maxMigration >= 155) {
      db.query(
        `INSERT INTO commission_allocations
          (id, order_id, idempotency_key, currency, gross_minor,
           commission_minor, commission_rate_rule_version, project_share_minor,
           referral_share_minor, association_pool_minor, rule_version,
           referral_tree_share_minor, transaction_referral_share_minor,
           referral_channel_rule_version)
         VALUES (?, ?, ?, 'EGP', 10000, 250, 'commission-rate-v2-250bp', 125,
           100, 25, 'commission-split-v2-50-20-20-10', 50, 50,
           'referral-channel-v2-full-share-to-sole-verified-path')`,
      ).run(...allocationValues);
    } else if (maxMigration >= 133) {
      db.query(
        `INSERT INTO commission_allocations
          (id, order_id, idempotency_key, currency, gross_minor,
           commission_minor, commission_rate_rule_version, project_share_minor,
           referral_share_minor, association_pool_minor, rule_version,
           referral_tree_share_minor, transaction_referral_share_minor)
         VALUES (?, ?, ?, 'EGP', 10000, 250, 'commission-rate-v2-250bp', 125,
           100, 25, 'commission-split-v2-50-20-20-10', 50, 50)`,
      ).run(...allocationValues);
    } else {
      db.query(
        `INSERT INTO commission_allocations
          (id, order_id, idempotency_key, currency, gross_minor,
           commission_minor, project_share_minor, referral_share_minor,
           association_pool_minor)
         VALUES (?, ?, ?, 'EGP', 10000, 100, 50, 40, 10)`,
      ).run(...allocationValues);
    }

    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(id);
  }

  return db;
}

function insertRoute(
  db: Database,
  overrides: Record<string, string | number> = {},
) {
  const hasEpisodes = Boolean(db.query(
    "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='merchant_product_stockout_episodes'",
  ).get());
  const existingEpisode = hasEpisodes ? db.query(
    "SELECT id FROM merchant_product_stockout_episodes WHERE merchant_id=? AND canonical_product_id=? AND status='open' LIMIT 1",
  ).get(overrides.originalMerchantId ?? "merchant-a", overrides.canonicalProductId ?? "canonical-1") as { id:string } | null : null;
  if (hasEpisodes && !existingEpisode) {
    const origin = db.query(
      "SELECT id,stock,canonical_product_id FROM products WHERE id=? LIMIT 1",
    ).get(overrides.originalProductId ?? "origin-product") as {
      id:string;stock:number;canonical_product_id:string|null;
    } | null;
    if (origin && origin.stock === 0 && origin.canonical_product_id) {
      db.query("UPDATE products SET stock=1 WHERE id=? AND stock=0").run(origin.id);
      db.query("UPDATE products SET stock=0 WHERE id=? AND stock=1").run(origin.id);
    }
  }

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
    ...overrides,
  };

  db.query(
    `INSERT INTO stockout_referral_routes
      (id, original_product_id, original_merchant_id,
       receiving_product_id, receiving_merchant_id,
       canonical_product_id, manufacturing_year,
       confirmed_fulfilled_sales, identity_verified,
       original_stock_at_route, attempt_no, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
  );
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
        '["fixture","no sales","2025","","","","","new","",""]', 'verified', '2026-10-27T00:00:00Z')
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
    ).toThrow(/audit (identity|fields) are? immutable/);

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
    ).toThrow(/audit (identity|fields) are? immutable/);

    expect(() =>
      db.query(
        "DELETE FROM user_notifications WHERE id='notification-origin'",
      ).run(),
    ).toThrow(/stockout notification audit evidence cannot be deleted/);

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


test("route order intent rejects an idempotency key that differs from the pending order; route order intent cannot be recorded before the route notification state is valid; fulfilled route evidence requires matching fulfilled order and allocation", () => {
  const db = createDatabase();

  try {
    insertRoute(db, { receivingProductId: "receiver-product-b" });
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id,
         commission_snapshot_required,commission_policy_version,commission_transaction_kind,
         commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
         commission_payer,commission_split_rule_version,commission_total_minor,
         buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,
         commission_destination_policy_version)
       VALUES ('legacy-route-order','receiver-product','merchant-b','Legacy Customer','01000000000',
         'Legacy route address',1,10000,10000,10000,'EGP','pending',NULL,'not_applicable',
         'canonical-1','legacy-route-order-key',NULL,1,
         'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
         'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
         'commission-split-v2-50-20-20-10',250,125,125,10125,9875,
         'commission-destination-v2-project50-association10-horizontal20-vertical20')`,
    ).run();
    expect(() => db.query(
      `INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
       VALUES ('intent-before-notification','route-1','legacy-route-order','legacy-route-order-key',
         'origin-product','merchant-a','receiver-product','merchant-b','canonical-1','2025')`,
    ).run()).toThrow();

    markRouteNotified(db, "route-1");

    expect(() => db.query(
      `INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
       VALUES ('intent-wrong-order-key','route-1','legacy-route-order','different-order-key',
         'origin-product','merchant-a','receiver-product','merchant-b','canonical-1','2025')`,
    ).run()).toThrow();

    db.query(
      `INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
       VALUES ('legacy-route-intent','route-1','legacy-route-order','legacy-route-order-key',
         'origin-product','merchant-a','receiver-product','merchant-b','canonical-1','2025')`,
    ).run();
    db.query("UPDATE orders SET status='accepted' WHERE id='legacy-route-order'").run();
    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         commission_rate_rule_version,project_share_minor,referral_share_minor,
         association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,
         rule_version)
       VALUES ('legacy-route-allocation','legacy-route-order','legacy-route-allocation-key',
         'EGP',10000,250,'commission-rate-v2-250bp',125,100,25,50,50,
         'commission-split-v2-50-20-20-10')`,
    ).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='legacy-route-order'").run();
    db.query(
      `INSERT INTO stockout_route_fulfilled_evidence
        (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id)
       VALUES ('legacy-route-evidence','route-1','legacy-route-order',
         'legacy-route-allocation','legacy-route-intent','canonical-1',
         'receiver-product','merchant-b')`,
    ).run();
    expect(() => db.query(
      `INSERT INTO stockout_route_fulfilled_evidence
        (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id)
       VALUES ('allocation-route-evidence-other','route-1','legacy-route-order',
         'allocation-1','legacy-route-intent','canonical-1','receiver-product','merchant-b')`,
    ).run()).toThrow();

    expect(() => db.query(
      `INSERT INTO stockout_route_fulfilled_evidence
        (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id)
       VALUES ('evidence-wrong-recipient','route-1','legacy-route-order',
         'legacy-route-allocation','legacy-route-intent','canonical-1','receiver-product','merchant-c')`,
    ).run()).toThrow();

    expect(() => db.query(
      `INSERT INTO stockout_route_fulfilled_evidence
        (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id)
       VALUES ('evidence-wrong-product','route-1','legacy-route-order',
         'legacy-route-allocation','legacy-route-intent','canonical-1','receiver-product-b','merchant-b')`,
    ).run()).toThrow();

    expect(() => db.query(
      "UPDATE stockout_route_fulfilled_evidence SET receiving_merchant_id='merchant-c' WHERE id='legacy-route-evidence'",
    ).run()).toThrow();

    expect(() => db.query(
      "DELETE FROM stockout_route_fulfilled_evidence WHERE id='legacy-route-evidence'",
    ).run()).toThrow();


    const beforeIntent = db.query(
      `SELECT id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
              receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year
       FROM stockout_route_order_intents WHERE id='legacy-route-intent'`,
    ).get();
    const beforeEvidence = db.query(
      `SELECT id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
              receiving_product_id,receiving_merchant_id
       FROM stockout_route_fulfilled_evidence WHERE id='legacy-route-evidence'`,
    ).get();

    const journeyMigration = readFileSync(
      join(migrationDir, "0136_stockout_route_journey_sessions.sql"),
      "utf8",
    );
    db.transaction(() => db.exec(journeyMigration))();

    expect(db.query(
      `SELECT id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
              receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,
              journey_id,terminal_hop_id,path_snapshot_sha256
       FROM stockout_route_order_intents WHERE id='legacy-route-intent'`,
    ).get()).toEqual({
      ...beforeIntent,
      journey_id: null,
      terminal_hop_id: null,
      path_snapshot_sha256: null,
    });
    expect(db.query(
      `SELECT id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
              receiving_product_id,receiving_merchant_id,journey_id,terminal_hop_id,path_snapshot_sha256
       FROM stockout_route_fulfilled_evidence WHERE id='legacy-route-evidence'`,
    ).get()).toEqual({
      ...beforeEvidence,
      journey_id: null,
      terminal_hop_id: null,
      path_snapshot_sha256: null,
    });
    expect(db.query("SELECT COUNT(*) AS count FROM stockout_route_chain_sessions").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM stockout_route_chain_hops").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT status FROM orders WHERE id='legacy-route-order'").get())
      .toEqual({ status: "fulfilled" });
    expect(db.query("SELECT status FROM commission_allocations WHERE id='legacy-route-allocation'").get())
      .toEqual({ status: "pending" });
  } finally {
    db.close();
  }
});


test("journey sessions are independent traversals over reusable route edges", () => {
  const db = createDatabase();
  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");

    for (const [journeyId, key] of [
      ["journey-customer-one", "journey-key-one"],
      ["journey-customer-two", "journey-key-two"],
    ] as const) {
      db.query(
        "INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) VALUES (?,?,?,'route-resolution-v1')",
      ).run(journeyId, "route-1", key);
      db.query(
        "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) VALUES (?,?, 'resolved', ?, 'journey resolved')",
      ).run(`${journeyId}-resolved-event`, journeyId, `${key}:resolved`);
      db.query(
        `INSERT INTO stockout_route_chain_hops
          (id,journey_id,hop_index,route_id,predecessor_hop_id,
           original_product_id,original_merchant_id,receiving_product_id,
           receiving_merchant_id,canonical_product_id,manufacturing_year,
           route_status_snapshot)
         VALUES (? ,?,1,'route-1',NULL,'origin-product','merchant-a',
           'receiver-product','merchant-b','canonical-1','2025','restock_notified')`,
      ).run(`${journeyId}-hop-1`, journeyId);
    }

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_route_chain_hops WHERE route_id='route-1'",
      ).get(),
    ).toEqual({ count: 2 });
    expect(
      db.query(
        "SELECT route_status FROM stockout_referral_routes WHERE id='route-1'",
      ).get(),
    ).toEqual({ route_status: "restock_notified" });

    expect(() =>
      db.query(
        "UPDATE stockout_route_chain_sessions SET status='cancelled' WHERE id='journey-customer-one'",
      ).run(),
    ).toThrow(/invalid or incomplete stockout journey state transition/);
    expect(
      db.query(
        "SELECT status FROM stockout_route_chain_sessions WHERE id='journey-customer-one'",
      ).get(),
    ).toEqual({ status: "resolved" });
    expect(
      db.query(
        "SELECT status FROM stockout_route_chain_sessions WHERE id='journey-customer-two'",
      ).get(),
    ).toEqual({ status: "resolved" });
  } finally {
    db.close();
  }
});

test("journey hop insertion requires a contiguous exact predecessor handoff", () => {
  const db = createDatabase();
  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    insertRoute(db, {
      id: "route-wrong-handoff",
      originalProductId: "origin-product",
      originalMerchantId: "merchant-a",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 2,
      idempotencyKey: "route-wrong-handoff-key",
    });
    markRouteNotified(db, "route-wrong-handoff");

    db.query(
      "INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) VALUES ('journey-handoff','route-1','journey-handoff-key','route-resolution-v1')",
    ).run();
    db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-handoff-hop-1','journey-handoff',1,'route-1',NULL,
         'origin-product','merchant-a','receiver-product','merchant-b',
         'canonical-1','2025','restock_notified')`,
    ).run();

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_chain_hops
          (id,journey_id,hop_index,route_id,predecessor_hop_id,
           original_product_id,original_merchant_id,receiving_product_id,
           receiving_merchant_id,canonical_product_id,manufacturing_year,
           route_status_snapshot,append_idempotency_key)
         VALUES ('journey-handoff-hop-2','journey-handoff',2,
           'route-wrong-handoff','journey-handoff-hop-1',
           'origin-product','merchant-a','receiver-product-c','merchant-c',
           'canonical-1','2025','restock_notified','wrong-handoff-key')`,
      ).run(),
    ).toThrow(/exact same-session predecessor and route snapshot/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_route_chain_hops WHERE journey_id='journey-handoff'",
      ).get(),
    ).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("journey hop identity and journey events are append-only", () => {
  const db = createDatabase();
  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    db.query(
      "INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) VALUES ('journey-immutable','route-1','journey-immutable-key','route-resolution-v1')",
    ).run();
    db.query(
      "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) VALUES ('journey-immutable-event','journey-immutable','resolved','journey-immutable-event-key','resolved')",
    ).run();

    expect(() =>
      db.query(
        "UPDATE stockout_route_chain_events SET note='rewritten' WHERE id='journey-immutable-event'",
      ).run(),
    ).toThrow(/journey events are append-only/);
    expect(() =>
      db.query(
        "DELETE FROM stockout_route_chain_events WHERE id='journey-immutable-event'",
      ).run(),
    ).toThrow(/journey events are append-only/);
    expect(() =>
      db.query(
        "DELETE FROM stockout_route_chain_sessions WHERE id='journey-immutable'",
      ).run(),
    ).toThrow(/journey sessions are append-only/);
  } finally {
    db.close();
  }
});


test("journey hop schema supports the initial edge plus three transfers and rejects a fifth hop", () => {
  const db = createDatabase();
  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    db.query(
      "INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) VALUES ('journey-hop-limit','route-1','journey-hop-limit-key','route-resolution-v1')",
    ).run();
    db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-hop-limit-1','journey-hop-limit',1,'route-1',NULL,
         'origin-product','merchant-a','receiver-product','merchant-b',
         'canonical-1','2025','restock_notified')`,
    ).run();

    expect(() => db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-hop-limit-5','journey-hop-limit',5,'route-1',
         'journey-hop-limit-1','origin-product','merchant-a',
         'receiver-product','merchant-b','canonical-1','2025','restock_notified')`,
    ).run()).toThrow(/CHECK constraint failed|journey hop requires exact same-session predecessor and route snapshot/);

    expect(() => db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-hop-limit-2','journey-hop-limit',2,'route-1',
         'journey-hop-limit-1','receiver-product','merchant-b',
         'receiver-product-c','merchant-c','canonical-1','2025','restock_notified')`,
    ).run()).toThrow(/CHECK constraint failed|UNIQUE constraint failed|journey hop requires exact same-session predecessor and route snapshot/);
  } finally {
    db.close();
  }
});


test("journey hop append keys are unique and one predecessor cannot fork", () => {
  const db = createDatabase();
  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    db.query("UPDATE products SET stock=0 WHERE owner_id='merchant-b' AND canonical_product_id='canonical-1'").run();

    for (const [index, id] of ["merchant-b-sale-1", "merchant-b-sale-2", "merchant-b-sale-3"].entries()) {
      db.query(
        `INSERT INTO orders
          (id, product_id, merchant_id, customer_name, customer_phone,
           delivery_address, quantity, unit_price_minor, total_minor,
           commission_basis_minor, currency, canonical_product_id,
           idempotency_key, status, commission_snapshot_required,
           commission_policy_version,commission_transaction_kind,
           commission_rate_rule_version,commission_rate_basis_points,
           commission_payer_rule_version,commission_payer,
           commission_split_rule_version,commission_total_minor,
           buyer_commission_minor,seller_commission_minor,
           buyer_payable_total_minor,seller_net_minor,commission_destination_policy_version)
         VALUES (?, 'receiver-product', 'merchant-b', 'Test Customer',
           '01000000000', 'Test Address', 1, 10000, 10000, 10000,
           'EGP', 'canonical-1', ?, 'accepted', 1,
           'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
           'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp',
           'shared','commission-split-v2-50-20-20-10',250,125,125,10125,9875,'commission-destination-v2-project50-association10-horizontal20-vertical20')`,
      ).run(id, `merchant-b-sale-key-${index + 1}`);
      db.query(
        `INSERT INTO commission_allocations
          (id, order_id, idempotency_key, currency, gross_minor, commission_minor,
           commission_rate_rule_version, project_share_minor, referral_share_minor,
           association_pool_minor, referral_tree_share_minor, transaction_referral_share_minor,
           rule_version, referral_channel_rule_version)
         VALUES (?, ?, ?, 'EGP', 10000, 250, 'commission-rate-v2-250bp',
           125, 100, 25, 50, 50, 'commission-split-v2-50-20-20-10',
           'referral-channel-v2-full-share-to-sole-verified-path')`,
      ).run(`merchant-b-allocation-${index + 1}`, id, `merchant-b-allocation-key-${index + 1}`);
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(id);
    }

    insertRoute(db, {
      id: "route-2",
      originalProductId: "receiver-product",
      originalMerchantId: "merchant-b",
      receivingProductId: "receiver-product-c",
      receivingMerchantId: "merchant-c",
      attemptNo: 1,
      idempotencyKey: "route-2-idempotency",
    });
    markRouteNotified(db, "route-2");

    db.query(
      `INSERT INTO stockout_route_chain_sessions
        (id,starting_route_id,idempotency_key,resolution_policy_version)
       VALUES ('journey-append','route-1','journey-append-key','route-resolution-v1')`,
    ).run();
    db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-append-hop-1','journey-append',1,'route-1',NULL,
         'origin-product','merchant-a','receiver-product','merchant-b',
         'canonical-1','2025','restock_notified')`,
    ).run();

    db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot,append_idempotency_key)
       VALUES ('journey-append-hop-2','journey-append',2,'route-2',
         'journey-append-hop-1','receiver-product','merchant-b',
         'receiver-product-c','merchant-c','canonical-1','2025',
         'restock_notified','stockout-journey-hop:key-2')`,
    ).run();

    expect(() => db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot,append_idempotency_key)
       VALUES ('journey-append-fork','journey-append',3,'route-1',
         'journey-append-hop-1','receiver-product','merchant-b',
         'receiver-product-c','merchant-c','canonical-1','2025',
         'restock_notified','stockout-journey-hop:key-3')`,
    ).run()).toThrow(/journey hop requires exact same-session predecessor and route snapshot/);

    db.query(
      `INSERT INTO stockout_route_chain_sessions
        (id,starting_route_id,idempotency_key,resolution_policy_version)
       VALUES ('journey-append-second','route-1','journey-append-second-key','route-resolution-v1')`,
    ).run();
    db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-append-second-hop-1','journey-append-second',1,
         'route-1',NULL,'origin-product','merchant-a','receiver-product',
         'merchant-b','canonical-1','2025','restock_notified')`,
    ).run();

    expect(() => db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot,append_idempotency_key)
       VALUES ('journey-append-key-reuse','journey-append-second',2,'route-2',
         'journey-append-second-hop-1','receiver-product','merchant-b',
         'receiver-product-c','merchant-c','canonical-1','2025',
         'restock_notified','stockout-journey-hop:key-2')`,
    ).run()).toThrow(/UNIQUE constraint failed: stockout_route_chain_hops.append_idempotency_key/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_route_chain_hops WHERE journey_id='journey-append'",
    ).get()).toEqual({ count: 2 });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_route_chain_hops WHERE journey_id='journey-append-second'",
    ).get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});


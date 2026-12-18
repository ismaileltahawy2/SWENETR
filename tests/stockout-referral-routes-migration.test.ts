import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";
import { snapshotCommissionPayerTahawyOrderLine } from "../src/lib/commerce/commission-payer-tahawy";
const d1LocalHarness = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");

const databaseSnapshots = new Map<string, Uint8Array>();

function createDatabase(maxMigration = Number.POSITIVE_INFINITY, seedRouteSales = true) {
  const snapshotKey = `${Number.isFinite(maxMigration) ? maxMigration : "all"}:${seedRouteSales ? "seeded" : "unseeded"}`;
  const cachedSnapshot = databaseSnapshots.get(snapshotKey);
  if (cachedSnapshot) {
    const restored = Database.deserialize(cachedSnapshot);
    restored.exec("PRAGMA foreign_keys = ON");
    return restored;
  }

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
    ["customer-route-sales", "customer"],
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
      (id,brand,model,condition,canonical_key,verification_status,verified_at)
     VALUES (?,?,?,?,?,?,?)`,
  ).run(
    "canonical-1",
    "Fixture",
    "Model",
    "new",
    JSON.stringify(["fixture", "model", "2025", "", "", "", "", "new", "", ""]),
    "verified",
    new Date().toISOString(),
  );

  const productColumns = new Set(
    (db.query("PRAGMA table_info(products)").all() as Array<{ name: string }>).map(row => row.name),
  );
  const hasCurrencySnapshot = productColumns.has("currency_minor_unit_precision")
    && productColumns.has("currency_definition_version_id");
  const currencyDefinitionId = hasCurrencySnapshot ? seedApprovedEgpCurrencyFixture(db) : null;
  const insertProduct = (id: string, ownerId: string, title: string, stock: number) => {
    if (hasCurrencySnapshot) {
      db.query(`
        INSERT INTO products
          (id,owner_id,title,price_minor,stock,status,canonical_product_id,currency,currency_minor_unit_precision,currency_definition_version_id)
        VALUES (?,?,?,?,?,'active','canonical-1','EGP',2,?)
      `).run(id, ownerId, title, 100, stock, currencyDefinitionId);
    } else {
      db.query(`
        INSERT INTO products (id,owner_id,title,price_minor,stock,status,canonical_product_id)
        VALUES (?,?,?,?,?,'active','canonical-1')
      `).run(id, ownerId, title, 100, stock);
    }
  };
  insertProduct("origin-product", "merchant-a", "Origin", 0);
  insertProduct("receiver-product", "merchant-b", "Receiver", 4);
  insertProduct("receiver-product-b", "merchant-c", "Receiver B", 4);
  insertProduct("receiver-product-c", "merchant-d", "Receiver C", 4);
  insertProduct("receiver-product-d", "merchant-d", "Receiver D", 4);

  if (seedRouteSales && maxMigration >= 312) seedThreeCanonicalFulfilledSales(db);
  else if (seedRouteSales && maxMigration >= 135) seedLegacyBudgetSurplusAllocations(db);

  // Build each immutable migration baseline once, then clone it for isolated
  // tests. This keeps the full migration chain outside individual 5s test
  // deadlines without weakening or skipping any migration.
  databaseSnapshots.set(snapshotKey, db.serialize());
  return db;
}

function insertSharedPayerOrderFixture(db: Database, input: {
  id: string; productId: string; merchantId: string; customerName: string; customerPhone: string;
  deliveryAddress: string; quantity: number; unitPriceMinor: number; totalMinor: number;
  canonicalProductId: string; idempotencyKey: string; status: string; customerUserId?: string;
}) {
  const currency = db.query(`
    SELECT d.id,d.minor_unit_precision
    FROM currency_definition_registry_current c
    JOIN currency_definition_versions d ON d.id=c.definition_version_id
    WHERE c.currency_code='EGP' AND c.registry_status='active' AND d.approval_status='approved'
  `).get() as { id: string; minor_unit_precision: number } | null;
  if (!currency) throw new Error("Stockout order fixture requires the active approved EGP definition.");
  const commissionTotalMinor = Math.floor((input.totalMinor * 250 + 5000) / 10000);
  const buyerCommissionMinor = Math.floor(commissionTotalMinor / 2);
  const sellerCommissionMinor = Math.floor(commissionTotalMinor / 2);
  const payerSnapshot = snapshotCommissionPayerTahawyOrderLine({
    lineId: input.idempotencyKey, merchantId: input.merchantId,
    unitPriceMinor: input.unitPriceMinor, quantity: input.quantity, currency: "EGP",
    currencyMinorUnitPrecision: currency.minor_unit_precision,
    currencyDefinitionVersionId: currency.id,
  });
  const payerSnapshotJson = JSON.stringify(payerSnapshot);
  const payerSnapshotSha256 = createHash("sha256").update(payerSnapshotJson).digest("hex");
  db.query(`
    INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,commission_basis_minor,currency,
      currency_minor_unit_precision,currency_definition_version_id,status,
      commission_status,canonical_product_id,idempotency_key,customer_user_id,
      commission_snapshot_required,commission_policy_version,commission_transaction_kind,
      commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
      commission_payer,commission_split_rule_version,commission_total_minor,
      buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,
      commission_payer_tahawy_rule_version,commission_total_tahawy,buyer_commission_tahawy,
      seller_commission_tahawy,budget_surplus_remainder_tahawy,
      commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256,
      referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version
    ) VALUES (?,?,?,?,?,?,?,?,?,?,'EGP',?,?,?,'pending',?,?,?,1,
      'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
      'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
      'commission-split-v2-50-20-20-10',?,?,?,?,?,
      'commission-payer-v3-equal-125bp-tahawy',?,?,?,?,?,?,
      'registration-tree-v1-child-double-parent',
      'referral-distribution-v2-dual-vertical-independent-channels',
      'commission-destination-v2-project50-association10-horizontal20-vertical20')
  `).run(
    input.id,input.productId,input.merchantId,input.customerName,input.customerPhone,
    input.deliveryAddress,input.quantity,input.unitPriceMinor,input.totalMinor,input.totalMinor,
    currency.minor_unit_precision,currency.id,input.status,input.canonicalProductId,input.idempotencyKey,
    input.customerUserId ?? "customer-route-sales",
    commissionTotalMinor,buyerCommissionMinor,sellerCommissionMinor,
    input.totalMinor+buyerCommissionMinor,input.totalMinor-sellerCommissionMinor,
    payerSnapshot.commissionTahawy,payerSnapshot.buyerCommissionTahawy,
    payerSnapshot.sellerCommissionTahawy,payerSnapshot.budgetSurplusRemainderTahawy,
    payerSnapshotJson,payerSnapshotSha256,
  );
}

function seedThreeCanonicalFulfilledSales(db: Database, productId = "origin-product") {
  for (let index=1; index<=3; index+=1) {
    const orderId = "stockout-qualified-sale-" + index;
    const idempotencyKey = "stockout-qualified-sale-key-" + index;
    insertSharedPayerOrderFixture(db,{
      id:orderId,productId,merchantId:"merchant-a",
      customerName:"Verified Sale Customer "+index,customerPhone:"0000000000",
      deliveryAddress:"Stockout route qualifying sale",quantity:1,unitPriceMinor:1000,
      totalMinor:1000,canonicalProductId:"canonical-1",idempotencyKey,status:"accepted",
      customerUserId:"customer-route-sales",
    });
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
    ).run(
      "stockout-qualified-allocation-"+index,orderId,"allocation:"+idempotencyKey,
      "EGP",1000,25,"commission-rate-v2-250bp",13,10,2,
      "commission-split-v2-50-20-20-10",5,5,
      "referral-channel-v2-full-share-to-sole-verified-path",
      "registration-tree-v1-child-double-parent",
      "referral-distribution-v2-dual-vertical-independent-channels",
      "commission-destination-v2-project50-association10-horizontal20-vertical20",
    );
    db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND status='accepted'").run(orderId);
  }
}

function seedLegacyBudgetSurplusAllocations(db: Database) {
  // These rows are pre-0133 historical allocations. Bypass the current-new-row
  // policy guard only while constructing this migration's legacy source data.
  const currentPolicyGuard = db.query(
    "SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='trg_commission_allocations_new_rows_require_current_policy'",
  ).get() as {sql:string} | null;
  if(currentPolicyGuard) db.exec("DROP TRIGGER trg_commission_allocations_new_rows_require_current_policy");
  try {
    for (const index of [1, 2, 3]) {
    const orderId = `fulfilled-order-${index}`;
    db.query(`
      INSERT INTO orders (
        id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
        quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,canonical_product_id
      ) VALUES (?, 'origin-product', 'merchant-a', 'Legacy Customer', '01000000000',
        'Legacy address', 1, 25000, 25000, 25000, 'EGP', 'accepted', 'canonical-1')
    `).run(orderId);
    db.query(`
      INSERT INTO commission_allocations (
        id,order_id,idempotency_key,currency,gross_minor,commission_minor,
        project_share_minor,referral_share_minor,association_pool_minor,rule_version
      ) VALUES (?, ?, ?, 'EGP', 25000, 250, 125, 100, 25, 'commission-split-v1-50-40-10')
    `).run(`allocation-${index}`, orderId, `legacy-allocation-key-${index}`);
    db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(orderId);
    }
  } finally {
    if(currentPolicyGuard?.sql) db.exec(currentPolicyGuard.sql);
  }
}

function insertRoute(
  db: Database,
  overrides: Record<string, string | number> = {},
) {
  const hasEpisodes = Boolean(db.query(
    "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='merchant_product_stockout_episodes'",
  ).get());
  let existingEpisode = hasEpisodes ? db.query(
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
    existingEpisode = db.query(
      "SELECT id FROM merchant_product_stockout_episodes WHERE merchant_id=? AND canonical_product_id=? AND status='open' LIMIT 1",
    ).get(overrides.originalMerchantId ?? "merchant-a", overrides.canonicalProductId ?? "canonical-1") as { id:string } | null;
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
    stockoutEpisodeId: existingEpisode?.id ?? "",
    ...overrides,
  };
  if (!Object.prototype.hasOwnProperty.call(overrides, "receivingMerchantId")) {
    const receiver = db.query("SELECT owner_id FROM products WHERE id=?").get(route.receivingProductId) as {owner_id:string}|null;
    if (receiver?.owner_id) route.receivingMerchantId = receiver.owner_id;
  }

  const hasEpisodeBinding = (db.query("PRAGMA table_info(stockout_referral_routes)").all() as Array<{name:string}>)
    .some((column) => column.name === "stockout_episode_id");
  const routeColumns = [
    "id", "original_product_id", "original_merchant_id",
    "receiving_product_id", "receiving_merchant_id",
    "canonical_product_id", "manufacturing_year",
    "confirmed_fulfilled_sales", "identity_verified",
    "original_stock_at_route", "attempt_no", "idempotency_key",
    ...(hasEpisodeBinding ? ["stockout_episode_id"] : []),
  ];
  const routeValues: Array<string|number> = [
    route.id, route.originalProductId, route.originalMerchantId,
    route.receivingProductId, route.receivingMerchantId,
    route.canonicalProductId, route.manufacturingYear,
    route.confirmedFulfilledSales, route.identityVerified,
    route.originalStockAtRoute, route.attemptNo, route.idempotencyKey,
    ...(hasEpisodeBinding ? [String(route.stockoutEpisodeId)] : []),
  ];
  db.query(
    `INSERT INTO stockout_referral_routes (${routeColumns.join(",")})
     VALUES (${routeValues.map(() => "?").join(",")})`,
  ).run(...routeValues);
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

test("0390 binds only timestamp-proven legacy routes and leaves outside-window rows unbound", () => {
  const db = createDatabase(389, true);
  try {
    const openedAt = "2026-12-13 11:00:00";
    const routeCreatedAt = "2026-12-13 12:00:00";
    db.query(`
      INSERT INTO merchant_product_stockout_episodes
        (id,merchant_id,canonical_product_id,episode_number,status,opening_reason,opened_at)
      VALUES ('episode-exact-backfill','merchant-a','canonical-1',1,'open','stock_depletion',?)
    `).run(openedAt);

    db.query(`
      INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
         attempt_no,idempotency_key,created_at)
      VALUES ('exact-legacy-route','origin-product','merchant-a','receiver-product',
        'merchant-b','canonical-1','2025',3,1,0,1,'exact-legacy-route-key',?)
    `).run(routeCreatedAt);
    // Historical attempt 1 must already be durably notified before attempt 2
    // can exist. Keep the fixture consistent with the live sequence guard.
    markRouteNotified(db, "exact-legacy-route");

    // A route created before the episode opened remains unbound. A single
    // currently open episode is not proof that it authorized this historical route.
    db.query(`
      INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
         attempt_no,idempotency_key,created_at)
      VALUES ('outside-episode-window-route','origin-product','merchant-a','receiver-product-b',
        'merchant-c','canonical-1','2025',3,1,0,2,'outside-episode-window-route-key','2026-12-13 10:00:00')
    `).run();

    const migration = readFileSync(
      new URL("../migrations/0390_bind_stockout_routes_to_stockout_episode.sql", import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0390_bind_stockout_routes_to_stockout_episode.sql",migration);

    expect(db.query(
      "SELECT stockout_episode_id FROM stockout_referral_routes WHERE id='exact-legacy-route'",
    ).get()).toEqual({stockout_episode_id:"episode-exact-backfill"});
    expect(db.query(
      "SELECT stockout_episode_id FROM stockout_referral_routes WHERE id='outside-episode-window-route'",
    ).get()).toEqual({stockout_episode_id:null});

    expect(() => db.query(
      "UPDATE stockout_referral_routes SET stockout_episode_id=NULL WHERE id='exact-legacy-route'",
    ).run()).toThrow(/identity is immutable/);
    expect(() => db.query(
      "UPDATE stockout_referral_routes SET stockout_episode_id='episode-exact-backfill' WHERE id='outside-episode-window-route'",
    ).run()).toThrow(/identity is immutable/);
  } finally {
    db.close();
  }
});

test("0390 leaves a legacy route unbound when second-precision timestamps match two adjacent stockout episodes", () => {
  const db = createDatabase(389, true);
  try {
    const boundary = "2026-12-13 12:00:00";
    db.query(`
      INSERT INTO merchant_product_stockout_episodes
        (id,merchant_id,canonical_product_id,episode_number,status,opening_reason,opened_at)
      VALUES ('episode-before-boundary','merchant-a','canonical-1',1,'open','stock_depletion',?)
    `).run(boundary);

    db.query(`
      INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
         attempt_no,idempotency_key,created_at)
      VALUES ('ambiguous-legacy-route','origin-product','merchant-a','receiver-product',
        'merchant-b','canonical-1','2025',3,1,0,1,'ambiguous-legacy-route-key',?)
    `).run(boundary);

    db.query("UPDATE products SET stock=1 WHERE id='origin-product'").run();
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key,created_at)
      VALUES ('boundary-restock','merchant-a','origin-product','canonical-1','merchant-a',
        'merchant_restock',1,0,1,'boundary-restock-key',?)
    `).run(boundary);
    expect(db.query(
      "SELECT status,closed_at FROM merchant_product_stockout_episodes WHERE id='episode-before-boundary'",
    ).get()).toEqual({status:"closed",closed_at:boundary});

    db.query("DROP TRIGGER IF EXISTS trg_products_open_stockout_episode_after_depletion").run();
    db.query("UPDATE products SET stock=0 WHERE id='origin-product'").run();
    db.query(`
      INSERT INTO merchant_product_stockout_episodes
        (id,merchant_id,canonical_product_id,episode_number,status,opening_reason,opened_at)
      VALUES ('episode-after-boundary','merchant-a','canonical-1',2,'open','stock_depletion',?)
    `).run(boundary);

    expect(db.query(`
      SELECT COUNT(*) AS count FROM merchant_product_stockout_episodes episode
      WHERE episode.merchant_id='merchant-a' AND episode.canonical_product_id='canonical-1'
        AND datetime(episode.opened_at)<=datetime(?)
        AND (episode.closed_at IS NULL OR datetime(episode.closed_at)>=datetime(?))
    `).get(boundary,boundary)).toEqual({count:2});

    const migration = readFileSync(
      new URL("../migrations/0390_bind_stockout_routes_to_stockout_episode.sql", import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0390_bind_stockout_routes_to_stockout_episode.sql",migration);

    expect(db.query(
      "SELECT stockout_episode_id FROM stockout_referral_routes WHERE id='ambiguous-legacy-route'",
    ).get()).toEqual({stockout_episode_id:null});
  } finally {
    db.close();
  }
});

// Prebuild every migration fixture variant before timed test callbacks begin.
for (const [maxMigration, seedRouteSales] of [
  [Number.POSITIVE_INFINITY, true],
  [120, true],
  [135, true],
  [389, true],
  [Number.POSITIVE_INFINITY, false],
] as const) {
  const baseline = createDatabase(maxMigration, seedRouteSales);
  baseline.close();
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
      receivingProductId: "receiver-product-b",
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

      markRouteNotified(db, "route-1");

      expect(() =>
        insertRoute(db, {
          id: "route-stocked",
          receivingProductId: "receiver-product-b",
          receivingMerchantId: "merchant-c",
          attemptNo: 2,
          idempotencyKey: "route-stocked-key",
          originalStockAtRoute: 1,
        }),
      ).toThrow();

      expect(() =>
        insertRoute(db, {
          id: "route-insufficient-sales",
          receivingProductId: "receiver-product-b",
          receivingMerchantId: "merchant-c",
          attemptNo: 2,
          idempotencyKey: "route-insufficient-sales-key",
          confirmedFulfilledSales: 2,
        }),
      ).toThrow();

      expect(() =>
        insertRoute(db, {
          id: "route-inflated-sales",
          receivingProductId: "receiver-product-b",
          receivingMerchantId: "merchant-c",
          attemptNo: 2,
          idempotencyKey: "route-inflated-sales-key",
          confirmedFulfilledSales: 4,
        }),
      ).toThrow(/stockout route requires matching verified manufacturing year and three persisted fulfilled sales/);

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
  const db = createDatabase(Number.POSITIVE_INFINITY,false);

  try {
    db.query(`
      INSERT INTO canonical_product_identities
        (id, brand, model, condition, canonical_key, verification_status, verified_at)
      VALUES ('canonical-no-sales', 'Fixture', 'No Sales', 'new',
        '["fixture","no sales","2025","","","","","new","",""]', 'verified', '2026-10-27T00:00:00Z')
    `).run();
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id, currency, currency_minor_unit_precision, currency_definition_version_id)
      VALUES ('origin-no-sales', 'merchant-a', 'No Sales Origin', 100, 0, 'active', 'canonical-no-sales','EGP',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'))
    `).run();
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id, currency, currency_minor_unit_precision, currency_definition_version_id)
      VALUES ('receiver-no-sales', 'merchant-b', 'No Sales Receiver', 100, 4, 'active', 'canonical-no-sales','EGP',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'))
    `).run();

    expect(() => insertRoute(db, {
      id: "route-fabricated-sales",
      originalProductId: "origin-no-sales",
      receivingProductId: "receiver-no-sales",
      canonicalProductId: "canonical-no-sales",
      confirmedFulfilledSales: 3,
      idempotencyKey: "route-fabricated-sales-key",
    })).toThrow(/matching verified manufacturing year and three persisted fulfilled sales|three real fulfilled sales of the exact canonical product/);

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

    const egpDefinition = db.query(
      "SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'",
    ).get() as { definition_version_id: string };
    db.query(
      `INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id, currency, currency_minor_unit_precision, currency_definition_version_id)
       VALUES (?, ?, ?, ?, ?, 'active', ?, 'EGP', 2, ?)`,
    ).run(
      "supplier-owned-matching-product",
      "supplier-route-recipient",
      "Supplier Stock",
      100,
      4,
      "canonical-1",
      egpDefinition.definition_version_id,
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
        (id,owner_id,title,price_minor,stock,status,canonical_product_id,currency,currency_minor_unit_precision,currency_definition_version_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'EGP', 2, (SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'))`,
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
        (id,owner_id,title,price_minor,stock,status,canonical_product_id,currency,currency_minor_unit_precision,currency_definition_version_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'EGP', 2, (SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'))`,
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
        receivingProductId: "receiver-product-b",
        receivingMerchantId: "merchant-c",
        attemptNo: 2,
        idempotencyKey: "route-attempt-2-key",
      }),
    ).toThrow();

    markRouteNotified(db, "route-1");

    expect(() =>
      insertRoute(db, {
        id: "route-attempt-2",
        receivingProductId: "receiver-product-b",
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
      receivingProductId: "receiver-product-b",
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
      receivingProductId: "receiver-product-b",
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
    ).toEqual({ status: "paused", is_deleted: 0 });

    expect(() =>
      insertRoute(db, {
        id: "route-4",
        receivingProductId: "receiver-product",
        receivingMerchantId: "merchant-b",
        attemptNo: 4,
        idempotencyKey: "route-idempotency-4",
      }),
    ).toThrow();
  } finally {
    db.close();
  }
});


test("route order intent requires the exact receiving product and is append-only", () => {
  const db = createDatabase();

  try {
    insertRoute(db, { receivingProductId: "receiver-product-b" });
    markRouteNotified(db, "route-1");
    insertSharedPayerOrderFixture(db, {
      id:"order-route-1",productId:"receiver-product-b",merchantId:"merchant-c",
      customerName:"Test Customer",customerPhone:"0123456789",deliveryAddress:"Test delivery address",
      quantity:1,unitPriceMinor:100,totalMinor:100,canonicalProductId:"canonical-1",
      idempotencyKey:"order-route-key-1",status:"pending",
    });

    db.query(
      `INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
       VALUES ('intent-1','route-1','order-route-1','order-route-key-1','origin-product',
         'merchant-a','receiver-product-b','merchant-c','canonical-1','2025')`,
    ).run();

    expect(() => db.query(
      `INSERT OR REPLACE INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
       VALUES ('intent-1','route-1','order-route-1','order-route-key-1','origin-product',
         'merchant-a','receiver-product-b','merchant-c','canonical-1','2025')`,
    ).run()).toThrow(/cannot be replaced/);

    expect(() =>
      db.query("UPDATE orders SET idempotency_key='rewritten-order-key' WHERE id='order-route-1'").run(),
    ).toThrow(/order idempotency key is immutable/);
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
    insertRoute(db, { receivingProductId: "receiver-product-b" });
    markRouteNotified(db, "route-1");
    insertSharedPayerOrderFixture(db, {
      id:"order-route-key-mismatch",productId:"receiver-product-b",merchantId:"merchant-c",
      customerName:"Test Customer",customerPhone:"0123456789",deliveryAddress:"Test delivery address",
      quantity:1,unitPriceMinor:100,totalMinor:100,canonicalProductId:"canonical-1",
      idempotencyKey:"actual-order-key",status:"pending",
    });

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_order_intents
          (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
           receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
         VALUES ('intent-key-mismatch','route-1','order-route-key-mismatch','different-intent-key',
           'origin-product','merchant-a','receiver-product-b','merchant-c','canonical-1','2025')`,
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
    insertRoute(db, { receivingProductId: "receiver-product-b" });
    insertSharedPayerOrderFixture(db, {
      id:"order-route-unnotified",productId:"receiver-product-b",merchantId:"merchant-c",
      customerName:"Test Customer",customerPhone:"0123456789",deliveryAddress:"Test delivery address",
      quantity:1,unitPriceMinor:100,totalMinor:100,canonicalProductId:"canonical-1",
      idempotencyKey:"order-route-key-unnotified",status:"pending",
    });

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_order_intents
          (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
           receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
         VALUES ('intent-unnotified','route-1','order-route-unnotified','order-route-key-unnotified',
           'origin-product','merchant-a','receiver-product-b','merchant-c','canonical-1','2025')`,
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
    insertSharedPayerOrderFixture(db, {
      id:"order-route-origin",productId:"origin-product",merchantId:"merchant-a",
      customerName:"Test Customer",customerPhone:"0123456789",deliveryAddress:"Test delivery address",
      quantity:1,unitPriceMinor:100,totalMinor:100,canonicalProductId:"canonical-1",
      idempotencyKey:"order-route-key-origin",status:"pending",
    });

    expect(() =>
      db.query(
        `INSERT INTO stockout_route_order_intents
          (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
           receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
         VALUES ('intent-origin','route-1','order-route-origin','order-route-key-origin',
           'origin-product','merchant-a','receiver-product-b','merchant-c','canonical-1','2025')`,
      ).run(),
    ).toThrow(/stockout route intent requires a matching pending order and verified route/);
  } finally {
    db.close();
  }
});


test("fulfilled route evidence binds the exact route intent, fulfilled order, and allocation", () => {
  const db = createDatabase();

  try {
    insertRoute(db, { receivingProductId: "receiver-product-b" });
    markRouteNotified(db, "route-1");
    insertSharedPayerOrderFixture(db, {
      id:"order-route-evidence",productId:"receiver-product-b",merchantId:"merchant-c",
      customerName:"Test Customer",customerPhone:"0123456789",deliveryAddress:"Test delivery address",
      quantity:1,unitPriceMinor:10000,totalMinor:10000,canonicalProductId:"canonical-1",
      idempotencyKey:"order-route-evidence-key",status:"pending",
    });

    db.query(
      `INSERT INTO stockout_route_order_intents
        (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,
         receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year)
       VALUES ('intent-evidence','route-1','order-route-evidence','order-route-evidence-key',
         'origin-product','merchant-a','receiver-product-b','merchant-c','canonical-1','2025')`,
    ).run();

    db.query(
      "UPDATE orders SET status='accepted' WHERE id='order-route-evidence'",
    ).run();

    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         commission_rate_rule_version,project_share_minor,referral_share_minor,
         association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,
         rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
       VALUES ('allocation-route-evidence','order-route-evidence','allocation-route-evidence-key',
         'EGP',10000,250,'commission-rate-v2-250bp',125,100,25,50,50,
         'commission-split-v2-50-20-20-10',
         'referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')`,
    ).run();
    expect(() =>
      db.query(
        `INSERT INTO stockout_route_fulfilled_evidence
          (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
           receiving_product_id,receiving_merchant_id)
         VALUES ('evidence-before-fulfillment','route-1','order-route-evidence',
           'allocation-route-evidence','intent-evidence','canonical-1',
           'receiver-product-b','merchant-c')`,
      ).run(),
    ).toThrow(/fulfilled route evidence requires matching fulfilled order and allocation/);

    expect(
      db.query(
        "SELECT COUNT(*) AS count FROM stockout_route_fulfilled_evidence WHERE order_id='order-route-evidence'",
      ).get(),
    ).toEqual({ count: 0 });

    insertSharedPayerOrderFixture(db, {
      id:"order-route-evidence-other",productId:"receiver-product-b",merchantId:"merchant-c",
      customerName:"Other Customer",customerPhone:"0123456788",deliveryAddress:"Other delivery address",
      quantity:1,unitPriceMinor:10000,totalMinor:10000,canonicalProductId:"canonical-1",
      idempotencyKey:"order-route-evidence-other-key",status:"accepted",
    });
    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         commission_rate_rule_version,project_share_minor,referral_share_minor,
         association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,
         rule_version,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
       VALUES ('allocation-route-evidence-other','order-route-evidence-other','allocation-route-evidence-other-key',
         'EGP',10000,250,'commission-rate-v2-250bp',125,100,25,50,50,
         'commission-split-v2-50-20-20-10',
         'referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')`,
    ).run();

    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-route-evidence-other'").run();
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
           'receiver-product-b','merchant-c')`,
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
         'receiver-product-b','merchant-c')`,
    ).run();

    expect(() => db.query(
      `INSERT OR REPLACE INTO stockout_route_fulfilled_evidence
        (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id)
       VALUES ('evidence-route-1','route-1','order-route-evidence',
         'allocation-route-evidence','intent-evidence','canonical-1',
         'receiver-product-b','merchant-c')`,
    ).run()).toThrow(/cannot be replaced/);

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
      receivingProductId: "receiver-product-b",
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
       JOIN merchant_product_stockout_episodes route_episode
         ON route_episode.id=r.stockout_episode_id
        AND route_episode.merchant_id=r.original_merchant_id
        AND route_episode.canonical_product_id=r.canonical_product_id
        AND route_episode.status='open'
       JOIN products receiving
         ON receiving.id=r.receiving_product_id
        AND receiving.owner_id=r.receiving_merchant_id
        AND receiving.status='active'
        AND receiving.deleted_at IS NULL
        AND receiving.stock>0
       JOIN products origin ON origin.id=r.original_product_id
        AND origin.owner_id=r.original_merchant_id
        AND origin.canonical_product_id=r.canonical_product_id
        AND ((origin.status='active' AND origin.deleted_at IS NULL) OR EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          WHERE terminal.original_product_id=r.original_product_id
            AND terminal.original_merchant_id=r.original_merchant_id
            AND terminal.canonical_product_id=r.canonical_product_id
            AND terminal.stockout_episode_id=route_episode.id
            AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
        ))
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
               AND terminal.original_merchant_id=r.original_merchant_id
               AND terminal.canonical_product_id=r.canonical_product_id
               AND terminal.stockout_episode_id=route_episode.id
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

    const terminalJourneySeed = db.query(
      `SELECT r.id AS route_id
       FROM stockout_referral_routes r
       JOIN merchant_product_stockout_episodes route_episode
         ON route_episode.id=r.stockout_episode_id
        AND route_episode.merchant_id=r.original_merchant_id
        AND route_episode.canonical_product_id=r.canonical_product_id
        AND route_episode.status='open'
       JOIN products origin ON origin.id=r.original_product_id
         AND origin.owner_id=r.original_merchant_id
         AND origin.canonical_product_id=r.canonical_product_id
         AND ((origin.status='active' AND origin.deleted_at IS NULL) OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.original_merchant_id=r.original_merchant_id
             AND terminal.canonical_product_id=r.canonical_product_id
             AND terminal.stockout_episode_id=route_episode.id
             AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
         ))
       JOIN products receiving ON receiving.id=r.receiving_product_id
         AND receiving.owner_id=r.receiving_merchant_id
         AND receiving.canonical_product_id=r.canonical_product_id
         AND receiving.status='active' AND receiving.deleted_at IS NULL
       WHERE r.id IN ('route-1','route-2','route-3') AND r.route_status IN ('restock_notified','listing_hidden')
         AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
           WHERE episode.merchant_id=r.original_merchant_id
             AND episode.canonical_product_id=r.canonical_product_id
             AND episode.status='open')=1
         AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
           WHERE inventory.owner_id=r.original_merchant_id
             AND inventory.canonical_product_id=r.canonical_product_id
             AND inventory.deleted_at IS NULL)=0`,
    ).all<{ route_id: string }>();
    expect(terminalJourneySeed.map((row) => row.route_id).sort()).toEqual([
      "route-1", "route-2", "route-3",
    ]);
  } finally {
    db.close();
  }
});


test("0121 permits one referral Budget Surplus destination per distinct reason", () => {
  const db = createDatabase(120);
    seedLegacyBudgetSurplusAllocations(db);
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  try {
    db.exec(readFileSync(join(migrationDir, "0121_budget_surplus_referral_remainder_reason.sql"), "utf8"));
    db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('tree-no-attribution','allocation-1','referral',10,'EGP',
         'no_referral_attribution','tree-no-attribution-key')`,
    ).run();
    db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('transaction-remainder','allocation-1','referral',29,'EGP',
         'referral_minor_unit_remainder','transaction-remainder-key')`,
    ).run();

    expect(db.query(
      "SELECT id,amount_minor,reason FROM budget_surplus_entries WHERE allocation_id='allocation-1' AND bucket_key='referral' ORDER BY reason",
    ).all()).toEqual([
      { id: "tree-no-attribution", amount_minor: 10, reason: "no_referral_attribution" },
      { id: "transaction-remainder", amount_minor: 29, reason: "referral_minor_unit_remainder" },
    ]);
    expect(db.query(
      "SELECT SUM(amount_minor) AS amount_minor,COUNT(*) AS entries FROM budget_surplus_entries WHERE allocation_id='allocation-1' AND bucket_key='referral'",
    ).get()).toEqual({ amount_minor: 39, entries: 2 });
    expect(() => db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('duplicate-reason','allocation-1','referral',1,'EGP',
         'no_referral_attribution','duplicate-reason-key')`,
    ).run()).toThrow(/UNIQUE constraint failed/);
  } finally {
    db.close();
  }
});


test("0121-0123 preserve populated legacy referral surplus and reserve without treating v1 as v2 settlement", () => {
  const db = createDatabase(120);
    seedLegacyBudgetSurplusAllocations(db);
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  try {
    db.exec(readFileSync(join(migrationDir, "0121_budget_surplus_referral_remainder_reason.sql"), "utf8"));
    db.query(
      `INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
       VALUES ('legacy-v1-referral-surplus','allocation-2','referral',1,'EGP',
         'no_referral_attribution','legacy-v1-referral-surplus-key')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserves
        (id,allocation_id,bucket_key,amount_minor,reason)
       VALUES ('legacy-v1-referral-reserve','allocation-1','referral',40,'held_for_review')`,
    ).run();

    for (const file of readdirSync(migrationDir)
      .filter((name) => /^\d+_.*\.sql$/.test(name)
        && Number(name.slice(0, 4)) >= 122
        && Number(name.slice(0, 4)) <= 123)
      .sort()) {
      db.exec(readFileSync(join(migrationDir, file), "utf8"));
    }

    expect(db.query(
      "SELECT id,allocation_id,bucket_key,amount_minor,currency,reason FROM budget_surplus_entries WHERE id='legacy-v1-referral-surplus'",
    ).get()).toEqual({
      id: "legacy-v1-referral-surplus",
      allocation_id: "allocation-2",
      bucket_key: "referral",
      amount_minor: 1,
      currency: "EGP",
      reason: "no_referral_attribution",
    });
    expect(db.query(
      "SELECT id,allocation_id,bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='legacy-v1-referral-reserve'",
    ).get()).toEqual({
      id: "legacy-v1-referral-reserve",
      allocation_id: "allocation-1",
      bucket_key: "referral",
      amount_minor: 40,
      reason: "held_for_review",
      status: "reserved",
    });
    expect(db.query(
      "SELECT gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id='legacy-v1-referral-reserve'",
    ).get()).toEqual({ gross_minor: 40, consumed_minor: 0, pending_minor: 0 });

    expect(() => db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot)
       VALUES ('legacy-v1-must-not-settle','allocation-1','fulfilled-order-1',
         'legacy-v1-referral-reserve','legacy-v1-settlement-key','EGP','legacy-only-evidence')`,
    ).run()).toThrow(/requires a fulfilled v2 allocation and its full held reserve/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_settlements WHERE id='legacy-v1-must-not-settle'",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("Budget Surplus migration preserves rows and supports referral remainder reasons", () => {
  const db = createDatabase(120);
    seedLegacyBudgetSurplusAllocations(db);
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
         VALUES ('over-cap-referral-remainder','allocation-2','referral',100,'EGP',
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
    insertSharedPayerOrderFixture(db, {
      id:"order-reserve-reclass",productId:"receiver-product-b",merchantId:"merchant-c",
      customerName:"Test Customer",customerPhone:"0123456789",deliveryAddress:"Test delivery address",
      quantity:1,unitPriceMinor:10000,totalMinor:10000,canonicalProductId:"canonical-1",
      idempotencyKey:"order-reserve-reclass-key",status:"accepted",
    });

    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         commission_rate_rule_version,project_share_minor,referral_share_minor,
         association_pool_minor,rule_version,referral_tree_share_minor,
         transaction_referral_share_minor,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
       VALUES ('allocation-reserve-reclass','order-reserve-reclass','allocation-reserve-reclass-key',
         'EGP',10000,250,'commission-rate-v2-250bp',125,100,25,
         'commission-split-v2-50-20-20-10',50,50,
         'referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')`,
    ).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reserve-reclass'").run();
    db.query(
      `INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason)
       VALUES ('reserve-reclass','allocation-reserve-reclass','referral',100,'held_for_review')`,
    ).run();

    db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,referral_distribution_policy_version)
       VALUES ('settlement-reclass','allocation-reserve-reclass','order-reserve-reclass',
         'reserve-reclass','settlement-reclass-key','EGP','{"source":"verified-test-fixture"}',
         'referral-distribution-v2-dual-vertical-independent-channels')`,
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
           'referral_tree','referral_tree_reward','another-missing-tree-reward',31,'EGP','reclass-tree-over-cap-key')`,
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


test("0122 rejects mismatched referral destination contracts and unsafe amounts", () => {
  const db = createDatabase();

  try {
    insertSharedPayerOrderFixture(db, {
      id:"order-reclass-contract",productId:"receiver-product",merchantId:"merchant-b",
      customerName:"Test Customer",customerPhone:"0123456789",deliveryAddress:"Test delivery address",
      quantity:1,unitPriceMinor:10000,totalMinor:10000,canonicalProductId:"canonical-1",
      idempotencyKey:"order-reclass-contract-key",status:"accepted",
    });
    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         commission_rate_rule_version,project_share_minor,referral_share_minor,
         association_pool_minor,rule_version,referral_tree_share_minor,
         transaction_referral_share_minor,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
       VALUES ('allocation-reclass-contract','order-reclass-contract','allocation-reclass-contract-key',
         'EGP',10000,250,'commission-rate-v2-250bp',125,100,25,
         'commission-split-v2-50-20-20-10',50,50,
         'referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')`,
    ).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reclass-contract'").run();
    db.query(
      `INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason)
       VALUES ('reserve-reclass-contract','allocation-reclass-contract','referral',100,'held_for_review')`,
    ).run();
    db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,referral_distribution_policy_version)
       VALUES ('settlement-reclass-contract','allocation-reclass-contract','order-reclass-contract',
         'reserve-reclass-contract','settlement-reclass-contract-key','EGP','{"source":"verified-test-fixture"}',
         'referral-distribution-v2-dual-vertical-independent-channels')`,
    ).run();

    const insert = (id: string, component: string, destinationKind: string, amount: number, currency = "EGP", key = id) =>
      db.query(
        `INSERT INTO commission_reserve_reclassifications
          (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
           destination_id,amount_minor,currency,idempotency_key)
         VALUES (?, 'settlement-reclass-contract','allocation-reclass-contract',
           'reserve-reclass-contract',?,?,?, ?,?,?)`,
      ).run(id, component, destinationKind, `destination-${id}`, amount, currency, key);

    expect(() => insert("wrong-kind", "referral_tree", "transaction_referral_reward", 1))
      .toThrow(/referral reserve reclassification source, component cap, or destination identity is invalid/);
    expect(() => insert("wrong-currency", "referral_tree", "referral_tree_reward", 1, "USD"))
      .toThrow(/referral reserve reclassification source, component cap, or destination identity is invalid/);
    expect(() => insert("fractional", "referral_tree", "referral_tree_reward", 1.5))
      .toThrow(/referral reserve reclassification source, component cap, or destination identity is invalid/);
    expect(() => insert("unsafe", "referral_tree", "referral_tree_reward", 9007199254740992))
      .toThrow(/referral reserve reclassification source, component cap, or destination identity is invalid/);
    expect(() => insert("zero", "referral_tree", "referral_tree_reward", 0))
      .toThrow(/CHECK constraint failed|referral reserve reclassification source/);
    expect(() => insert("negative", "referral_tree", "referral_tree_reward", -1))
      .toThrow(/CHECK constraint failed|referral reserve reclassification source/);

    insert("valid-budget-row", "referral_tree", "budget_surplus", 1, "EGP", "shared-reclass-key");
    expect(() => insert("duplicate-key", "transaction_referral", "budget_surplus", 1, "EGP", "shared-reclass-key"))
      .toThrow(/UNIQUE constraint failed|referral reserve reclassifications are append-only and cannot be replaced/);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserve_reclassifications WHERE settlement_id='settlement-reclass-contract'",
    ).get()).toEqual({ count: 1 });
    expect(db.query(
      "SELECT status FROM commission_referral_settlements WHERE id='settlement-reclass-contract'",
    ).get()).toEqual({ status: "preparing" });
  } finally {
    db.close();
  }
});


test("full referral reserve can be atomically reclassified to exact held reward destinations", () => {
  const db = createDatabase();

  try {
    insertSharedPayerOrderFixture(db, {
      id:"order-reserve-reclass-success",productId:"receiver-product-b",merchantId:"merchant-c",
      customerName:"Test Customer",customerPhone:"0123456789",deliveryAddress:"Test delivery address",
      quantity:1,unitPriceMinor:10000,totalMinor:10000,canonicalProductId:"canonical-1",
      idempotencyKey:"order-reserve-reclass-success-key",status:"accepted",
    });

    db.query(
      `INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_minor,
         commission_rate_rule_version,project_share_minor,referral_share_minor,
         association_pool_minor,rule_version,referral_tree_share_minor,
         transaction_referral_share_minor,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
       VALUES ('allocation-reserve-reclass-success','order-reserve-reclass-success',
         'allocation-reserve-reclass-success-key','EGP',10000,250,'commission-rate-v2-250bp',
         125,100,25,'commission-split-v2-50-20-20-10',50,50,
         'referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')`,
    ).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='order-reserve-reclass-success'").run();
    db.query(
      `INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason)
       VALUES ('reserve-reclass-success','allocation-reserve-reclass-success','referral',100,'held_for_review')`,
    ).run();

    db.query(
      `INSERT INTO commission_referral_settlements
        (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,referral_distribution_policy_version)
       VALUES ('settlement-reclass-success','allocation-reserve-reclass-success',
         'order-reserve-reclass-success','reserve-reclass-success',
         'settlement-reclass-success-key','EGP','{"source":"verified-test-fixture"}',
         'referral-distribution-v2-dual-vertical-independent-channels')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
       VALUES ('reclass-tree-success','settlement-reclass-success','allocation-reserve-reclass-success',
         'reserve-reclass-success','referral_tree','referral_tree_reward',
         'tree-reward-reclass-success',50,'EGP','reclass-tree-success-key')`,
    ).run();
    db.query(
      `INSERT INTO commission_reserve_reclassifications
        (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,
         destination_id,amount_minor,currency,idempotency_key)
       VALUES ('reclass-transaction-success','settlement-reclass-success','allocation-reserve-reclass-success',
         'reserve-reclass-success','transaction_referral','transaction_referral_reward',
         'transaction-reward-reclass-success',50,'EGP','reclass-transaction-success-key')`,
    ).run();

    const installedTreeAggregateGuard = db.query(
      "SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='trg_referral_tree_reward_aggregate_share_cap_insert'",
    ).get() as { sql: string } | null;
    expect(installedTreeAggregateGuard?.sql).toContain("commission_referral_reserve_balances");
    expect(installedTreeAggregateGuard?.sql).toContain("destination_id=NEW.id");

    const treeRewardAggregateBeforeInsert = db.query(
      `SELECT
         COALESCE((
           SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
           FROM commission_referral_reserve_balances b
           WHERE b.allocation_id='allocation-reserve-reclass-success'
         ),0)
         - COALESCE((
           SELECT SUM(rc.amount_minor)
           FROM commission_reserve_reclassifications rc
           WHERE rc.allocation_id='allocation-reserve-reclass-success'
             AND rc.destination_kind='referral_tree_reward'
             AND rc.destination_id='tree-reward-reclass-success'
             AND NOT EXISTS (
               SELECT 1 FROM referral_tree_rewards d WHERE d.id=rc.destination_id
             )
         ),0)
         + COALESCE((
           SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
           WHERE r.allocation_id='allocation-reserve-reclass-success'
         ),0)
         + COALESCE((
           SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
           WHERE r.allocation_id='allocation-reserve-reclass-success'
         ),0)
         + COALESCE((
           SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
           WHERE bs.allocation_id='allocation-reserve-reclass-success' AND bs.bucket_key='referral'
         ),0)
         + 50 AS aggregate_minor`,
    ).get();
    expect(treeRewardAggregateBeforeInsert).toEqual({ aggregate_minor: 100 });

    try {
      db.query(
        `INSERT INTO referral_tree_rewards
          (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
           amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence)
         VALUES ('tree-reward-reclass-success','allocation-reserve-reclass-success',
           'order-reserve-reclass-success','merchant-a','merchant-b',0,50,'EGP',
           'referral-tree-v1-parent-half-child','{"ancestry":["merchant-a","merchant-b"]}',
           '{"source":"verified-test-fixture"}')`,
      ).run();
    } catch (error) {
      const captureDiagnostic = <T,>(label: string, read: () => T): T | { diagnosticQueryError: string } => {
        try {
          return read();
        } catch (diagnosticError) {
          return {
            diagnosticQueryError: `${label}: ${diagnosticError instanceof Error ? diagnosticError.message : String(diagnosticError)}`,
          };
        }
      };
      const diagnosticSnapshot = {
        originalError: error instanceof Error ? error.message : String(error),
        installedTrigger: captureDiagnostic("installedTrigger", () => db.query(
          "SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='trg_referral_tree_reward_aggregate_share_cap_insert'",
        ).get()),
        reserveBalances: captureDiagnostic("reserveBalances", () => db.query(
          "SELECT reserve_id,allocation_id,gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE allocation_id='allocation-reserve-reclass-success' ORDER BY reserve_id",
        ).all()),
        reclassifications: captureDiagnostic("reclassifications", () => db.query(
          `SELECT id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency
           FROM commission_reserve_reclassifications
           WHERE allocation_id='allocation-reserve-reclass-success' ORDER BY id`,
        ).all()),
        treeRewards: captureDiagnostic("treeRewards", () => db.query(
          "SELECT id,amount_minor,currency FROM referral_tree_rewards WHERE allocation_id='allocation-reserve-reclass-success' ORDER BY id",
        ).all()),
        transactionRewards: captureDiagnostic("transactionRewards", () => db.query(
          "SELECT id,amount_minor,currency FROM transaction_referral_rewards WHERE allocation_id='allocation-reserve-reclass-success' ORDER BY id",
        ).all()),
        referralSurplus: captureDiagnostic("referralSurplus", () => db.query(
          "SELECT id,amount_minor,currency FROM budget_surplus_entries WHERE allocation_id='allocation-reserve-reclass-success' AND bucket_key='referral' ORDER BY id",
        ).all()),
        allocationShare: captureDiagnostic("allocationShare", () => db.query(
          "SELECT referral_share_minor FROM commission_allocations WHERE id='allocation-reserve-reclass-success'",
        ).get()),
      };
      throw new Error(
        `Referral tree reward insert failed with SQLite state snapshot: ${JSON.stringify(diagnosticSnapshot)}`,
        { cause: error },
      );
    }
    db.query(
      `INSERT INTO transaction_referral_rewards
        (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
         amount_minor,currency,rule_version,eligibility_snapshot)
       VALUES ('transaction-reward-reclass-success','allocation-reserve-reclass-success',
         'order-reserve-reclass-success','merchant-c','merchant-b',50,'EGP',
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
    ).toEqual({ amount_minor: 100, status: "reserved" });
    expect(
      db.query(
        `SELECT
           (SELECT SUM(amount_minor) FROM referral_tree_rewards WHERE allocation_id='allocation-reserve-reclass-success') AS tree_minor,
           (SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id='allocation-reserve-reclass-success') AS transaction_minor,
           (SELECT SUM(amount_minor) FROM commission_reserve_reclassifications WHERE settlement_id='settlement-reclass-success') AS reclassified_minor`,
      ).get(),
    ).toEqual({ tree_minor: 50, transaction_minor: 50, reclassified_minor: 100 });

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
  const db = createDatabase(Number.POSITIVE_INFINITY,false);

  try {
    db.query(`
      INSERT INTO canonical_product_identities
        (id, brand, model, condition, canonical_key, verification_status, verified_at)
      VALUES ('canonical-different-sales', 'Fixture', 'Different Product', 'new',
        'fixture-different-product', 'verified', '2026-10-28T00:00:00Z')
    `).run();
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id, currency, currency_minor_unit_precision, currency_definition_version_id)
      VALUES ('origin-different-sales', 'merchant-a', 'Different Origin', 100, 0, 'active', 'canonical-different-sales','EGP',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'))
    `).run();
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id, currency, currency_minor_unit_precision, currency_definition_version_id)
      VALUES ('receiver-different-sales', 'merchant-b', 'Different Receiver', 100, 4, 'active', 'canonical-different-sales','EGP',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'))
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
  const db = createDatabase(Number.POSITIVE_INFINITY,false);

  try {
    db.query(`
      INSERT INTO products
        (id, owner_id, title, price_minor, stock, status, canonical_product_id, currency, currency_minor_unit_precision, currency_definition_version_id)
      VALUES ('origin-other-merchant', 'merchant-c', 'Other Merchant Origin', 100, 0, 'active', 'canonical-1','EGP',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'))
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
        (id, owner_id, title, price_minor, stock, status, canonical_product_id, currency, currency_minor_unit_precision, currency_definition_version_id)
      VALUES ('origin-same-canonical-alt', 'merchant-a', 'Origin Alt Listing', 100, 0, 'active', 'canonical-1','EGP',2,(SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'))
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
    ).toThrow(/stockout notification (?:identity is|audit fields are) immutable/);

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


test("0136 preserves populated legacy route intent and fulfillment evidence without inventing a journey", () => {
  const db = createDatabase(135);
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;

  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");
    db.query(
      `INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
         quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
         referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id)
       VALUES ('legacy-route-order','receiver-product','merchant-b','Legacy Customer','01000000000',
         'Legacy route address',1,10000,10000,10000,'EGP','pending',NULL,'not_applicable',
         'canonical-1','legacy-route-order-key',NULL)`,
    ).run();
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
      receivingProductId: "receiver-product-b",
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
           'origin-product','merchant-a','receiver-product-b','merchant-c',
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
    insertRoute(db, {
      id: "journey-hop-limit-route-2",
      receivingProductId: "receiver-product-b",
      receivingMerchantId: "merchant-c",
      attemptNo: 2,
      idempotencyKey: "journey-hop-limit-route-2-key",
    });
    markRouteNotified(db, "journey-hop-limit-route-2");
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

    // Exercise the SQL table CHECK independently of the preceding business
    // guard and append-only key guard; the persisted schema must reject hop 5.
    db.exec("DROP TRIGGER trg_stockout_route_chain_hop_insert_guard");
    expect(() => db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-hop-limit-5','journey-hop-limit',5,'journey-hop-limit-route-2',
         'journey-hop-limit-1','origin-product','merchant-a',
         'receiver-product-b','merchant-c','canonical-1','2025','restock_notified')`,
    ).run()).toThrow(/CHECK constraint failed/);

    expect(() => db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-hop-limit-2','journey-hop-limit',2,'route-1',
         'journey-hop-limit-1','receiver-product','merchant-b',
         'receiver-product-b','merchant-c','canonical-1','2025','restock_notified')`,
    ).run()).toThrow(/CHECK constraint failed|UNIQUE constraint failed|cannot be replaced|journey hop requires exact same-session predecessor and route snapshot/);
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
      insertSharedPayerOrderFixture(db, {
        id,productId:"receiver-product",merchantId:"merchant-b",customerName:"Test Customer",
        customerPhone:"01000000000",deliveryAddress:"Test Address",quantity:1,
        unitPriceMinor:10000,totalMinor:10000,canonicalProductId:"canonical-1",
        idempotencyKey:`merchant-b-sale-key-${index + 1}`,status:"accepted",
      });
      db.query(
        `INSERT INTO commission_allocations
          (id, order_id, idempotency_key, currency, gross_minor, commission_minor,
           commission_rate_rule_version, project_share_minor, referral_share_minor,
           association_pool_minor, referral_tree_share_minor, transaction_referral_share_minor,
           rule_version, referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version)
         VALUES (?, ?, ?, 'EGP', 10000, 250, 'commission-rate-v2-250bp',
           125, 100, 25, 50, 50, 'commission-split-v2-50-20-20-10',
           'referral-channel-v2-full-share-to-sole-verified-path','registration-tree-v1-child-double-parent','referral-distribution-v2-dual-vertical-independent-channels','commission-destination-v2-project50-association10-horizontal20-vertical20')`,
      ).run(`merchant-b-allocation-${index + 1}`, id, `merchant-b-allocation-key-${index + 1}`);
      db.query("UPDATE orders SET status='fulfilled' WHERE id=?").run(id);
    }

    insertRoute(db, {
      id: "route-2",
      originalProductId: "receiver-product",
      originalMerchantId: "merchant-b",
      receivingProductId: "receiver-product-b",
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
         'receiver-product-b','merchant-c','canonical-1','2025',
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
         'receiver-product-b','merchant-c','canonical-1','2025',
         'restock_notified','stockout-journey-hop:key-3')`,
    ).run()).toThrow(/journey hop requires exact same-session predecessor and route snapshot|journey hops are append-only and cannot be replaced/);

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
         'receiver-product-b','merchant-c','canonical-1','2025',
         'restock_notified','stockout-journey-hop:key-2')`,
    ).run()).toThrow(/cannot be replaced|UNIQUE constraint failed: stockout_route_chain_hops.append_idempotency_key/);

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



test("0362 freezes the origin merchant listing while preserving inventory-only updates", () => {
  const db = createDatabase();
  try {
    insertRoute(db);
    markRouteNotified(db, "route-1");

    expect(() => db.query("UPDATE products SET title='Changed origin' WHERE id='origin-product'").run())
      .toThrow(/original merchant listing is immutable while a related stockout route episode is open or unresolved|original merchant listing remains immutable until its stockout referral episode is closed or unresolved/);
    expect(() => db.query("UPDATE products SET price_minor=200 WHERE id='origin-product'").run())
      .toThrow(/original merchant listing remains immutable until its stockout referral episode is closed/);

    expect(() => db.query("UPDATE products SET stock=stock+1 WHERE id='origin-product'").run()).not.toThrow();
    expect(db.query("SELECT stock,title,price_minor FROM products WHERE id='origin-product'").get())
      .toEqual({stock:1,title:"Origin",price_minor:100});
  } finally {
    db.close();
  }
});


test("0363 keeps the real migrated origin listing immutable after its third notified route is hidden", () => {
  const db = createDatabase();
  try {
    insertRoute(db, { id:"terminal-route-1", attemptNo:1, idempotencyKey:"terminal-route-key-1" });
    markRouteNotified(db, "terminal-route-1");
    insertRoute(db, {
      id:"terminal-route-2", receivingProductId:"receiver-product-b",
      attemptNo:2, idempotencyKey:"terminal-route-key-2",
    });
    markRouteNotified(db, "terminal-route-2");
    insertRoute(db, {
      id:"terminal-route-3", receivingProductId:"receiver-product-c",
      attemptNo:3, idempotencyKey:"terminal-route-key-3",
    });
    markRouteNotified(db, "terminal-route-3");

    db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='terminal-route-3'",
    ).run();

    expect(db.query("SELECT status,deleted_at FROM products WHERE id='origin-product'").get())
      .toMatchObject({status:"paused"});
    expect(() => db.query("UPDATE products SET title='Merchant rewrite' WHERE id='origin-product'").run())
      .toThrow(/permanently retired|original merchant listing is immutable while a related stockout route episode is open or unresolved/);
    expect(() => db.query("UPDATE products SET price_minor=999 WHERE id='origin-product'").run())
      .toThrow(/permanently retired|remains immutable until its stockout referral episode is closed/);
    expect(() => db.query("UPDATE products SET status='active',deleted_at=NULL WHERE id='origin-product'").run())
      .toThrow(/permanently retired|remains immutable until its stockout referral episode is closed/);
    expect(() => db.query("DELETE FROM products WHERE id='origin-product'").run())
      .toThrow(/cannot be deleted|permanently retired/);

    expect(() => db.query("UPDATE products SET stock=stock+1 WHERE id='origin-product'").run())
      .toThrow(/terminal stockout listing is permanently retired/);
    expect(() => db.query(
      "UPDATE products SET status='active',deleted_at=NULL WHERE id='origin-product'",
    ).run()).toThrow(/terminal stockout listing is permanently retired/);
    expect(() => db.query("DELETE FROM products WHERE id='origin-product'").run())
      .toThrow(/cannot be replaced|permanently retired/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO products
        (id,owner_id,title,price_minor,stock,status,canonical_product_id,currency,
         currency_minor_unit_precision,currency_definition_version_id)
      SELECT id,owner_id,'Replacement origin',price_minor,stock,'active',
             canonical_product_id,currency,currency_minor_unit_precision,
             currency_definition_version_id
      FROM products WHERE id='origin-product'
    `).run()).toThrow(/cannot be replaced|permanently retired/);

    db.query(`
      INSERT INTO products
        (id,owner_id,title,price_minor,stock,status,canonical_product_id,currency,
         currency_minor_unit_precision,currency_definition_version_id)
      SELECT 'origin-product-relisted',owner_id,'Origin relisted',price_minor,1,'active',
             canonical_product_id,currency,currency_minor_unit_precision,
             currency_definition_version_id
      FROM products WHERE id='origin-product'
    `).run();
    expect(() => db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
      VALUES ('terminal-ordinary-restock-event','merchant-a','origin-product-relisted','canonical-1',
        'merchant-a','merchant_restock',1,0,1,'terminal-ordinary-restock-key')
    `).run()).toThrow(/fresh sequenced replenishment event/);
    expect(db.query(
      "SELECT status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-1'",
    ).get()).toEqual({status:"open"});
    expect(db.query(
      "SELECT COUNT(*) AS count FROM merchant_product_restock_events WHERE id='terminal-ordinary-restock-event'",
    ).get()).toEqual({count:0});

    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
      VALUES ('terminal-new-listing-event','merchant-a','origin-product-relisted','canonical-1',
        'merchant-a','new_listing_stock',1,0,1,'terminal-new-listing-key')
    `).run();
    expect(db.query(
      "SELECT status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-1'",
    ).get()).toEqual({status:"closed"});
    expect(db.query(
      "SELECT status,deleted_at,stock FROM products WHERE id='origin-product'",
    ).get()).toMatchObject({status:"paused",stock:0});
    expect(() => db.query("UPDATE products SET title='Merchant maintenance after restock' WHERE id='origin-product'").run())
      .toThrow(/terminal stockout listing is permanently retired/);
    expect(db.query(
      "SELECT status,stock FROM products WHERE id='origin-product-relisted'",
    ).get()).toEqual({status:"active",stock:1});
  } finally {
    db.close();
  }
});


test("SQLite REPLACE cannot erase stockout routes or recipient notification evidence", () => {
  const db = createDatabase();
  try {
    insertRoute(db);
    markRouteNotified(db,"route-1");
    expect(() => db.query(
      `INSERT OR REPLACE INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
         attempt_no,idempotency_key,stockout_episode_id)
       VALUES ('route-1','origin-product','merchant-a','receiver-product-b','merchant-c','canonical-1','2025',3,1,0,2,'route-replacement-key',
         (SELECT stockout_episode_id FROM stockout_referral_routes WHERE id='route-1'))`,
    ).run()).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT id,attempt_no,route_status FROM stockout_referral_routes WHERE original_product_id='origin-product'",
    ).all()).toEqual([{id:"route-1",attempt_no:1,route_status:"restock_notified"}]);

    expect(() => db.query(
      `INSERT OR REPLACE INTO user_notifications
        (id,user_id,kind,route_id,title,message)
       VALUES ('replacement-notification','merchant-a','stockout_referral',
         'route-1','Replaced','Replacement notification')`,
    ).run()).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT id,user_id FROM user_notifications WHERE route_id='route-1' AND kind='stockout_referral' ORDER BY user_id",
    ).all()).toEqual([
      {id:"test-notification-route-1-0",user_id:"merchant-a"},
      {id:"test-notification-route-1-1",user_id:"merchant-b"},
    ]);
  } finally {
    db.close();
  }
});


test("SQLite REPLACE cannot erase route journey sessions, hops or events", () => {
  const db = createDatabase();
  try {
    insertRoute(db);
    markRouteNotified(db,"route-1");
    db.query(
      "INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) VALUES ('journey-replace','route-1','journey-replace-key','route-resolution-v1')",
    ).run();
    db.query(
      `INSERT INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-replace-hop','journey-replace',1,'route-1',NULL,
         'origin-product','merchant-a','receiver-product','merchant-b',
         'canonical-1','2025','restock_notified')`,
    ).run();
    db.query(
      "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) VALUES ('journey-replace-event','journey-replace','resolved','journey-replace-event-key','resolved')",
    ).run();

    expect(() => db.query(
      "INSERT OR REPLACE INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) VALUES ('journey-replace','route-1','journey-replace-key','route-resolution-v1')",
    ).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(
      `INSERT OR REPLACE INTO stockout_route_chain_hops
        (id,journey_id,hop_index,route_id,predecessor_hop_id,
         original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,
         route_status_snapshot)
       VALUES ('journey-replace-hop','journey-replace',1,'route-1',NULL,
         'origin-product','merchant-a','receiver-product','merchant-b',
         'canonical-1','2025','restock_notified')`,
    ).run()).toThrow(/cannot be replaced|journey hop requires exact same-session predecessor and route snapshot/);
    expect(() => db.query(
      "INSERT OR REPLACE INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) VALUES ('journey-replace-event','journey-replace','resolved','journey-replace-event-key','replacement')",
    ).run()).toThrow(/cannot be replaced/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_route_chain_sessions WHERE id='journey-replace'",
    ).get()).toEqual({count:1});
    expect(db.query(
      "SELECT COUNT(*) AS count FROM stockout_route_chain_hops WHERE journey_id='journey-replace'",
    ).get()).toEqual({count:1});
    expect(db.query(
      "SELECT note FROM stockout_route_chain_events WHERE id='journey-replace-event'",
    ).get()).toEqual({note:"resolved"});
  } finally {
    db.close();
  }
});


test("SQLite REPLACE cannot erase pending-vault route fulfillment evidence", () => {
  const db = createDatabase();
  try {
    db.exec("PRAGMA foreign_keys=OFF");
    db.exec("DROP TRIGGER trg_stockout_route_vault_fulfilled_evidence_insert_guard");
    db.query(
      `INSERT INTO stockout_route_vault_fulfilled_evidence
        (id,vault_id,route_id,order_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id,journey_id,terminal_hop_id,path_snapshot_sha256)
       VALUES ('vault-evidence-a','vault-a','route-a','order-a','intent-a','canonical-a',
         'product-a','merchant-a','journey-a','hop-a',?)`,
    ).run("a".repeat(64));

    expect(() => db.query(
      `INSERT OR REPLACE INTO stockout_route_vault_fulfilled_evidence
        (id,vault_id,route_id,order_id,route_intent_id,canonical_product_id,
         receiving_product_id,receiving_merchant_id,journey_id,terminal_hop_id,path_snapshot_sha256)
       VALUES ('vault-evidence-b','vault-a','route-b','order-b','intent-b','canonical-b',
         'product-b','merchant-b','journey-b','hop-b',?)`,
    ).run("b".repeat(64))).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT id,order_id,path_snapshot_sha256 FROM stockout_route_vault_fulfilled_evidence WHERE vault_id='vault-a'",
    ).get()).toEqual({id:"vault-evidence-a",order_id:"order-a",path_snapshot_sha256:"a".repeat(64)});
  } finally {
    db.close();
  }
});


test("a terminal route cannot hide or retire an origin replenished before the hide transition", () => {
  const db = createDatabase();
  try {
    insertRoute(db,{id:"pre-restock-route-1",attemptNo:1,idempotencyKey:"pre-restock-key-1"});
    markRouteNotified(db,"pre-restock-route-1");
    insertRoute(db,{id:"pre-restock-route-2",receivingProductId:"receiver-product-b",attemptNo:2,idempotencyKey:"pre-restock-key-2"});
    markRouteNotified(db,"pre-restock-route-2");
    insertRoute(db,{id:"pre-restock-route-3",receivingProductId:"receiver-product-c",attemptNo:3,idempotencyKey:"pre-restock-key-3"});
    markRouteNotified(db,"pre-restock-route-3");

    db.query("UPDATE products SET stock=stock+1 WHERE id='origin-product'").run();
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
      VALUES ('pre-terminal-restock-event','merchant-a','origin-product','canonical-1',
        'merchant-a','merchant_restock',1,0,1,'pre-terminal-restock-key')
    `).run();

    expect(db.query(
      "SELECT status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-1'",
    ).get()).toEqual({status:"closed"});
    expect(() => db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='pre-restock-route-3'",
    ).run()).toThrow(/requires an open episode and active zero-stock origin listing/);
    expect(db.query(
      "SELECT route_status FROM stockout_referral_routes WHERE id='pre-restock-route-3'",
    ).get()).toEqual({route_status:"restock_notified"});
    expect(db.query(
      "SELECT status,deleted_at,stock FROM products WHERE id='origin-product'",
    ).get()).toMatchObject({status:"active",deleted_at:null,stock:1});
  } finally {
    db.close();
  }
});


test("terminal hide is blocked while another non-deleted listing still has merchant stock", () => {
  const db = createDatabase();
  try {
    insertRoute(db,{id:"stock-check-route-1",attemptNo:1,idempotencyKey:"stock-check-key-1"});
    markRouteNotified(db,"stock-check-route-1");
    insertRoute(db,{id:"stock-check-route-2",receivingProductId:"receiver-product-b",attemptNo:2,idempotencyKey:"stock-check-key-2"});
    markRouteNotified(db,"stock-check-route-2");
    insertRoute(db,{id:"stock-check-route-3",receivingProductId:"receiver-product-c",attemptNo:3,idempotencyKey:"stock-check-key-3"});
    markRouteNotified(db,"stock-check-route-3");

    db.query(`
      INSERT INTO products
        (id,owner_id,title,description,category,price_minor,currency,stock,status,
         canonical_product_id,currency_minor_unit_precision,currency_definition_version_id)
      SELECT 'same-merchant-stocked-listing',owner_id,'Other listing',description,category,
             price_minor,currency,1,'active',canonical_product_id,
             currency_minor_unit_precision,currency_definition_version_id
      FROM products WHERE id='origin-product'
    `).run();

    expect(() => db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='stock-check-route-3'",
    ).run()).toThrow(/requires an open episode and active zero-stock origin listing/);
    expect(db.query(
      "SELECT route_status FROM stockout_referral_routes WHERE id='stock-check-route-3'",
    ).get()).toEqual({route_status:"restock_notified"});
    expect(db.query(
      "SELECT status,deleted_at,stock FROM products WHERE id='origin-product'",
    ).get()).toMatchObject({status:"active",deleted_at:null,stock:0});
  } finally {
    db.close();
  }
});


test("0385 keeps the third stockout route retryable while a pending or accepted origin order remains unresolved", () => {
  for (const status of ["pending", "accepted"] as const) {
    const db = createDatabase();
    try {
      insertRoute(db,{id:"0385-route-1",attemptNo:1,idempotencyKey:"0385-route-key-1"});
      markRouteNotified(db,"0385-route-1");
      insertRoute(db,{id:"0385-route-2",receivingProductId:"receiver-product-b",attemptNo:2,idempotencyKey:"0385-route-key-2"});
      markRouteNotified(db,"0385-route-2");
      insertRoute(db,{id:"0385-route-3",receivingProductId:"receiver-product-c",attemptNo:3,idempotencyKey:"0385-route-key-3"});
      markRouteNotified(db,"0385-route-3");
      insertSharedPayerOrderFixture(db,{
        id:"0385-unresolved-"+status,
        productId:"origin-product",
        merchantId:"merchant-a",
        customerName:"Unresolved Order",
        customerPhone:"0000000000",
        deliveryAddress:"0385 migration contract",
        quantity:1,
        unitPriceMinor:1000,
        totalMinor:1000,
        canonicalProductId:"canonical-1",
        idempotencyKey:"0385-order-key-"+status,
        status,
      });

      expect(() => db.query(
        "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='0385-route-3'",
      ).run()).toThrow(/terminal stockout route requires an open episode and active zero-stock origin listing/);
      expect(db.query(
        "SELECT route_status FROM stockout_referral_routes WHERE id='0385-route-3'",
      ).get()).toEqual({route_status:"restock_notified"});
      expect(db.query(
        "SELECT status,deleted_at,stock FROM products WHERE id='origin-product'",
      ).get()).toMatchObject({status:"active",deleted_at:null,stock:0});
      expect(db.query(
        "SELECT status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-1'",
      ).get()).toEqual({status:"open"});
    } finally {
      db.close();
    }
  }
});

test("0385 permits terminal hide after the accepted origin order is fulfilled", () => {
  const db = createDatabase();
  try {
    insertRoute(db,{id:"0385-resolved-route-1",attemptNo:1,idempotencyKey:"0385-resolved-route-key-1"});
    markRouteNotified(db,"0385-resolved-route-1");
    insertRoute(db,{id:"0385-resolved-route-2",receivingProductId:"receiver-product-b",attemptNo:2,idempotencyKey:"0385-resolved-route-key-2"});
    markRouteNotified(db,"0385-resolved-route-2");
    insertRoute(db,{id:"0385-resolved-route-3",receivingProductId:"receiver-product-c",attemptNo:3,idempotencyKey:"0385-resolved-route-key-3"});
    markRouteNotified(db,"0385-resolved-route-3");
    insertSharedPayerOrderFixture(db,{
      id:"0385-resolved-order",
      productId:"origin-product",
      merchantId:"merchant-a",
      customerName:"Resolved Order",
      customerPhone:"0000000000",
      deliveryAddress:"0385 migration contract",
      quantity:1,
      unitPriceMinor:1000,
      totalMinor:1000,
      canonicalProductId:"canonical-1",
      idempotencyKey:"0385-resolved-order-key",
      status:"accepted",
    });
    db.query(
      "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_channel_rule_version,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    ).run(
      "0385-resolved-allocation","0385-resolved-order","allocation:0385-resolved-order-key",
      "EGP",1000,25,"commission-rate-v2-250bp",13,10,2,
      "commission-split-v2-50-20-20-10",5,5,
      "referral-channel-v2-full-share-to-sole-verified-path",
      "registration-tree-v1-child-double-parent",
      "referral-distribution-v2-dual-vertical-independent-channels",
      "commission-destination-v2-project50-association10-horizontal20-vertical20",
    );
    db.query("UPDATE orders SET status='fulfilled' WHERE id='0385-resolved-order'").run();

    expect(() => db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='0385-resolved-route-3'",
    ).run()).not.toThrow();
    expect(db.query(
      "SELECT status,deleted_at,stock FROM products WHERE id='origin-product'",
    ).get()).toMatchObject({status:"paused",stock:0});
  } finally {
    db.close();
  }
});


test("0385 permits terminal hide after cancellation once the origin stock is exhausted again", () => {
  const db = createDatabase();
  try {
    insertRoute(db,{id:"0385-cancelled-route-1",attemptNo:1,idempotencyKey:"0385-cancelled-route-key-1"});
    markRouteNotified(db,"0385-cancelled-route-1");
    insertRoute(db,{id:"0385-cancelled-route-2",receivingProductId:"receiver-product-b",attemptNo:2,idempotencyKey:"0385-cancelled-route-key-2"});
    markRouteNotified(db,"0385-cancelled-route-2");
    insertRoute(db,{id:"0385-cancelled-route-3",receivingProductId:"receiver-product-c",attemptNo:3,idempotencyKey:"0385-cancelled-route-key-3"});
    markRouteNotified(db,"0385-cancelled-route-3");
    insertSharedPayerOrderFixture(db,{
      id:"0385-cancelled-order",
      productId:"origin-product",
      merchantId:"merchant-a",
      customerName:"Cancelled Order",
      customerPhone:"0000000000",
      deliveryAddress:"0385 migration cancellation contract",
      quantity:1,
      unitPriceMinor:1000,
      totalMinor:1000,
      canonicalProductId:"canonical-1",
      idempotencyKey:"0385-cancelled-order-key",
      status:"cancelled",
    });

    // Cancellation removes the unresolved-order blocker. The origin remains
    // at zero stock here because the restored unit has since been consumed.
    expect(() => db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='0385-cancelled-route-3'",
    ).run()).not.toThrow();
    expect(db.query(
      "SELECT route_status FROM stockout_referral_routes WHERE id='0385-cancelled-route-3'",
    ).get()).toEqual({route_status:"listing_hidden"});
    expect(db.query(
      "SELECT status,deleted_at,stock FROM products WHERE id='origin-product'",
    ).get()).toMatchObject({status:"paused",stock:0});
  } finally {
    db.close();
  }
});


test("a replacement listing starts a fresh referral attempt sequence after the terminal episode closes", () => {
  const db = createDatabase();

  try {
    insertRoute(db, { id:"terminal-route-1", idempotencyKey:"terminal-route-key-1" });
    markRouteNotified(db, "terminal-route-1");
    const firstEpisode = db.query(
      "SELECT stockout_episode_id FROM stockout_referral_routes WHERE id='terminal-route-1'",
    ).get() as { stockout_episode_id: string };
    insertRoute(db, {
      id:"terminal-route-2", receivingProductId: "receiver-product-b",
      receivingMerchantId:"merchant-c", attemptNo:2, idempotencyKey:"terminal-route-key-2",
    });
    markRouteNotified(db, "terminal-route-2");
    insertRoute(db, {
      id:"terminal-route-3", receivingProductId:"receiver-product-d",
      receivingMerchantId:"merchant-d", attemptNo:3, idempotencyKey:"terminal-route-key-3",
    });
    markRouteNotified(db, "terminal-route-3");
    db.query("UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='terminal-route-3'").run();

    db.query(`
      INSERT INTO products
        (id,owner_id,title,price_minor,stock,status,canonical_product_id,currency,
         currency_minor_unit_precision,currency_definition_version_id)
      SELECT 'replacement-product','merchant-a','Replacement listing',price_minor,0,
        'active','canonical-1',currency,currency_minor_unit_precision,currency_definition_version_id
      FROM products WHERE id='origin-product'
    `).run();

    db.query("UPDATE products SET stock=1 WHERE id='replacement-product'").run();
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
      VALUES ('replacement-initial-stock','merchant-a','replacement-product','canonical-1',
        'merchant-a','new_listing_stock',1,0,1,'replacement-initial-stock-key')
    `).run();
    expect(db.query("SELECT status FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-1' ORDER BY episode_number DESC LIMIT 1").get())
      .toEqual({status:"closed"});

    db.query("UPDATE products SET stock=0 WHERE id='replacement-product'").run();
    const secondEpisode = db.query(
      "SELECT id,status,episode_number FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-1' ORDER BY episode_number DESC LIMIT 1",
    ).get() as { id: string; status: string; episode_number: number };
    expect(secondEpisode).toMatchObject({status:"open",episode_number:2});
    expect(secondEpisode.id).not.toBe(firstEpisode.stockout_episode_id);

    expect(db.query(
      "SELECT stockout_episode_id FROM stockout_referral_routes WHERE original_product_id='origin-product'",
    ).all()).toEqual([
      {stockout_episode_id:firstEpisode.stockout_episode_id},
      {stockout_episode_id:firstEpisode.stockout_episode_id},
      {stockout_episode_id:firstEpisode.stockout_episode_id},
    ]);

    insertRoute(db, {
      id:"replacement-route-1", originalProductId:"replacement-product",
      receivingProductId:"receiver-product", receivingMerchantId:"merchant-b",
      attemptNo:1, idempotencyKey:"replacement-route-key-1",
    });
    markRouteNotified(db, "replacement-route-1");

    expect(db.query("SELECT attempt_no,route_status,stockout_episode_id FROM stockout_referral_routes WHERE id='replacement-route-1'").get())
      .toEqual({attempt_no:1,route_status:"restock_notified",stockout_episode_id:secondEpisode.id});
    expect(db.query("SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE original_product_id='replacement-product'").get())
      .toEqual({count:1});

    // A terminal route in episode 1 must not force new_listing_stock for
    // ordinary replenishment in episode 2.
    db.query("UPDATE products SET stock=1 WHERE id='replacement-product'").run();
    db.query(`
      INSERT INTO merchant_product_restock_events
        (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,
         quantity_added,stock_before,stock_after,idempotency_key)
      VALUES ('replacement-ordinary-restock','merchant-a','replacement-product','canonical-1',
        'merchant-a','merchant_restock',1,0,1,'replacement-ordinary-restock-key')
    `).run();
    expect(db.query(
      "SELECT status,closed_by_restock_event_id FROM merchant_product_stockout_episodes WHERE id=?",
    ).get(secondEpisode.id)).toEqual({status:"closed",closed_by_restock_event_id:"replacement-ordinary-restock"});

    db.query("UPDATE products SET stock=0 WHERE id='replacement-product'").run();
    const thirdEpisode = db.query(
      "SELECT id,status,episode_number FROM merchant_product_stockout_episodes WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-1' ORDER BY episode_number DESC LIMIT 1",
    ).get() as {id:string;status:string;episode_number:number};
    expect(thirdEpisode).toMatchObject({status:"open",episode_number:3});
    insertRoute(db,{
      id:"replacement-route-episode-3",originalProductId:"replacement-product",
      receivingProductId:"receiver-product-b",receivingMerchantId:"merchant-c",
      attemptNo:2,idempotencyKey:"replacement-route-episode-3-key",
    });
    expect(db.query(
      "SELECT attempt_no,stockout_episode_id FROM stockout_referral_routes WHERE id='replacement-route-episode-3'",
    ).get()).toEqual({attempt_no:2,stockout_episode_id:thirdEpisode.id});

    expect(db.query("SELECT status FROM products WHERE id='origin-product'").get())
      .toEqual({status:"paused"});
  } finally {
    db.close();
  }
});


test("0394 preserves lifetime route attempts while retaining immutable episode provenance", () => {
  const db = createDatabase();
  try {
    const table = db.query(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='stockout_referral_routes'",
    ).get() as {sql:string};
    expect(table.sql).toContain("UNIQUE (original_product_id, attempt_no)");
    expect(table.sql).not.toContain("UNIQUE (original_product_id, stockout_episode_id, attempt_no)");

    const sequence = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_sequential_attempt'",
    ).get() as {sql:string};
    expect(sequence.sql).toContain("original_product_id");
    expect(sequence.sql).not.toContain("stockout_episode_id");

    const notification = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_next_attempt_requires_notification'",
    ).get() as {sql:string};
    expect(notification.sql).toContain("previous_route.original_product_id");
    expect(notification.sql).not.toContain("stockout_episode_id");

    const replacement = db.query(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_reject_replacement'",
    ).get() as {sql:string};
    expect(replacement.sql).toContain("existing.original_product_id");
    expect(replacement.sql).not.toContain("stockout_episode_id");
  } finally {
    db.close();
  }
});

test("three fulfilled sales on another merchant listing of the same canonical identity qualify the stockout route", () => {
  const db = createDatabase(Number.POSITIVE_INFINITY, false);

  try {
    const currencyDefinition = db.query(
      "SELECT definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP' AND registry_status='active'",
    ).get() as { definition_version_id:string };

    db.query(`
      INSERT INTO products
        (id,owner_id,title,price_minor,stock,status,canonical_product_id,currency,currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('sales-history-product','merchant-a','Historical Sales Listing',100,0,'active','canonical-1','EGP',2,?)
    `).run(currencyDefinition.definition_version_id);

    seedThreeCanonicalFulfilledSales(db,"sales-history-product");

    const evidence = db.query(`
      SELECT COUNT(*) AS count
      FROM orders
      WHERE merchant_id='merchant-a'
        AND product_id='sales-history-product'
        AND canonical_product_id='canonical-1'
        AND status='fulfilled'
    `).get() as {count:number};
    expect(evidence.count).toBe(3);

    expect(() => insertRoute(db)).not.toThrow();
    expect(db.query(
      "SELECT confirmed_fulfilled_sales FROM stockout_referral_routes WHERE id='route-1'",
    ).get()).toEqual({confirmed_fulfilled_sales:3});
  } finally {
    db.close();
  }
});



test("D1 smoke preserves lifetime route uniqueness, bounded attempts, and no episode reset", () => {
  expect(d1LocalHarness).toContain('UNIQUE (original_product_id, attempt_no)');
  expect(d1LocalHarness).toContain('CHECK (attempt_no BETWEEN 1 AND 3)');
  expect(d1LocalHarness).toContain('UNIQUE (original_product_id, stockout_episode_id, attempt_no)');
  expect(d1LocalHarness).toContain('route attempts must not reset by stockout episode');
  expect(d1LocalHarness).toContain('trg_stockout_route_sequential_attempt');
  expect(d1LocalHarness).toContain('trg_stockout_route_next_attempt_requires_notification');
  expect(d1LocalHarness).toContain('trg_stockout_route_reject_replacement');
});

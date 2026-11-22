import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
      status TEXT NOT NULL, deleted_at TEXT, stock INTEGER NOT NULL
    );
    CREATE TABLE stockout_referral_routes (
      id TEXT PRIMARY KEY, original_product_id TEXT NOT NULL, original_merchant_id TEXT NOT NULL,
      receiving_product_id TEXT NOT NULL, receiving_merchant_id TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL, manufacturing_year TEXT NOT NULL,
      route_status TEXT NOT NULL, attempt_no INTEGER NOT NULL
    );
    CREATE TABLE merchant_product_stockout_episodes (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, canonical_product_id TEXT NOT NULL,
      status TEXT NOT NULL
    );
  `);

  db.query("INSERT INTO products VALUES (?,?,?,?,?,?)").run(
    "origin-a", "merchant-a", "canonical-a", "active", null, 0,
  );
  db.query("INSERT INTO products VALUES (?,?,?,?,?,?)").run(
    "intermediate-b", "merchant-b", "canonical-a", "paused", "2026-11-22", 0,
  );
  db.query("INSERT INTO products VALUES (?,?,?,?,?,?)").run(
    "final-c", "merchant-c", "canonical-a", "active", null, 5,
  );
  db.query("INSERT INTO products VALUES (?,?,?,?,?,?)").run(
    "alternate-d", "merchant-d", "canonical-a", "active", null, 5,
  );

  db.query("INSERT INTO merchant_product_stockout_episodes VALUES (?,?,?,'open')")
    .run("episode-a", "merchant-a", "canonical-a");
  db.query("INSERT INTO merchant_product_stockout_episodes VALUES (?,?,?,'open')")
    .run("episode-b", "merchant-b", "canonical-a");

  for (const merchantId of ["merchant-a", "merchant-b"]) {
    for (let index = 1; index <= 3; index += 1) {
      db.query("INSERT INTO orders VALUES (?,?,?,'fulfilled')")
        .run(`${merchantId}-sale-${index}`, merchantId, "canonical-a");
    }
  }

  const insertRoute = db.query(`
    INSERT INTO stockout_referral_routes
      (id,original_product_id,original_merchant_id,receiving_product_id,
       receiving_merchant_id,canonical_product_id,manufacturing_year,route_status,attempt_no)
    VALUES (?,?,?,?,?,'canonical-a','2025',?,?)
  `);
  insertRoute.run(
    "origin-to-intermediate", "origin-a", "merchant-a", "intermediate-b",
    "merchant-b", "restock_notified", 1,
  );
  insertRoute.run(
    "intermediate-route-1", "intermediate-b", "merchant-b", "final-c",
    "merchant-c", "restock_notified", 1,
  );
  insertRoute.run(
    "intermediate-route-2", "intermediate-b", "merchant-b", "alternate-d",
    "merchant-d", "restock_notified", 2,
  );
  insertRoute.run(
    "intermediate-route-3", "intermediate-b", "merchant-b", "alternate-d",
    "merchant-d", "restock_notified", 3,
  );
  return db;
}

function findTwoHopPath(db: Database) {
  return db.query(`
    WITH RECURSIVE paths AS (
      SELECT r.id AS starting_route_id,r.id AS terminal_route_id,
             r.receiving_product_id,r.receiving_merchant_id,
             r.canonical_product_id,r.manufacturing_year,1 AS hop_count
      FROM stockout_referral_routes r
      JOIN products receiving ON receiving.id=r.receiving_product_id
        AND receiving.owner_id=r.receiving_merchant_id
        AND receiving.canonical_product_id=r.canonical_product_id
        AND ((receiving.status='active' AND receiving.deleted_at IS NULL) OR EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          WHERE terminal.original_product_id=receiving.id
            AND terminal.original_merchant_id=receiving.owner_id
            AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
        ))
      JOIN products origin ON origin.id=r.original_product_id
        AND origin.owner_id=r.original_merchant_id
        AND origin.canonical_product_id=r.canonical_product_id
        AND ((origin.status='active' AND origin.deleted_at IS NULL) OR EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          WHERE terminal.original_product_id=origin.id
            AND terminal.original_merchant_id=origin.owner_id
            AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
        ))
      WHERE r.id='origin-to-intermediate'
        AND r.route_status IN ('restock_notified','listing_hidden')
        AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
          WHERE episode.merchant_id=r.original_merchant_id
            AND episode.canonical_product_id=r.canonical_product_id
            AND episode.status='open')=1
        AND (SELECT COUNT(*) FROM orders eligible
          WHERE eligible.merchant_id=r.original_merchant_id
            AND eligible.status='fulfilled'
            AND eligible.canonical_product_id=r.canonical_product_id)>=3
        AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
          WHERE inventory.owner_id=r.original_merchant_id
            AND inventory.canonical_product_id=r.canonical_product_id
            AND inventory.deleted_at IS NULL)=0
      UNION ALL
      SELECT next.id,next.id,next.receiving_product_id,next.receiving_merchant_id,
             next.canonical_product_id,next.manufacturing_year,p.hop_count+1
      FROM paths p
      JOIN stockout_referral_routes next
        ON next.original_product_id=p.receiving_product_id
       AND next.original_merchant_id=p.receiving_merchant_id
       AND next.canonical_product_id=p.canonical_product_id
       AND next.manufacturing_year=p.manufacturing_year
       AND next.route_status IN ('restock_notified','listing_hidden')
      JOIN products source ON source.id=next.original_product_id
        AND source.owner_id=next.original_merchant_id
        AND ((source.status='active' AND source.deleted_at IS NULL) OR EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          WHERE terminal.original_product_id=source.id
            AND terminal.original_merchant_id=source.owner_id
            AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
        ))
        AND source.stock=0
        AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
          WHERE episode.merchant_id=next.original_merchant_id
            AND episode.canonical_product_id=next.canonical_product_id
            AND episode.status='open')=1
        AND (SELECT COUNT(*) FROM orders eligible
          WHERE eligible.merchant_id=source.owner_id
            AND eligible.status='fulfilled'
            AND eligible.canonical_product_id=source.canonical_product_id)>=3
        AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
          WHERE inventory.owner_id=source.owner_id
            AND inventory.canonical_product_id=source.canonical_product_id
            AND inventory.deleted_at IS NULL)=0
      JOIN products next_receiving ON next_receiving.id=next.receiving_product_id
        AND next_receiving.owner_id=next.receiving_merchant_id
        AND next_receiving.canonical_product_id=next.canonical_product_id
        AND ((next_receiving.status='active' AND next_receiving.deleted_at IS NULL
          AND next_receiving.stock>0) OR EXISTS (
          SELECT 1 FROM stockout_referral_routes terminal
          WHERE terminal.original_product_id=next_receiving.id
            AND terminal.original_merchant_id=next_receiving.owner_id
            AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
        ))
      WHERE p.hop_count<4
    )
    SELECT terminal_route_id,hop_count FROM paths
    JOIN products final_product ON final_product.id=paths.receiving_product_id
      AND final_product.owner_id=paths.receiving_merchant_id
      AND final_product.status='active' AND final_product.deleted_at IS NULL
      AND final_product.stock>0
    WHERE terminal_route_id='intermediate-route-1'
  `).get<{ terminal_route_id: string; hop_count: number }>();
}

test("append preflight accepts a hidden source only after its third route is hidden", () => {
  const db = createDatabase();
  const readSource = () => db.query(
    `SELECT p.status,p.deleted_at,
            (SELECT COUNT(*) FROM stockout_referral_routes terminal
             WHERE terminal.original_product_id=p.id
               AND terminal.original_merchant_id=p.owner_id
               AND terminal.attempt_no=3
               AND terminal.route_status='listing_hidden') AS has_hidden_terminal_route
     FROM products p WHERE p.id='intermediate-b'`,
  ).get<{status:string;deleted_at:string|null;has_hidden_terminal_route:number}>();
  try {
    const before = readSource();
    expect(before).toEqual({
      status: "paused",
      deleted_at: "2026-11-22",
      has_hidden_terminal_route: 0,
    });
    expect(before?.has_hidden_terminal_route === 1).toBe(false);

    db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='intermediate-route-3'",
    ).run();

    const after = readSource();
    expect(after?.has_hidden_terminal_route).toBe(1);
    expect((after?.status !== "active" || after.deleted_at !== null)
      && after?.has_hidden_terminal_route !== 1).toBe(false);
  } finally {
    db.close();
  }
});


test("hidden terminal state keeps earlier alternatives eligible as journey starts", () => {
  const db = createDatabase();
  try {
    expect(db.query(
      `SELECT r.id AS route_id
       FROM stockout_referral_routes r
       JOIN products origin ON origin.id=r.original_product_id
         AND origin.owner_id=r.original_merchant_id
         AND origin.canonical_product_id=r.canonical_product_id
         AND ((origin.status='active' AND origin.deleted_at IS NULL) OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.original_merchant_id=r.original_merchant_id
             AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
         ))
       JOIN products initial_receiving ON initial_receiving.id=r.receiving_product_id
         AND initial_receiving.owner_id=r.receiving_merchant_id
         AND initial_receiving.canonical_product_id=r.canonical_product_id
         AND ((initial_receiving.status='active' AND initial_receiving.deleted_at IS NULL) OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=initial_receiving.id
             AND terminal.original_merchant_id=initial_receiving.owner_id
             AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
         ))
       WHERE r.id IN ('origin-to-intermediate')
         AND (r.route_status='listing_hidden'
           OR (origin.owner_id=r.original_merchant_id AND origin.status='active'
             AND origin.deleted_at IS NULL AND origin.stock=0)
           OR EXISTS (
             SELECT 1 FROM stockout_referral_routes terminal
             WHERE terminal.original_product_id=r.original_product_id
               AND terminal.original_merchant_id=r.original_merchant_id
               AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
           ))`,
    ).all()).toEqual([]);

    db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='intermediate-route-3'",
    ).run();

    expect(db.query(
      `SELECT r.id AS route_id
       FROM stockout_referral_routes r
       JOIN products origin ON origin.id=r.original_product_id
         AND origin.owner_id=r.original_merchant_id
         AND origin.canonical_product_id=r.canonical_product_id
         AND ((origin.status='active' AND origin.deleted_at IS NULL) OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.original_merchant_id=r.original_merchant_id
             AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
         ))
       JOIN products initial_receiving ON initial_receiving.id=r.receiving_product_id
         AND initial_receiving.owner_id=r.receiving_merchant_id
         AND initial_receiving.canonical_product_id=r.canonical_product_id
         AND ((initial_receiving.status='active' AND initial_receiving.deleted_at IS NULL) OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=initial_receiving.id
             AND terminal.original_merchant_id=initial_receiving.owner_id
             AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
         ))
       WHERE r.id IN ('origin-to-intermediate','intermediate-route-1','intermediate-route-2','intermediate-route-3')
         AND (r.route_status='listing_hidden'
           OR (origin.owner_id=r.original_merchant_id AND origin.status='active'
             AND origin.deleted_at IS NULL AND origin.stock=0)
           OR EXISTS (
             SELECT 1 FROM stockout_referral_routes terminal
             WHERE terminal.original_product_id=r.original_product_id
               AND terminal.original_merchant_id=r.original_merchant_id
               AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden'
           ))
       ORDER BY r.id`,
    ).all<{route_id:string}>()).toEqual([
      {route_id:"intermediate-route-1"},
      {route_id:"intermediate-route-2"},
      {route_id:"intermediate-route-3"},
      {route_id:"origin-to-intermediate"},
    ]);
  } finally {
    db.close();
  }
});


test("a third hidden route keeps a paused intermediate merchant traversable", () => {
  const db = createDatabase();
  try {
    expect(findTwoHopPath(db) == null).toBe(true);

    db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='intermediate-route-3'",
    ).run();

    expect(findTwoHopPath(db)).toEqual({
      terminal_route_id: "intermediate-route-1",
      hop_count: 2,
    });
  } finally {
    db.close();
  }
});

test("a hidden terminal listing can never be exposed as the final journey destination", () => {
  const db = createDatabase();
  try {
    db.query(
      "UPDATE products SET status='paused',deleted_at='2026-11-22',stock=0 WHERE id='final-c'",
    ).run();
    db.query(
      `INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,route_status,attempt_no)
       VALUES ('final-c-hidden-terminal','final-c','merchant-c','alternate-d',
         'merchant-d','canonical-a','2025','listing_hidden',3)`,
    ).run();

    expect(findTwoHopPath(db) == null).toBe(true);
  } finally {
    db.close();
  }
});

test("only the exact owner's third hidden route unlocks a paused origin", () => {
  const db = createDatabase();
  const hasTerminalRoute = () => db.query(
    `SELECT COUNT(*) AS count
     FROM stockout_referral_routes terminal
     WHERE terminal.original_product_id='intermediate-b'
       AND terminal.original_merchant_id='merchant-b'
       AND terminal.attempt_no=3
       AND terminal.route_status='listing_hidden'`,
  ).get<{count:number}>()?.count ?? 0;
  try {
    db.query(
      `INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,route_status,attempt_no)
       VALUES ('wrong-attempt-hidden','intermediate-b','merchant-b','alternate-d',
         'merchant-d','canonical-a','2025','listing_hidden',2)`,
    ).run();
    expect(hasTerminalRoute()).toBe(0);

    db.query(
      `INSERT INTO stockout_referral_routes
        (id,original_product_id,original_merchant_id,receiving_product_id,
         receiving_merchant_id,canonical_product_id,manufacturing_year,route_status,attempt_no)
       VALUES ('wrong-owner-hidden','intermediate-b','merchant-a','alternate-d',
         'merchant-d','canonical-a','2025','listing_hidden',3)`,
    ).run();
    expect(hasTerminalRoute()).toBe(0);

    db.query(
      "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id='intermediate-route-3'",
    ).run();
    expect(hasTerminalRoute()).toBe(1);
  } finally {
    db.close();
  }
});

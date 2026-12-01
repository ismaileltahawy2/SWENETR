import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration, seedApprovedEgpCurrencyFixture } from "./helpers/apply-test-migration";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  seedApprovedEgpCurrencyFixture(db);
  return db;
}

test("0182/0183 preserve the shared-payer economic, attribution, and idempotency snapshots", () => {
  const db = createDatabase();
  try {
    for (const [id, role] of [
      ["snapshot-merchant", "merchant"],
      ["snapshot-other-merchant", "merchant"],
      ["snapshot-customer", "customer"],
      ["snapshot-other-customer", "customer"],
    ] as const) {
      db.query(
        "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
      ).run(id, id, id + "@example.invalid", "hash", "salt", role);
    }
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'active')",
    ).run("snapshot-product", "snapshot-merchant", "Snapshot Product", 4_000, "EGP", 20);
    db.query(
      "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'active')",
    ).run("snapshot-other-product", "snapshot-other-merchant", "Other Product", 4_500, "EGP", 20);

    db.query(`
      INSERT INTO orders (
        id,idempotency_key,product_id,merchant_id,customer_name,customer_phone,delivery_address,
        quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,
        commission_snapshot_required,commission_policy_version,commission_transaction_kind,
        commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
        commission_payer,commission_split_rule_version,commission_total_minor,
        buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor
      ) VALUES (
        'snapshot-order','snapshot-request-key','snapshot-product','snapshot-merchant','Customer','01000000000','Test',
        2,4000,8000,8000,'EGP','pending',
        1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
        'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp',
        'shared','commission-split-v2-50-20-20-10',200,100,100,8100,7900
      )
    `).run();

    db.query(`
      INSERT INTO orders (
        id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
        quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status
      ) VALUES (
        'legacy-null-key-order','snapshot-product','snapshot-merchant','Legacy Customer','01000000001','Legacy Test',
        1,4000,4000,4000,'EGP','pending'
      )
    `).run();

    const blockedUpdates = [
      "UPDATE orders SET currency='USD' WHERE id='snapshot-order'",
      "UPDATE orders SET commission_basis_minor=7999 WHERE id='snapshot-order'",
      "UPDATE orders SET unit_price_minor=4500,quantity=2,total_minor=9000 WHERE id='snapshot-order'",
      "UPDATE orders SET product_id='snapshot-other-product' WHERE id='snapshot-order'",
      "UPDATE orders SET merchant_id='snapshot-other-merchant' WHERE id='snapshot-order'",
      "UPDATE orders SET referral_code='tampered-referral' WHERE id='snapshot-order'",
      "UPDATE orders SET canonical_product_id='tampered-canonical-product' WHERE id='snapshot-order'",
    ];

    for (const sql of blockedUpdates) {
      let result: { changes: number } | null = null;
      try {
        result = db.query(sql).run() as { changes: number };
      } catch (error) {
        expect(String(error)).toMatch(
          /buyer-paid order economic and attribution snapshots are immutable|merchant-listed order gross and currency snapshots are immutable/,
        );
      }
      if (result) expect(result.changes).toBe(0);
    }

    // The authenticated customer account link has its own earlier immutable
    // identity guard (migration 0070), separate from the economic trigger 0182.
    expect(db.query("SELECT customer_user_id FROM orders WHERE id='snapshot-order'").get())
      .toEqual({ customer_user_id: null });
    db.query("UPDATE orders SET customer_user_id='snapshot-customer' WHERE id='snapshot-order'").run();
    expect(() => db.query(
      "UPDATE orders SET customer_user_id='snapshot-other-customer' WHERE id='snapshot-order'",
    ).run()).toThrow(/order customer identity is immutable/);
    expect(db.query("SELECT customer_user_id FROM orders WHERE id='snapshot-order'").get())
      .toEqual({ customer_user_id: "snapshot-customer" });
    expect(() => db.query(
      "UPDATE orders SET idempotency_key='replacement-request-key' WHERE id='snapshot-order'",
    ).run()).toThrow(/order idempotency key is immutable/);
    expect(() => db.query(
      "UPDATE orders SET referral_tree_rule_version='registration-tree-v2-parent-double-child' WHERE id='snapshot-order'",
    ).run()).toThrow(/order registration tree weighting snapshot is immutable/);
    expect(() => db.query(
      "UPDATE orders SET idempotency_key='late-key-backfill' WHERE id='legacy-null-key-order'",
    ).run()).toThrow(/order idempotency key is immutable/);
    expect(db.query("SELECT idempotency_key FROM orders WHERE id='legacy-null-key-order'").get())
      .toEqual({ idempotency_key: null });

    expect(db.query(
      "SELECT product_id,merchant_id,quantity,unit_price_minor,total_minor,commission_basis_minor,currency FROM orders WHERE id='snapshot-order'",
    ).get()).toEqual({
      product_id: "snapshot-product",
      merchant_id: "snapshot-merchant",
      quantity: 2,
      unit_price_minor: 4_000,
      total_minor: 8_000,
      commission_basis_minor: 8_000,
      currency: "EGP",
    });

    db.query("UPDATE orders SET status='accepted' WHERE id='snapshot-order'").run();
    expect(db.query("SELECT status FROM orders WHERE id='snapshot-order'").get())
      .toEqual({ status: "accepted" });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

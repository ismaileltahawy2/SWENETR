import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migrations = new URL("../migrations/", import.meta.url).pathname;

test("0289 removes the EGP-only commission restriction while retaining the shared 250bp snapshot guards", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        commission_snapshot_required INTEGER NOT NULL,
        commission_policy_version TEXT,
        commission_transaction_kind TEXT,
        commission_rate_rule_version TEXT,
        commission_rate_basis_points INTEGER,
        commission_payer_rule_version TEXT,
        commission_payer TEXT,
        commission_split_rule_version TEXT,
        commission_basis_minor INTEGER,
        total_minor INTEGER NOT NULL,
        commission_total_minor INTEGER,
        buyer_commission_minor INTEGER,
        seller_commission_minor INTEGER,
        buyer_payable_total_minor INTEGER,
        seller_net_minor INTEGER,
        currency TEXT NOT NULL,
        unit_price_minor INTEGER NOT NULL,
        quantity INTEGER NOT NULL
      );
      CREATE TABLE commission_pending_vault (
        id TEXT PRIMARY KEY,order_id TEXT NOT NULL,merchant_id TEXT NOT NULL,currency TEXT NOT NULL,
        gross_minor INTEGER NOT NULL,commission_total_minor INTEGER NOT NULL,
        buyer_commission_minor INTEGER NOT NULL,seller_commission_minor INTEGER NOT NULL,
        buyer_payable_total_minor INTEGER NOT NULL,seller_net_minor INTEGER NOT NULL,state TEXT NOT NULL
      );
      CREATE TABLE stockout_route_chain_sessions (
        id TEXT PRIMARY KEY,starting_route_id TEXT,idempotency_key TEXT,
        resolution_policy_version TEXT,created_at TEXT,status TEXT,order_id TEXT,
        terminal_hop_id TEXT,path_snapshot_json TEXT,path_snapshot_sha256 TEXT
      );
      CREATE TABLE commission_allocations (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        currency TEXT NOT NULL,
        gross_minor INTEGER NOT NULL,
        commission_minor INTEGER NOT NULL,
        commission_rate_rule_version TEXT NOT NULL,
        rule_version TEXT NOT NULL
      );
      CREATE TABLE order_events (order_id TEXT,event_type TEXT);
      CREATE TABLE stockout_route_chain_sessions (
        id TEXT PRIMARY KEY,starting_route_id TEXT,idempotency_key TEXT,
        resolution_policy_version TEXT,created_at TEXT,status TEXT,order_id TEXT,
        terminal_hop_id TEXT,path_snapshot_json TEXT,path_snapshot_sha256 TEXT
      );
      CREATE TABLE stockout_route_order_intents (
        order_id TEXT,journey_id TEXT,terminal_hop_id TEXT,path_snapshot_sha256 TEXT,route_id TEXT
      );
      CREATE TABLE stockout_route_chain_hops (
        id TEXT,journey_id TEXT,hop_index INTEGER,route_id TEXT
      );
      CREATE TABLE stockout_route_fulfilled_evidence (
        order_id TEXT,journey_id TEXT,terminal_hop_id TEXT,path_snapshot_sha256 TEXT
      );
      CREATE TABLE stockout_route_vault_fulfilled_evidence (
        order_id TEXT,journey_id TEXT,terminal_hop_id TEXT,path_snapshot_sha256 TEXT
      );
    `);
    db.exec(readFileSync(join(migrations,"0278_shared_commission_payer_split.sql"),"utf8"));
    db.exec(readFileSync(join(migrations,"0289_commission_snapshots_support_all_approved_currencies.sql"),"utf8"));

    db.query(`
      INSERT INTO orders (
        id,status,commission_snapshot_required,commission_policy_version,commission_transaction_kind,
        commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
        commission_payer,commission_split_rule_version,commission_basis_minor,total_minor,
        commission_total_minor,buyer_commission_minor,seller_commission_minor,
        buyer_payable_total_minor,seller_net_minor,currency,unit_price_minor,quantity
      ) VALUES (
        'usd-order','pending',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
        'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
        'commission-split-v2-50-20-20-10',8000,8000,200,100,100,8100,7900,'USD',4000,2
      )
    `).run();

    db.query("UPDATE orders SET status='accepted' WHERE id='usd-order'").run();
    db.query(`
      INSERT INTO commission_allocations (
        id,order_id,currency,gross_minor,commission_minor,commission_rate_rule_version,rule_version
      ) VALUES ('usd-allocation','usd-order','USD',8000,200,'commission-rate-v2-250bp','commission-split-v2-50-20-20-10')
    `).run();
    db.query("UPDATE orders SET status='fulfilled' WHERE id='usd-order'").run();

    expect(db.query("SELECT status,currency,commission_total_minor FROM orders WHERE id='usd-order'").get())
      .toEqual({status:"fulfilled",currency:"USD",commission_total_minor:200});
  } finally {
    db.close();
  }
});

test("0289 does not weaken the approved precision snapshot gate for real product orders", () => {
  const migration = readFileSync(join(migrations,"0289_commission_snapshots_support_all_approved_currencies.sql"),"utf8");
  const precision = readFileSync(join(migrations,"0283_all_orders_require_approved_currency_snapshot.sql"),"utf8");
  const registry = readFileSync(join(migrations,"0284_currency_registry_current_version_and_lifecycle.sql"),"utf8");
  expect(migration).not.toContain("NEW.currency IS NOT 'EGP'");
  expect(precision).toContain("d.approval_status='approved'");
  expect(precision).toContain("NEW.currency_minor_unit_precision=d.minor_unit_precision");
  expect(registry).toContain("registry_status='active'");
  expect(registry).toContain("new active currency pointer requires an immutable activation event");
});

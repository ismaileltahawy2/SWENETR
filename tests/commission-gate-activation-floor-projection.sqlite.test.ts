import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../migrations/0364_align_existing_order_activation_with_v5_floor_projection.sql", import.meta.url),
  "utf8",
);

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      commission_snapshot_required INTEGER NOT NULL,
      total_minor INTEGER NOT NULL,
      commission_basis_minor INTEGER,
      commission_policy_version TEXT,
      commission_transaction_kind TEXT,
      commission_rate_rule_version TEXT,
      commission_rate_basis_points INTEGER,
      commission_payer_rule_version TEXT,
      commission_payer TEXT,
      commission_split_rule_version TEXT,
      commission_total_minor INTEGER,
      buyer_commission_minor INTEGER,
      seller_commission_minor INTEGER,
      buyer_payable_total_minor INTEGER,
      seller_net_minor INTEGER,
      referral_tree_rule_version TEXT,
      referral_distribution_policy_version TEXT,
      commission_destination_policy_version TEXT,
      commission_payer_tahawy_rule_version TEXT,
      commission_total_tahawy TEXT,
      buyer_commission_tahawy TEXT,
      seller_commission_tahawy TEXT,
      budget_surplus_remainder_tahawy TEXT,
      commission_payer_tahawy_snapshot_json TEXT,
      commission_payer_tahawy_snapshot_sha256 TEXT
    );
  `);
  db.exec(migration);
  db.query("INSERT INTO orders(id,commission_snapshot_required,total_minor) VALUES ('gate-off',0,200)").run();
  return db;
}

function activate(db: Database, buyer: number, seller: number) {
  db.query(`
    UPDATE orders SET commission_snapshot_required=1,
      commission_basis_minor=200,
      commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers',
      commission_transaction_kind='ordinary_sale',
      commission_rate_rule_version='commission-rate-v2-250bp',
      commission_rate_basis_points=250,
      commission_payer_rule_version='commission-payer-v2-shared-125bp',
      commission_payer='shared',
      commission_split_rule_version='commission-split-v2-50-20-20-10',
      commission_total_minor=5,
      buyer_commission_minor=?,
      seller_commission_minor=?,
      buyer_payable_total_minor=200+?,
      seller_net_minor=200-?,
      referral_tree_rule_version='registration-tree-v1-child-double-parent',
      referral_distribution_policy_version='referral-distribution-v2-dual-vertical-independent-channels',
      commission_destination_policy_version='commission-destination-v2-project50-association10-horizontal20-vertical20',
      commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy',
      commission_total_tahawy='500000000',
      buyer_commission_tahawy='250000000',
      seller_commission_tahawy='250000000',
      budget_surplus_remainder_tahawy='0',
      commission_payer_tahawy_snapshot_json='{}',
      commission_payer_tahawy_snapshot_sha256='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    WHERE id='gate-off'
  `).run(buyer,seller,buyer,seller);
}

test("0364 accepts current floor/floor projection for an odd minor-unit commission", () => {
  const db = setup();
  try {
    activate(db,2,2);
    expect(db.query("SELECT commission_snapshot_required,buyer_commission_minor,seller_commission_minor FROM orders").get())
      .toEqual({commission_snapshot_required:1,buyer_commission_minor:2,seller_commission_minor:2});
  } finally {
    db.close();
  }
});

test("0364 rejects the obsolete ceil/floor activation projection", () => {
  const db = setup();
  try {
    expect(() => activate(db,3,2)).toThrow(/floor-floor commission snapshot/);
    expect(db.query("SELECT commission_snapshot_required FROM orders").get())
      .toEqual({commission_snapshot_required:0});
  } finally {
    db.close();
  }
});

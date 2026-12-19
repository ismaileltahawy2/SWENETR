import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../migrations/0312_commission_allocation_destination_policy_snapshot.sql", import.meta.url),
  "utf8",
);
const policy = "commission-destination-v2-project50-association10-horizontal20-vertical20";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      commission_destination_policy_version TEXT
    );
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL
    );
  `);
  db.exec(migration);
  return db;
}

test("allocation destination policy snapshot matches its order and remains immutable", () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO orders(id,commission_destination_policy_version) VALUES('legacy-order',NULL)").run();
    db.query("INSERT INTO commission_allocations(id,order_id) VALUES('legacy-allocation','legacy-order')").run();

    db.query("INSERT INTO orders(id,commission_destination_policy_version) VALUES('v2-order',?)").run(policy);
    expect(() => db.query(
      "INSERT INTO commission_allocations(id,order_id,commission_destination_policy_version) VALUES('missing-policy-allocation','v2-order',NULL)",
    ).run()).toThrow(/allocation destination policy must match/);
    expect(() => db.query(
      "INSERT INTO commission_allocations(id,order_id,commission_destination_policy_version) VALUES('wrong-policy-allocation','v2-order','commission-destination-v1')",
    ).run()).toThrow();

    db.query(
      "INSERT INTO commission_allocations(id,order_id,commission_destination_policy_version) VALUES('v2-allocation','v2-order',?)",
    ).run(policy);
    expect(() => db.query(
      "UPDATE commission_allocations SET commission_destination_policy_version=NULL WHERE id='v2-allocation'",
    ).run()).toThrow(/allocation destination policy snapshot is immutable/);

    expect(db.query(
      "SELECT commission_destination_policy_version FROM commission_allocations WHERE id='legacy-allocation'",
    ).get()).toEqual({ commission_destination_policy_version: null });
    expect(db.query(
      "SELECT commission_destination_policy_version FROM commission_allocations WHERE id='v2-allocation'",
    ).get()).toEqual({ commission_destination_policy_version: policy });
  } finally {
    db.close();
  }
});

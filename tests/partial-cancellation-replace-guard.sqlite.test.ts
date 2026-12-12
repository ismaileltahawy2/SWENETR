import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("SQLite REPLACE, UPDATE and DELETE cannot rewrite partial cancellation evidence", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE order_quantity_adjustments (
        id TEXT PRIMARY KEY,order_id TEXT NOT NULL,sequence_number INTEGER NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,UNIQUE(order_id,sequence_number)
      );
      CREATE TABLE order_events (
        id TEXT PRIMARY KEY,order_id TEXT NOT NULL,event_type TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',quantity_adjustment_id TEXT UNIQUE
      );
    `);
    const eventAuditMigration = readFileSync(
      new URL("../migrations/0135_order_events_append_only.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0135_order_events_append_only.sql",eventAuditMigration);
    const migration = readFileSync(
      new URL("../migrations/0373_block_replace_on_partial_cancellation_evidence.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0373_block_replace_on_partial_cancellation_evidence.sql",migration);

    db.query(
      "INSERT INTO order_quantity_adjustments (id,order_id,sequence_number,idempotency_key) VALUES ('adjustment-a','order-a',1,'adjustment-key-a')",
    ).run();
    db.query(
      "INSERT INTO order_events (id,order_id,event_type,note,quantity_adjustment_id) VALUES ('event-a','order-a','partially_cancelled','partial cancellation','adjustment-a')",
    ).run();

    expect(() => db.query(
      "INSERT OR REPLACE INTO order_quantity_adjustments (id,order_id,sequence_number,idempotency_key) VALUES ('adjustment-b','order-a',1,'adjustment-key-b')",
    ).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(
      "INSERT OR REPLACE INTO order_events (id,order_id,event_type,note,quantity_adjustment_id) VALUES ('event-b','order-a','partially_cancelled','replacement','adjustment-a')",
    ).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(
      "UPDATE order_events SET note='rewritten' WHERE id='event-a'",
    ).run()).toThrow(/append-only|immutable/);
    expect(() => db.query(
      "DELETE FROM order_events WHERE id='event-a'",
    ).run()).toThrow(/append-only|immutable/);

    expect(db.query("SELECT id,idempotency_key FROM order_quantity_adjustments").get())
      .toEqual({id:"adjustment-a",idempotency_key:"adjustment-key-a"});
    expect(db.query("SELECT id,note,quantity_adjustment_id FROM order_events").get())
      .toEqual({id:"event-a",note:"partial cancellation",quantity_adjustment_id:"adjustment-a"});

    // The guard is deliberately scoped to partial-cancellation evidence;
    // unrelated order-event workflows remain writable.
    db.query(
      "INSERT INTO order_events (id,order_id,event_type,note,quantity_adjustment_id) VALUES ('event-normal','order-a','accepted','before',NULL)",
    ).run();
    db.query("UPDATE order_events SET note='after' WHERE id='event-normal'").run();
    expect(db.query("SELECT note FROM order_events WHERE id='event-normal'").get())
      .toEqual({note:"after"});
  } finally {
    db.close();
  }
});

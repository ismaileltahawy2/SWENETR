import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL } from "../src/lib/commerce/restock-event-sql";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }
  db.query(`INSERT INTO users
    (id,full_name,email,password_hash,password_salt,role)
    VALUES ('merchant-a','Merchant A','merchant-a@example.invalid','hash','salt','merchant')`).run();
  db.query(`INSERT INTO canonical_product_identities
    (id,brand,model,condition,canonical_key,verification_status,verified_at)
    VALUES ('canonical-a','Brand','Model','new',
      '["brand","model","2025","","","","","new","",""]','verified',datetime('now'))`).run();
  db.query(`INSERT INTO products
    (id,owner_id,title,price_minor,stock,status,canonical_product_id)
    VALUES ('product-a','merchant-a','Product A',100,0,'active','canonical-a')`).run();
  db.query(`INSERT INTO products
    (id,owner_id,title,price_minor,stock,status,canonical_product_id)
    VALUES ('product-b','merchant-a','Product B',100,0,'active','canonical-a')`).run();
  return db;
}

function appendRestock(db: Database, input: {
  id: string; key: string; previous: number; added: number; epoch: number;
  kind: "inventory_replenished" | "restock_epoch_started";
}) {
  return db.query(`
    INSERT INTO product_inventory_restock_events
      (id,product_id,merchant_id,actor_user_id,canonical_product_id,
       previous_stock,quantity_added,resulting_stock,event_kind,restock_epoch,idempotency_key)
    VALUES (?,'product-a','merchant-a','merchant-a','canonical-a',?,?,?,?,?,?)
  `).run(input.id,input.previous,input.added,input.previous+input.added,input.kind,input.epoch,input.key);
}

test("zero-to-positive replenishment creates the first immutable restock epoch and applies stock", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:5});
    expect(db.query("SELECT event_kind,restock_epoch,previous_stock,resulting_stock FROM product_inventory_restock_events WHERE id='event-1'").get())
      .toEqual({event_kind:"restock_epoch_started",restock_epoch:1,previous_stock:0,resulting_stock:5});
  } finally { db.close(); }
});

test("additional stock while already positive does not start a new restock epoch", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    appendRestock(db,{id:"event-2",key:"restock-key-2",previous:5,added:3,epoch:1,kind:"inventory_replenished"});
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:8});
    expect(db.query("SELECT MAX(restock_epoch) AS epoch FROM product_inventory_restock_events WHERE product_id='product-a'").get())
      .toEqual({epoch:1});
  } finally { db.close(); }
});

test("a later zero-to-positive transition increments the restock epoch", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    db.query("UPDATE products SET stock=0 WHERE id='product-a'").run();
    appendRestock(db,{id:"event-2",key:"restock-key-2",previous:0,added:4,epoch:2,kind:"restock_epoch_started"});
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:4});
    expect(db.query("SELECT COUNT(DISTINCT restock_epoch) AS count FROM product_inventory_restock_events WHERE product_id='product-a'").get())
      .toEqual({count:2});
  } finally { db.close(); }
});


test("API restock insert shares one canonical epoch across duplicate listings and later restocks", () => {
  const db = createDatabase();
  const appendThroughApiStatement = (id: string, productId: string, quantity: number, key: string) =>
    db.query(INSERT_MERCHANT_PRODUCT_RESTOCK_EVENT_SQL).run(
      id,"merchant-a",quantity,quantity,key,productId,"merchant-a",quantity,
    );
  try {
    appendThroughApiStatement("event-a-1","product-a",5,"restock-a-1");
    expect(db.query("SELECT restock_epoch FROM product_inventory_restock_events WHERE id='event-a-1'").get())
      .toEqual({restock_epoch:1});

    // A different listing of the same canonical product must continue the
    // merchant-wide epoch sequence, matching the database admission trigger.
    appendThroughApiStatement("event-b-1","product-b",4,"restock-b-1");
    expect(db.query("SELECT stock FROM products WHERE id='product-b'").get()).toEqual({stock:4});
    expect(db.query("SELECT restock_epoch FROM product_inventory_restock_events WHERE id='event-b-1'").get())
      .toEqual({restock_epoch:2});

    db.query("UPDATE products SET stock=0 WHERE id='product-a'").run();
    appendThroughApiStatement("event-a-2","product-a",3,"restock-a-2");
    expect(db.query("SELECT restock_epoch FROM product_inventory_restock_events WHERE id='event-a-2'").get())
      .toEqual({restock_epoch:3});
    expect(db.query("SELECT MAX(restock_epoch) AS epoch FROM product_inventory_restock_events WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'").get())
      .toEqual({epoch:3});
  } finally { db.close(); }
});

test("caller cannot forge the previous stock or skip the next epoch", () => {
  const db = createDatabase();
  try {
    expect(() => appendRestock(db,{id:"event-bad-stock",key:"bad-stock",previous:4,added:2,epoch:1,kind:"restock_epoch_started"})).toThrow(/next restock epoch/);
    expect(() => appendRestock(db,{id:"event-bad-epoch",key:"bad-epoch",previous:0,added:2,epoch:4,kind:"restock_epoch_started"})).toThrow(/next restock epoch/);
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:0});
  } finally { db.close(); }
});

test("positive-stock additions cannot be misclassified as a restock epoch", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    expect(() => appendRestock(db,{id:"event-bad",key:"bad-kind",previous:5,added:2,epoch:2,kind:"restock_epoch_started"})).toThrow();
  } finally { db.close(); }
});

test("inventory restock events cannot be updated or deleted", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    expect(() => db.query("UPDATE product_inventory_restock_events SET quantity_added=9 WHERE id='event-1'").run()).toThrow(/immutable/);
    expect(() => db.query("DELETE FROM product_inventory_restock_events WHERE id='event-1'").run()).toThrow(/append-only/);
  } finally { db.close(); }
});


test("a restock idempotency key cannot be reused for a second stock mutation", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-idempotent-1",key:"same-restock-key",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    expect(() => appendRestock(db,{id:"event-idempotent-2",key:"same-restock-key",previous:5,added:3,epoch:1,kind:"inventory_replenished"})).toThrow(/UNIQUE constraint failed/);
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:5});
    expect(db.query("SELECT COUNT(*) AS count FROM product_inventory_restock_events WHERE idempotency_key='same-restock-key'").get()).toEqual({count:1});
  } finally { db.close(); }
});


test("order reservation and cancellation restoration never append or advance a restock epoch", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    db.query("UPDATE products SET stock=stock-5 WHERE id='product-a' AND stock>=5").run();
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
       unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
       canonical_product_id,idempotency_key)
      VALUES ('order-restore','product-a','merchant-a','Customer','000','Address',5,
       100,500,500,'EGP','pending','not_applicable','canonical-a','order-restore-key')`).run();
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:0});

    db.query("UPDATE orders SET status='cancelled' WHERE id='order-restore' AND status IN ('pending','accepted')").run();
    db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id='order-restore' AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id='order-restore' AND status='cancelled')").run();

    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:5});
    expect(db.query("SELECT COUNT(*) AS count,MAX(restock_epoch) AS epoch FROM product_inventory_restock_events WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'").get())
      .toEqual({count:1,epoch:1});
  } finally { db.close(); }
});


test("competing replenishments based on the same stale stock snapshot cannot both apply", () => {
  const db = createDatabase();
  try {
    // Both requests observed zero stock and independently prepared a first-epoch event.
    appendRestock(db,{id:"event-winner",key:"race-key-winner",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    expect(() => appendRestock(db,{id:"event-loser",key:"race-key-loser",previous:0,added:7,epoch:1,kind:"restock_epoch_started"}))
      .toThrow(/next restock epoch/);

    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:5});
    expect(db.query("SELECT COUNT(*) AS count FROM product_inventory_restock_events WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'").get())
      .toEqual({count:1});
    expect(db.query("SELECT id FROM product_inventory_restock_events WHERE id='event-winner'").get())
      .toEqual({id:"event-winner"});
    expect(db.query("SELECT id FROM product_inventory_restock_events WHERE id='event-loser'").get()).toBeNull();
  } finally { db.close(); }
});


test("production cancellation batch restores stock once and rejects a duplicate transition", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:5,epoch:1,kind:"restock_epoch_started"});
    db.query("UPDATE products SET stock=stock-3 WHERE id='product-a' AND stock>=3").run();
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
       unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
       canonical_product_id,idempotency_key)
      VALUES ('order-once','product-a','merchant-a','Customer','000','Address',3,
       100,300,300,'EGP','pending','not_applicable','canonical-a','order-once-key')`).run();

    const cancelLikeProduction = (eventId:string) => db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id='merchant-a' AND status IN ('pending','accepted')")
        .run("order-once");
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
        .run("order-once","order-once");
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,'order-once','cancelled','cancelled','merchant-a' WHERE changes()=1")
        .run(eventId);
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'cancellation_guard','', 'merchant-a' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='cancelled' WHERE o.id='order-once' AND o.merchant_id='merchant-a' AND o.status='cancelled')")
        .run("guard-"+eventId,eventId);
    });

    expect(() => cancelLikeProduction("cancel-event-1")()).not.toThrow();
    // The duplicate transition cannot produce its own cancellation event; the
    // production sentinel inserts NULL into order_events.order_id and therefore
    // violates NOT NULL, rolling back the whole batch.
    expect(() => cancelLikeProduction("cancel-event-2")()).toThrow(/NOT NULL constraint failed: order_events.order_id/);
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:5});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-once' AND event_type='cancelled'").get())
      .toEqual({count:1});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE event_type='cancellation_guard'").get())
      .toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count,MAX(restock_epoch) AS epoch FROM product_inventory_restock_events WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'").get())
      .toEqual({count:1,epoch:1});
  } finally { db.close(); }
});

test("two reservations cannot both consume the same last stock unit", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:1,epoch:1,kind:"restock_epoch_started"});
    const reserve = (orderId:string) => {
      db.query("UPDATE products SET stock=stock-1 WHERE id='product-a' AND status='active' AND deleted_at IS NULL AND stock>=1").run();
      const changed = db.query("SELECT changes() AS count").get() as {count:number};
      if (changed.count !== 1) return false;
      db.query(`INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
         unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
         canonical_product_id,idempotency_key)
        VALUES (?,'product-a','merchant-a','Customer','000','Address',1,
         100,100,100,'EGP','pending','not_applicable','canonical-a',?)`).run(orderId,orderId+"-key");
      return true;
    };
    expect(reserve("order-winner")).toBe(true);
    expect(reserve("order-loser")).toBe(false);
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:0});
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE product_id='product-a' AND status='pending'").get()).toEqual({count:1});
    expect(db.query("SELECT MAX(restock_epoch) AS epoch FROM product_inventory_restock_events WHERE product_id='product-a'").get()).toEqual({epoch:1});
  } finally { db.close(); }
});


test("production cancellation batch rolls back the order transition if stock restoration is suppressed", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:4,epoch:1,kind:"restock_epoch_started"});
    db.query("UPDATE products SET stock=stock-2 WHERE id='product-a' AND stock>=2").run();
    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
       unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
       canonical_product_id,idempotency_key)
      VALUES ('order-rollback','product-a','merchant-a','Customer','000','Address',2,
       100,200,200,'EGP','pending','not_applicable','canonical-a','order-rollback-key')`).run();
    db.exec("CREATE TRIGGER suppress_cancel_stock_restore BEFORE UPDATE OF stock ON products WHEN OLD.id='product-a' BEGIN SELECT RAISE(IGNORE); END");

    const cancelLikeProduction = db.transaction(() => {
      db.query("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id='order-rollback' AND merchant_id='merchant-a' AND status IN ('pending','accepted')").run();
      db.query("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id='order-rollback' AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id='order-rollback' AND status='cancelled') AND changes()=1").run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT 'cancel-event','order-rollback','cancelled','cancelled','merchant-a' WHERE changes()=1").run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT 'cancel-guard',NULL,'cancellation_guard','','merchant-a' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id='cancel-event' AND e.event_type='cancelled' WHERE o.id='order-rollback' AND o.merchant_id='merchant-a' AND o.status='cancelled')").run();
    });

    expect(() => cancelLikeProduction()).toThrow(/NOT NULL constraint failed: order_events.order_id/);
    expect(db.query("SELECT status FROM orders WHERE id='order-rollback'").get()).toEqual({status:"pending"});
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:2});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-rollback' AND event_type='cancelled'").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count,MAX(restock_epoch) AS epoch FROM product_inventory_restock_events WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'").get()).toEqual({count:1,epoch:1});
  } finally { db.close(); }
});


test("production order-creation batch commits stock, order, and creation event as one unit", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:2,epoch:1,kind:"restock_epoch_started"});
    const createOrderLikeProduction = db.transaction(() => {
      db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?")
        .run(2,"product-a",2,"merchant-a",100,"EGP","canonical-a");
      db.query(`INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
         unit_price_minor,total_minor,commission_basis_minor,currency,status,referral_code,
         commission_status,canonical_product_id,idempotency_key)
        SELECT 'order-created','product-a','merchant-a','Customer','000','Address',2,
          100,200,200,'EGP','pending',NULL,'not_applicable','canonical-a','order-created-key'
        WHERE changes()=1`).run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT 'created-event','order-created','created','created' WHERE EXISTS (SELECT 1 FROM orders WHERE id='order-created')")
        .run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT 'creation-guard',NULL,'order_creation_guard','' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id='created-event' AND e.event_type='created' WHERE o.id='order-created' AND o.merchant_id='merchant-a')")
        .run();
    });
    expect(() => createOrderLikeProduction()).not.toThrow();
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:0});
    expect(db.query("SELECT status,quantity FROM orders WHERE id='order-created'").get()).toEqual({status:"pending",quantity:2});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-created' AND event_type='created'").get()).toEqual({count:1});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE event_type='order_creation_guard'").get()).toEqual({count:0});
  } finally { db.close(); }
});

test("production order-creation batch rolls back stock when the creation event cannot persist", () => {
  const db = createDatabase();
  try {
    appendRestock(db,{id:"event-1",key:"restock-key-1",previous:0,added:2,epoch:1,kind:"restock_epoch_started"});
    db.exec("CREATE TRIGGER reject_order_created_event BEFORE INSERT ON order_events WHEN NEW.event_type='created' BEGIN SELECT RAISE(ABORT,'injected creation-event failure'); END");
    const createOrderLikeProduction = db.transaction(() => {
      db.query("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?")
        .run(2,"product-a",2,"merchant-a",100,"EGP","canonical-a");
      db.query(`INSERT INTO orders
        (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
         unit_price_minor,total_minor,commission_basis_minor,currency,status,referral_code,
         commission_status,canonical_product_id,idempotency_key)
        SELECT 'order-rollback-create','product-a','merchant-a','Customer','000','Address',2,
          100,200,200,'EGP','pending',NULL,'not_applicable','canonical-a','order-rollback-create-key'
        WHERE changes()=1`).run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT 'created-event-fail','order-rollback-create','created','created' WHERE EXISTS (SELECT 1 FROM orders WHERE id='order-rollback-create')")
        .run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note) SELECT 'creation-guard-fail',NULL,'order_creation_guard','' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id='created-event-fail' AND e.event_type='created' WHERE o.id='order-rollback-create' AND o.merchant_id='merchant-a')")
        .run();
    });
    expect(() => createOrderLikeProduction()).toThrow(/injected creation-event failure/);
    expect(db.query("SELECT stock FROM products WHERE id='product-a'").get()).toEqual({stock:2});
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE id='order-rollback-create'").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM order_events WHERE order_id='order-rollback-create'").get()).toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count,MAX(restock_epoch) AS epoch FROM product_inventory_restock_events WHERE merchant_id='merchant-a' AND canonical_product_id='canonical-a'").get()).toEqual({count:1,epoch:1});
  } finally { db.close(); }
});

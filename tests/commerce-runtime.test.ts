// Isolated SQL-semantics harness only: these helpers reimplement the intended query sequence.
// They do not call commerce.functions.ts handlers, D1, or concurrent requests.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

let db: Database;
const migrationFiles = ["0001_init.sql", "0002_commerce_core.sql", "0003_rate_limits.sql", "0004_storefront_taxonomy_feedback.sql", "0005_referral_codes.sql"];

function user(id: string) {
  db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run(id, id, id + "@example.test", "hash", "salt", "merchant");
  db.prepare("INSERT INTO referral_codes (code,user_id) VALUES (?,?)")
    .run("SW-" + id.replace(/-/g, "").slice(0, 12).toUpperCase(), id);
}
function product(id: string, owner: string, stock: number) {
  db.prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status) VALUES (?,?,?,'','General',2500,'EGP',?,'active')")
    .run(id, owner, id, stock);
}
function order(id: string, productId: string, merchantId: string, quantity: number, referralCode: string | null = null) {
  const p = db.prepare("SELECT id,owner_id,price_minor,currency,status,stock FROM products WHERE id=?").get(productId) as {id:string;owner_id:string|null;price_minor:number;currency:string;status:string;stock:number} | null;
  // Mirror the production handler's preflight guard. The conditional UPDATE below remains authoritative for stock.
  if (!p || p.status !== "active" || !p.owner_id || p.stock < quantity) return false;
  let validReferralCode: string | null = null;
  if (referralCode) {
    const referral = db.prepare("SELECT code,user_id FROM referral_codes WHERE code=? AND status='active'").get(referralCode.toUpperCase()) as {code:string;user_id:string} | null;
    if (!referral || referral.user_id === p.owner_id) return false;
    validReferralCode = referral.code;
  }
  const total = p.price_minor * quantity; // Derive the order amount from the stored price, never a caller-supplied total.
  const tx = db.transaction(() => {
    db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?").run(quantity, p.id, quantity);
    db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,referral_code,commission_status) SELECT ?,?,?,?,?,?,?,?,?,?,'pending',?,? WHERE changes()=1")
      .run(id,p.id,merchantId,"Test Customer","01000000000","Test Address",quantity,p.price_minor,total,p.currency,validReferralCode,validReferralCode ? "pending" : "not_applicable");
    db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','test' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)")
      .run("event-"+id,id,id);
  });
  tx();
  return Boolean(db.prepare("SELECT id FROM orders WHERE id=?").get(id));
}
function cancel(id: string, merchantId: string) {
  const tx = db.transaction(() => {
    db.prepare("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").run(id,merchantId);
    db.prepare("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").run(id,id);
    db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'cancelled','test',? WHERE changes()=1").run("cancel-"+crypto.randomUUID(),id,merchantId);
  });
  tx();
}
beforeEach(() => {
  db = new Database(":memory:");
  for (const file of migrationFiles) {
    // SQLite's exec rejects comment-only migrations as empty statements.
    const sql = readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8")
      .replace(/^\s*--.*$/gm, "")
      .trim();
    if (sql) db.exec(sql);
  }
});
afterEach(() => db.close());

test("SQLite conditional stock decrement prevents sequential oversell attempts", () => {
  user("merchant-a"); product("last-unit","merchant-a",1);
  expect(order("order-a","last-unit","merchant-a",1)).toBe(true);
  // This is sequential coverage only; it does not simulate a concurrent stale read or race.
  expect(order("order-b","last-unit","merchant-a",1)).toBe(false);
  expect((db.prepare("SELECT stock FROM products WHERE id='last-unit'").get() as {stock:number}).stock).toBe(0);
  expect((db.prepare("SELECT COUNT(*) AS n FROM orders").get() as {n:number}).n).toBe(1);
  expect((db.prepare("SELECT COUNT(*) AS n FROM order_events").get() as {n:number}).n).toBe(1);
});

test("isolated SQLite harness creates no order/event when conditional stock decrement affects zero rows", () => {
  user("merchant-a"); product("empty","merchant-a",0);
  expect(order("no-stock-order","empty","merchant-a",1)).toBe(false);
  expect((db.prepare("SELECT COUNT(*) AS n FROM orders").get() as {n:number}).n).toBe(0);
  expect((db.prepare("SELECT COUNT(*) AS n FROM order_events").get() as {n:number}).n).toBe(0);
});

test("isolated SQLite harness restores stock once on cancellation and records one event", () => {
  user("merchant-a"); product("cancel-product","merchant-a",5);
  user("referrer");
  expect(order("cancel-order","cancel-product","merchant-a",2,"SW-REFERRER")).toBe(true);
  cancel("cancel-order","merchant-a"); cancel("cancel-order","merchant-a");
  expect((db.prepare("SELECT stock FROM products WHERE id='cancel-product'").get() as {stock:number}).stock).toBe(5);
  expect((db.prepare("SELECT COUNT(*) AS n FROM order_events WHERE order_id='cancel-order' AND event_type='cancelled'").get() as {n:number}).n).toBe(1);
  expect((db.prepare("SELECT commission_status FROM orders WHERE id='cancel-order'").get() as {commission_status:string}).commission_status).toBe("cancelled");
});

test("isolated SQLite harness scopes order status changes to the owning merchant", () => {
  user("merchant-a"); user("merchant-b"); product("owned-product","merchant-a",3);
  expect(order("owned-order","owned-product","merchant-a",1)).toBe(true);
  const result=db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'").run("owned-order","merchant-b");
  expect(result.changes).toBe(0);
  expect((db.prepare("SELECT status FROM orders WHERE id='owned-order'").get() as {status:string}).status).toBe("pending");
});


test("isolated SQLite harness rejects checkout for ownerless seed/demo products", () => {
  product("ownerless-demo", "merchant-a", 4);
  // Remove ownership to model the ownerless seed/demo catalog entries in migration 0002.
  db.prepare("UPDATE products SET owner_id=NULL WHERE id='ownerless-demo'").run();
  expect(order("ownerless-order", "ownerless-demo", "merchant-a", 1)).toBe(false);
  expect((db.prepare("SELECT stock FROM products WHERE id='ownerless-demo'").get() as {stock:number}).stock).toBe(4);
  expect((db.prepare("SELECT COUNT(*) AS n FROM orders").get() as {n:number}).n).toBe(0);
  expect((db.prepare("SELECT COUNT(*) AS n FROM order_events").get() as {n:number}).n).toBe(0);
});

test("isolated SQLite harness rejects invalid and repeated order state transitions", () => {
  user("merchant-a"); product("state-product", "merchant-a", 3);
  expect(order("state-order", "state-product", "merchant-a", 1)).toBe(true);
  const fulfilledBeforeAccept = db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'").run("state-order", "merchant-a");
  expect(fulfilledBeforeAccept.changes).toBe(0);
  const accepted = db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'").run("state-order", "merchant-a");
  expect(accepted.changes).toBe(1);
  const repeatedAccept = db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'").run("state-order", "merchant-a");
  expect(repeatedAccept.changes).toBe(0);
  const fulfilled = db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'").run("state-order", "merchant-a");
  expect(fulfilled.changes).toBe(1);
  const cancelFulfilled = db.prepare("UPDATE orders SET status='cancelled' WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").run("state-order", "merchant-a");
  expect(cancelFulfilled.changes).toBe(0);
  expect((db.prepare("SELECT status FROM orders WHERE id='state-order'").get() as {status:string}).status).toBe("fulfilled");
});


test("isolated checkout uses the persisted product price to calculate unit price and total", () => {
  user("merchant-price"); product("stored-price", "merchant-price", 4);
  db.prepare("UPDATE products SET price_minor=12345,currency='EGP' WHERE id='stored-price'").run();
  expect(order("price-order", "stored-price", "merchant-price", 3)).toBe(true);
  const saved = db.prepare("SELECT unit_price_minor,total_minor,currency FROM orders WHERE id='price-order'").get() as {unit_price_minor:number;total_minor:number;currency:string};
  expect(saved).toEqual({unit_price_minor:12345,total_minor:37035,currency:"EGP"});
});

test("isolated checkout rejects paused products without changing stock or creating an order", () => {
  user("merchant-paused"); product("paused-product", "merchant-paused", 5);
  db.prepare("UPDATE products SET status='paused' WHERE id='paused-product'").run();
  expect(order("paused-order", "paused-product", "merchant-paused", 1)).toBe(false);
  expect((db.prepare("SELECT stock FROM products WHERE id='paused-product'").get() as {stock:number}).stock).toBe(5);
  expect((db.prepare("SELECT COUNT(*) AS n FROM orders").get() as {n:number}).n).toBe(0);
  expect((db.prepare("SELECT COUNT(*) AS n FROM order_events").get() as {n:number}).n).toBe(0);
});


test("isolated checkout rejects unknown and self-referral codes without touching stock", () => {
  user("merchant-code"); product("referral-product", "merchant-code", 5);
  expect(order("unknown-referral-order", "referral-product", "merchant-code", 1, "SW-UNKNOWN")).toBe(false);
  expect(order("self-referral-order", "referral-product", "merchant-code", 1, "SW-MERCHANTCODE")).toBe(false);
  expect((db.prepare("SELECT stock FROM products WHERE id='referral-product'").get() as {stock:number}).stock).toBe(5);
  expect((db.prepare("SELECT COUNT(*) AS n FROM orders").get() as {n:number}).n).toBe(0);
});


test("isolated checkout rejects disabled referral codes without touching stock", () => {
  user("merchant-disabled"); user("referrer-disabled");
  product("disabled-referral-product", "merchant-disabled", 5);
  db.prepare("UPDATE referral_codes SET status='disabled' WHERE user_id='referrer-disabled'").run();
  expect(order("disabled-referral-order", "disabled-referral-product", "merchant-disabled", 1, "SW-REFERRERDISA")).toBe(false);
  expect((db.prepare("SELECT stock FROM products WHERE id='disabled-referral-product'").get() as {stock:number}).stock).toBe(5);
  expect((db.prepare("SELECT COUNT(*) AS n FROM orders").get() as {n:number}).n).toBe(0);
});

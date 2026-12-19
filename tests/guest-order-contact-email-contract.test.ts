import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(join(import.meta.dir, "../migrations/0345_immutable_order_contact_email.sql"), "utf8");
const phoneMigration = readFileSync(join(import.meta.dir, "../migrations/0346_immutable_order_contact_phone.sql"), "utf8");

function setup() {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE orders (id TEXT PRIMARY KEY, customer_phone TEXT NOT NULL)");
  db.exec(migration);
  db.exec(phoneMigration);
  return db;
}

test("0345 preserves optional email snapshots and accepts legacy guest orders without email", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,customer_phone,customer_email) VALUES (?,?,?)").run("email-order", "01000000000", "buyer@example.test");
    db.query("INSERT INTO orders (id,customer_phone) VALUES (?,?)").run("phone-only-order", "01000000001");
    expect(db.query("SELECT customer_email FROM orders WHERE id='email-order'").get()).toEqual({
      customer_email: "buyer@example.test",
    });
    expect(db.query("SELECT customer_email FROM orders WHERE id='phone-only-order'").get()).toEqual({
      customer_email: null,
    });
    expect(() => db.query("INSERT INTO orders (id,customer_phone,customer_email) VALUES (?,?,?)").run("bad-email", "01000000002", "x")).toThrow();
  } finally {
    db.close();
  }
});

test("0345/0346 make the recorded order email and phone immutable", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,customer_phone,customer_email) VALUES (?,?,?)").run("email-order", "01000000000", "buyer@example.test");
    db.query("INSERT INTO orders (id,customer_phone) VALUES (?,?)").run("phone-only-order", "01000000001");
    expect(() => db.query("UPDATE orders SET customer_email='other@example.test' WHERE id='email-order'").run()).toThrow(/immutable/);
    expect(() => db.query("UPDATE orders SET customer_email=NULL WHERE id='email-order'").run()).toThrow(/immutable/);
    expect(() => db.query("UPDATE orders SET customer_email='later@example.test' WHERE id='phone-only-order'").run()).toThrow(/immutable/);
    expect(() => db.query("UPDATE orders SET customer_phone='01099999999' WHERE id='phone-only-order'").run()).toThrow(/immutable/);
    expect(() => db.query("UPDATE orders SET customer_phone='01099999999' WHERE id='email-order'").run()).toThrow(/immutable/);
  } finally {
    db.close();
  }
});

test("order placement binds optional email to the immutable order and idempotency snapshots", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/order.functions.ts"), "utf8");
  const identity = readFileSync(join(import.meta.dir, "../src/lib/commerce/order-placement-idempotency.ts"), "utf8");
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");
  const merchantDashboard = readFileSync(join(import.meta.dir, "../src/lib/api/merchant-dashboard.functions.ts"), "utf8");

  expect(api).toContain("customerEmail: z.preprocess(");
  expect(phoneMigration).toContain("trg_order_customer_phone_immutable");
  expect(api).toContain("const customerEmail = data.customerEmail ?? null");
  expect(api).toContain("o.customer_phone,o.customer_email,o.delivery_address");
  expect(api).toContain("customer_email,delivery_address,quantity");
  expect(api).toContain("customerEmail,");
  expect(identity).toContain("stored.customer_email === request.customerEmail");
  expect(storefront).toContain('name="customerEmail"');
  expect(storefront).toContain('type="email"');
  expect(storefront).toContain('customerEmail: String(form.get("customerEmail") || "")');
  expect(merchantDashboard).toContain("delete row.customer_email");
});

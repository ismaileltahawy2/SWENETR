import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDirectory = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDirectory)
    .filter((name) => /^\d{4}_.*\.sql$/.test(name))
    .sort()) {
    const migration = readFileSync(join(migrationDirectory, file), "utf8");
      if (migration.replace(/--.*$/gm, "").trim()) db.exec(migration);
  }
  db.query(`INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
    VALUES ('idempotency-merchant','Merchant','idempotency@example.invalid','hash','salt','merchant')`).run();
  db.query(`INSERT INTO products (id,owner_id,title,price_minor,stock,status)
    VALUES ('idempotency-product','idempotency-merchant','Idempotency product',1000,5,'active')`).run();
  return db;
}

test("order idempotency key is unique and a racing duplicate rolls back its stock decrement", () => {
  const db = createDatabase();
  try {
    db.query(`INSERT INTO orders
      (id,idempotency_key,product_id,merchant_id,customer_name,customer_phone,
       delivery_address,quantity,unit_price_minor,total_minor,currency,status)
      VALUES ('order-original','same-key','idempotency-product','idempotency-merchant',
        'Customer','01000000000','Test address',2,1000,2000,'EGP','pending')`).run();

    expect(() => db.transaction(() => {
      db.query("UPDATE products SET stock=stock-2 WHERE id='idempotency-product' AND stock>=2").run();
      db.query(`INSERT INTO orders
        (id,idempotency_key,product_id,merchant_id,customer_name,customer_phone,
         delivery_address,quantity,unit_price_minor,total_minor,currency,status)
        VALUES ('order-duplicate','same-key','idempotency-product','idempotency-merchant',
          'Customer','01000000000','Test address',2,1000,2000,'EGP','pending')`).run();
    })()).toThrow(/UNIQUE constraint failed/);

    expect(db.query("SELECT stock FROM products WHERE id='idempotency-product'").get())
      .toEqual({ stock: 5 });
    expect(db.query("SELECT COUNT(*) AS count FROM orders WHERE idempotency_key='same-key'").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

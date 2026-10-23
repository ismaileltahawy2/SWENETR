import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

test("conditional stock claims cannot sell the same final unit twice", () => {
  const db = new Database(":memory:");
  try {
    db.exec("CREATE TABLE products (id TEXT PRIMARY KEY, stock INTEGER NOT NULL CHECK (stock >= 0), status TEXT NOT NULL)");
    db.query("INSERT INTO products (id,stock,status) VALUES (?,?,?)").run("last-unit", 1, "active");

    const claim = db.query("UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=?");
    claim.run("last-unit", 1);
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 1 });
    expect(db.query("SELECT stock FROM products WHERE id='last-unit'").get()).toEqual({ stock: 0 });

    // A second request, arriving after the first claim, must not decrement below zero.
    claim.run("last-unit", 1);
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 0 });
    expect(db.query("SELECT stock FROM products WHERE id='last-unit'").get()).toEqual({ stock: 0 });
  } finally {
    db.close();
  }
});

test("inactive products cannot have stock claimed even if stock remains", () => {
  const db = new Database(":memory:");
  try {
    db.exec("CREATE TABLE products (id TEXT PRIMARY KEY, stock INTEGER NOT NULL CHECK (stock >= 0), status TEXT NOT NULL)");
    db.query("INSERT INTO products (id,stock,status) VALUES (?,?,?)").run("paused-product", 5, "paused");
    db.query("UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=?").run("paused-product", 1);
    expect(db.query("SELECT changes() AS changed").get()).toEqual({ changed: 0 });
    expect(db.query("SELECT stock FROM products WHERE id='paused-product'").get()).toEqual({ stock: 5 });
  } finally {
    db.close();
  }
});

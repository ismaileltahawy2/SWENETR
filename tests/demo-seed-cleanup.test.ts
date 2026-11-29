import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

test("archives fixed-id demo products without deleting product rows", () => {
  const db = new Database(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    const migrationDirectory = new URL("../migrations/", import.meta.url).pathname;
    for (const file of readdirSync(migrationDirectory)
      .filter((name) => /^\d{4}_.*\.sql$/.test(name))
      .sort()) {
      const migration = readFileSync(join(migrationDirectory, file), "utf8");
      if (migration.replace(/--.*$/gm, "").trim()) db.exec(migration);
    }

    const rows = db.query(`
      SELECT id, status, deleted_at
      FROM products
      WHERE id IN ('seed-product-phone', 'seed-product-home', 'seed-product-office')
      ORDER BY id
    `).all() as Array<{ id: string; status: string; deleted_at: string | null }>;

    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.status === "paused" && row.deleted_at !== null)).toBe(true);
    expect(db.query("SELECT COUNT(*) AS count FROM products").get()).toEqual({ count: 3 });
    expect(db.query("SELECT COUNT(*) AS count FROM products WHERE status='active' AND deleted_at IS NULL")
      .get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

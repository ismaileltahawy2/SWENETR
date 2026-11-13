import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant product creation authenticates and writes on the same first-primary session", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const replenishMerchantProductStock", start);
  const handler = api.slice(start, end);

  expect(handler).toContain('const db = requireDb().withSession("first-primary")');
  expect(handler).toContain("const user = await currentUser(db)");
  expect(handler).not.toContain("await currentUser()");
  expect(handler).not.toContain("const db = requireDb();");
  expect(handler).toContain("db.prepare(\"INSERT INTO canonical_product_identities");
  expect(handler).toContain("db.prepare(\"INSERT INTO products");
});

test("merchant product deletion authorizes ownership and mutates on the same first-primary session", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const deleteMerchantProduct");
  const end = api.indexOf("export const listPublicMerchants", start);
  const handler = api.slice(start, end);

  expect(handler).toContain('const db = requireDb().withSession("first-primary")');
  expect(handler).toContain("const user = await currentUser(db)");
  expect(handler).toContain("WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(handler).toContain("db.prepare(");
  expect(handler).not.toContain("await currentUser()");
  expect(handler).not.toContain("requireDb().prepare(");
});

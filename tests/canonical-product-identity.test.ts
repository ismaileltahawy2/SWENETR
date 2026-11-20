import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createCanonicalProductKey } from "../src/lib/commerce/canonical-product-identity";

const base = {
  brand: "  Acme  ",
  model: "Phone  X",
  manufacturingYear: "2025",
  variant: "128 GB",
  capacitySpec: "128 GB",
  memorySpec: "8 GB",
  color: "Black",
  condition: "new" as const,
  regionVersion: "Global",
  barcode: "0012345678905",
};

test("canonical identity normalizes Unicode compatibility forms, case and whitespace", () => {
  expect(createCanonicalProductKey(base)).toBe(createCanonicalProductKey({
    ...base,
    brand: "acme",
    model: "PHONE X",
    variant: "128   GB",
    capacitySpec: "128 GB",
    memorySpec: "8 GB",
    color: " black ",
    regionVersion: "GLOBAL",
  }));
});

test("different or missing exact specifications do not collide", () => {
  const key = createCanonicalProductKey(base);
  expect(createCanonicalProductKey({ ...base, model: "Phone X Pro" })).not.toBe(key);
  expect(createCanonicalProductKey({ ...base, memorySpec: "12 GB" })).not.toBe(key);
  expect(createCanonicalProductKey({ ...base, regionVersion: "EU" })).not.toBe(key);
  expect(createCanonicalProductKey({ ...base, barcode: "" })).not.toBe(key);
});

test("manufacturing year is part of canonical product identity", () => {
  expect(createCanonicalProductKey(base)).not.toBe(
    createCanonicalProductKey({ ...base, manufacturingYear: "2024" }),
  );
  expect(createCanonicalProductKey(base)).not.toBe(
    createCanonicalProductKey({ ...base, manufacturingYear: "" }),
  );
});

test("barcode leading zeros remain significant", () => {
  expect(createCanonicalProductKey(base)).not.toBe(
    createCanonicalProductKey({ ...base, barcode: "12345678905" }),
  );
});

test("canonical identity review reconciles an ambiguous batch using exact primary audit evidence", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const reviewCanonicalProductIdentity");
  const end = api.indexOf("export const submitPublicMessage", start);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('requireDb().withSession("first-primary")');
  expect(handler).toContain("const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim()");
  expect(handler).toContain("let batchAcknowledged = true");
  expect(handler).toContain("batchAcknowledged = false");
  expect(handler).toContain("matching_event_count === 1");
  expect(handler).toContain("e.id=? AND e.canonical_product_id=c.id AND e.actor_user_id=?");
  expect(handler).toContain("e.previous_status=? AND e.new_status=? AND e.note=?");
  expect(handler).toContain("لا تكرر المراجعة قبل فحص سجل التدقيق");
  expect(handler).not.toContain("تم التراجع عن العملية");
});

test("new product creation checks duplicate admission before batching and retains database guard", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const start = api.indexOf("export const createProduct = createServerFn");
  const end = api.indexOf("export const updateMerchantProduct", start);
  const handler = api.slice(start, end);
  expect(handler).toContain("canonical_product_identity_listing_admission");
  expect(handler).toContain("admission?.new_listing_allowed === 0");
  expect(handler).toContain("تعذر التحقق من أهلية الهوية قبل إنشاء العرض");
  expect(handler).toContain("await db.batch(statements)");
});

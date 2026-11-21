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

test("canonical identity review reconciles ambiguous batches through a caller idempotency key", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const migration = readFileSync(
    join(import.meta.dir, "../migrations/0230_canonical_product_identity_review_event_idempotency.sql"),
    "utf8",
  );
  const start = api.indexOf("export const reviewCanonicalProductIdentity");
  const end = api.indexOf("export const submitPublicMessage", start);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('requireDb().withSession("first-primary")');
  expect(handler).toContain("const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim()");
  expect(handler).toContain("idempotencyKey: z.string().uuid()");
  expect(handler).toContain("WHERE idempotency_key=?");
  expect(handler).toContain("batchAcknowledged = false");
  expect(handler).toContain("saved.previous_status === identity.verification_status");
  expect(handler).toContain("saved.new_status === data.status");
  expect(handler).toContain("replayed: saved.id !== reviewEventId");
  expect(handler).toContain("أعد المحاولة بالمفتاح نفسه فقط");
  expect(handler).not.toContain("matching_event_count");
  expect(handler).not.toContain("تم التراجع عن العملية");
  expect(migration).toContain("ALTER TABLE canonical_product_identity_events");
  expect(migration).toContain("idx_canonical_product_identity_events_idempotency");
  expect(migration).toContain("WHERE idempotency_key IS NOT NULL");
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


test("merchant product creation retries reuse one exact payload key and cannot create duplicate listings", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const route = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  const migration = readFileSync(
    join(import.meta.dir, "../migrations/0231_product_creation_idempotency.sql"),
    "utf8",
  );
  const payloadMigration = readFileSync(
    join(import.meta.dir, "../migrations/0232_product_creation_payload_fingerprint.sql"),
    "utf8",
  );
  const start = api.indexOf("export const createProduct = createServerFn");
  const end = api.indexOf("export const updateMerchantProduct", start);
  const handler = api.slice(start, end);

  expect(migration).toContain("ALTER TABLE products");
  expect(migration).toContain("creation_idempotency_key TEXT");
  expect(migration).toContain("ON products(owner_id,creation_idempotency_key)");
  expect(migration).toContain("WHERE creation_idempotency_key IS NOT NULL");
  expect(payloadMigration).toContain("ALTER TABLE products");
  expect(payloadMigration).toContain("creation_payload_hash TEXT");
  expect(handler).toContain("idempotencyKey: z.string().uuid()");
  expect(handler).toContain("WHERE p.owner_id=? AND p.creation_idempotency_key=?");
  expect(handler).toContain("creation_idempotency_key)");
  expect(handler).toContain("creation_payload_hash");
  expect(handler).toContain("manufacturingYear:data.manufacturingYear");
  expect(handler).toContain("product.creation_payload_hash === creationPayloadHash");
  expect(handler).toContain("replayed: product.id !== id");
  expect(handler.indexOf("WHERE p.owner_id=? AND p.creation_idempotency_key=?")).toBeLessThan(
    handler.indexOf("canonical_product_identity_listing_admission"),
  );
  expect(route).toContain("productCreationIdempotencyKeys");
  expect(route).toContain("JSON.stringify(productPayload)");
  expect(route).toContain("productCreationIdempotencyKeys.current.delete(payloadSignature)");
  expect(route).toContain("window.sessionStorage.getItem(storageKey)");
  expect(route).toContain("window.sessionStorage.setItem(storageKey, idempotencyKey)");
  expect(route).toContain("window.sessionStorage.removeItem(storageKey)");
  expect(route).toContain("crypto.randomUUID()");
  expect(route.indexOf("removeItem(storageKey)")).toBeGreaterThan(route.indexOf("if (r.ok) {"));
  expect(route).toContain("catch (err)");
});


test("merchant product edit and soft-delete retries are backed by immutable mutation receipts", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const route = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  const migration = readFileSync(
    join(import.meta.dir, "../migrations/0233_merchant_product_mutation_idempotency.sql"),
    "utf8",
  );
  const updateStart = api.indexOf("export const updateMerchantProduct =");
  const updateEnd = api.indexOf("/**\n * Explicit merchant replenishment", updateStart);
  const update = api.slice(updateStart, updateEnd);
  const deleteStart = api.indexOf("export const deleteMerchantProduct =");
  const deleteEnd = api.indexOf("export const listPublicMerchants", deleteStart);
  const remove = api.slice(deleteStart, deleteEnd);

  expect(migration).toContain("UNIQUE (merchant_id,idempotency_key)");
  expect(migration).toContain("mutation_type IN ('update','soft_delete')");
  expect(migration).toContain("trg_merchant_product_mutation_events_no_update");
  expect(migration).toContain("trg_merchant_product_mutation_events_no_delete");
  for (const handler of [update, remove]) {
    expect(handler).toContain("idempotencyKey: z.string().uuid()");
    expect(handler).toContain("FROM merchant_product_mutation_events WHERE merchant_id=? AND idempotency_key=?");
    expect(handler).toContain("request_hash");
    expect(handler).toContain("await db.batch([");
    expect(handler).toContain("WHERE changes()=1");
    expect(handler).toContain("replayed:saved.id !== eventId");
  }
  expect(update).toContain("mutation_type !== \"update\"");
  expect(remove).toContain("mutation_type !== \"soft_delete\"");
  expect(route).toContain("productUpdateIdempotencyKeys");
  expect(route).toContain("productDeleteIdempotencyKeys");
  expect(route).toContain("restockIdempotencyKeys");
  expect(route).toContain("sw-enetr:product-restock:");
  expect(route).toContain("sw-enetr:product-update:");
  expect(route).toContain("sw-enetr:product-delete:");
  expect(route).toContain("window.sessionStorage.setItem(storageKey,idempotencyKey)");
  expect(route).toContain("window.sessionStorage.removeItem(storageKey)");
});


test("stockout referral retries reuse the exact route key after dashboard reload", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
  const route = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  const start = api.indexOf("export const createStockoutReferral =");
  const end = api.indexOf("export const listStockoutReferralCandidates", start);
  const handler = api.slice(start, end);
  const uiStart = route.indexOf("const requestIdentity = JSON.stringify([routeOriginId, routeReceiverId]);");
  const uiEnd = route.indexOf("async function markNotificationRead", uiStart);
  const ui = route.slice(uiStart, uiEnd);

  expect(handler).toContain("idempotencyKey: z.string().uuid()");
  expect(handler).toContain("WHERE r.idempotency_key=?");
  expect(handler).toContain("(data.routeChainId !== undefined && existing.chain_id !== data.routeChainId)");
  expect(ui).toContain("JSON.stringify([routeOriginId, routeReceiverId])");
  expect(ui).not.toContain("JSON.stringify([routeOriginId, routeReceiverId, routeChainId");
  expect(handler).toContain("notification_count !== 2");
  expect(handler).toContain("route_status !== expectedStatus");
  expect(ui).toContain("sw-enetr:stockout-referral:");
  expect(ui).toContain("window.sessionStorage.getItem(storageKey)");
  expect(ui).toContain("window.sessionStorage.setItem(storageKey,idempotencyKey)");
  expect(ui).toContain("window.sessionStorage.removeItem(storageKey)");
  expect(ui.indexOf("removeItem(storageKey)")).toBeGreaterThan(ui.indexOf("if (result.ok) {"));
});

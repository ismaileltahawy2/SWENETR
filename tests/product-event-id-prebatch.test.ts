import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const products = readFileSync(
  new URL("../src/lib/api/product.functions.ts", import.meta.url),
  "utf8",
);

test("product creation prepares listing, canonical identity and initial stock IDs before any identity write", () => {
  const productId = products.indexOf("let id:string;");
  const generatedProductId = products.indexOf("id=uuid();", productId);
  const identityId = products.indexOf("canonicalIdentityCandidateId=data.brand && data.model ? uuid() : null;", generatedProductId);
  const stockEventId = products.indexOf("initialRestockEventId=data.stock>0 ? uuid() : null;", identityId);
  const identityWrite = products.indexOf("INSERT INTO canonical_product_identities", stockEventId);
  const productBatch = products.indexOf("const statements = [", identityWrite);
  expect(productId).toBeGreaterThanOrEqual(0);
  expect(generatedProductId).toBeGreaterThan(productId);
  expect(identityId).toBeGreaterThan(generatedProductId);
  expect(stockEventId).toBeGreaterThan(identityId);
  expect(identityWrite).toBeGreaterThan(stockEventId);
  expect(productBatch).toBeGreaterThan(identityWrite);
  expect(products.slice(productId, identityWrite)).toContain("return {ok:false as const,message:\"تعذر إنشاء معرفات آمنة للمنتج أو المخزون الأولي؛ لم يتم إنشاء الإعلان.\"};");
  expect(products).toContain(".bind(canonicalIdentityCandidateId!,data.brand,data.model,data.variant");
  expect(products).toContain(".bind(initialRestockEventId!,user.id,id,canonicalProductId,user.id,data.stock");
  const creationStatements = products.slice(productBatch, products.indexOf("await db.batch(statements)", productBatch));
  expect(creationStatements).not.toContain("uuid()");
  expect(creationStatements).not.toContain("crypto.randomUUID()");
});

test("canonical identity review prepares both audit IDs before its atomic update batch", () => {
  const eventId = products.indexOf("let reviewEventId:string,reviewGuardEventId:string;");
  const guardId = products.indexOf("reviewGuardEventId=uuid();", eventId);
  const batch = products.indexOf("results = await db.batch([", guardId);
  expect(eventId).toBeGreaterThanOrEqual(0);
  expect(guardId).toBeGreaterThan(eventId);
  expect(batch).toBeGreaterThan(guardId);
  expect(products.slice(eventId, batch)).toContain("catch {");
  expect(products).toContain(".bind(reviewGuardEventId,data.identityId,actor.id,identity.verification_status,data.status,reviewEventId");
  expect(products.slice(batch)).not.toContain(".bind(uuid(),data.identityId");
});

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const api = readFileSync(join(import.meta.dir, "../src/lib/api/product.functions.ts"), "utf8");
const ownerPage = readFileSync(join(import.meta.dir, "../src/routes/developer.tsx"), "utf8");
const slash = String.fromCharCode(92);

test("bulk ISO import is owner-authenticated and pinned to the SIX List One source", () => {
  expect(api).toContain("export const importAndApproveAllIso4217Currencies");
  expect(api).toContain("SWENETR_OWNER_USER_ID");
  expect(api).toContain("https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
  expect(api).toContain("SIX_ISO_4217_MAINTENANCE_AGENCY");
  expect(api).toContain("INSERT OR IGNORE INTO currency_definition_versions");
  expect(api).toContain("approval_status='approved'");
  expect(api).toContain("UPDATE products");
  expect(api).toContain('id: "iso4217-" + definition.code + "-" + definition.numeric + "-minor" + definition.precision + "-" + sourceHash.slice(0,24)');
  expect(api).toContain("currency_code IN (SELECT value FROM json_each(?))");
  expect(api).toContain("currency_definition_registry_current");
  expect(api).toContain("currency_definition_registry_events");
  expect(api.indexOf("INSERT OR IGNORE INTO currency_definition_registry_events")).toBeLessThan(api.indexOf("INSERT INTO currency_definition_registry_current"));
  expect(api).toContain("sourceHash.slice(0,24)");
  expect(api).toContain("withdrawnCurrencies: withdrawnRows?.count ?? 0");
  expect(api).toContain("sourceCurrencyCount: definitions.size");
  expect(api).toContain("totalActiveCurrencies: finalRows?.count ?? 0");
  expect(api).toContain("saved.id !== expected.id");
  expect(api).toContain("approvedCurrencies: approved.results ?? []");
  expect(api).not.toContain("export const approveCurrencyDefinition");
  expect(api).toContain("/<ISO_4217" + slash + "s+Pblshd=");
  expect(api).toContain("/<CcyNtry>([" + slash + "s" + slash + "S]*?)<" + slash + "/CcyNtry>/g");
  const expectedParser = 'new RegExp("<" + tag + "(?:' + slash + slash + 's+[^>]*)?>([^<]*)</" + tag + ">")';
  expect(api).toContain(expectedParser);
});

test("owner center requires explicit blanket currency approval confirmation", () => {
  expect(ownerPage).toContain("اعتماد جميع عملات ISO 4217");
  expect(ownerPage).toContain("importAndApproveAllIso4217Currencies");
  expect(ownerPage).toContain("استيراد واعتماد العملات الرسمية كلها");
  expect(ownerPage).toContain("العملات المعتمدة:");
  expect(ownerPage).toContain("منتجات تحتاج مراجعة العملة:");
  expect(ownerPage).not.toContain("تعريف EGP الحالي:");
});

test("bulk ISO approval requires complete current-registry reads before calculating changes", () => {
  expect(api).toContain("currentRows.success !== true || !Array.isArray(currentRows.results)");
  expect(api).toContain("const currentByCode = new Map(currentRows.results.map");
});

test("bulk ISO approval verifies the complete active-definition readback and exact event IDs", () => {
  expect(api).toContain("persisted.success !== true || !Array.isArray(persisted.results)");
  expect(api).toContain("const expectedEventIds = [...eventRows.map((row) => row.id), ...withdrawalRows.map((row) => row.id)]");
  expect(api).toContain("currency_definition_registry_events WHERE id IN (SELECT value FROM json_each(?))");
  expect(api).toContain("eventEvidence.count !== expectedEventIds.length");
});

test("bulk ISO approval does not report success with incomplete final summary reads", () => {
  expect(api).toContain("if (!verified || !finalRows || !withdrawnRows || verified.count < expectedEventIds.length)");
});

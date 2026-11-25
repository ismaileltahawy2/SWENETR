import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const api = readFileSync(join(import.meta.dir, "../src/lib/api/product.functions.ts"), "utf8");
const ownerPage = readFileSync(join(import.meta.dir, "../src/routes/developer.tsx"), "utf8");

test("bulk ISO import is owner-authenticated and pinned to the SIX List One source", () => {
  expect(api).toContain("export const importAndApproveAllIso4217Currencies");
  expect(api).toContain("SWENETR_OWNER_USER_ID");
  expect(api).toContain("https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml");
  expect(api).toContain("crypto.subtle.digest(\"SHA-256\"");
  expect(api).toContain("SIX_ISO_4217_MAINTENANCE_AGENCY");
  expect(api).toContain("INSERT OR IGNORE INTO currency_definition_versions");
  expect(api).toContain("approval_status='approved'");
  expect(api).toContain("UPDATE products");
  expect(api).toContain(String.raw`/<ISO_4217\s+Pblshd="(\d{4}-\d{2}-\d{2})"[^>]*>/`);
  expect(api).toContain(String.raw`/<CcyNtry>([\s\S]*?)<\/CcyNtry>/g`);
  expect(api).toContain(String.raw`new RegExp("<" + tag + "(?:\\s+[^>]*)?>([^<]*)</" + tag + ">")`);
});

test("owner center requires explicit blanket currency approval confirmation", () => {
  expect(ownerPage).toContain("اعتماد جميع عملات ISO 4217");
  expect(ownerPage).toContain("importAndApproveAllIso4217Currencies");
  expect(ownerPage).toContain("استيراد واعتماد العملات الرسمية كلها");
});

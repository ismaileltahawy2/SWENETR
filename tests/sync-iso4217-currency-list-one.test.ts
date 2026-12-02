import { expect, test } from "bun:test";
import { normalizeSixListOne } from "../scripts/sync-iso4217-currency-list-one.mjs";

function codeFrom(index: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let value = index;
  let code = "";
  for (let i = 0; i < 3; i += 1) {
    code = alphabet[value % 26] + code;
    value = Math.floor(value / 26);
  }
  return code;
}

function xmlWithRows(rows: string[]): string {
  return `<?xml version="1.0"?><ISO_4217 Pblshd="2026-11-25"><CcyTbl>${rows.join("")}</CcyTbl></ISO_4217>`;
}

function row(code: string, numeric: string, minor: string, name = "Test Currency", attrs = ""): string {
  return `<CcyNtry><CtryNm>TEST LAND</CtryNm><CcyNm${attrs}>${name}</CcyNm><Ccy>${code}</Ccy><CcyNbr>${numeric}</CcyNbr><CcyMnrUnts>${minor}</CcyMnrUnts></CcyNtry>`;
}

test("normalizes complete SIX List One data and preserves source precision and numeric leading zeros", () => {
  const rows = Array.from({ length: 101 }, (_, index) =>
    row(codeFrom(index), String(index).padStart(3, "0"), index % 2 === 0 ? "2" : "3", `Currency ${index}`),
  );
  const normalized = normalizeSixListOne(xmlWithRows(rows));
  expect(normalized.publicationDate).toBe("2026-11-25");
  expect(normalized.currencies).toHaveLength(101);
  expect(normalized.currencies[0]?.numeric).toBe("000");
  expect(normalized.currencies.find((item) => item.code === codeFrom(1))?.minorUnitPrecision).toBe(3);
  expect(normalized.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
});

test("excludes funds, precious metals, bond units, test codes and no-currency codes", () => {
  const rows = Array.from({ length: 101 }, (_, index) =>
    row(codeFrom(index), String(index).padStart(3, "0"), "2", `Currency ${index}`),
  );
  rows.push(
    row("XAU", "959", "N.A.", "Gold"),
    row("XTS", "963", "0", "Testing Code"),
    row("XXX", "999", "N.A.", "No Currency"),
    row("XBA", "955", "N.A.", "Bond Market Unit"),
    row("XAD", "396", "2", "Arab Accounting Dinar", ' IsFund="true"'),
    row(codeFrom(102), "102", "N.A.", "Non-decimal currency unit"),
  );
  const normalized = normalizeSixListOne(xmlWithRows(rows));
  expect(normalized.currencies.some((item) => ["XAU", "XTS", "XXX", "XBA", "XAD"].includes(item.code))).toBe(false);
  expect(normalized.excluded.fund).toBe(1);
  expect(normalized.excluded.nonTransactionCode).toBe(4);
  expect(normalized.excluded.noMinorUnit).toBe(1);
});

test("rejects partial, malformed and conflicting official-source data", () => {
  expect(() => normalizeSixListOne("<not-iso/>")).toThrow(/SIX ISO 4217/);
  expect(() => normalizeSixListOne(xmlWithRows([row("AAA", "001", "2")]))).toThrow(/unexpectedly incomplete/);
  const duplicateConflict = Array.from({ length: 100 }, (_, index) =>
    row(codeFrom(index), String(index).padStart(3, "0"), "2", `Currency ${index}`),
  );
  duplicateConflict.push(row(codeFrom(0), "001", "3", "Different Currency"));
  expect(() => normalizeSixListOne(xmlWithRows(duplicateConflict))).toThrow(/Conflicting SIX metadata/);
});

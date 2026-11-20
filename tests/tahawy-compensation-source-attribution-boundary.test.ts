import { expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../src/lib/api/tahawy.functions.ts", import.meta.url),
).text();

function compensationSourceLoader() {
  const start = source.indexOf("async function loadTahawyV3CompensationSource");
  const end = source.indexOf("export const requestMyTahawyAggregationCompensation", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

test("both cash-backed and cashless compensation snapshots bind the original V3 settlement preparer", () => {
  const loader = compensationSourceLoader();
  expect((loader.match(/s\.prepared_by_user_id AS settlement_prepared_by_user_id/g) ?? []).length).toBe(2);
  expect((loader.match(/settlement_prepared_by_user_id:string\|null/g) ?? []).length).toBe(2);
  expect((loader.match(/preparedByUserId:row\.settlement_prepared_by_user_id/g) ?? []).length).toBe(2);
});

test("historical settlements with unrecoverable preparer identity remain auditable without invented attribution", () => {
  const loader = compensationSourceLoader();
  expect(loader).toContain("settlement_prepared_by_user_id:string|null");
  expect(loader).not.toContain("settlement_prepared_by_user_id !==");
  expect(loader).not.toContain("!row.settlement_prepared_by_user_id");
});


test("cashless compensation evidence keeps settlement, hold, and hold-line as distinct snapshot facts", () => {
  const loader = compensationSourceLoader();
  expect(loader).toContain("preparedByUserId:row.settlement_prepared_by_user_id,\n    },\n    hold:{");
  expect(loader).toContain("holdLine:{");
});

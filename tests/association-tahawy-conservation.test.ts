import { describe, expect, test } from "bun:test";
import { isWithinAssociationTahawyPool } from "../src/lib/commerce/association-tahawy-conservation";

describe("Association TAHAWY readback conservation", () => {
  test("accepts an exact projection of the component pool", () => {
    expect(isWithinAssociationTahawyPool("1000", '["333","333","333","1"]')).toBe(true);
  });

  test("accepts a smaller projection because the unallocated remainder stays held in the component accrual", () => {
    expect(isWithinAssociationTahawyPool("1000", '["300","300"]')).toBe(true);
    expect(isWithinAssociationTahawyPool("1000", "[]")).toBe(true);
  });

  test("rejects a projection that exceeds the immutable component pool", () => {
    expect(isWithinAssociationTahawyPool("1000", '["999","2"]')).toBe(false);
  });

  test("uses arbitrary precision beyond the signed 64-bit range", () => {
    expect(isWithinAssociationTahawyPool(
      "100000000000000000000",
      '["99999999999999999999","1"]',
    )).toBe(true);
  });

  test("fails closed for malformed, negative, zero-padded, or non-string amounts", () => {
    expect(isWithinAssociationTahawyPool("1000", "not-json")).toBe(false);
    expect(isWithinAssociationTahawyPool("1000", '["-1"]')).toBe(false);
    expect(isWithinAssociationTahawyPool("1000", '["01"]')).toBe(false);
    expect(isWithinAssociationTahawyPool("1000", "[1]")).toBe(false);
    expect(isWithinAssociationTahawyPool("01", '["1"]')).toBe(false);
  });
});

import { readFileSync } from "node:fs";

const commerceSource = readFileSync(
  new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
  "utf8",
);

test("fulfillment primary readback reconciles Association rewards and TAHAWY surplus against the component accrual", () => {
  const start = commerceSource.indexOf("executeFulfillmentBatchWithRecovery(");
  const end = commerceSource.indexOf("if (batchOutcome.kind === \"unavailable\")", start);
  const readback = commerceSource.slice(start, end);

  expect(readback).toContain("json_group_array(amount_tahawy)");
  expect(readback).toContain("FROM association_reward_tahawy WHERE allocation_id=a.id");
  expect(readback).toContain("FROM budget_surplus_tahawy_entries");
  expect(readback).toContain("isWithinAssociationTahawyPool(committed.association_share_tahawy, committed.association_tahawy_amounts)");
});

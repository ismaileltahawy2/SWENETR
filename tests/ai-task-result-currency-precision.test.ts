import { describe, expect, test } from "bun:test";
import { formatAiTaskMinorCurrency } from "../src/lib/ai/format-task-minor-currency";

describe("AI task monetary formatting", () => {
  test("uses the exact currency precision snapshot", () => {
    expect(formatAiTaskMinorCurrency(12345, "EGP", 2)).toContain("123.45");
    expect(formatAiTaskMinorCurrency(12345, "KWD", 3)).toContain("12.345");
    expect(formatAiTaskMinorCurrency(12345, "JPY", 0)).toContain("12,345");
  });

  test("does not guess two decimal places when precision is unknown", () => {
    expect(formatAiTaskMinorCurrency(12345, "EGP", null)).toBe(
      "القيمة غير متاحة — دقة العملة غير محددة",
    );
    expect(formatAiTaskMinorCurrency(12345, "EGP", 7)).toBe(
      "القيمة غير متاحة — دقة العملة غير محددة",
    );
  });

  test("rejects unsafe minor-unit values rather than displaying a rounded amount", () => {
    expect(formatAiTaskMinorCurrency(Number.MAX_SAFE_INTEGER + 1, "EGP", 2)).toBe(
      "القيمة غير متاحة — دقة العملة غير محددة",
    );
  });
});

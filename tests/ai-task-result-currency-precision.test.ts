import { describe, expect, test } from "bun:test";
import { formatAiTaskMinorCurrency } from "../src/lib/ai/format-task-minor-currency";
import { formatMinorCurrency } from "../src/lib/commerce/format-minor-currency";

describe("AI task monetary formatting", () => {
  test("uses the exact currency precision snapshot", () => {
    expect(formatAiTaskMinorCurrency(12345, "EGP", 2)).toBe(new Intl.NumberFormat("ar-EG", { style: "currency", currency: "EGP", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(123.45));
    expect(formatAiTaskMinorCurrency(12345, "KWD", 3)).toBe(new Intl.NumberFormat("ar-EG", { style: "currency", currency: "KWD", minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(12.345));
    expect(formatAiTaskMinorCurrency(12345, "JPY", 0)).toBe(new Intl.NumberFormat("ar-EG", { style: "currency", currency: "JPY", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(12345));
    expect(formatAiTaskMinorCurrency(12345, "BHD", 4)).toBe(new Intl.NumberFormat("ar-EG", { style: "currency", currency: "BHD", minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(1.2345));
  });

  test("does not guess two decimal places when precision is unknown", () => {
    expect(formatAiTaskMinorCurrency(12345, "EGP", null)).toBe(
      "القيمة غير متاحة — دقة العملة غير محددة",
    );
    expect(formatAiTaskMinorCurrency(12345, "EGP", 5)).toBe(
      "القيمة غير متاحة — دقة العملة غير محددة",
    );
    expect(formatAiTaskMinorCurrency(12345, "EGP", 7)).toBe(
      "القيمة غير متاحة — دقة العملة غير محددة",
    );
  });

  test("uses exact integer minor-unit formatting for large safe values", () => {
    const amount = Number.MAX_SAFE_INTEGER;
    expect(formatAiTaskMinorCurrency(amount, "EGP", 2)).toBe(
      formatMinorCurrency(amount, "EGP", 2, "ar-EG"),
    );
  });

  test("rejects unsafe minor-unit values rather than displaying a rounded amount", () => {
    expect(formatAiTaskMinorCurrency(Number.MAX_SAFE_INTEGER + 1, "EGP", 2)).toBe(
      "القيمة غير متاحة — دقة العملة غير محددة",
    );
  });
});

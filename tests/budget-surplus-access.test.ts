import { describe, expect, test } from "bun:test";
import { canReadBudgetSurplus } from "../src/lib/commerce/budget-surplus-access";

describe("Budget Surplus owner-only access policy", () => {
  test("permits only the exact configured owner identity", () => {
    expect(canReadBudgetSurplus("owner-123", "owner-123")).toBe(true);
    expect(canReadBudgetSurplus("merchant-123", "owner-123")).toBe(false);
    expect(canReadBudgetSurplus("admin-123", "owner-123")).toBe(false);
  });

  test("fails closed when actor or owner configuration is missing", () => {
    expect(canReadBudgetSurplus(null, "owner-123")).toBe(false);
    expect(canReadBudgetSurplus("owner-123", null)).toBe(false);
    expect(canReadBudgetSurplus("owner-123", "")).toBe(false);
    expect(canReadBudgetSurplus(" ", "owner-123")).toBe(false);
  });

  test("trims configuration whitespace but never accepts an empty identity", () => {
    expect(canReadBudgetSurplus(" owner-123 ", " owner-123 ")).toBe(true);
    expect(canReadBudgetSurplus("owner-123", "owner-124")).toBe(false);
  });
});

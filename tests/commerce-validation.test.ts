import { expect, test } from "bun:test";
import { validateOrderQuantity } from "../src/lib/commerce-validation";

test("accepts a valid quantity within stock and the per-order cap", () => {
  expect(validateOrderQuantity(1, 1)).toBeNull();
  expect(validateOrderQuantity(100, 100)).toBeNull();
  expect(validateOrderQuantity(4, 20)).toBeNull();
});

test("rejects zero, negative, fractional, unsafe, and non-finite quantities", () => {
  for (const quantity of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Infinity]) {
    expect(validateOrderQuantity(quantity, 100)).toBe("invalid");
  }
});

test("rejects quantities above the per-order cap before checking stock", () => {
  expect(validateOrderQuantity(101, 1000)).toBe("per_order_limit");
  expect(validateOrderQuantity(100, 99, 50)).toBe("per_order_limit");
});

test("rejects quantities that exceed or cannot be reconciled with available stock", () => {
  expect(validateOrderQuantity(2, 1)).toBe("stock_limit");
  expect(validateOrderQuantity(1, 0)).toBe("stock_limit");
  expect(validateOrderQuantity(1, -1)).toBe("stock_limit");
  expect(validateOrderQuantity(1, Number.NaN)).toBe("stock_limit");
});

test("rejects invalid configured per-order caps", () => {
  expect(validateOrderQuantity(1, 10, 0)).toBe("per_order_limit");
  expect(validateOrderQuantity(1, 10, 1.5)).toBe("per_order_limit");
});

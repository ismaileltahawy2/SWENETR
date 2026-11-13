import { expect, test } from "bun:test";
import { listCustomerOrders, type CustomerOrderSummary } from "../src/lib/commerce/customer-order-queries";

test("customer order history is scoped by customer user ID and returns newest-first projection", async () => {
  const rows: CustomerOrderSummary[] = [{
    id: "order-1",
    product_id: "product-1",
    product_title: "Sample product",
    merchant_name: "Merchant",
    quantity: 2,
    unit_price_minor: 15000,
    total_minor: 30000,
    currency: "EGP",
    currency_minor_digits: 2,
    status: "pending",
    created_at: "2026-11-13 08:00:00",
  }];
  let statement = "";
  let bound: unknown[] = [];
  const db = {
    prepare(sql: string) {
      statement = sql;
      return {
        bind(...values: unknown[]) {
          bound = values;
          return this;
        },
        async all<T>() {
          return { results: rows as T[] };
        },
      };
    },
  } as never;

  await expect(listCustomerOrders(db, "customer-17")).resolves.toEqual({ orders: rows });
  expect(bound).toEqual(["customer-17"]);
  expect(statement).toContain("WHERE o.customer_user_id = ?");
  expect(statement).toContain("ORDER BY o.created_at DESC, o.id DESC");
  expect(statement).toContain("LIMIT 100");
  expect(statement).not.toContain("customer_phone");
  expect(statement).not.toContain("delivery_address");
});

test("customer order history rejects an empty identity before querying", async () => {
  let queried = false;
  const db = { prepare() { queried = true; throw new Error("must not query"); } } as never;
  await expect(listCustomerOrders(db, " ")).rejects.toThrow("customerUserId is required");
  expect(queried).toBe(false);
});

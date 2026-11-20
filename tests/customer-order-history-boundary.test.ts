import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const api = readFileSync(new URL("../src/lib/api/customer-orders.functions.ts", import.meta.url), "utf8");
const exports = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const account = readFileSync(new URL("../src/routes/account.tsx", import.meta.url), "utf8");
const login = readFileSync(new URL("../src/routes/login.tsx", import.meta.url), "utf8");
const commerceApi = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");

describe("customer-owned order history boundary", () => {
  test("derives the customer from the authenticated session and rejects other roles", () => {
    expect(api).toContain("const actor = await currentUser()");
    expect(api).toContain('actor.role !== "customer"');
    expect(api).toContain("WHERE o.customer_user_id = ?");
    expect(api).toContain(".bind(actor.id)");
    expect(api).not.toContain("data.customerUserId");
    expect(api).not.toContain("data.orderId");
  });

  test("returns a bounded read-only projection without customer contact or delivery data", () => {
    expect(api).toContain("LIMIT 50");
    expect(api).toContain("ORDER BY o.created_at DESC, o.id DESC");
    expect(api).toContain("CAST(o.total_minor AS TEXT)");
    expect(api).toContain("o.buyer_commission_minor");
    expect(api).not.toContain("customer_phone");
    expect(api).not.toContain("delivery_address");
    expect(api).not.toMatch(/INSERT INTO orders|UPDATE orders|DELETE FROM orders/i);
  });

  test("exports the query and renders history only in the customer account journey", () => {
    expect(exports).toContain('export { getMyOrders } from "./customer-orders.functions"');
    expect(account).toContain("getMyOrders()");
    expect(account).toContain("setOrders(history.orders)");
    expect(account).toContain("customer-order-history-title");
    expect(account).toContain("الطلبات السابقة كضيف لا تُنسب تلقائيًا");
    expect(account).not.toContain('href="/agent-approvals"');
  });
  test("keeps supplier role non-operational until onboarding is implemented", () => {
    expect(login).not.toContain('search.role === "supplier"');
    expect(login).not.toContain('role === "supplier"');
    expect(login).toContain('name="role" disabled');
    expect(login).toContain("قريبًا بعد استكمال التوثيق");
    expect(commerceApi).toContain('role: z.enum(["customer", "merchant"])');
    expect(commerceApi).not.toContain('role: z.enum(["customer", "merchant", "supplier"])');
  });

});

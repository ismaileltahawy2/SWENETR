import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("public merchant directory is connected through the registered read-only AI path", () => {
  const registry = read("src/lib/ai/capability-registry.ts");
  const factory = read("src/lib/ai/server-task-factory.ts");
  const authorization = read("src/lib/ai/task-authorization.ts");
  const api = read("src/lib/api/commerce.functions.ts");
  const query = read("src/lib/commerce/public-merchant-queries.ts");
  const projection = read("src/lib/ai/commerce-read-projections.ts");
  const workspace = read("src/routes/ai.tsx");

  expect(registry).toContain('id: "merchants.public.directory.read"');
  expect(factory).toContain('input.capabilityId === "merchants.public.directory.read" ? "merchants"');
  expect(authorization).toContain('resource.type !== "public_merchant_summary"');
  expect(api).toContain('"merchants.public.directory.read"');
  expect(api).toContain("listPublicMerchantSummaries(db)");
  expect(api).toContain(".map(projectAiPublicMerchantSummary)");
  expect(query).toContain("users.role='merchant'");
  expect(query).toContain("users.full_name");
  expect(query).toContain("COUNT(products.id) AS product_count");
  expect(projection).toContain("displayName: merchant.full_name");
  expect(projection).toContain("activeProductCount: merchant.product_count");
  expect(workspace).toContain('id: "merchants.public.directory.read"');
  expect(workspace).toContain("Array.isArray(value.merchants)");
});

test("AI merchant inventory uses a minimal owner-scoped query instead of the full dashboard model", () => {
  const api = read("src/lib/api/commerce.functions.ts");
  const query = read("src/lib/commerce/merchant-inventory-queries.ts");
  const projection = read("src/lib/ai/commerce-read-projections.ts");

  expect(api).toContain("listMerchantInventory(db, actor.id)");
  expect(api).not.toContain("(await getMerchantDashboardReadModel(db, actor.id)).products.map(projectAiMerchantInventory)");
  expect(query).toContain("WHERE owner_id=? AND deleted_at IS NULL");
  expect(query).toContain("LIMIT 50");
  expect(query).not.toContain("customer_phone");
  expect(query).not.toContain("delivery_address");
  expect(projection).toContain("MerchantInventoryItem");
});

test("AI merchant order reads use the minimal owner-scoped query", () => {
  const api = read("src/lib/api/commerce.functions.ts");
  const query = read("src/lib/commerce/merchant-order-queries.ts");
  const projection = read("src/lib/ai/commerce-read-projections.ts");

  expect(api).toContain("listMerchantOrders(db, actor.id)");
  expect(api).not.toContain("(await getMerchantDashboardReadModel(db, actor.id)).orders.map(projectAiMerchantOrder)");
  expect(query).toContain("WHERE o.merchant_id=?");
  expect(query).toContain("p.owner_id=o.merchant_id");
  expect(query).toContain("LIMIT 100");
  expect(query).not.toContain("customer_phone");
  expect(query).not.toContain("delivery_address");
  expect(projection).toContain("MerchantOrderSummary");
});


test("AI customer order reads reuse the dedicated customer-owned query and projection", () => {
  const api = read("src/lib/api/commerce.functions.ts");
  const query = read("src/lib/commerce/customer-order-queries.ts");
  const projection = read("src/lib/ai/commerce-read-projections.ts");

  expect(api).toContain("listCustomerOrders(db, actor.id)");
  expect(api).toContain(".map(projectAiCustomerOrder)");
  expect(query).toContain("WHERE o.customer_user_id = ?");
  expect(query).toContain("ORDER BY o.created_at DESC, o.id DESC");
  expect(query).toContain("LIMIT 100");
  expect(query).not.toContain("customer_phone");
  expect(query).not.toContain("delivery_address");
  expect(projection).toContain("CustomerOrderSummary");
  expect(projection).toContain("merchantName: order.merchant_name");
test("public platform statistics are connected through a strict aggregate-only AI read capability", () => {
  const registry = read("src/lib/ai/capability-registry.ts");
  const factory = read("src/lib/ai/server-task-factory.ts");
  const authorization = read("src/lib/ai/task-authorization.ts");
  const contract = read("src/lib/ai/task-result-contract.ts");
  const api = read("src/lib/api/commerce.functions.ts");
  const query = read("src/lib/commerce/public-stats-queries.ts");
  const workspace = read("src/routes/ai.tsx");

  expect(registry).toContain('id: "platform.public.stats.read"');
  expect(factory).toContain('input.capabilityId === "platform.public.stats.read" ? "platform"');
  expect(authorization).toContain('resource.type !== "public_platform_stats"');
  expect(contract).toContain('"platform.public.stats.read": z.object({');
  expect(api).toContain("getPublicPlatformStats(db)");
  expect(api).toContain('summary: "اكتملت القراءة من خلال جلسة الحساب الموثّقة."');
  expect(api).toContain("projectAiPublicPlatformStats(await getPublicPlatformStats(db))");
  expect(read("src/lib/ai/commerce-read-projections.ts")).toContain("projectAiPublicPlatformStats");
  expect(api).toContain('resource.type !== "public_platform_stats"');
  expect(query).toContain("COUNT(*) FROM users");
  expect(query).toContain("COUNT(*) FROM products");
  expect(query).toContain("COUNT(*) FROM orders");
  expect(workspace).toContain('id: "platform.public.stats.read"');
  expect(workspace).toContain('value.stats && typeof value.stats === "object"');
});


});

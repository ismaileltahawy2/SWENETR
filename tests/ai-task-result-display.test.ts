import { expect, test } from "bun:test";
import { selectAiTaskResultFields } from "../src/lib/ai/task-result-display";

test("AI task result display preserves supported commerce fields and drops unrecognized internals", () => {
  const selected = selectAiTaskResultFields({
    id: "order-1",
    productTitle: "Product",
    totalMinor: 12500,
    currency: "EGP",
    currencyMinorDigits: 2,
    status: "pending",
    createdAt: "2026-11-13T10:00:00.000Z",
    customerPhone: "+201000000000",
    deliveryAddress: "Private address",
    merchantId: "private-merchant-id",
    commissionLedgerId: "private-ledger-id",
    unexpectedInternalNote: "must never render",
  });

  expect(selected).toEqual({
    id: "order-1",
    productTitle: "Product",
    totalMinor: 12500,
    currency: "EGP",
    currencyMinorDigits: 2,
    status: "pending",
    createdAt: "2026-11-13T10:00:00.000Z",
  });
  expect(JSON.stringify(selected)).not.toContain("+201000000000");
  expect(JSON.stringify(selected)).not.toContain("Private address");
  expect(JSON.stringify(selected)).not.toContain("private-ledger-id");
});

test("AI task result display supports customer, merchant, inventory and timeline projections", () => {
  expect(selectAiTaskResultFields({
    productId: "product-1",
    merchantName: "Merchant",
    quantity: 1,
    unitPriceMinor: 500,
    activeProductCount: 3,
    availableStock: 7,
    stock: 7,
    eventType: "accepted",
    ignored: "private",
  })).toEqual({
    productId: "product-1",
    merchantName: "Merchant",
    quantity: 1,
    unitPriceMinor: 500,
    activeProductCount: 3,
    availableStock: 7,
    stock: 7,
    eventType: "accepted",
  });
});


test("AI workspace renders only the selected result fields", async () => {
  const { readFileSync } = await import("node:fs");
  const route = readFileSync(new URL("../src/routes/ai.tsx", import.meta.url), "utf8");
  expect(route).toContain("Object.entries(selectAiTaskResultFields(record))");
  expect(route).toContain('record.registrations !== undefined ? "مؤشرات المنصة العامة"');
  expect(route).not.toContain("Object.entries(record).filter");
  expect(route).toContain("TASK_RESULT_STATUS_LABELS[selectedTaskResult.status]");
  expect(route).toContain('read_result_persisted: "حفظ نتيجة القراءة"');
  expect(route).toContain("جارٍ معالجة المهمة…");
test("AI task result display supports aggregate public platform statistics", () => {
  expect(selectAiTaskResultFields({
    registrations: 120, products: 80, orders: 50, completed: 37,
    privateUserIds: ["u1"],
  })).toEqual({ registrations: 120, products: 80, orders: 50, completed: 37 });
});


});

test("AI workspace action cards derive permissions and mode from the canonical capability registry", async () => {
  const { readFileSync } = await import("node:fs");
  const route = readFileSync(new URL("../src/routes/ai.tsx", import.meta.url), "utf8");
  const registry = readFileSync(new URL("../src/lib/ai/capability-registry.ts", import.meta.url), "utf8");
  expect(route).toContain('import { listAgentCapabilities, type CapabilityId } from "@/lib/ai/capability-registry"');
  expect(route).toContain("const actions = listAgentCapabilities().map((capability) => ({");
  expect(route).toContain("roles: capability.allowedRoles");
  expect(route).toContain("mode: capability.mode");
  expect(route).toContain("scope: capability.scope");
  expect(route).not.toContain('roles: ["customer", "merchant", "supplier"]');
  expect(registry).toContain("export function listAgentCapabilities()");
});


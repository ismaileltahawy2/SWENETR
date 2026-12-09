import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isCommissionLaunchEnabled } from "../src/lib/commerce/commission-launch-gate";

const orderApi = readFileSync(
  new URL("../src/lib/api/order.functions.ts", import.meta.url),
  "utf8",
);
const productApi = readFileSync(
  new URL("../src/lib/api/product.functions.ts", import.meta.url),
  "utf8",
);
const storefront = readFileSync(
  new URL("../src/routes/index.tsx", import.meta.url),
  "utf8",
);

test("commission launch gate is closed unless the protected setting is exactly true", () => {
  for (const value of [undefined, null, "", "false", "TRUE", "True", "1", " true "]) {
    expect(isCommissionLaunchEnabled(value)).toBe(false);
  }
  expect(isCommissionLaunchEnabled("true")).toBe(true);
});

test("order placement derives commission activation from the protected Worker binding, never the client flag", () => {
  expect(orderApi).toContain('import { bindings } from "../bindings.server"');
  expect(orderApi).toContain('import { isCommissionLaunchEnabled } from "../commerce/commission-launch-gate"');
  expect(orderApi).toContain('isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)');
  expect(orderApi).toContain("if (data.commissionLaunchEnabled !== commissionLaunchEnabled)");
  expect(orderApi).toContain("const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0");
  expect(orderApi).not.toContain("const commissionLaunchEnabled = data.commissionLaunchEnabled");
});

test("storefront commission preview uses the protected uncached server status", () => {
  expect(productApi).toContain('export const getCommissionLaunchStatus = createServerFn({ method: "GET" })');
  expect(productApi).toContain('setResponseHeader("Cache-Control", "private, no-store")');
  expect(productApi).toContain('isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)');
  expect(storefront).toContain('commissionStatusResult.status === "fulfilled" && commissionStatusResult.value.enabled === true');
  expect(storefront).toContain("if (!commissionPreviewEnabled || !selectedProduct");
  expect(storefront).toContain("commissionPreviewEnabled && buyerFeePreview");
  expect(storefront).toContain("commissionLaunchEnabled: commissionPreviewEnabled");
});

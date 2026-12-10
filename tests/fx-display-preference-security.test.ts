import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

describe("customer display currency preference abuse boundary", () => {
  test("requires same-origin customer authorization and verified-IP throttling before the preference write", () => {
    const api = readFileSync(new URL("../src/lib/api/fx-display.functions.ts", import.meta.url), "utf8");
    const start = api.indexOf("export const setMyDisplayCurrencyPreference");
    const end = api.indexOf("export const createOrderReportingConversion", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const block = api.slice(start, end);
    expect(block.indexOf("requireSameOriginRequest()")).toBeGreaterThanOrEqual(0);
    expect(block.indexOf("actor.role !== \"customer\"")).toBeGreaterThan(block.indexOf("currentUser()"));
    expect(block.indexOf("isCustomerDisplayCurrency(data.displayCurrency)")).toBeGreaterThan(block.indexOf("currentUser()"));
    expect(block.includes("const ip = requestIp()")).toBe(true);
    expect(block.includes("if (!ip)")).toBe(true);
    expect(block.includes('digestKey("customer-display-currency-preference:" + actor.id + ":" + ip)')).toBe(true);
    expect(block.includes("incrementRateLimit(db, rateKey)) > 60")).toBe(true);
    expect(block.indexOf("incrementRateLimit(db, rateKey)")).toBeLessThan(block.indexOf("UPDATE users SET customer_display_currency"));
    expect(block.includes("displayCurrency: data.displayCurrency")).toBe(true);
  });
});

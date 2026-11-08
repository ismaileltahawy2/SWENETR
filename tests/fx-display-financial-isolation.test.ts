import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const isolatedFinancialModules = [
  "../src/lib/api/commerce.functions.ts",
  "../src/lib/commerce/currency-conversion-writer.ts",
  "../src/lib/commerce/currency-conversion.ts",
  "../src/lib/commerce/commission-restatement-preview.ts",
  "../src/lib/commerce/commission-restatement-batch-summary.ts",
  "../src/lib/commerce/budget-surplus-access.ts",
  "../src/lib/commerce/referral-distribution.ts",
  "../src/lib/commerce/referral-settlement-plan.ts",
  "../src/lib/commerce/referral-settlement-destinations.ts",
  "../src/lib/commerce/referral-settlement-evidence.ts",
  "../src/lib/commerce/tahawy-aggregation.ts",
  "../src/lib/commerce/fx-conversion-evidence.ts",
  "../src/lib/commerce/fx-trusted-conversion-evidence.ts",
  "../src/lib/commerce/gold-reference-conversion.ts",
  "../src/lib/commerce/fulfilled-order-reporting-conversion.ts",
  "../src/lib/commerce/commission-allocation.ts",
  "../src/lib/commerce/commission-tahawy.ts",
  "../src/lib/commerce/tahawy-fx-conversion.ts",
  "../src/lib/commerce/referral-v3-atomic-fulfillment-batch.ts",
  "../src/lib/commerce/referral-v3-enrollment-writer.ts",
  "../src/lib/commerce/referral-v3-evidence-snapshot-writer.ts",
  "../src/lib/commerce/referral-v3-tahawy-hold-writer.ts",
  "../src/lib/commerce/referral-v3-tahawy-only-settlement-writer.ts",
  "../src/lib/commerce/referral-v3-settlement-plan.ts",
  "../src/lib/commerce/referral-v3-settlement-persistence-payload.ts",
  "../src/lib/commerce/referral-v3-replay-allocation.ts",
  "../src/lib/commerce/referral-v3-fulfillment-batch-plan.ts",
  "../src/lib/commerce/referral-v3-fulfillment-settlement.ts",
  "../src/lib/commerce/referral-v3-settlement-writer.ts",
] as const;

describe("customer FX display / financial subsystem isolation", () => {
  test("financial handlers, writers and settlement planners do not import display-only FX modules", () => {
    const forbidden = [
      "fx-display-provider-contract",
      "fx-display-decimal-rate",
      "fx-display-minor-amount",
      "fx-display-quote-freshness",
      "fx-display-source-policy",
      "cbe-egp-display-quote",
      "cbe-egp-display-result",
      "cbe-egp-display-amount",
      "cbe-official-rates-provider",
      "cbe-official-rates-parser",
      "cbe-official-rates-freshness",
      "cbe-display-rate-selection",
    ];
    for (const relativePath of isolatedFinancialModules) {
      const source = readFileSync(new URL(relativePath, import.meta.url), "utf8");
      for (const moduleName of forbidden) {
        expect(source.includes(moduleName), relativePath + " must not import " + moduleName).toBe(false);
      }
    }
  });
});

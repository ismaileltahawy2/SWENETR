import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const facadePath = join(import.meta.dir, "../src/lib/api", ["commerce", "functions.ts"].join("."));

test("legacy commerce facade remains a valid re-export-only compatibility surface", () => {
  const source = readFileSync(facadePath, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const statements = source
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
  const exportedNames = new Set<string>();

  expect(statements.length).toBeGreaterThan(0);

  for (const statement of statements) {
    const match = statement.match(
      /^export\s*\{([\s\S]*)\}\s*from\s*["'](\.\/[a-z0-9-]+\.functions)["']$/,
    );
    expect(match, `Unexpected non-re-export statement in compatibility facade: ${statement}`).not.toBeNull();
    if (!match) continue;

    const modulePath = join(dirname(facadePath), `${match[2].slice(2)}.ts`);
    expect(existsSync(modulePath), `Compatibility target does not exist: ${modulePath}`).toBe(true);
    const moduleSource = readFileSync(modulePath, "utf8");

    for (const entry of match[1].split(",")) {
      const symbol = entry.trim();
      if (!symbol) continue;
      const symbolMatch = symbol.match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
      expect(symbolMatch, `Invalid named re-export: ${symbol}`).not.toBeNull();
      if (!symbolMatch) continue;

      const sourceName = symbolMatch[1];
      const exportedName = symbolMatch[2] ?? sourceName;
      const declarationPattern = new RegExp(
        `export\\s+(?:const|let|var|async\\s+function|function|class|type|interface)\\s+${sourceName}\\b|export\\s*\\{[^}]*\\b${sourceName}\\b[^}]*\\}`,
      );
      expect(declarationPattern.test(moduleSource), `Missing named export ${sourceName} in ${modulePath}`).toBe(true);
      expect(exportedNames.has(exportedName), `Duplicate compatibility export: ${exportedName}`).toBe(false);
      exportedNames.add(exportedName);
    }
  }

  const expectedExports = [
    "appendStockoutRouteJourneyHop",
    "approveOwnerBudgetSurplusCorrection",
    "approveOwnerTahawyAggregationCompensation",
    "createOrderReportingConversion",
    "createOwnerCommissionRateRestatementPreview",
    "createProduct",
    "createStockoutReferral",
    "deleteMerchantProduct",
    "getAccount",
    "getCommissionLaunchStatus",
    "getMerchantDashboard",
    "getMyBudgetSurplusCorrectionRequests",
    "getMyDisplayCurrencyPreference",
    "getMyOrderDetails",
    "getMyOrders",
    "getMyTahawyAggregationLedgerStatus",
    "getOwnerBudgetSurplusLedger",
    "getOwnerCommissionRateRestatementBatchPreview",
    "getOwnerCommissionRateRestatementPreview",
    "getOwnerLegacyOrderCommissionSnapshotGapPreview",
    "getOwnerReferralSettlementAudit",
    "getOwnerReferralSettlementEvidencePreview",
    "getOwnerTahawyAggregationCompensationQueue",
    "getOwnerCurrencyDefinitionStatus",
    "importAndApproveAllIso4217Currencies",
    "listApprovedCurrencyDefinitions",
    "getPublicStats",
    "listMyNotifications",
    "listMyStockoutReferrals",
    "listProducts",
    "listPublicMerchants",
    "listPublicStockoutRouteOptions",
    "listStockoutReferralCandidates",
    "loginAccount",
    "logoutAccount",
    "markMyNotificationRead",
    "materializeOwnerReferralEntitlements",
    "partiallyCancelOrder",
    "placeOrder",
    "recordMyTahawyAggregationChoice",
    "registerAccount",
    "requestGuestOrderClaim",
    "requestMyBudgetSurplusCorrection",
    "requestMyTahawyAggregationCompensation",
    "restockMerchantProduct",
    "reviewCanonicalProductIdentity",
    "setMyDisplayCurrencyPreference",
    "startStockoutRouteJourney",
    "submitPublicMessage",
    "updateOrderStatus",
    "updateOwnerProjectShareException",
    "verifyGuestOrderClaim",
  ].sort();

  expect([...exportedNames].sort()).toEqual(expectedExports);
});

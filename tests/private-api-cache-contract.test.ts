import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = (path: string) => readFileSync(join(import.meta.dir, "..", path), "utf8");

const apiDirectory = join(import.meta.dir, "../src/lib/api");
const apiSources = readdirSync(apiDirectory)
  .filter((name) => name.endsWith(".functions.ts"))
  .sort()
  .map((name) => ({ name, content: readFileSync(join(apiDirectory, name), "utf8") }));

function handlerBlock(api: string, name: string): string {
  const start = api.indexOf("export const " + name);
  if (start < 0) return "";
  const next = api.indexOf("\nexport const ", start + 1);
  return api.slice(start, next < 0 ? api.length : next);
}

describe("private server-function response cache boundary", () => {
  test("shared helper always emits private no-store and pragma headers", () => {
    const helper = source("src/lib/server/response-cache.server.ts");
    expect(helper).toContain("export function setPrivateNoStore(): void");
    expect(helper).toContain('setResponseHeader("Cache-Control", "private, no-store")');
    expect(helper).toContain('setResponseHeader("Pragma", "no-cache")');
  });

  test("authentication, guest-claim, and owner settlement POST responses cannot be cached", () => {
    const endpoints = [
      ["src/lib/api/identity.functions.ts", "registerAccount"],
      ["src/lib/api/identity.functions.ts", "loginAccount"],
      ["src/lib/api/identity.functions.ts", "logoutAccount"],
      ["src/lib/api/guest-order-claim.functions.ts", "requestGuestOrderClaim"],
      ["src/lib/api/guest-order-claim.functions.ts", "verifyGuestOrderClaim"],
      ["src/lib/api/referral-settlement.functions.ts", "prepareOwnerReferralV3Settlement"],
      ["src/lib/api/referral-settlement.functions.ts", "materializeOwnerReferralEntitlements"],
      ["src/lib/api/referral-settlement.functions.ts", "getOwnerReferralSettlementAudit"],
      ["src/lib/api/referral-settlement.functions.ts", "getOwnerReferralSettlementEvidencePreview"],
    ] as const;
    for (const [path, name] of endpoints) {
      expect(handlerBlock(source(path), name)).toContain("setPrivateNoStore()");
    }
  });

  test("authenticated customer and merchant reads cannot enter shared caches", () => {
    const endpoints = [
      ["src/lib/api/identity.functions.ts", "getAccount"],
      ["src/lib/api/customer-orders.functions.ts", "getMyOrders"],
      ["src/lib/api/customer-orders.functions.ts", "getMyOrderDetails"],
      ["src/lib/api/merchant-dashboard.functions.ts", "getMerchantDashboard"],
      ["src/lib/api/notification.functions.ts", "listMyNotifications"],
      ["src/lib/api/tahawy.functions.ts", "getMyTahawyAggregationLedgerStatus"],
      ["src/lib/api/route.functions.ts", "listMyStockoutReferrals"],
      ["src/lib/api/budget-surplus.functions.ts", "getMyBudgetSurplusCorrectionRequests"],
    ] as const;
    for (const [path, name] of endpoints) {
      expect(handlerBlock(source(path), name)).toContain("setPrivateNoStore()");
    }
  });

  test("owner-scoped financial and policy reads cannot enter shared caches", () => {
    const endpoints = [
      ["src/lib/api/product.functions.ts", "getCommissionLaunchStatus"],
      ["src/lib/api/product.functions.ts", "getOwnerCurrencyDefinitionStatus"],
      ["src/lib/api/fx-display.functions.ts", "getMyDisplayCurrencyPreference"],
      ["src/lib/api/commission.functions.ts", "getOwnerCommissionRateRestatementPreview"],
      ["src/lib/api/commission.functions.ts", "getOwnerCommissionRateRestatementBatchPreview"],
      ["src/lib/api/commission.functions.ts", "getOwnerCommissionLedgerAudit"],
      ["src/lib/api/commission.functions.ts", "getOwnerPendingReferralV4CanonicalAudit"],
      ["src/lib/api/budget-surplus.functions.ts", "getOwnerLegacyOrderCommissionSnapshotGapPreview"],
      ["src/lib/api/budget-surplus.functions.ts", "getOwnerBudgetSurplusLedger"],
      ["src/lib/api/tahawy.functions.ts", "getOwnerTahawyAggregationCompensationQueue"],
    ] as const;
    for (const [path, name] of endpoints) {
      const block = handlerBlock(source(path), name);
      expect(block).toMatch(/setPrivateNoStore\(\)|Cache-Control.{0,40}private, no-store/);
    }
  });

  test("every identity- or authority-bound GET handler opts out of shared caching", () => {
    const privateMarkers = [
      "currentUser(",
      "requireConfiguredOwner(",
      "requireAuthenticatedAgentReviewer(",
      "canReadBudgetSurplus(",
      "SWENETR_OWNER_USER_ID",
      "SWENETR_ADMIN_USER_ID",
    ];
    const handlers: Array<{ file: string; name: string; source: string }> = [];
    for (const file of apiSources) {
      const declarations = [
        ...file.content.matchAll(
          /^export const ([A-Za-z0-9_]+)\s*=\s*createServerFn\(\{\s*method:\s*["']GET["']\s*\}\)/gm,
        ),
      ];
      for (const declaration of declarations) {
        const start = declaration.index ?? -1;
        const next = file.content.indexOf("\nexport const ", start + declaration[0].length);
        const handler = file.content.slice(start, next < 0 ? file.content.length : next);
        if (privateMarkers.some((marker) => handler.includes(marker))) {
          handlers.push({ file: file.name, name: declaration[1], source: handler });
        }
      }
    }

    expect(handlers.length).toBeGreaterThan(0);
    for (const handler of handlers) {
      expect(handler.source, handler.file + ":" + handler.name).toContain("setPrivateNoStore()");
    }
  });

  test("all owner and reviewer agent reads use the same cache boundary", () => {
    const api = source("src/lib/api/agent-control-plane.functions.ts");
    const endpoints = [
      "getAgentControlPlaneOverview",
      "listHumanAgentApprovalQueue",
      "readHumanAgentApprovalDetail",
      "listAgentHumanReviewerGrants",
      "listMyAgentReviewNotifications",
      "getAgentRuntimeHealth",
      "listMyAgentTaskReviewInbox",
      "readMyAgentTaskReviewDetail",
      "listAgentVerifierSecretQuarantine",
      "inspectAgentEnvelopeRootKeyRetirementStatus",
      "listConfiguredAgentEnvelopeRetiringRootKeyIds",
    ];
    for (const name of endpoints) {
      expect(handlerBlock(api, name)).toContain("setPrivateNoStore()");
    }
  });

  test("private commerce, inventory, route, and owner mutation POST responses cannot enter shared caches", () => {
    const endpoints = [
      ["src/lib/api/order.functions.ts", "placeOrder"],
      ["src/lib/api/order-fulfillment.functions.ts", "updateOrderStatus"],
      ["src/lib/api/order-partial-cancellation.functions.ts", "partiallyCancelOrder"],
      ["src/lib/api/inventory.functions.ts", "restockMerchantProduct"],
      ["src/lib/api/notification.functions.ts", "markMyNotificationRead"],
      ["src/lib/api/route.functions.ts", "createStockoutReferral"],
      ["src/lib/api/route.functions.ts", "startStockoutRouteJourney"],
      ["src/lib/api/route.functions.ts", "appendStockoutRouteJourneyHop"],
      ["src/lib/api/route.functions.ts", "listStockoutReferralCandidates"],
      ["src/lib/api/owner-policy.functions.ts", "updateOwnerProjectShareException"],
      ["src/lib/api/commission.functions.ts", "createOwnerCommissionRateRestatementPreview"],
      ["src/lib/api/fx-display.functions.ts", "createOrderReportingConversion"],
      ["src/lib/api/public-message.functions.ts", "submitPublicMessage"],
      ["src/lib/api/product.functions.ts", "createProduct"],
      ["src/lib/api/product.functions.ts", "updateMerchantProductPrice"],
      ["src/lib/api/product.functions.ts", "deleteMerchantProduct"],
      ["src/lib/api/product.functions.ts", "reviewCanonicalProductIdentity"],
      ["src/lib/api/product.functions.ts", "importAndApproveAllIso4217Currencies"],
      ["src/lib/api/tahawy.functions.ts", "recordMyTahawyAggregationChoice"],
      ["src/lib/api/tahawy.functions.ts", "requestMyTahawyAggregationCompensation"],
      ["src/lib/api/tahawy.functions.ts", "approveOwnerTahawyAggregationCompensation"],
    ] as const;
    for (const [path, name] of endpoints) {
      expect(handlerBlock(source(path), name), path + ":" + name).toContain("setPrivateNoStore()");
    }
  });

  test("all API POST handlers set private no-store before the Same-Origin guard", () => {
    const violations: string[] = [];
    for (const file of apiSources) {
      const declarations = [
        ...file.content.matchAll(
          /^export const ([A-Za-z0-9_]+)\s*=\s*createServerFn\(\{\s*method:\s*["']POST["']\s*\}\)/gm,
        ),
      ];
      for (const declaration of declarations) {
        const start = declaration.index ?? -1;
        const next = file.content.indexOf("\nexport const ", start + declaration[0].length);
        const handler = file.content.slice(start, next < 0 ? file.content.length : next);
        const label = file.name + ":" + declaration[1];
        const originBoundary = handler.indexOf("requireSameOriginRequest()");
        if (originBoundary < 0) violations.push(label + " missing Same-Origin guard");
        if (file.name === "example.functions.ts" && declaration[1] === "getGreeting") continue;
        const cacheBoundary = handler.indexOf("setPrivateNoStore()");
        if (cacheBoundary < 0) violations.push(label + " missing private no-store");
        else if (originBoundary >= 0 && cacheBoundary > originBoundary) {
          violations.push(label + " applies no-store after the Same-Origin guard");
        }
      }
    }
    expect(violations).toEqual([]);
  });

});

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const serverRoot = "dist/server";
const clientRoot = "dist/client";
// Keep this list in parity with every findRpcId() call in
// scripts/test-http-rpc-security.mjs. This gate verifies the built client/server
// transport mapping before the HTTP/RPC harness sends requests.
const targetFunctions = [
  "loginAccount", "logoutAccount", "placeOrder", "registerAccount", "getAccount",
  "updateOrderStatus", "getMerchantDashboard",
  "getOwnerReferralSettlementEvidencePreview", "materializeOwnerReferralEntitlements",
  "getOwnerReferralSettlementAudit", "prepareOwnerReferralV3Settlement",
  "recordMyTahawyAggregationChoice", "requestMyTahawyAggregationCompensation",
  "approveOwnerTahawyAggregationCompensation",
  "getMyDisplayCurrencyPreference", "setMyDisplayCurrencyPreference",
  "restockMerchantProduct", "partiallyCancelOrder", "requestGuestOrderClaim", "verifyGuestOrderClaim",
  "createStockoutReferral", "listStockoutReferralCandidates", "listPublicStockoutRouteOptions",
  "listMyStockoutReferrals", "startStockoutRouteJourney", "appendStockoutRouteJourneyHop",
  "updateOwnerProjectShareException", "getOwnerBudgetSurplusLedger",
  "getOwnerLegacyOrderCommissionSnapshotGapPreview", "getOwnerCommissionRateRestatementBatchPreview",
  "createOwnerCommissionRateRestatementPreview", "requestMyBudgetSurplusCorrection",
  "approveOwnerBudgetSurplusCorrection", "getMyBudgetSurplusCorrectionRequests",
];

async function collectJavaScript(root) {
  const files = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(path);
    }
  }
  await walk(root);
  return Promise.all(files.map(async (path) => ({ path, source: await readFile(path, "utf8") })));
}

function registeredFunctionId(source, functionName) {
  const registrationTokens = ["createServerRpc(", "createServerFn(", "createServerFunction("];
  const escapedName = functionName.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  const marker = new RegExp("\\bname\\s*:\\s*[\"']" + escapedName + "[\"']", "g");
  for (const match of source.matchAll(marker)) {
    const cursor = match.index ?? 0;
    const markerEnd = cursor + match[0].length;
    const priorStarts = registrationTokens
      .map((token) => ({ token, index: source.lastIndexOf(token, cursor) }))
      .filter((candidate) => candidate.index >= 0)
      .sort((a, b) => b.index - a.index);
    const nextStarts = registrationTokens
      .map((token) => source.indexOf(token, markerEnd))
      .filter((index) => index >= 0);
    const registrationStart = priorStarts[0]?.index ?? Math.max(0, cursor - 4096);
    const nextRegistrationStart = nextStarts.length ? Math.min(...nextStarts) : source.length;
    const registration = source.slice(registrationStart, Math.max(markerEnd, nextRegistrationStart));
    if (!registration.includes(match[0])) continue;
    const id = registration.match(/\bid\s*:\s*["']([a-f0-9]{64})["']/)?.[1];
    if (id) return id;
  }
  return null;
}


function requireCondition(condition, message) {
  if (!condition) throw new Error("[server-transport-contract] " + message);
}

const serverFiles = await collectJavaScript(serverRoot);
const clientFiles = await collectJavaScript(clientRoot);
requireCondition(serverFiles.length > 0, "no generated server JavaScript files were found");
requireCondition(clientFiles.length > 0, "no generated client JavaScript files were found");

const serverSource = serverFiles.map((file) => file.source).join("\n");
const clientSource = clientFiles.map((file) => file.source).join("\n");
requireCondition(serverSource.includes("/_serverFn/"), "generated server bundle does not expose the inspected /_serverFn/ transport prefix");
requireCondition(serverSource.includes("x-tsr-serverFn"), "generated server bundle does not expose the inspected x-tsr-serverFn request marker");

for (const functionName of targetFunctions) {
  let id = null;
  let serverFile = null;
  for (const file of serverFiles) {
    id = registeredFunctionId(file.source, functionName);
    if (id) {
      serverFile = file.path;
      break;
    }
  }
  requireCondition(id, "could not derive the built server-function ID for " + functionName + "; inspect this exact build before writing an HTTP test");
  requireCondition(clientSource.includes(id), "built client bundle does not reference the server ID for " + functionName + "; refusing to assume the transport mapping");
  console.log("[server-transport-contract] function=" + functionName + " id=" + id + " serverFile=" + serverFile + " clientReference=verified");
}

console.log("[server-transport-contract] passed: function IDs were derived from this build and matched to client references.");

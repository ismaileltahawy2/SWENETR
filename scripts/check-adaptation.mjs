import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const failures = [];
const read = (relativePath) => {
  const path = join(root, relativePath);
  if (!existsSync(path)) {
    failures.push(`Required project file is missing: ${relativePath}`);
    return "";
  }
  return readFileSync(path, "utf8");
};

 
// Keep the legacy commerce facade as a compatibility surface only. New source
// modules must import their domain API directly; do not remove the facade until
// this repository-wide source scan and external-consumer review are complete.
const collectSourceFiles = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(path);
    return /\.(?:[cm]?[jt]sx?)$/.test(entry.name) ? [path] : [];
  });
const legacyCommerceFacade = join(root, "src/lib/api/commerce.functions.ts");
const legacyFacadeImport = /\b(?:from|import|require)\s*\(?\s*(["'])[^"']*commerce\.functions\1/;
for (const sourcePath of collectSourceFiles(join(root, "src"))) {
  if (sourcePath === legacyCommerceFacade) continue;
  if (legacyFacadeImport.test(readFileSync(sourcePath, "utf8"))) {
    failures.push("Source module still imports the legacy commerce facade: " + sourcePath.slice(root.length + 1));
  }
}

// Detect executable imports/requires, not string literals used by tests to
// inspect the compatibility facade's own export surface.
for (const directory of ["tests", "scripts", "packages"]) {
  for (const sourcePath of collectSourceFiles(join(root, directory))) {
    if (sourcePath === join(root, "scripts/check-adaptation.mjs")) continue;
    if (legacyFacadeImport.test(readFileSync(sourcePath, "utf8"))) {
      failures.push("Test or script still imports the legacy commerce facade: " + sourcePath.slice(root.length + 1));
    }
  }
}

// SWENETR's public homepage is a commerce network, not the generic Higgsfield
// landing-page template. Keep this check aligned with the actual route contract.
const home = read("src/routes/index.tsx");
for (const [label, pattern] of [
  ["TanStack public homepage route", /createFileRoute\(["']\/["']\)/],
  ["public product listing", /listProducts/],
  ["public merchant listing", /listPublicMerchants/],
  ["public network counters", /getPublicStats/],
  ["order placement flow", /placeOrder/],
  ["language catalogue", /languages\.json/],
  ["merchant and product search state", /searchScope/],
]) {
  if (!pattern.test(home)) failures.push(`src/routes/index.tsx is missing the SWENETR contract: ${label}`);
}

const DOMAIN_API_FILES = [
  "identity.functions.ts",
  "order.functions.ts",
  "notification.functions.ts",
  "customer-orders.functions.ts",
  "fx-display.functions.ts",
  "product.functions.ts",
  "route.functions.ts",
  "inventory.functions.ts",
  "merchant-dashboard.functions.ts",
  "order-fulfillment.functions.ts",
  "public-message.functions.ts",
  "public-stats.functions.ts",
  "referral-settlement.functions.ts",
  "commission.functions.ts",
  "budget-surplus.functions.ts",
  "owner-policy.functions.ts",
  "tahawy.functions.ts",
];
const commerceApi = DOMAIN_API_FILES
  .map((file) => read(`src/lib/api/${file}`))
  .join("\n");
const requestSecurity = read("src/lib/server/request-security.server.ts");
const stockClaimTests = read("tests/order-placement-stock-claim.test.ts");
const orderCancellation = read("src/lib/api/order-cancellation.functions.ts");
const allocationInsertPlan = read("src/lib/commerce/commission-allocation-insert-plan.ts");
const fulfillmentAtomicPlan = read("src/lib/commerce/order-fulfillment-atomic-statement-plan.ts");
const fulfillmentTransitionWriter = read("src/lib/commerce/order-fulfillment-transition-writer.ts");
const routeFulfilledEvidenceWriter = read("src/lib/commerce/route-fulfilled-evidence-writer.ts");
const terminalFulfillmentGuardWriter = read("src/lib/commerce/terminal-fulfillment-guard-writer.ts");
const publicMerchantStart = commerceApi.indexOf("export const listPublicMerchants");
const publicProductStart = commerceApi.indexOf("export const listProducts");
const publicMerchantEnd = commerceApi.indexOf("export const ", publicMerchantStart + 1);
const publicProductEnd = commerceApi.indexOf("export const ", publicProductStart + 1);
const publicMerchantQuery = publicMerchantStart >= 0
  ? commerceApi.slice(publicMerchantStart, publicMerchantEnd > publicMerchantStart ? publicMerchantEnd : undefined)
  : "";
const publicProductQuery = publicProductStart >= 0
  ? commerceApi.slice(publicProductStart, publicProductEnd > publicProductStart ? publicProductEnd : undefined)
  : "";
const merchantInternalIdProjection = /SELECT\s+users\.id\s*,/i;
const productInternalOwnerProjection = /SELECT\s+id\s*,\s*owner_id/i;

// Regression checks: prove the guards match unsafe SQL and ignore safe projections.
if (!merchantInternalIdProjection.test("SELECT users.id, users.full_name") ||
    merchantInternalIdProjection.test("SELECT users.full_name, users.email")) {
  failures.push("Merchant internal-ID guard regex does not distinguish unsafe and safe SQL projections");
}
if (!productInternalOwnerProjection.test("SELECT id, owner_id, title") ||
    productInternalOwnerProjection.test("SELECT title, price_minor, stock")) {
  failures.push("Product internal-owner-ID guard regex does not distinguish unsafe and safe SQL projections");
}
if (!publicMerchantQuery || merchantInternalIdProjection.test(publicMerchantQuery)) {
  failures.push("Public merchant listing must not expose internal user IDs");
}
if (!publicProductQuery || productInternalOwnerProjection.test(publicProductQuery)) {
  failures.push("Public product listing must not expose internal owner IDs");
}
const loginStartForTiming = commerceApi.indexOf("export const loginAccount");
const loginEndForTiming = commerceApi.indexOf("export const logoutAccount", loginStartForTiming + 1);
const loginHandlerForTiming = loginStartForTiming >= 0
  ? commerceApi.slice(loginStartForTiming, loginEndForTiming > loginStartForTiming ? loginEndForTiming : undefined)
  : "";
if (!loginHandlerForTiming.includes('row?.password_salt ?? "AAAAAAAAAAAAAAAAAAAAAA=="') ||
    !loginHandlerForTiming.includes("const candidateHash = await passwordHash(data.password, saltForCheck)") ||
    !loginHandlerForTiming.includes("if (!row || candidateHash !== row.password_hash)")) {
  failures.push("Login must hash unknown-email passwords too, reducing account-enumeration timing differences");
}

if (!loginHandlerForTiming.includes('digestKey("login-ip:" + ip)') ||
    !loginHandlerForTiming.includes('digestKey("login-account:" + ip + ":" + data.email.toLowerCase())') ||
    !loginHandlerForTiming.includes("ipAttempts > 30 || accountAttempts > 10")) {
  failures.push("Login must enforce both IP-wide and per-account rate limits to prevent email-cycling bypasses");
}

const orderStart = commerceApi.indexOf("export const placeOrder");
const orderEnd = commerceApi.indexOf("export const updateOrderStatus", orderStart + 1);
const orderHandler = orderStart >= 0
  ? commerceApi.slice(orderStart, orderEnd > orderStart ? orderEnd : undefined)
  : "";
if (!orderHandler.includes("!product.owner_id")) {
  failures.push("Orders must not be created for unowned demo products");
}

const priorOrderLookupIndex = orderHandler.indexOf("WHERE o.idempotency_key=?");
const requestIpGateIndex = orderHandler.indexOf("const ip = requestIp();");
const rateLimitIndex = orderHandler.indexOf('digestKey("order:" + ip)');
if (priorOrderLookupIndex < 0 || requestIpGateIndex < priorOrderLookupIndex || rateLimitIndex < requestIpGateIndex) {
  failures.push("Existing idempotent orders must be reconciled before IP validation and rate limiting; new order attempts must still pass the IP gate");
}

// Current policy: the protected server gate controls whether a new order receives
// the immutable shared-payer snapshot. Merchant gross remains unchanged whether
// the gate is open or closed; an accepted snapshotless order is activated in place.
if (!orderHandler.includes("calculateMerchantListedOrderPrice") ||
    !orderHandler.includes("snapshotCommissionOrderPayers({") ||
    !orderHandler.includes("const merchantGrossUnitMinor = orderPrice.merchantUnitGrossMinor;") ||
    !orderHandler.includes("const merchantGrossTotalMinor = orderPrice.merchantGrossTotalMinor;") ||
    !orderHandler.includes("const commissionBasis = commissionLaunchEnabled ? merchantGrossTotalMinor : 0;") ||
    !orderHandler.includes("merchantGrossUnitMinor,merchantGrossTotalMinor,commissionBasis") ||
    !orderHandler.includes("buyerCommissionPrice?.commissionMinor") ||
    !orderHandler.includes("buyerCommissionPrice?.buyerCommissionMinor") ||
    !orderHandler.includes("buyerCommissionPrice?.sellerCommissionMinor") ||
    !orderHandler.includes("buyerCommissionPrice?.buyerPayableTotalMinor") ||
    !orderHandler.includes("buyerCommissionPrice?.sellerNetMinor") ||
    !orderHandler.includes("commission_snapshot_required,commission_policy_version") ||
    !orderHandler.includes("o.commission_snapshot_required=?") ||
    !orderHandler.includes("o.buyer_payable_total_minor IS NOT NULL") ||
    !orderHandler.includes("const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0") ||
    !orderHandler.includes("isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)") ||
    !orderHandler.includes("data.commissionLaunchEnabled !== commissionLaunchEnabled") ||
    !orderHandler.includes("buyer_payable_total_minor") ||
    orderHandler.includes("calculateIncludedOrderPrice") ||
    !commerceApi.includes('from "../commerce/merchant-listed-price"') ||
    !commerceApi.includes('from "../commerce/commission-engine"') ||
    commerceApi.includes('from "../commerce/included-price"')) {
  failures.push("Order placement must preserve merchant gross and persist the shared buyer/seller 250bp snapshot only when the protected gate is open");
}
const dashboard = read("src/routes/dashboard.tsx");
if (home.includes("calculateIncludedPrice") ||
    dashboard.includes("calculateIncludedPrice") ||
    !home.includes("return priceMinor;") ||
    !dashboard.includes("return priceMinor;") ||
    !home.includes("Number.isInteger(selectedProduct.currency_minor_unit_precision)") ||
    !dashboard.includes("o.commission_snapshot_required === 1") ||
    !home.includes("!Number.isInteger(selectedProduct.currency_minor_unit_precision)") ||
    !dashboard.includes("Number.isSafeInteger(minor)") ||
    !dashboard.includes("دقة غير موثقة") ||
    !home.includes("Buyer commission 1.25%") ||
    !home.includes("Buyer payable total") ||
    !home.includes("splitCommissionPayersTahawy(grossMinor)") ||
    !home.includes("commissionPreviewEnabled && buyerFeePreview") ||
    !home.includes("Number.isInteger(selectedProduct.currency_minor_unit_precision)")) {
  failures.push("Storefront and merchant dashboard must preserve merchant-listed gross, display only the protected-gate 1.25% buyer fee, and retain precision-safe historical presentation");
}

const pendingVaultMigration = read("migrations/0279_commission_pending_vault_and_gate_independent_snapshots.sql");
const destinationPolicyMigration = read("migrations/0280_commission_destination_policy_snapshot.sql");
const pendingDestinationLedgerMigration = read("migrations/0281_pending_destination_and_budget_surplus_ledgers.sql");
const destinationPlanner = read("src/lib/commerce/commission-destination-allocation-v2.ts");
const commissionEngine = read("src/lib/commerce/commission-engine.ts");
const fulfillmentStart = commerceApi.indexOf("export const updateOrderStatus");
const fulfillmentEnd = commerceApi.indexOf("export const ", fulfillmentStart + 1);
const fulfillmentHandler = fulfillmentStart >= 0
  ? commerceApi.slice(fulfillmentStart, fulfillmentEnd > fulfillmentStart ? fulfillmentEnd : undefined)
  : "";
if (commerceApi.includes('from "../commerce/commission-payer-tahawy"') ||
    commerceApi.includes('from "../commerce/buyer-paid-commission-pricing"') ||
    !commissionEngine.includes("export function snapshotCommissionOrderPayers") ||
    !commissionEngine.includes("buyerTahawy !== sellerTahawy") ||
    !orderHandler.includes("snapshotCommissionOrderPayers") ||
    !fulfillmentHandler.includes("snapshotCommissionOrderPayers")) {
  failures.push("Order placement and same-order gate activation must derive minor-unit and exact TAHAWY payer snapshots through one conserved commission-engine entry point");
}
const vaultTransitionWriter = read("src/lib/commerce/order-vault-fulfillment-transition-writer.ts");
const vaultFulfillmentGuard = read("src/lib/commerce/terminal-vault-fulfillment-guard-writer.ts");
const pendingVaultBranchStart = fulfillmentHandler.indexOf("const mustHoldCommission = true");
const pendingVaultBranchEnd = fulfillmentHandler.indexOf("const accepted = await acceptMerchantOrderAtomically", pendingVaultBranchStart);
const pendingVaultBranch = fulfillmentHandler.slice(pendingVaultBranchStart, pendingVaultBranchEnd);
if (!orderHandler.includes("const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0") ||
    !orderHandler.includes("data.commissionLaunchEnabled !== commissionLaunchEnabled") ||
    !fulfillmentHandler.includes("order.commission_snapshot_required !== 1") ||
    pendingVaultBranchStart < 0 || pendingVaultBranchEnd <= pendingVaultBranchStart ||
    !pendingVaultBranch.includes("buildCommissionPendingVaultAnchorStatement") ||
    !pendingVaultBranch.includes("buildOrderVaultFulfillmentTransition") ||
    !pendingVaultBranch.includes("buildVaultFulfillmentGuard") ||
    !pendingVaultBranch.includes("planCommissionEntitlements") ||
    !pendingVaultBranch.includes("planCommissionTahawyEntitlements") ||
    !pendingVaultBranch.includes("buildCommissionPendingDestinationStatements") ||
    !pendingVaultBranch.includes("buildCommissionPendingTahawyStatements") ||
    !pendingVaultBranch.includes("buildCommissionReferralV4PendingPlan") ||
    !pendingVaultBranch.includes("buildCommissionReferralV4PendingTahawyPlan") ||
    !pendingVaultBranch.includes("snapshot_approved_pending") ||
    !orderHandler.includes("COMMISSION_DESTINATION_POLICY_V2") ||
    !destinationPolicyMigration.includes("trg_orders_new_shared_snapshot_requires_destination_v2") ||
    !destinationPolicyMigration.includes("trg_commission_pending_vault_destination_snapshot_guard") ||
    !destinationPolicyMigration.includes("$.destinationPolicy.plan.lines") ||
    !pendingDestinationLedgerMigration.includes("trg_commission_pending_destination_plan_commit_guard") ||
    !pendingDestinationLedgerMigration.includes("commission_pending_budget_surplus_entries") ||
    !pendingDestinationLedgerMigration.includes("trg_order_events_require_destination_commit") ||
    !destinationPlanner.includes("commission-destination-v2-project50-association10-horizontal20-vertical20") ||
    !commissionEngine.includes("export function planCommissionEntitlements") ||
    !commissionEngine.includes("export function buildCommissionPendingVaultAnchorStatement") ||
    !commissionEngine.includes("export function buildCommissionPendingDestinationStatements") ||
    !commissionEngine.includes("export function buildCommissionPendingTahawyStatements") ||
    !commissionEngine.includes("buildCommissionReferralV4PendingPlan") ||
    !commissionEngine.includes("buildCommissionReferralV4PendingTahawyPlan") ||
    !pendingVaultBranch.includes("await db.batch(statements as never)") ||
    pendingVaultBranch.includes("buildCommissionAllocationInsertPlan") ||
    !pendingVaultMigration.includes("CREATE TABLE commission_pending_vault") ||
    !pendingVaultMigration.includes("trg_fulfilled_order_requires_matching_buyer_paid_snapshot") ||
    !vaultTransitionWriter.includes("status='accepted'") ||
    !vaultTransitionWriter.includes("commission_pending_vault") ||
    !vaultFulfillmentGuard.includes("NOT EXISTS (SELECT 1 FROM commission_allocations")) {
  failures.push("A closed-gate order must remain snapshotless; after same-order activation, fulfillment must atomically persist the immutable pending-vault anchor, V4 currency/TAHAWY projections and unfunded Budget Surplus lines without posting funded ledgers");
}

const merchantDashboardStart = commerceApi.indexOf("export const getMerchantDashboard");
const merchantDashboardEnd = commerceApi.indexOf("export const updateOrderStatus", merchantDashboardStart + 1);
const merchantDashboardHandler = merchantDashboardStart >= 0
  ? commerceApi.slice(merchantDashboardStart, merchantDashboardEnd > merchantDashboardStart ? merchantDashboardEnd : undefined)
  : "";
if (!merchantDashboardHandler.includes("fulfilledOrders") ||
    merchantDashboardHandler.includes("salesMinor") ||
    merchantDashboardHandler.includes("SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor") ||
    !dashboard.includes("data.stats.fulfilledOrders") ||
    !dashboard.includes("o.commission_snapshot_required === 1") ||
    !dashboard.includes("Number.isSafeInteger(minor)") ||
    !dashboard.includes("دقة غير موثقة") ||
    !merchantDashboardHandler.includes("CAST(orders.total_minor AS TEXT) AS total_minor_text") ||
    !merchantDashboardHandler.includes("total_minor: total_minor_text")) {
  failures.push("Merchant dashboard must expose count-only sales statistics and preserve exact stored minor-unit text without unsafe historical currency formatting");
}

if (!orderHandler.includes("const statements = [") ||
    !orderHandler.includes("await db.batch(statements)") ||
    !orderHandler.includes("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=?") ||
    !orderHandler.includes("WHERE changes()=1") ||
    !orderHandler.includes("order_creation_guard")) {
  failures.push("Order creation must atomically reserve available non-deleted merchant stock and guard the order/event batch against partial success");
}

if (!orderHandler.includes("routeIntent?.id ?? null") ||
    !orderHandler.includes("stockout_route_order_intents i JOIN stockout_referral_routes r") ||
    !orderHandler.includes("stockout_route_chain_sessions s") ||
    !stockClaimTests.includes("missing stockout route intent forces the production-style order batch to roll back")) {
  failures.push("A routed order must roll back stock and order creation if its required stockout route intent is not persisted");
}

const routeMigrationTests = read("tests/stockout-referral-routes-migration.test.ts");
if (!routeMigrationTests.includes("route order intent rejects an idempotency key that differs from the pending order") ||
    !routeMigrationTests.includes("route order intent cannot be recorded before the route notification state is valid") ||
    !routeMigrationTests.includes("fulfilled route evidence requires matching fulfilled order and allocation") ||
    !routeMigrationTests.includes("allocation-route-evidence-other") ||
    !routeMigrationTests.includes("evidence-wrong-recipient") ||
    !routeMigrationTests.includes("evidence-wrong-product") ||
    !routeMigrationTests.includes("UPDATE stockout_route_fulfilled_evidence SET receiving_merchant_id") ||
    !routeMigrationTests.includes("DELETE FROM stockout_route_fulfilled_evidence WHERE id='evidence-route-1'")) {
  failures.push("Stockout route evidence must reject mismatched order keys, unverified order states, foreign allocations, wrong receiving identities, and mutations/deletion of fulfilled evidence");
}

if (!orderHandler.includes("INSERT INTO orders") ||
    !orderHandler.includes("WHERE changes()=1") ||
    !orderHandler.includes("WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)") ||
    !orderHandler.includes("order_creation_guard") ||
    !orderHandler.includes("if (created) {") ||
    !orderHandler.includes("return { ok: false as const, message: \"لم يتم تأكيد تسجيل الطلب وسجل التدقيق؛ لم نعتبر الطلب ناجحًا.\" }")) {
  failures.push("Order placement must gate order insertion on a successful stock claim, gate its creation event on the persisted order, and fail closed unless the exact creation event is confirmed");
}

const orderIdentityHelper = read("src/lib/commerce/order-placement-idempotency.ts");
if (!orderHandler.includes("try {") ||
    !orderHandler.includes("catch {") ||
    !orderHandler.includes("let created: { id: string; total_minor:number; commission_snapshot_required:number;") ||
    !orderHandler.includes("SELECT o.id,o.total_minor,o.commission_snapshot_required") ||
    !orderHandler.includes("JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=?") ||
    !orderHandler.includes("WHERE o.idempotency_key=?") ||
    !orderHandler.includes("concurrent.has_created_event === 1") ||
    !orderHandler.includes("prior.has_created_event !== 1") ||
    !orderHandler.includes("!prior.merchant_id || prior.has_created_event !== 1") ||
    !orderHandler.includes("sameRequest && concurrent.merchant_id && concurrent.has_created_event === 1") ||
    !orderHandler.includes("prior.total_minor") ||
    !orderHandler.includes("prior.currency") ||
    !orderHandler.includes("o.referral_code,o.customer_user_id") ||
    !orderHandler.includes("matchesOrderPlacementRequest(concurrent") ||
    !orderHandler.includes("matchesOrderPlacementRequest(prior") ||
    !orderHandler.includes("if (concurrent.commission_snapshot_required === 1 && (concurrent.commission_basis_minor === null") ||
    !orderHandler.includes("hasValidCommissionPayerTahawyOrderSnapshot(concurrent)") ||
    !orderIdentityHelper.includes("stored.customer_user_id === request.customerUserId") ||
    !orderIdentityHelper.includes("stored.stockout_route_id === request.stockoutRouteId")) {
  failures.push("Order placement must reconcile ambiguous batch outcomes using the exact order ID and creation event, bind concurrent retries to the same customer and route identity, and avoid duplicating stock reservations");
}

const buyerCommissionPricing = read("src/lib/commerce/buyer-paid-commission-pricing.ts");
const buyerCommissionPricingTests = read("tests/buyer-paid-commission-pricing.test.ts");
if (!fulfillmentHandler.includes("hasValidBuyerPaidCommissionOrderSnapshot") ||
    !fulfillmentHandler.includes("commission_snapshot_required") ||
    !fulfillmentHandler.includes("commission_payer_rule_version") ||
    !fulfillmentHandler.includes("commission_rate_basis_points") ||
    !fulfillmentHandler.includes("commission_split_rule_version") ||
    !buyerCommissionPricing.includes("export function hasValidBuyerPaidCommissionOrderSnapshot") ||
    !buyerCommissionPricing.includes("snapshot.commissionPayer !== \"shared\"") ||
    !buyerCommissionPricing.includes("snapshot.sellerCommissionMinor === expected.sellerCommissionMinor") ||
    !buyerCommissionPricingTests.includes("accepts a complete new shared-payer order snapshot") ||
    !buyerCommissionPricingTests.includes("continues accepting immutable v4 orders")) {
  failures.push("Fulfillment must fail closed unless the immutable shared-payer rate, payer, split, gross, fee, and payable snapshots match exactly");
}

const sharedPayerMigration = read("migrations/0278_shared_commission_payer_split.sql");
if (!sharedPayerMigration.includes("commission-policy-v5-ordinary-250bp-shared-payers") ||
    !sharedPayerMigration.includes("commission-payer-v2-shared-125bp") ||
    !sharedPayerMigration.includes("NEW.buyer_commission_minor+NEW.seller_commission_minor IS NOT NEW.commission_total_minor") ||
    !sharedPayerMigration.includes("commission-policy-v4-ordinary-250bp-buyer-pays")) {
  failures.push("New orders must use the shared 1.25%/1.25% payer snapshot while immutable v4 orders remain compatible");
}

const buyerCommissionMigration = read("migrations/0153_buyer_paid_commission_order_snapshot.sql");
const buyerCommissionMigrationTests = read("tests/buyer-paid-commission-order-snapshot-migration.test.ts");
if (!buyerCommissionMigration.includes("trg_orders_buyer_commission_snapshot_insert_guard") ||
    !buyerCommissionMigration.includes("trg_orders_buyer_commission_snapshot_immutable") ||
    !buyerCommissionMigration.includes("NEW.buyer_payable_total_minor IS NOT NEW.total_minor+NEW.commission_total_minor") ||
    !buyerCommissionMigrationTests.includes("database rejects partial or policy-invalid shared commission snapshots") ||
    !buyerCommissionMigrationTests.includes("shared commission payer snapshot fields are immutable")) {
  failures.push("Buyer-paid commission order snapshots must be validated and immutable at the database boundary with migration regression coverage");
}

const workerRpcSecurity = read("scripts/test-http-rpc-security.mjs");
if (!workerRpcSecurity.includes("commission-policy-v5-ordinary-250bp-shared-payers") ||
    !workerRpcSecurity.includes("commission-split-v2-50-20-20-10") ||
    !workerRpcSecurity.includes("buyer_paid") && !workerRpcSecurity.includes("buyer-paid") ||
    !workerRpcSecurity.includes("1000|1000|1|commission-policy-v5-ordinary-250bp-shared-payers|shared|250|commission-split-v2-50-20-20-10|25|12|12|1012|988") ||
    !workerRpcSecurity.includes("Worker/D1 checkout preserved merchant gross") ||
    !workerRpcSecurity.includes("legacyOrderSnapshotGapPreviewId") ||
    !workerRpcSecurity.includes("Non-owner was not denied the legacy order snapshot-gap inventory") ||
    !workerRpcSecurity.includes("legacyGapStateAfter !== legacyGapStateBefore") ||
    !workerRpcSecurity.includes("snapshotless legacy accepted order was quarantined") ||
    !workerRpcSecurity.includes("accepted|0|0|4") ||
    !workerRpcSecurity.includes("batchRestatementPreviewId") ||
    !workerRpcSecurity.includes("Non-owner was not denied historical commission batch preview") ||
    !workerRpcSecurity.includes("batchPreviewStateAfter !== batchPreviewStateBefore") ||
    !workerRpcSecurity.includes("persistRestatementPreviewId") ||
    !workerRpcSecurity.includes("Owner historical preview request did not fail closed for a missing source allocation") ||
    !workerRpcSecurity.includes("missingRestatementPreviewStateAfter !== missingRestatementPreviewStateBefore") ||
    !workerRpcSecurity.includes("rpc-legacy-commission-allocation") ||
    !workerRpcSecurity.includes("1|5|balanced|1000|10|25|15") ||
    !workerRpcSecurity.includes("persistedLegacyPreviewRetry") ||
    !workerRpcSecurity.includes("historicalFinancialStateAfter !== historicalFinancialStateBefore") ||
    !workerRpcSecurity.includes("restoredLegacyGuardState") ||
    !workerRpcSecurity.includes("legacyFixtureState !== \"fulfilled|commission-rate-v1-100bp|commission-split-v1-50-40-10|10\"")) {
  failures.push("The real Worker/D1 checkout integration must verify the persisted shared-payer 250bp snapshot, buyer/seller shares, and buyer payable total");
}

const merchantGrossSnapshotMigration = read("migrations/0277_immutable_order_merchant_gross_snapshot.sql");
const merchantGrossSnapshotTests = read("tests/order-merchant-gross-snapshot.test.ts");
const merchantListedPricing = read("src/lib/commerce/merchant-listed-price.ts");
if (!orderHandler.includes("const merchantGrossUnitMinor = orderPrice.merchantUnitGrossMinor") ||
    !orderHandler.includes("const merchantGrossTotalMinor = orderPrice.merchantGrossTotalMinor") ||
    !orderHandler.includes("const commissionBasis = commissionLaunchEnabled ? merchantGrossTotalMinor : 0;") ||
    !orderHandler.includes("merchantGrossUnitMinor,merchantGrossTotalMinor,commissionBasis") ||
    !orderHandler.includes("buyerCommissionPrice?.buyerPayableTotalMinor") ||
    !merchantListedPricing.includes("merchantUnitGrossMinor: listedUnitMinor") ||
    !merchantListedPricing.includes("merchantGrossTotalMinor") ||
    !merchantGrossSnapshotMigration.includes("trg_orders_merchant_gross_snapshot_immutable") ||
    !merchantGrossSnapshotMigration.includes("NEW.total_minor IS NOT OLD.total_minor") ||
    !merchantGrossSnapshotMigration.includes("NEW.unit_price_minor IS NOT OLD.unit_price_minor") ||
    !merchantGrossSnapshotMigration.includes("NEW.commission_basis_minor IS NOT OLD.commission_basis_minor") ||
    !merchantGrossSnapshotTests.includes("stores merchant gross and shared 250bp commission as separate order-time facts") ||
    !merchantGrossSnapshotTests.includes("rejects mutation of every merchant gross and currency snapshot field")) {
  failures.push("Order placement must preserve merchant gross in all gate states and enforce gross immutability while keeping the commission snapshot separate");
}

const customerOrderSnapshots = read("src/lib/api/customer-orders.functions.ts");
if (!customerOrderSnapshots.includes("CAST(o.total_minor AS TEXT) AS total_minor") ||
    !customerOrderSnapshots.includes("o.buyer_commission_minor") ||
    !customerOrderSnapshots.includes("o.buyer_payable_total_minor") ||
    !customerOrderSnapshots.includes("o.commission_policy_version") ||
    !customerOrderSnapshots.includes("return { ok: true as const, orders: result.results.map(projectCustomerOrderPayerFields) }") ||
    !merchantDashboardHandler.includes("SELECT orders.*,CAST(orders.total_minor AS TEXT) AS total_minor_text") ||
    !merchantDashboardHandler.includes("order_balances AS") ||
    !merchantDashboardHandler.includes("latest_payer_adjustments AS") ||
    !merchantDashboardHandler.includes("orders.remaining_quantity")) {
  failures.push("Customer and merchant order retrieval must return saved gross and payer snapshots, deriving only the explicitly versioned remaining-quantity values");
}
if (!merchantGrossSnapshotMigration.includes("trg_orders_no_replace_order_identity") ||
    !merchantGrossSnapshotTests.includes("rejects INSERT OR REPLACE collisions on order identity and idempotency key")) {
  failures.push("Order identity collisions must not replace the original merchant gross snapshot");
}

const buyerCommissionAllocationGuard = read("migrations/0154_commission_allocation_order_snapshot_guard.sql");
if (!buyerCommissionAllocationGuard.includes("trg_commission_allocation_matches_buyer_paid_order_snapshot") ||
    !buyerCommissionAllocationGuard.includes("trg_fulfilled_order_requires_matching_buyer_paid_snapshot") ||
    !buyerCommissionAllocationGuard.includes("trg_fulfilled_order_requires_buyer_paid_snapshot") ||
    !buyerCommissionMigrationTests.includes("legacy accepted orders without a payer snapshot cannot be fulfilled directly") ||
    !buyerCommissionAllocationGuard.includes("o.commission_payer='buyer'") ||
    !buyerCommissionAllocationGuard.includes("o.commission_rate_basis_points=250") ||
    !buyerCommissionAllocationGuard.includes("o.commission_split_rule_version=NEW.rule_version") ||
    !buyerCommissionAllocationGuard.includes("o.buyer_payable_total_minor=o.total_minor+o.commission_total_minor") ||
    !buyerCommissionAllocationGuard.includes("NEW.status='fulfilled'") ||
    !buyerCommissionMigrationTests.includes("commission allocation must match the immutable commission payer snapshot")) {
  failures.push("Database allocation and fulfillment writes must match the immutable payer snapshot for all snapshot-required orders");
}

const legacySnapshotGapStart = commerceApi.indexOf("export const getOwnerLegacyOrderCommissionSnapshotGapPreview");
const legacySnapshotGapEnd = commerceApi.indexOf("/**\n * Owner-only view of Budget Surplus", legacySnapshotGapStart + 1);
const legacySnapshotGapHandler = legacySnapshotGapStart >= 0
  ? commerceApi.slice(legacySnapshotGapStart, legacySnapshotGapEnd > legacySnapshotGapStart ? legacySnapshotGapEnd : undefined)
  : "";
if (!legacySnapshotGapHandler.includes('createServerFn({ method: "GET" })') ||
    !legacySnapshotGapHandler.includes("canReadBudgetSurplus(actor.id, ownerId)") ||
    !legacySnapshotGapHandler.includes("commission_snapshot_required=0") ||
    !legacySnapshotGapHandler.includes("LIMIT ? OFFSET ?") ||
    !legacySnapshotGapHandler.includes('snapshotProvenance: "legacy_unknown"') ||
    !legacySnapshotGapHandler.includes("commissionRecalculated: false as const") ||
    !legacySnapshotGapHandler.includes("cashCollectedMinor: null") ||
    legacySnapshotGapHandler.includes("customer_phone") ||
    legacySnapshotGapHandler.includes("delivery_address") ||
    /INSERT INTO|UPDATE\s+orders|DELETE FROM/.test(legacySnapshotGapHandler)) {
  failures.push("Legacy snapshot gap review must be owner-only, paginated, read-only, privacy-minimized, and must not recalculate or settle historical orders");
}

const buyerPaidMigration = read("migrations/0153_buyer_paid_commission_order_snapshot.sql");
const buyerPaidMigrationTest = read("tests/buyer-paid-commission-order-snapshot-migration.test.ts");
if (!buyerPaidMigration.includes("trg_orders_fulfillment_requires_buyer_commission_snapshot") ||
    !buyerPaidMigration.includes("NEW.status='fulfilled'") ||
    !buyerPaidMigrationTest.includes("database fulfillment guard independently validates the complete buyer-paid snapshot") ||
    !buyerPaidMigrationTest.includes("buyer-fee-fulfillment-corrupt")) {
  failures.push("Buyer-paid commission snapshot must be enforced by a database-level fulfillment guard with valid, legacy, and corrupted-row tests");
}

const persistedRestatementStart = commerceApi.indexOf("export const createOwnerCommissionRateRestatementPreview");
const persistedRestatementEnd = commerceApi.indexOf("export const getOwnerCommissionRateRestatementBatchPreview", persistedRestatementStart + 1);
const persistedRestatementHandler = persistedRestatementStart >= 0
  ? commerceApi.slice(persistedRestatementStart, persistedRestatementEnd > persistedRestatementStart ? persistedRestatementEnd : undefined)
  : "";
if (!persistedRestatementHandler.includes('createServerFn({ method: "POST" })') ||
    !persistedRestatementHandler.includes("canReadBudgetSurplus(actor.id, ownerId)") ||
    !persistedRestatementHandler.includes('source.order_status !== "fulfilled"') ||
    !persistedRestatementHandler.includes('["eligible", "held", "payable", "paid"].includes(source.allocation_status)') ||
    !persistedRestatementHandler.includes("await db.batch(statements)") ||
    !persistedRestatementHandler.includes("INSERT INTO commission_rate_restatement_previews") ||
    !persistedRestatementHandler.includes("commission_rate_restatement_preview_components") ||
    !persistedRestatementHandler.includes("financialWritesPerformed: false as const") ||
    !persistedRestatementHandler.includes("cashCollectedMinor: null") ||
    persistedRestatementHandler.includes("INSERT INTO commission_allocations") ||
    persistedRestatementHandler.includes("INSERT INTO commission_reserves") ||
    persistedRestatementHandler.includes("INSERT INTO association_pool_rewards") ||
    persistedRestatementHandler.includes("INSERT INTO referral_tree_rewards") ||
    persistedRestatementHandler.includes("DELETE FROM")) {
  failures.push("Persisted historical restatement preview must be owner-only, idempotent, atomic, and restricted to immutable preview rows without posting receivables or beneficiary/cash entries");
}

const singleRestatementStart = commerceApi.indexOf("export const getOwnerCommissionRateRestatementPreview");
const singleRestatementEnd = commerceApi.indexOf("export const createOwnerCommissionRateRestatementPreview", singleRestatementStart + 1);
const singleRestatementHandler = singleRestatementStart >= 0
  ? commerceApi.slice(singleRestatementStart, singleRestatementEnd > singleRestatementStart ? singleRestatementEnd : undefined)
  : "";
if (!singleRestatementHandler.includes('createServerFn({ method: "GET" })') ||
    !singleRestatementHandler.includes("canReadBudgetSurplus(actor.id, ownerId)") ||
    !singleRestatementHandler.includes('source.order_status !== "fulfilled"') ||
    !singleRestatementHandler.includes('["eligible", "held", "payable", "paid"].includes(source.allocation_status)') ||
    /INSERT INTO|DELETE FROM/.test(singleRestatementHandler) || singleRestatementHandler.includes("UPDATE ")) {
  failures.push("Single-allocation historical restatement preview must be owner-only, fulfilled-order-only, finalized-allocation-only, and read-only");
}

const batchRestatementStart = commerceApi.indexOf("export const getOwnerCommissionRateRestatementBatchPreview");
const batchRestatementEnd = commerceApi.indexOf("export const ", batchRestatementStart + 1);
const batchRestatementHandler = batchRestatementStart >= 0
  ? commerceApi.slice(batchRestatementStart, batchRestatementEnd > batchRestatementStart ? batchRestatementEnd : undefined)
  : "";
const commerceSecurityTests = read("tests/commerce-security.test.ts");
if (!batchRestatementHandler.includes('createServerFn({ method: "GET" })') ||
    !batchRestatementHandler.includes("canReadBudgetSurplus(actor.id, ownerId)") ||
    !batchRestatementHandler.includes("LIMIT ? OFFSET ?") ||
    !batchRestatementHandler.includes("row.order_status !== \"fulfilled\"") ||
    !batchRestatementHandler.includes("cashCollectedMinor: null") ||
    !batchRestatementHandler.includes('buyerReceivableCreatedByPreviewMinor: "0"') ||
    !batchRestatementHandler.includes('beneficiaryPayableCreatedByPreviewMinor: "0"') ||
    !batchRestatementHandler.includes("writesPerformed: false as const") ||
    !batchRestatementHandler.includes("receivablePostingEnabled: false as const") ||
    !batchRestatementHandler.includes("settlementEnabled: false as const") ||
    /INSERT INTO|UPDATE\s+commission_|DELETE FROM/.test(batchRestatementHandler) ||
    !commerceSecurityTests.includes("historical batch restatement preview is owner-only, paginated, and never posts financial entries")) {
  failures.push("Historical commission restatement batch preview must be owner-only, paginated, read-only, and explicit that cash/receivables/settlement are not posted");
}

const ownerSurplusStart = commerceApi.indexOf("export const getOwnerBudgetSurplusLedger");
const ownerSurplusEnd = commerceApi.indexOf("export const ", ownerSurplusStart + 1);
const ownerSurplusHandler = ownerSurplusStart >= 0
  ? commerceApi.slice(ownerSurplusStart, ownerSurplusEnd > ownerSurplusStart ? ownerSurplusEnd : undefined)
  : "";
const developerRoute = read("src/routes/developer.tsx");
if (!ownerSurplusHandler.includes("COUNT(*) AS entries") ||
    ownerSurplusHandler.includes("SUM(amount_minor)") ||
    !ownerSurplusHandler.includes("CAST(amount_minor AS TEXT) AS amount_minor") ||
    developerRoute.includes("Intl.NumberFormat") ||
    developerRoute.includes("formatMinor(") ||
    developerRoute.includes("entry.amount_minor.toLocaleString") ||
    !developerRoute.includes("entry.amount_minor} {entry.currency}") ||
    !developerRoute.includes("وحدة صغرى") ||
    !developerRoute.includes("دقة الوحدات الصغرى التاريخية")) {
  failures.push("Owner Budget Surplus must not aggregate or format historical minor units without immutable currency precision provenance");
}

const restatementCurrencySummary = read("src/lib/commerce/commission-restatement-batch-summary.ts");
if (!batchRestatementHandler.includes("summarizeCommissionRestatementRowsByCurrency") ||
    !batchRestatementHandler.includes("monetaryTotalsAvailable: false as const") ||
    !restatementCurrencySummary.includes("minorUnitTotalsAvailable: false as const") ||
    !restatementCurrencySummary.includes('precisionProvenance: "legacy_unknown"') ||
    batchRestatementHandler.includes("grossMinor +=") ||
    batchRestatementHandler.includes("sourceCommissionMinor +=") ||
    batchRestatementHandler.includes("targetCommissionMinor +=") ||
    batchRestatementHandler.includes("totalDeltaMinor +=")) {
  failures.push("Historical commission batch preview must not aggregate minor units without immutable currency precision provenance");
}

const idempotencyMigration = read("migrations/0060_order_request_idempotency.sql");
const identityComparisons = [
  "stored.product_id === request.productId",
  "stored.customer_name === request.customerName",
  "stored.customer_phone === request.phone",
  "stored.delivery_address === request.address",
  "stored.quantity === request.quantity",
  "stored.referral_code === request.referralCode",
  "stored.customer_user_id === request.customerUserId",
  "stored.stockout_route_id === request.stockoutRouteId",
];
if (!orderHandler.includes("مفتاح المحاولة مرتبط بطلب أو رحلة ببيانات مختلفة؛ لم يتم إنشاء طلب جديد") ||
    !orderHandler.includes("if (!sameRequest) return { ok: false as const, message:") ||
    !orderHandler.includes("مفتاح المحاولة مرتبط بطلب ببيانات مختلفة؛ لم يتم إنشاء طلب جديد")) {
  failures.push("Both prior-order and concurrent-retry payload conflicts must tell users not to start a new attempt until the prior order is reviewed");
}

if (!orderHandler.includes("idempotencyKey: z.string().uuid()") ||
    !idempotencyMigration.includes("ALTER TABLE orders ADD COLUMN idempotency_key TEXT") ||
    !idempotencyMigration.includes("CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key") ||
    !identityComparisons.every((comparison) => orderIdentityHelper.includes(comparison))) {
  failures.push("Order retry keys must be unique, persisted, and accepted only when the retry matches the original customer and complete order payload");
}
if (!home.includes("const orderIdempotencyKey = useRef<string | null>(null)") ||
    !home.includes("const idempotencyKey = orderIdempotencyKey.current ?? crypto.randomUUID()") ||
    !home.includes("idempotencyKey,")) {
  failures.push("The storefront must reuse the same idempotency key for retries of one order submission");
}

const orderSubmitStart = home.indexOf("async function handleOrder");
const orderSubmitEnd = home.indexOf("\n  return (", orderSubmitStart + 1);
const orderSubmitHandler = orderSubmitStart >= 0
  ? home.slice(orderSubmitStart, orderSubmitEnd > orderSubmitStart ? orderSubmitEnd : undefined)
  : "";
const orderSuccessBranch = orderSubmitHandler.indexOf("if (result.ok) {");
const orderKeyClear = orderSubmitHandler.indexOf("orderIdempotencyKey.current = null;", orderSuccessBranch);
const orderFailureBranch = orderSubmitHandler.indexOf("else setMessage(result.message)");
const orderCatchBranch = orderSubmitHandler.indexOf("catch (error)");
if (orderSuccessBranch < 0 ||
    orderKeyClear < orderSuccessBranch ||
    (orderFailureBranch >= 0 && orderKeyClear > orderFailureBranch) ||
    (orderCatchBranch >= 0 && orderSubmitHandler.slice(orderCatchBranch).includes("orderIdempotencyKey.current = null;"))) {
  failures.push("The storefront must clear an order retry key only after a confirmed success, preserving it after ambiguous failures and rejected responses");
}
if (!home.includes("if (orderIdempotencyKey.current !== null)") ||
    !home.includes("setMessage(\"لم يتم تأكيد نتيجة الطلب بعد. أعد المحاولة من نفس النموذج قبل بدء طلب جديد.\")")) {
  failures.push("The storefront must not discard an unresolved order form and its retry key before the order outcome is confirmed");
}

if (!home.includes('window.sessionStorage.setItem("swenetr-pending-order-key", idempotencyKey)') ||
    !home.includes('window.sessionStorage.setItem("swenetr-pending-order-product", selectedProduct.id)') ||
    !home.includes('window.sessionStorage.getItem("swenetr-pending-order-key")') ||
    !home.includes('window.sessionStorage.getItem("swenetr-pending-order-product")') ||
    !home.includes('window.sessionStorage.removeItem("swenetr-pending-order-key")') ||
    !home.includes('window.sessionStorage.removeItem("swenetr-pending-order-product")')) {
  failures.push("The storefront must persist only the pending order key and product ID for same-tab reload recovery, and clear them only after confirmed success");
}
if (home.includes('sessionStorage.setItem("swenetr-pending-order-customer') ||
    home.includes('sessionStorage.setItem("swenetr-pending-order-phone') ||
    home.includes('sessionStorage.setItem("swenetr-pending-order-address')) {
  failures.push("Pending order recovery must not persist customer personal details in session storage");
}

const pendingKeyWrite = home.indexOf('window.sessionStorage.setItem("swenetr-pending-order-key", idempotencyKey)');
const orderSubmit = home.indexOf("await placeOrder({", pendingKeyWrite);
const confirmedSuccess = home.indexOf("if (result.ok)", orderSubmit);
const pendingKeyClear = home.indexOf('window.sessionStorage.removeItem("swenetr-pending-order-key")', confirmedSuccess);
const pendingProductClear = home.indexOf('window.sessionStorage.removeItem("swenetr-pending-order-product")', confirmedSuccess);
if (pendingKeyWrite < 0 || orderSubmit < pendingKeyWrite || confirmedSuccess < orderSubmit ||
    pendingKeyClear < confirmedSuccess || pendingProductClear < confirmedSuccess ||
    !home.includes('products.find((product) => product.id === savedProductId)') ||
    !home.includes("startTransition(() => {\n        setHasOrderIdempotencyKey(true);")) {
  failures.push("Pending order recovery must restore the matching product and key, and only clear persisted recovery state after the server confirms success");
}

if (!home.includes("pendingOrderProductId.current !== null && pendingOrderProductId.current !== selectedProduct.id") ||
    !home.includes("هناك محاولة طلب سابقة مرتبطة بمنتج آخر ولم تُحسم نتيجتها") ||
    !home.includes("if (pendingOrderProductId.current === null)")) {
  failures.push("A pending idempotency key must remain bound to its original product and must not be reused for a different product");
}

const productBindingWrite = home.indexOf('window.sessionStorage.setItem("swenetr-pending-order-product", selectedProduct.id)');
const retryKeyWrite = home.indexOf('window.sessionStorage.setItem("swenetr-pending-order-key", idempotencyKey)');
if (productBindingWrite < 0 || retryKeyWrite < 0 || productBindingWrite > retryKeyWrite) {
  failures.push("Persist the original product binding before persisting the pending order retry key");
}

if (!home.includes("if the retry key cannot survive a refresh") ||
    !home.includes("setBusy(false);") ||
    !home.includes("لم نرسل الطلب") ||
    !home.includes("orderIdempotencyKey.current = null;") ||
    !home.includes("pendingOrderProductId.current = null;") ||
    !home.includes('window.sessionStorage.removeItem("swenetr-pending-order-product")')) {
  failures.push("Order submission must fail closed and clear the unsent attempt when session storage cannot persist the idempotency key");
}

const statusStart = commerceApi.indexOf("export const updateOrderStatus");
const statusEnd = commerceApi.indexOf("export const ", statusStart + 1);
const statusHandler = statusStart >= 0
  ? commerceApi.slice(statusStart, statusEnd > statusStart ? statusEnd : undefined)
  : "";
if (!statusHandler.includes("merchant_id=?") ||
    !fulfillmentTransitionWriter.includes("status='accepted'") ||
    !statusHandler.includes("cancelMerchantOrderAtomically") ||
    !orderCancellation.includes("status IN ('pending','accepted')") ||
    !orderCancellation.includes("o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments") ||
    !orderCancellation.includes("AND changes()=1") ||
    !orderCancellation.includes("results[0]?.meta?.changes") ||
    !orderCancellation.includes("hasCommittedCancellation(db, orderId, merchantId)")) {
  failures.push("Order status updates must be merchant-scoped, state-checked, idempotently audited, and restore only unadjusted quantity after a successful cancellation");
}

const fulfillmentTransition = fulfillmentTransitionWriter;
const allocationInsert = allocationInsertPlan;
if (!fulfillmentTransition.includes("UPDATE orders SET status='fulfilled'") ||
    !fulfillmentTransition.includes("EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")) {
  failures.push("Fulfillment must transition only when the matching commission allocation exists");
}

if (!vaultTransitionWriter.includes("UPDATE orders SET status='fulfilled'") ||
    !vaultTransitionWriter.includes("EXISTS (SELECT 1 FROM commission_pending_vault") ||
    !fulfillmentHandler.includes("const fulfilledEventIndex=statements.length") ||
    !fulfillmentHandler.includes("const guardIndex=statements.length") ||
    !fulfillmentHandler.includes("const requiredChangeIndexes=[0,1,fulfilledEventIndex,guardIndex") ||
    !fulfillmentHandler.includes("requiredChangeIndexes.some(index => { const changes=Number(results[index]?.meta?.changes ?? Number.NaN); return index===0 ? changes<1 : changes!==1; })") ||
    !fulfillmentHandler.includes("const batchResultInvalid=!Array.isArray(results)") ||
    !fulfillmentHandler.includes("await db.batch(statements as never)") ||
    !vaultFulfillmentGuard.includes("event_type,note,actor_user_id") ||
    !vaultFulfillmentGuard.includes("v.state='policy_review'")) {
  failures.push("Fulfillment must verify the accepted-to-fulfilled transition, visible fulfillment event and pending-vault terminal guard inside the same atomic D1 batch");
}

const routeEvidenceMigration = read("migrations/0120_stockout_route_order_evidence.sql");
const fulfilledEvidenceTrigger = routeEvidenceMigration.slice(
  routeEvidenceMigration.indexOf("CREATE TRIGGER IF NOT EXISTS trg_stockout_route_fulfilled_evidence_valid_insert"),
  routeEvidenceMigration.indexOf("CREATE TRIGGER IF NOT EXISTS trg_stockout_route_fulfilled_evidence_immutable"),
);
if (!routeFulfilledEvidenceWriter.includes("INSERT INTO stockout_route_fulfilled_evidence") ||
    !routeFulfilledEvidenceWriter.includes("o.status='fulfilled'") ||
    !routeFulfilledEvidenceWriter.includes("o.merchant_id=i.receiving_merchant_id") ||
    !routeFulfilledEvidenceWriter.includes("o.product_id=i.receiving_product_id") ||
    !routeFulfilledEvidenceWriter.includes("a.id=? AND a.order_id=o.id") ||
    !fulfilledEvidenceTrigger.includes("c.verification_status = 'verified'") ||
    !fulfilledEvidenceTrigger.includes("a.id = NEW.allocation_id") ||
    !fulfilledEvidenceTrigger.includes("o.merchant_id = i.receiving_merchant_id") ||
    !fulfilledEvidenceTrigger.includes("o.product_id = i.receiving_product_id") ||
    !fulfillmentAtomicPlan.includes("buildRouteFulfilledEvidenceStatement") ||
    !terminalFulfillmentGuardWriter.includes("fe.allocation_id=a.id") ||
    !terminalFulfillmentGuardWriter.includes("fe.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i WHERE i.order_id=o.id)")) {
  failures.push("Routed order fulfillment must persist verified evidence for the exact route intent, receiving merchant/product, and commission allocation, or roll back");
}
const acceptedMerchantOrderGuard = /WHERE EXISTS\s*\(\s*SELECT 1 FROM orders WHERE id=\?\s+AND merchant_id=\?\s+AND status='accepted'/i.test(allocationInsert);
const commissionBasisGuard = /commission_basis_minor\s*=\s*\?/i.test(allocationInsert);
const duplicateAllocationGuard = /NOT EXISTS\s*\(\s*SELECT 1 FROM commission_allocations WHERE order_id=\?\s*\)/i.test(allocationInsert);
if (!acceptedMerchantOrderGuard || !commissionBasisGuard || !duplicateAllocationGuard) {
  failures.push("Commission allocation creation must require an accepted merchant-owned order with a matching commission basis and prevent duplicate ledger entries");
}
const registerStart = commerceApi.indexOf("export const registerAccount");
const loginStart = commerceApi.indexOf("export const loginAccount");
const registerHandler = registerStart >= 0 && loginStart > registerStart
  ? commerceApi.slice(registerStart, loginStart)
  : "";
const registrationStatementListStart = registerHandler.indexOf("const statements = [");
const registrationBatchCall = registerHandler.indexOf("await db.batch(statements)");
const registrationStatements = registrationStatementListStart >= 0 && registrationBatchCall > registrationStatementListStart
  ? registerHandler.slice(registrationStatementListStart, registrationBatchCall)
  : "";
if (!registrationStatements.includes('INSERT INTO users (id,full_name,email,password_hash,password_salt,role)') ||
    !registrationStatements.includes('INSERT INTO sessions (id,user_id,expires_at)') ||
    !/\.bind\(\s*id\s*,\s*data\.fullName\s*,\s*email\s*,\s*hash\s*,\s*salt\s*,\s*data\.role\s*\)/.test(registrationStatements) ||
    !/\.bind\(\s*token\s*,\s*id\s*\)/.test(registrationStatements) ||
    !registerHandler.includes("await db.batch(statements)") ||
    registerHandler.indexOf("setSessionCookie(token, 60 * 60 * 24 * 30)") < registrationBatchCall) {
  failures.push("Account creation and initial session must be assembled into one atomic D1 batch, with the session cookie issued only after the batch succeeds");
}

if (!commerceApi.includes('digestKey("order:" + ip)')) {
  failures.push("src/lib/api/order.functions.ts is missing: public order rate limiting");
}
if (!commerceApi.includes('digestKey("public-message:" + ip)')) {
  failures.push("src/lib/api/public-message.functions.ts is missing: public message rate limiting");
}

const publicMessageStart = commerceApi.indexOf("export const submitPublicMessage");
const publicMessageEnd = commerceApi.indexOf("export const getPublicStats", publicMessageStart + 1);
const publicMessageHandler = publicMessageStart >= 0
  ? commerceApi.slice(publicMessageStart, publicMessageEnd > publicMessageStart ? publicMessageEnd : undefined)
  : "";
if (!publicMessageHandler.includes("ip=requestIp();") ||
    !publicMessageHandler.includes('if (!ip) return { ok: false as const') ||
    !publicMessageHandler.includes('digestKey("public-message:" + ip)') ||
    !publicMessageHandler.includes("incrementRateLimit(db, rateKey) > 5")) {
  failures.push("Public contact/suggestion submissions must fail closed without a verified client IP and enforce the intended rate limit");
}
if (!requestSecurity.includes("export async function incrementRateLimit")) {
  failures.push("src/lib/server/request-security.server.ts is missing: shared rate-limit helper");
}
if (!requestSecurity.includes("export function requestIp(): string | null") || requestSecurity.includes('"unknown-ip"')) {
  failures.push("src/lib/server/request-security.server.ts must not use a shared fallback IP rate-limit bucket");
}
if ((commerceApi.match(/if \(!ip\) return \{ ok: false as const/g) ?? []).length < 4) {
  failures.push("Domain API handlers must fail closed when client IP is unavailable on rate-limited endpoints");
}

const appRoute = read("src/routes/app.tsx");
if (!appRoute.includes('<Navigate to="/dashboard" />')) {
  failures.push("The generic /app template must not be exposed; redirect it to the SWENETR dashboard");
}

const loginRoute = read("src/routes/login.tsx");
if (!loginRoute.includes('result.user.role === "merchant" ? "/dashboard" : result.user.role === "customer" ? "/account" : "/"')) {
  failures.push("Successful login must route merchants to the dashboard and customer/supplier accounts to the public home");
}
if (!loginRoute.includes('r.user.role === "merchant" ? "/dashboard" : r.user.role === "customer" ? "/account" : "/"')) {
  failures.push("An already-authenticated account must be redirected according to its role too");
}
const tahawyAggregationApi = read("src/lib/api/tahawy.functions.ts");
const associationAggregationBoundary = read("migrations/0311_association_rewards_excluded_from_tahawy_aggregation.sql");
if (tahawyAggregationApi.includes('"association_reward_tahawy"') ||
    !tahawyAggregationApi.includes("e.component IN ('vertical','horizontal')") ||
    !associationAggregationBoundary.includes("NEW.source_entitlement_type='association_reward_tahawy'") ||
    !associationAggregationBoundary.includes("Association rewards remain in the independent Association ledger")) {
  failures.push("Association rewards must remain in their independent ledger and must never enter the TAHAWY aggregation source book");
}

const dashboardRoute = read("src/routes/dashboard.tsx");
if (!/if\s*\(\s*d\.user\.role\s*!==\s*"merchant"\s*\)\s*\{\s*window\.location\.replace\("\/"\)\s*;\s*return\s+false\s*;\s*\}/s.test(dashboardRoute)) {
  failures.push("The merchant dashboard must redirect authenticated customer/supplier accounts to the public home");
}

const publicStatsStart = commerceApi.indexOf("export const getPublicStats");
const publicStatsHandler = publicStatsStart >= 0
  ? commerceApi.slice(publicStatsStart, commerceApi.indexOf("export const ", publicStatsStart + 1) > publicStatsStart
      ? commerceApi.indexOf("export const ", publicStatsStart + 1)
      : undefined)
  : "";
if (!publicStatsHandler.includes("COUNT(*)") ||
    !publicStatsHandler.includes("AS registrations") ||
    !publicStatsHandler.includes("AS products") ||
    !publicStatsHandler.includes("AS orders") ||
    !publicStatsHandler.includes("AS completed") ||
    ["email", "full_name", "phone", "address", "customer_name", "customer_phone"].some((field) => publicStatsHandler.includes(field))) {
  failures.push("Public network counters must expose aggregate counts only, never personal or order-level fields");
}

const meta = JSON.parse(read("src/app-meta.json"));
for (const field of ["og_title", "og_description", "favicon_url", "marketplace_cover_url"]) {
  if (typeof meta[field] !== "string" || meta[field].trim() === "") {
    failures.push(`src/app-meta.json must define ${field}`);
  }
}

const createProductStart = commerceApi.indexOf("export const createProduct");
const createProductEnd = commerceApi.indexOf("export const deleteMerchantProduct", createProductStart + 1);
const createProductHandler = createProductStart >= 0
  ? commerceApi.slice(createProductStart, createProductEnd > createProductStart ? createProductEnd : undefined)
  : "";
const usesApprovedCurrencyPrecision = commerceApi.includes('from "../commerce/major-to-minor-units"') &&
  createProductHandler.includes("majorToMinorUnits(data.price, currencyDefinition.minor_unit_precision)") &&
  createProductHandler.includes("currencyDefinition.minor_unit_precision") &&
  createProductHandler.includes("currencyDefinition.id") &&
  createProductHandler.includes("if (priceMinor < 1)") &&
  createProductHandler.includes("currency_definition_registry_current") &&
  createProductHandler.includes("d.approval_status='approved'");
if (!usesApprovedCurrencyPrecision) {
  failures.push("Product create/repricing must use the approved currency-definition precision and decimal-safe major-to-minor conversion, not a hard-coded two-decimal assumption");
}


const localD1Harness = read("scripts/test-d1-local.sh");
const localD1Config = read("wrangler.d1-test.jsonc");
const usesPinnedLocalWrangler =
  localD1Harness.includes('CONFIG="wrangler.d1-test.jsonc"') &&
  localD1Harness.includes('DATABASE="swenetr-d1-test-only"') &&
  localD1Harness.includes('WRANGLER_ENTRY="$PROJECT_ROOT/node_modules/wrangler/bin/wrangler.js"') &&
  localD1Harness.includes('wrangler() { node "$WRANGLER_ENTRY" "$@"; }') &&
  localD1Harness.includes("command -v node") &&
  localD1Harness.includes("database_id") &&
  localD1Harness.includes("00000000-0000-0000-0000-000000000000") &&
  localD1Harness.includes('case "$arg" in') &&
  localD1Harness.includes("--remote*|--preview*") &&
  localD1Harness.includes('if [[ "$has_local" -ne 1 ]]') &&
  localD1Harness.includes("Every D1 query must explicitly use --local") &&
  localD1Harness.includes('wrangler d1 execute "$database" "${args[@]}" --persist-to "$PERSIST"') &&
  localD1Harness.includes('migrations apply "$DATABASE" --local --config "$CONFIG"') &&
  localD1Harness.includes('migrations list "$DATABASE" --local --config "$CONFIG"') &&
  localD1Harness.includes("WRANGLER_COMMAND='wrangler d1 '") &&
  localD1Harness.includes('grep -F "$WRANGLER_COMMAND" "$0" | grep -v "WRANGLER_COMMAND=" | grep -Fv \'d1 execute "$database"\' | grep -Ev -- \'--local\'') &&
  localD1Harness.includes('grep -F "$WRANGLER_COMMAND" "$0" | grep -v "WRANGLER_COMMAND=" | grep -Eq -- \'--remote|--preview\'') &&
  !localD1Harness.includes("bun run wrangler");
const usesIsolatedLocalD1Config =
  localD1Config.includes('"name": "swenetr-d1-test-only"') &&
  localD1Config.includes('"database_name": "swenetr-d1-test-only"') &&
  localD1Config.includes('"database_id": "00000000-0000-0000-0000-000000000000"');
if (!usesPinnedLocalWrangler || !usesIsolatedLocalD1Config) {
  failures.push("Local D1 test harness must use pinned Wrangler under Node.js, require --local for every query, reject remote/preview flags, and fail closed on the isolated test database");
}

if (failures.length > 0) {
  console.error("SWENETR adaptation contract failed:\n");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("SWENETR commerce-route adaptation check passed.");

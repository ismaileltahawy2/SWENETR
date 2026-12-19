import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { calculateMerchantListedOrderPrice } from "../src/lib/commerce/merchant-listed-price";
import { calculateBuyerPaidCommissionOrderPrice } from "../src/lib/commerce/buyer-paid-commission-pricing";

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
const api = [
  ...DOMAIN_API_FILES.flatMap((file) => [
    readFileSync(new URL(`../src/lib/api/${file}`, import.meta.url), "utf8"),
    ...(file === "order-fulfillment.functions.ts"
      ? [
          readFileSync(new URL("../src/lib/api/order-acceptance.functions.ts", import.meta.url), "utf8"),
          readFileSync(new URL("../src/lib/api/order-cancellation.functions.ts", import.meta.url), "utf8"),
          readFileSync(new URL("../src/lib/commerce/order-fulfillment-transition-writer.ts", import.meta.url), "utf8"),
        ]
      : []),
  ]),
  readFileSync(new URL("../src/lib/server/identity-context.server.ts", import.meta.url), "utf8"),
  readFileSync(new URL("../src/lib/server/request-security.server.ts", import.meta.url), "utf8"),
].join("\n");
const sameOrigin = readFileSync(new URL("../src/lib/server/same-origin.server.ts", import.meta.url), "utf8");
const storefront = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
const orderPlacementIdempotency = readFileSync(new URL("../src/lib/commerce/order-placement-idempotency.ts", import.meta.url), "utf8");
const orderReferralChannelAvailability = readFileSync(new URL("../src/lib/commerce/order-referral-channel-availability-loader.ts", import.meta.url), "utf8");
const registrationReferralCommand = readFileSync(new URL("../src/lib/commerce/registration-referral-command.ts", import.meta.url), "utf8");
const routeFulfilledEvidenceWriter = readFileSync(new URL("../src/lib/commerce/route-fulfilled-evidence-writer.ts", import.meta.url), "utf8");
const terminalFulfillmentGuardWriter = readFileSync(new URL("../src/lib/commerce/terminal-fulfillment-guard-writer.ts", import.meta.url), "utf8");
const commissionComponentAccrualWriter = readFileSync(new URL("../src/lib/commerce/commission-component-accrual-writer.ts", import.meta.url), "utf8");
const orderFulfillmentAtomicStatementPlan = readFileSync(new URL("../src/lib/commerce/order-fulfillment-atomic-statement-plan.ts", import.meta.url), "utf8");
const settlementMaterializationVerifier = readFileSync(new URL("../src/lib/commerce/referral-settlement-materialization-verifier.ts", import.meta.url), "utf8");
const referralV2FulfillmentEvidenceLoader = readFileSync(new URL("../src/lib/commerce/referral-v2-fulfillment-evidence-loader.ts", import.meta.url), "utf8");
const referralV2FulfillmentEvidencePlan = readFileSync(new URL("../src/lib/commerce/referral-v2-fulfillment-evidence-plan.ts", import.meta.url), "utf8");
const FULFILLMENT_SUPPORT_FILES = [
  "commission-allocation.ts",
  "commission-allocation-insert-plan.ts",
  "commission-fulfillment-plan.ts",
  "commission-allocation-insert-plan.ts",
  "order-fulfillment-atomic-statement-plan.ts",
  "commission-allocated-event-writer.ts",
  "referral-commission-reserve-writer.ts",
  "terminal-fulfillment-guard-writer.ts",
  "association-fulfillment-plan.ts",
  "fulfilled-order-replay-integrity-reader.ts",
  "association-reward-replay-reader.ts",
  "association-reward-replay-validator.ts",
  "fulfilled-order-replay-allocation-reader.ts",
];
const fulfillmentSupport = FULFILLMENT_SUPPORT_FILES.map((file) =>
  readFileSync(new URL(`../src/lib/commerce/${file}`, import.meta.url), "utf8"),
).join("\\n");


function extractPreparedSql(source: string): string[] {
  return [...source.matchAll(/db\.prepare\("([^"]*)"\)/g)].map((match) => match[1]);
}

test("order transitions are enforced by the server and event writes are conditional", () => {
  expect(api).toContain("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'");
  expect(api).toContain("buildOrderVaultFulfillmentTransition");
  expect(api).toContain("status IN ('pending','accepted')");
  expect(api).toContain("WHERE changes()=1");
  expect(api).toContain("UPDATE products SET stock=stock+(SELECT o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) FROM orders o WHERE o.id=? AND o.status='cancelled')");
  expect(api).toContain("buildCommissionPendingVaultAnchorStatement");
});
test("order placement rejects unsafe stored prices and multiplication overflow", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("!Number.isSafeInteger(product.price_minor) || product.price_minor < 1");
  expect(handler).toContain("!Number.isSafeInteger(product.stock) || product.stock < data.quantity");
  expect(handler).toContain("isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)");
  expect(handler).toContain("const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0");
  expect(handler).toContain("calculateMerchantListedOrderPrice(product.price_minor, data.quantity)");
  expect(handler).toContain("const merchantGrossUnitMinor = orderPrice.merchantUnitGrossMinor;");
  expect(handler).toContain("const merchantGrossTotalMinor = orderPrice.merchantGrossTotalMinor;");
  expect(handler).toContain("const commissionBasis = commissionLaunchEnabled ? merchantGrossTotalMinor : 0;");
  expect(handler).toContain("snapshotCommissionOrderPayers({");
  expect(handler).toContain("buyerCommissionPrice.grossSaleMinor !== merchantGrossTotalMinor");
  expect(handler).toContain("!Number.isSafeInteger(merchantGrossTotalMinor) || merchantGrossTotalMinor < 1");
  expect(handler).toContain("payerTahawyOrderSnapshot?.buyerCommissionTahawy");
  expect(handler).toContain("payerTahawyOrderSnapshot?.sellerCommissionTahawy");
  expect(handler).toContain("buyerCommissionPrice?.buyerCommissionMinor");
  expect(handler).toContain("buyerCommissionPrice?.sellerCommissionMinor");
  expect(handler).toContain("buyerCommissionPrice?.buyerPayableTotalMinor");
  expect(handler).toContain("buyerCommissionPrice?.sellerNetMinor");
  expect(handler).toContain("commission_snapshot_required,commission_policy_version");
  expect(handler).toContain("buyer_payable_total_minor");
  expect(handler).toContain("total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status");
  expect(handler).toContain("catch {");
  expect(handler).toContain("!Number.isSafeInteger(merchantGrossTotalMinor) || merchantGrossTotalMinor < 1");

  // Exercise the merchant-gross helper and the separate buyer-fee helper used by placeOrder.
  // Neither calculation uses the legacy included-price helper.
  expect(calculateMerchantListedOrderPrice(50_000, 3)).toEqual({
    merchantUnitGrossMinor: 50_000,
    merchantGrossTotalMinor: 150_000,
    baseUnitMinor: 50_000,
    payableUnitMinor: 50_000,
    quantity: 3,
    commissionBasisMinor: 150_000,
    payableTotalMinor: 150_000,
  });
  expect(() => calculateMerchantListedOrderPrice(Number.MAX_SAFE_INTEGER, 2)).toThrow();
  expect(() => calculateMerchantListedOrderPrice(0, 1)).toThrow();
  expect(() => calculateMerchantListedOrderPrice(100, 0)).toThrow();
  expect(calculateBuyerPaidCommissionOrderPrice(50_000, 1).buyerCommissionMinor).toBe(625);
  expect(calculateBuyerPaidCommissionOrderPrice(50_000, 1).sellerCommissionMinor).toBe(625);
  expect(calculateBuyerPaidCommissionOrderPrice(50_000, 1).buyerPayableTotalMinor).toBe(50_625);
});

test("login and registration use bounded attempt windows", () => {
  expect(api).toContain("datetime('now','-15 minutes')");
  expect(api).toContain("ipAttempts > 30 || accountAttempts > 10");
  expect(api).toContain('digestKey("login-ip:" + ip)');
  expect(api).toContain('digestKey("login-account:" + ip + ":" + data.email.toLowerCase())');
  expect(api).toContain("incrementRateLimit(db, ipRateKey)");
  expect(api).toContain("incrementRateLimit(db, accountRateKey)");
  expect(api).toContain('crypto.subtle.digest("SHA-256"');
});

test("successful login clears only the account limiter, not the shared IP limiter", () => {
  const start = api.indexOf("export const loginAccount");
  const end = api.indexOf("export const logoutAccount", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain('DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run()');
  expect(handler).not.toContain('DELETE FROM rate_limits WHERE rate_key=?").bind(ipRateKey)');
});

test("order placement uses a failing sentinel to roll back stock if the order or creation event is missing", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("let orderId:string,creationEventId:string;");
  expect(handler).toContain("creationEventId=uuid();");
  expect(handler).toContain("WHERE changes()=1");
  expect(handler).toContain("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','تم تسجيل الطلب من واجهة SWENETR' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)");
  expect(handler).toContain("o.commission_snapshot_required=? AND (?=0 OR (o.buyer_payable_total_minor IS NOT NULL AND o.commission_payer_tahawy_snapshot_sha256 IS NOT NULL))");
  expect(handler).toContain("SELECT ?,NULL,'order_creation_guard','' WHERE NOT EXISTS");
  expect(handler).toContain("o.commission_payer_tahawy_snapshot_sha256");
  expect(handler).toContain("JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=?");
  expect(handler).toContain("o.commission_destination_policy_version");
  expect(handler).toContain("bind(creationEventId,orderId,product.owner_id)");
  expect(handler).toContain("لم يتم تأكيد تسجيل الطلب وسجل التدقيق؛ لم نعتبر الطلب ناجحًا.");
});

test("cancellation restores stock only when the order transitions once", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')");
  expect(handler).toContain("AND changes()=1");
  expect(handler).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1");
  // The final sentinel must fail closed unless this attempt wrote the cancellation audit event.
  expect(handler).toContain("WHERE o.id=? AND o.merchant_id=? AND o.status='cancelled' AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents");
  // Assert against the actual SQL argument passed to db.prepare, so failures identify
  // whether extraction failed or the cancellation guard query itself changed.
  const cancellationGuardSql = extractPreparedSql(handler).find((sql) => sql.includes("'cancellation_guard'"));
  expect(cancellationGuardSql).toBeDefined();
  expect(cancellationGuardSql).toContain("SELECT ?,NULL,'cancellation_guard','',? WHERE NOT EXISTS");
  expect(handler).not.toContain("WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='cancelled') AND NOT EXISTS (SELECT 1 FROM order_events WHERE id=?)");
});

test("product prices cannot round down to zero stored minor units", () => {
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const deleteMerchantProduct", start + 1);
  const handler = api.slice(start, end);
  // Product creation uses the shared decimal-safe conversion for both the minimum
  // one-minor-unit guard and the value persisted to the database.
  expect(handler).toContain("majorToMinorUnits(data.price, currencyDefinition.minor_unit_precision)");
  expect(handler).toContain("if (priceMinor < 1)");
  expect(handler).toContain("currencyDefinition.minor_unit_precision < 0");
  expect(handler).toContain("currencyDefinition.minor_unit_precision > 4");
  expect(handler).toContain("majorToMinorUnits(data.price, currencyDefinition.minor_unit_precision)");
});

test("merchant restock is owner-authenticated, idempotent, safe-integer bounded, and recorded atomically", () => {
  const inventory = readFileSync(new URL("../src/lib/api/inventory.functions.ts", import.meta.url), "utf8");
  const start = inventory.indexOf("export const restockMerchantProduct");
  const handler = inventory.slice(start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('actor.role !== "merchant"');
  expect(handler).toContain("data.idempotencyKey");
  expect(handler).toContain("data.quantity");
  expect(handler).toContain("Number.MAX_SAFE_INTEGER - data.quantity");
  expect(handler).toContain("UPDATE products SET stock=stock+?");
  expect(handler).toContain("INSERT INTO merchant_product_restock_events");
  expect(handler).toContain("WHERE changes()=1");
  expect(handler).toContain("WHERE NOT EXISTS (");
  expect(handler).toContain("JOIN merchant_product_restock_event_sequences sequence");
  expect(handler).toContain("event.idempotency_key=?");
  expect(handler).toContain("repeated: true as const");
});

test("new listing stock is recorded as replenishment evidence in the product-creation batch", () => {
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const restockMerchantProduct", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("INSERT INTO products");
  expect(handler).toContain("INSERT INTO merchant_product_restock_events");
  expect(handler).toContain("'new_listing_stock'");
  expect(handler).toContain("await db.batch(statements)");
});

test("fulfilled orders persist one pending commission vault and canonical destination journals", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  const combined = handler + fulfillmentSupport;
  expect(combined).toContain("const mustHoldCommission = true");
  expect(combined).toContain("buildCommissionPendingVaultAnchorStatement");
  expect(combined).toContain("buildOrderVaultFulfillmentTransition");
  expect(combined).toContain("buildCommissionPendingDestinationStatements");
  expect(combined).toContain("buildCommissionPendingTahawyStatements");
  expect(combined).toContain("buildCommissionReferralV4PendingPlan");
  expect(combined).toContain("buildCommissionReferralV4PendingTahawyPlan");
  expect(combined).toContain("await db.batch(statements as never)");
  expect(handler).not.toContain("INSERT INTO commission_allocations");
  expect(handler).not.toContain("INSERT INTO commission_reserves");
});
test("fulfillment fails closed unless vault, destination, referral and TAHAWY evidence reconcile", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end) + fulfillmentSupport;
  const terminalGuard = readFileSync(new URL("../src/lib/commerce/terminal-vault-fulfillment-guard-writer.ts", import.meta.url), "utf8");
  expect(handler).toContain("commission_snapshot_required !== 1");
  expect(handler).toContain("!order.customer_user_id");
  expect(handler).toContain("horizontalReferralEligibilitySnapshotSha256");
  expect(handler).toContain("destinationPlanSha256");
  expect(handler).toContain("effectivePayerSnapshotSha256");
  expect(handler).toContain("buildCommissionPendingVaultAnchorStatement");
  expect(handler).toContain("buildCommissionPendingDestinationStatements");
  expect(handler).toContain("buildCommissionPendingTahawyStatements");
  expect(terminalGuard).toContain("NOT EXISTS (SELECT 1 FROM commission_allocations");
  expect(terminalGuard).toContain("NOT EXISTS (SELECT 1 FROM commission_reserves");
  expect(terminalGuard).toContain("NOT EXISTS (SELECT 1 FROM budget_surplus_entries");
});
test("fulfillment validates the immutable shared commission snapshot before vault creation", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end > start ? end : undefined);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("hasValidBuyerPaidCommissionOrderSnapshot");
  expect(handler).toContain("commission_snapshot_required");
  expect(handler).toContain("commission_payer_rule_version");
  expect(handler).toContain("commission_rate_basis_points");
  expect(handler).toContain("commission_split_rule_version");
  expect(handler).toContain("buyer_payable_total_minor");
  expect(handler).toContain("seller_net_minor");
  expect(handler).toContain("commission_basis_minor");
  expect(handler).toContain("commission_payer_tahawy_rule_version");
  expect(handler).toContain("calculateCommissionMinor(order.commission_basis_minor!)");
  const snapshotValidationIndex = handler.indexOf("hasValidBuyerPaidCommissionOrderSnapshot");
  const vaultWriterIndex = handler.indexOf("buildCommissionPendingVaultAnchorStatement");
  expect(snapshotValidationIndex).toBeGreaterThanOrEqual(0);
  expect(vaultWriterIndex).toBeGreaterThan(snapshotValidationIndex);
});
test("legacy order snapshot gap preview is owner-only, paginated, and read-only", () => {
  const source = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const getOwnerLegacyOrderCommissionSnapshotGapPreview");
  const end = source.indexOf("export const getMyBudgetSurplusCorrectionRequests", start + 1);
  const handler = source.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('createServerFn({ method: "GET" })');
  expect(handler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain("commission_snapshot_required=0");
  expect(handler).toContain("LIMIT ? OFFSET ?");
  expect(handler).toContain("statusCounts");
  expect(handler).toContain('snapshotProvenance: "legacy_unknown"');
  expect(handler).toContain("requiresManualReview");
  expect(handler).toContain("commissionRecalculated: false as const");
  expect(handler).toContain("cashCollectedMinor: null");
  expect(handler).toContain("fulfillmentEnabled: false as const");
  expect(handler).toContain("settlementEnabled: false as const");
  expect(handler).not.toContain("customer_phone");
  expect(handler).not.toContain("delivery_address");
  expect(handler.includes("INSERT INTO")).toBe(false);
  expect(handler.includes("UPDATE orders")).toBe(false);
  expect(handler.includes("DELETE FROM")).toBe(false);
});

test("persisted historical restatement preview writes only immutable preview rows", () => {
  const source = readFileSync(new URL("../src/lib/api/commission.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const createOwnerCommissionRateRestatementPreview");
  const handler = source.slice(start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('createServerFn({ method: "POST" })');
  expect(handler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain('source.order_status !== "fulfilled"');
  expect(handler).toContain('["eligible", "held", "payable", "paid"].includes(source.allocation_status)');
  expect(handler).toContain("calculateCommissionRateRestatementPreview");
  expect(handler).toContain("commission_rate_restatement_preview_components");
  expect(handler).toContain("await db.batch(statements)");
  expect(handler).toContain("commission-rate-restatement-preview:");
  expect(handler).toContain("financialWritesPerformed: false as const");
  expect(handler).toContain("cashCollectedMinor: null");
  expect(handler).toContain('buyerReceivableCreatedMinor: "0"');
  expect(handler).toContain('beneficiaryPayableCreatedMinor: "0"');
  expect(handler).toContain("receivablePostingEnabled: false as const");
  expect(handler).toContain("settlementEnabled: false as const");
  const insertTargets = [...handler.matchAll(/INSERT INTO\s+([a-z_]+)/gi)]
    .map((match) => match[1].toLowerCase())
    .sort();
  expect(insertTargets).toEqual([
    "commission_rate_restatement_preview_components",
    "commission_rate_restatement_previews",
  ]);
  expect(handler).not.toContain("UPDATE ");
  expect(handler).not.toContain("DELETE FROM");
});

test("historical batch restatement preview is owner-only, paginated, and never posts financial entries", () => {
  const source = readFileSync(new URL("../src/lib/api/commission.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const getOwnerCommissionRateRestatementBatchPreview");
  const end = source.indexOf("\nconst uuid = () => crypto.randomUUID();", start + 1);
  const handler = source.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('createServerFn({ method: "GET" })');
  expect(handler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain("LIMIT ? OFFSET ?");
  expect(handler).toContain("row.order_status !== \"fulfilled\"");
  expect(handler).toContain('["eligible", "held", "payable", "paid"].includes(row.allocation_status)');
  expect(handler).toContain("calculateCommissionRateRestatementPreview");
  expect(handler).toContain("alreadyPreviewed");
  expect(handler).toContain('buyerReceivableCreatedByPreviewMinor: "0"');
  expect(handler).toContain("cashCollectedMinor: null");
  expect(handler).toContain('beneficiaryPayableCreatedByPreviewMinor: "0"');
  expect(handler).toContain("writesPerformed: false as const");
  expect(handler).toContain("monetaryTotalsAvailable: false as const");
  expect(handler).toContain("monetaryTotalsUnavailableReason:");
  expect(handler).toContain('precisionProvenance: "legacy_unknown" as const');
  expect(handler).not.toContain("customer_phone");
  expect(handler).not.toContain("delivery_address");
  expect(handler).not.toMatch(/SUM\s*\([^)]*(?:gross_minor|commission_minor|total_delta_minor)/i);
  expect(handler).toContain("collectionEnabled: false as const");
  expect(handler).toContain("settlementEnabled: false as const");
  expect(handler).not.toMatch(/INSERT INTO|UPDATE\s+commission_|DELETE FROM/);
});

test("historical commission restatement preview is owner-only and read-only", () => {
  const start = api.indexOf("export const getOwnerCommissionRateRestatementPreview");
  const end = api.indexOf("export const createOwnerCommissionRateRestatementPreview", start + 1);
  const handler = api.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('createServerFn({ method: "GET" })');
  expect(handler).toContain("SWENETR_OWNER_USER_ID");
  expect(handler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain('source.order_status !== "fulfilled"');
  expect(handler).toContain('["eligible", "held", "payable", "paid"].includes(source.allocation_status)');
  expect(handler).toContain("SELECT a.id,a.order_id,a.currency,a.gross_minor,a.commission_minor,a.commission_rate_rule_version,a.rule_version,a.status AS allocation_status,o.status AS order_status FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.id=?");
  expect(handler).toContain("calculateCommissionRateRestatementPreview");
  expect(handler).not.toMatch(/INSERT INTO|UPDATE\s+commission_|DELETE FROM/);
});

test("canonical identity review is fail-closed and server-authorized", () => {
  const start = api.indexOf("export const reviewCanonicalProductIdentity");
  const end = api.indexOf("export const submitPublicMessage", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("bindings().SWENETR_ADMIN_USER_ID?.trim()");
  expect(handler).toContain("!configuredAdminId || actor.id !== configuredAdminId");
  expect(handler).toContain("UPDATE canonical_product_identities SET verification_status=?");
  expect(handler).toContain("AND verification_status=?");
  expect(handler).toContain("canonical_product_identity_events");
  expect(handler).toContain("let reviewEventId:string,reviewGuardEventId:string;");
  expect(handler).toContain("reviewEventId=uuid();");
  expect(handler).toContain("WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identity_events WHERE id=? AND canonical_product_id=? AND actor_user_id=? AND previous_status=? AND new_status=?)");
  expect(handler).toContain("SELECT ?,?,?,?,?,NULL WHERE NOT EXISTS");
  expect(handler).toContain("تعذر تأكيد مراجعة هوية المنتج وسجل التدقيق؛ لم نعلن نجاح المراجعة.");
  expect(handler).not.toContain("adminUserId: z.string()");
});

test("a supplied referral string is not treated as verified referral attribution", () => {
  const source = readFileSync(new URL("../src/lib/api/order.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const placeOrder");
  const handler = source.slice(start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('(commissionLaunchEnabled && data.referralCode) ? "pending" : "not_applicable"');
  expect(handler).not.toContain("data.referralCode ? \"eligible\"");
  expect(handler).not.toContain("data.referralCode ? \"verified\"");
});

test("TAHAWY aggregation does not derive historical order precision from runtime Intl metadata", () => {
  const start = api.indexOf("export const recordMyTahawyAggregationChoice");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain('if (source.currency !== "EGP")');
  expect(handler).toContain("const sourceMinorDigits = 2;");
  expect(handler).not.toContain("getCurrencyMinorDigits(");
  expect(handler).toContain("source.amount_minor");
});

test("TAHAWY aggregation status is read-only and keeps issuance, settlement, and market trading disabled", () => {
  const start = api.indexOf("export const getMyTahawyAggregationLedgerStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end < 0 ? undefined : end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain('createServerFn({ method: "GET" })');
  expect(handler).toContain("WHERE account_user_id=?");
  expect(handler).toContain("SELECT entry_kind,route_choice,amount_tahawy,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context FROM tahawy_aggregation_book_entries");
  expect(handler).not.toContain("source_entitlement_id");
  expect(handler).not.toContain("full_name");
  expect(handler).not.toContain("email");
  expect(handler).toContain("issuanceEnabled: false as const");
  expect(handler).toContain("liveCurrencySettlementEnabled: false as const");
  expect(handler).toContain("marketTradingEnabled: false as const");
  expect(handler).not.toMatch(/\b(?:INSERT\s+INTO|UPDATE\s+\w+|DELETE\s+FROM)\b/i);
});




test("fulfilled-order retries verify persisted ledgers and never replay fulfillment writes", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  const fulfilledEnd = handler.indexOf('if (order.status !== "accepted")');
  const fulfilledStart = handler.lastIndexOf('if (order.status === "fulfilled")', fulfilledEnd);
  const fulfilledBranch = handler.slice(fulfilledStart, fulfilledEnd);

  expect(fulfilledBranch).toContain("calculateCommissionMinor(order.commission_basis_minor!)");
  expect(fulfilledBranch).toContain("calculateFixedCommissionComponents(expectedCommissionMinor)");
  expect(fulfilledBranch).toContain("splitCommissionTahawy(calculateCommissionTahawy(BigInt(order.commission_basis_minor!)))");
  expect(fulfillmentSupport).toContain("COUNT(*) FROM commission_allocations x WHERE x.order_id=o.id)=1");
  expect(fulfillmentSupport).toContain("event_type='commission_allocated'");
  expect(fulfillmentSupport).toContain("(SELECT COUNT(*) FROM order_events audit WHERE audit.order_id=o.id AND audit.event_type='commission_allocated')=1");
  expect(fulfillmentSupport).toContain("COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4");
  for (const componentKey of ["project", "referral_tree", "transaction_referral", "association"]) {
    expect(fulfillmentSupport).toContain(`ca.component_key='${componentKey}' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':${componentKey}' AND ca.amount_tahawy=?`);
  }
  expect(fulfillmentSupport).toContain("a.commission_rate_rule_version=?");
  expect(fulfillmentSupport).toContain("a.commission_tahawy=?");
  expect(fulfillmentSupport).toContain("a.tahawy_rule_version=?");
  expect(fulfilledBranch).toContain("projectTahawy: expectedTahawy.projectTahawy.toString()");
  expect(fulfilledBranch).toContain("referralTreeTahawy: expectedTahawy.referralTreeTahawy.toString()");
  expect(fulfilledBranch).toContain("transactionReferralTahawy: expectedTahawy.transactionReferralTahawy.toString()");
  expect(fulfilledBranch).toContain("associationTahawy: expectedTahawy.associationTahawy.toString()");

  expect(fulfillmentSupport).toContain("stockout_route_fulfilled_evidence");
  expect(fulfillmentSupport).toContain("FROM association_reward_tahawy WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?)");
  expect(fulfillmentSupport).toContain("FROM budget_surplus_tahawy_entries WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?) AND component_key='association'");
  expect(fulfillmentSupport).toContain("SELECT order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,status,eligibility_snapshot FROM association_reward_tahawy");
  expect(fulfillmentSupport).toContain("SELECT merchant_id,matched_product_id FROM association_pool_rewards");
  expect(fulfillmentSupport).toContain("const expectedBase = input.associationTahawy / rewardCount");
  expect(fulfillmentSupport).toContain("const expectedRemainder = input.associationTahawy % rewardCount");
  expect(fulfillmentSupport).toContain("row.status === \"held\"");
  expect(fulfillmentSupport).toContain("const tahawySnapshotsValid = rewardRows.every");
  expect(fulfillmentSupport).toContain("const minorRecipientsCovered = validMinorRecipients");
  expect(fulfillmentSupport).toContain("const validReviewHold = reviewHoldRows.length === 1");
  expect(fulfillmentSupport).toContain("const validHeldReserve = input.associationPoolMinor > 0");
  expect(fulfillmentSupport).toContain("return rewardsMatch && surplusMatch");


  expect(fulfillmentSupport).toContain("commission_referral_reserve_balances");
  expect(fulfillmentSupport).toContain("referral_tree_rewards r WHERE r.allocation_id=a.id");
  expect(fulfillmentSupport).toContain("transaction_referral_rewards r WHERE r.allocation_id=a.id");
  expect(fulfillmentSupport).toContain("gross_minor-b.consumed_minor+b.pending_minor");
  expect(fulfillmentSupport).toContain("association_pool_rewards ar WHERE ar.allocation_id=a.id");
  expect(fulfillmentSupport).toContain("commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'");
  expect(fulfillmentSupport).toContain("budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'");
  expect(fulfillmentSupport).toContain("=a.association_pool_minor");


  expect(fulfilledBranch).toContain("تم التحقق من دفتر العمولة ومكونات TAHAWY وتوزيع الجمعية وسجل التدقيق");
  expect(fulfilledBranch).toContain("تعذّر إثبات تطابق جميع القيود المالية وسجل التدقيق");
  expect(fulfilledBranch).not.toMatch(/INSERT INTO|UPDATE\s+|DELETE FROM/i);
});

test("fulfillment commits the allocation, audit transition, vault and final guard in one verified batch", () => {
  const source = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const updateOrderStatus");
  const handler = source.slice(start);
  const batchStart = handler.indexOf("results=await db.batch(statements as never)");
  const batchEnd = handler.indexOf("return {ok:true as const,message:destinationPlan ?", batchStart);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(batchStart).toBeGreaterThan(start);
  expect(batchEnd).toBeGreaterThan(batchStart);
  expect(handler.slice(batchStart, batchEnd)).toContain("const requiredChangeIndexes=[0,1,fulfilledEventIndex,guardIndex,");
  expect(handler.slice(batchStart, batchEnd)).toContain("requiredChangeIndexes.some(index => { const changes=Number(results[index]?.meta?.changes ?? Number.NaN); return index===0 ? changes<1 : changes!==1; })");
  expect(handler.slice(batchStart, batchEnd)).toContain("results.some(result => result.success !== true)");
  expect(handler.slice(batchStart, batchEnd)).toMatch(/catch\s*\(\s*error\s*\)\s*\{[\s\S]*?return\s+\{ok:false/);
  expect(handler.slice(batchStart, batchEnd)).not.toContain("DELETE FROM commission_allocations");
  expect(handler).toContain("buildVaultFulfillmentGuard");
  expect(handler).toContain("commission_payer_tahawy_rule_version");
  expect(handler).toContain("payerSnapshotValid");
  expect(handler).toContain("destinationPlan");
});

test("database rejects fulfilled orders without a commission allocation", () => {
  const migration = readFileSync(new URL("../migrations/0006_fulfillment_ledger_invariant.sql", import.meta.url), "utf8");
  expect(migration).toContain("CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_requires_commission_allocation_on_insert");
  expect(migration).toContain("BEFORE INSERT ON orders");
  expect(migration).toContain("WHEN NEW.status = 'fulfilled'");
  expect(migration).toContain("CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_requires_commission_allocation");
  expect(migration).toContain("BEFORE UPDATE OF status ON orders");
  expect(migration).toContain("NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = NEW.id)");
  expect(migration).toContain("RAISE(ABORT, 'fulfilled orders require a commission allocation')");
});

test("manual design-test cleanup is narrowly scoped and preserves ledger-linked records", () => {
  const migration = readFileSync(new URL("../migrations/0007_remove_manual_design_seed_products.sql", import.meta.url), "utf8");
  expect(migration).toContain("'seed-product-phone'");
  expect(migration).toContain("'seed-product-home'");
  expect(migration).toContain("'seed-product-office'");
  expect(migration).toContain("NOT EXISTS (\n  SELECT 1 FROM commission_allocations");
  expect(migration).toContain("NOT EXISTS (\n  SELECT 1 FROM association_pool_rewards");
  expect(migration).not.toContain("DELETE FROM orders");
  expect(migration).toContain("DELETE FROM products");
  expect(migration).toContain("NOT EXISTS (\n  SELECT 1 FROM orders WHERE orders.product_id = products.id");
  expect(migration).toContain("NOT EXISTS (\n  SELECT 1 FROM association_pool_rewards WHERE association_pool_rewards.matched_product_id = products.id");
  expect(migration).not.toContain("DELETE FROM commission_allocations");
  expect(migration).not.toContain("DELETE FROM commission_reserves");
  expect(migration).not.toContain("DELETE FROM association_pool_rewards");
});

test("merchant product and order reads are scoped to the authenticated merchant", () => {
  const dashboardStart = api.indexOf("export const getMerchantDashboard");
  const dashboardEnd = api.indexOf("export const ", dashboardStart + 1);
  const dashboard = api.slice(dashboardStart, dashboardEnd);
  expect(dashboard).toContain('if (!user || user.role !== "merchant")');
  // The product-list and aggregate queries qualify owner_id with their table names.
  // Assert both real SQL scopes instead of requiring an unqualified column string.
  expect(dashboard).toContain("FROM products p LEFT JOIN currency_definition_registry_current c ON c.currency_code=p.currency");
  expect(dashboard).toContain("WHERE p.owner_id=? AND p.deleted_at IS NULL");
  expect(dashboard).toContain("p.currency_minor_unit_precision,p.currency_definition_version_id");
  expect(dashboard).toContain("WHERE products.owner_id=?");
  expect(dashboard).toContain(".bind(user.id)");
  expect(dashboard).toContain("FROM orders o");
  expect(dashboard).toContain("WHERE o.merchant_id=?");
  expect(dashboard).toContain("products.owner_id=orders.merchant_id");

  const deleteStart = api.indexOf("export const deleteMerchantProduct");
  const deleteEnd = api.indexOf("export const ", deleteStart + 1);
  const deleteHandler = api.slice(deleteStart, deleteEnd);
  expect(deleteHandler).toContain('if (!user || user.role !== "merchant")');
  expect(deleteHandler).toContain("WHERE id=? AND owner_id=? AND deleted_at IS NULL");
  expect(deleteHandler).toContain(".bind(data.productId, user.id)");
});

test("order state changes require the authenticated merchant to own the order", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain('if (!user || user.role !== "merchant")');
  expect(handler).toContain('WHERE id=? AND merchant_id=? AND status IN (\'pending\',\'accepted\')');
  expect(handler).toContain(".bind(data.orderId,user.id)");
  expect(handler).toContain("WHERE id=? AND merchant_id=?");
  // Acceptance writes are delegated to the atomic writer; assert its actual
  // actor-bound transition, conditional audit event, and rollback sentinel.
  expect(api).toContain("let acceptanceEventId:string;");
  expect(api).toContain("acceptanceEventId=crypto.randomUUID();");
  expect(api).toContain("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'");
  expect(api).toContain("SELECT ?,NULL,'acceptance_guard','',? WHERE NOT EXISTS");
  expect(api).toContain(".bind(acceptanceGuardEventId, merchantId, acceptanceEventId, orderId, merchantId)");
});

test("registration and login fail closed when trusted edge client IP is absent", () => {
  const ipHelper = api.slice(api.indexOf("function requestIp()"), api.indexOf("async function incrementRateLimit"));
  expect(ipHelper).toContain('getRequestHeader("cf-connecting-ip")');
  expect(ipHelper).toContain('return normalizeRequestIp(getRequestHeader("cf-connecting-ip"));');
  const normalizeStart = sameOrigin.indexOf("export function normalizeRequestIp");
  const normalizeEnd = sameOrigin.indexOf("\n}", normalizeStart);
  const normalizeHelper = sameOrigin.slice(normalizeStart, normalizeEnd);
  expect(normalizeStart).toBeGreaterThanOrEqual(0);
  expect(normalizeHelper).toContain('if (typeof headerValue !== "string") return null');
  expect(normalizeHelper).toContain("const normalized = headerValue.trim()");
  expect(normalizeHelper).toContain("return normalized.length > 0 ? normalized : null");

  for (const name of ["registerAccount", "loginAccount", "placeOrder"]) {
    const start = api.indexOf(`export const ${name}`);
    const end = api.indexOf("export const ", start + 1);
    const handler = api.slice(start, end < 0 ? undefined : end);
    expect(handler).toContain("requestIp()");
    expect(handler).toContain("if (!ip)");
  }
});

test("session cookies remain HttpOnly, Secure, and SameSite=Lax with bounded lifetime", () => {
  const start = api.indexOf("function setSessionCookie");
  const end = api.indexOf("\n}", start);
  const cookie = api.slice(start, end);
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("Secure");
  expect(cookie).toContain("SameSite=Lax");
  expect(cookie).toContain("Max-Age=${maxAge}");
  expect(api).toContain("expires_at > datetime('now')");
});

test("order placement rejects soft-deleted products at both pre-read and stock-claim time", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(handler).toContain("p.canonical_product_id,p.deleted_at,p.currency_minor_unit_precision,p.currency_definition_version_id,CASE WHEN c.registry_status='active' AND c.definition_version_id=p.currency_definition_version_id AND d.approval_status='approved' THEN 'approved' ELSE COALESCE(c.registry_status,'missing') END AS currency_definition_status FROM products p");
  expect(handler).toContain('product.deleted_at !== null');
  expect(handler).toContain("status='active' AND deleted_at IS NULL AND stock>=?");
});

test("fulfilled-order reporting FX endpoint is disabled under the display-only FX policy", () => {
  const source = readFileSync(new URL("../src/lib/api/fx-display.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const createOrderReportingConversion");
  const end = source.indexOf("\n});", start);
  const handler = source.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain("تحويلات أسعار الصرف للتقارير المالية متوقفة");
  expect(handler).toContain("أسعار الصرف مخصصة لعرض المنتجات الأجنبية فقط");
  expect(handler).not.toContain("resolveFulfilledOrderReportingConversion");
  expect(handler).not.toContain("requireDb()");
  expect(handler).not.toMatch(/INSERT INTO|UPDATE\s+|DELETE FROM/);
});

test("product creation uses approved currency precision and snapshots its definition version", () => {
  const start = api.indexOf("export const createProduct");
  const end = api.indexOf("export const deleteMerchantProduct", start + 1);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain("majorToMinorUnits(data.price, currencyDefinition.minor_unit_precision)");
  expect(handler).toContain("price_minor,currency,stock,status,canonical_product_id,currency_minor_unit_precision,currency_definition_version_id");
  expect(handler).toContain("currency_definition_registry_current");
  expect(handler).toContain("currency_definition_version_id");
  expect(handler).toContain("data.currency");
  expect(handler).toContain("currency: z.string().regex");
});

test("order placement persists the shared commission snapshot independently of the posting gate", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const updateOrderStatus", start + 1);
  const handler = api.slice(start, end);
  const merchantPriceCalculation = handler.indexOf("calculateMerchantListedOrderPrice(");
  const buyerCommissionCalculation = handler.indexOf("snapshotCommissionOrderPayers(");
  const stockClaim = handler.indexOf("UPDATE products SET stock=stock-?");
  const orderBatch = handler.indexOf("await db.batch(statements)");

  expect(handler).toContain("const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0");
  expect(handler).toContain("isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)");
  expect(handler).toContain("data.commissionLaunchEnabled !== commissionLaunchEnabled");
  expect(handler).not.toContain('if (product.currency !== "EGP")');
  expect(merchantPriceCalculation).toBeGreaterThanOrEqual(0);
  expect(buyerCommissionCalculation).toBeGreaterThan(merchantPriceCalculation);
  expect(stockClaim).toBeGreaterThan(buyerCommissionCalculation);
  expect(orderBatch).toBeGreaterThan(stockClaim);
  expect(handler).toContain("buyerCommissionPrice?.buyerCommissionMinor");
  expect(handler).toContain("buyerCommissionPrice?.sellerCommissionMinor");
});

test("order placement reserves stock atomically and reconciles ambiguous batch outcomes", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(handler).toContain("await db.batch(statements)");
  expect(handler).toContain("UPDATE products SET stock=stock-?");
  expect(handler).toContain("WHERE changes()=1");
  expect(handler).toContain("SELECT ?,NULL,'order_creation_guard','' WHERE NOT EXISTS");
  expect(handler).toContain("FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created'");
  expect(handler).toContain("o.commission_destination_policy_version");
  expect(handler).toContain("let created: { id: string; total_minor:number; commission_snapshot_required:number;");
  expect(handler).toContain("snapshotCommissionOrderPayers");
  expect(handler).toContain("لا تعِد إرسال الطلب قبل مراجعة حالة الطلب");
});

test("order placement binds retries to a unique key and verifies the original payload", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);

  expect(handler).toContain("idempotencyKey: z.string().uuid()");
  expect(handler).toContain("WHERE o.idempotency_key=?");
  const migration = readFileSync(new URL("../migrations/0060_order_request_idempotency.sql", import.meta.url), "utf8");
  expect(migration).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key");
  expect(migration).toContain("ALTER TABLE orders ADD COLUMN idempotency_key TEXT");
  expect(handler).toContain("data.idempotencyKey");
  expect(handler).toContain("matchesOrderPlacementRequest(prior, {");
  expect(handler).toContain("matchesOrderPlacementRequest(concurrent, {");
  expect(handler).toContain("o.referral_code,o.customer_user_id,COALESCE(");
  expect(handler).toContain("AS stockout_route_id");
  expect(handler).toContain("AS stockout_journey_id");
  expect(handler).toContain("AS journey_session_key,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?");
  expect(handler).toContain("concurrent.has_created_event === 1");
  expect(handler).toContain("if (concurrent.commission_snapshot_required === 1 && (concurrent.commission_basis_minor === null || !hasValidBuyerPaidCommissionOrderSnapshot({");
  expect(handler).toContain("sellerNetMinor: concurrent.seller_net_minor");
  expect(handler).toContain("commissionPayerRuleVersion: concurrent.commission_payer_rule_version");

  // Request identity comparison is centralized so both the initial replay and
  // the concurrent unique-key race enforce the same immutable payload contract.
  expect(orderPlacementIdempotency).toContain("stored.product_id === request.productId");
  expect(orderPlacementIdempotency).toContain("stored.customer_name === request.customerName");
  expect(orderPlacementIdempotency).toContain("stored.customer_phone === request.phone");
  expect(orderPlacementIdempotency).toContain("stored.delivery_address === request.address");
  expect(orderPlacementIdempotency).toContain("stored.quantity === request.quantity");
  expect(orderPlacementIdempotency).toContain("stored.referral_code === request.referralCode");
  expect(orderPlacementIdempotency).toContain("stored.customer_user_id === request.customerUserId");
  expect(orderPlacementIdempotency).toContain("stored.stockout_route_id === request.stockoutRouteId");
  expect(orderPlacementIdempotency).toContain("stored.stockout_journey_id === request.stockoutJourneyId");
  expect(orderPlacementIdempotency).not.toContain("request.stockoutJourneyId === null ||");
  expect(handler).toContain("لم يُخصم المخزون مرة أخرى");
  expect(handler).toContain("لا تعِد إرسال الطلب قبل مراجعة حالة الطلب");
});

test("storefront persists one idempotency key per pending order and clears it only after confirmed success", () => {
  expect(storefront).toContain("const orderIdempotencyKey = useRef<string | null>(null)");
  expect(storefront).toContain("const idempotencyKey = orderIdempotencyKey.current ?? crypto.randomUUID()");
  expect(storefront).toContain("idempotencyKey,");
  expect(storefront).toContain('window.sessionStorage.setItem("swenetr-pending-order-product", selectedProduct.id)');
  expect(storefront).toContain('window.sessionStorage.setItem("swenetr-pending-order-key", idempotencyKey)');
  expect(storefront).toContain('window.sessionStorage.getItem("swenetr-pending-order-key")');
  expect(storefront).toContain('window.sessionStorage.getItem("swenetr-pending-order-product")');

  const closeStart = storefront.indexOf("function closeOrderModal()");
  const closeEnd = storefront.indexOf("async function handleOrder", closeStart);
  const closeHandler = storefront.slice(closeStart, closeEnd);
  expect(closeHandler).toContain("if (orderIdempotencyKey.current !== null)");
  expect(closeHandler).toContain("return;");

  const successStart = storefront.indexOf("if (result.ok) {");
  const successEnd = storefront.indexOf("} else setMessage(result.message)", successStart);
  const successHandler = storefront.slice(successStart, successEnd);
  expect(successStart).toBeGreaterThanOrEqual(0);
  expect(successEnd).toBeGreaterThan(successStart);
  expect(successHandler).toContain("orderIdempotencyKey.current = null;");
  expect(successHandler).toContain("pendingOrderProductId.current = null;");
  expect(successHandler).toContain('window.sessionStorage.removeItem("swenetr-pending-order-key")');
  expect(successHandler).toContain('window.sessionStorage.removeItem("swenetr-pending-order-product")');
  expect(successHandler).toContain("setSelectedProduct(null);");

  // An unsuccessful response or ambiguous network failure must retain the
  // same key and product binding so a retry cannot create a second order.
  const failureHandler = storefront.slice(successEnd);
  expect(failureHandler).not.toContain("orderIdempotencyKey.current = null;");
  expect(failureHandler).not.toContain("pendingOrderProductId.current = null;");
});


test("account creation and initial session are persisted in one atomic batch before the session cookie is issued", () => {
  const start = api.indexOf("export const registerAccount");
  const end = api.indexOf("export const loginAccount", start + 1);
  const handler = api.slice(start, end);
  const batchCall = handler.indexOf("await db.batch(statements)");
  const cookieIssue = handler.indexOf("setSessionCookie(token, 60 * 60 * 24 * 30)");

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain('INSERT INTO users (id,full_name,email,password_hash,password_salt,role)');
  expect(handler).toContain('INSERT INTO sessions (id,user_id,expires_at)');
  const statementListStart = handler.indexOf("const statements = [");
  expect(statementListStart).toBeGreaterThanOrEqual(0);
  expect(batchCall).toBeGreaterThan(statementListStart);
  expect(cookieIssue).toBeGreaterThan(batchCall);
  const atomicStatements = handler.slice(statementListStart, batchCall);
  expect(atomicStatements).toContain('INSERT INTO users (id,full_name,email,password_hash,password_salt,role)');
  expect(atomicStatements).toContain('INSERT INTO sessions (id,user_id,expires_at)');
  expect(atomicStatements).toMatch(/\.bind\(id,\s*data\.fullName,\s*email,\s*hash,\s*salt,\s*data\.role\)/);
  expect(atomicStatements).toMatch(/\.bind\(token,\s*id\)/);
  expect(handler.slice(batchCall + "await db.batch(statements)".length, cookieIssue)).not.toContain("INSERT INTO users");
  expect(handler).not.toContain('await db.prepare("INSERT INTO users');
  expect(handler).not.toContain('await db.prepare("INSERT INTO sessions');
});


test("registration-code ancestry is revalidated and inserted atomically with account and session", () => {
  const start = api.indexOf("export const registerAccount");
  const end = api.indexOf("export const loginAccount", start + 1);
  const handler = api.slice(start, end);
  const statementsStart = handler.indexOf("const statements = [");
  const batch = handler.indexOf("await db.batch(statements)");
  const cookie = handler.indexOf("setSessionCookie(token, 60 * 60 * 24 * 30)");
  const atomicStatements = handler.slice(statementsStart, batch);

  expect(handler).toContain("prepareRegistrationReferral(db");
  expect(registrationReferralCommand).toContain("FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active'");
  expect(atomicStatements).toContain("...referral.statements");
  expect(registrationReferralCommand).toContain("INSERT INTO referral_tree_edges");
  expect(registrationReferralCommand).toContain("'registration_code'");
  expect(registrationReferralCommand).toContain("WHERE user_referral_codes.user_id=? AND upper(user_referral_codes.referral_code)=upper(?) AND user_referral_codes.status='active' AND user_referral_codes.user_id<>?");
  expect(registrationReferralCommand).toContain("registration_edge_guard");
  expect(batch).toBeGreaterThan(statementsStart);
  expect(cookie).toBeGreaterThan(batch);
});

test("fulfillment creates only pending V4 evidence and no individual referral entitlements", () => {
  const source = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const updateOrderStatus");
  const handler = source.slice(start);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("buildCommissionReferralV4PendingPlan");
  expect(handler).toContain("buildCommissionReferralV4PendingTahawyPlan");
  expect(handler).toContain("v4Persistence");
  expect(handler).toContain("v4TahawyPersistence");
  expect(handler).toContain("buildCommissionPendingVaultAnchorStatement");
  expect(handler).not.toMatch(/INSERT INTO referral_tree_rewards/i);
  expect(handler).not.toMatch(/INSERT INTO transaction_referral_rewards/i);
});

test("stockout referral replay requires notifications for both distinct merchants", () => {
  const start = api.indexOf("export const createStockoutReferral");
  const end = api.indexOf("export const listStockoutReferralCandidates", start + 1);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler.match(/COUNT\(DISTINCT n\.user_id\)/g)).toHaveLength(3);
  expect(handler).toContain("existing.original_merchant_id !== actor.id");
  expect(handler).toContain("retry.original_merchant_id === actor.id");
  expect(handler).toContain("existing.original_product_id !== data.originalProductId");
  expect(handler).toContain("retry.receiving_product_id === data.receivingProductId");
  expect(handler).toContain("existing.notification_count !== 2");
  expect(handler).toContain("retry.notification_count !== 2");
});


test("stockout referral batches fail closed unless both notifications and terminal state persist", () => {
  const start = api.indexOf("export const createStockoutReferral");
  const end = api.indexOf("export const listStockoutReferralCandidates", start + 1);
  const handler = api.slice(start, end);
  const batchStart = handler.indexOf("const statements = [");
  const batchEnd = handler.indexOf("const results = await db.batch(statements)", batchStart);
  const batch = handler.slice(batchStart, batchEnd);

  expect(batchStart).toBeGreaterThanOrEqual(0);
  expect(batchEnd).toBeGreaterThan(batchStart);
  expect(batch).toContain("INSERT INTO stockout_referral_routes");
  expect(batch).toContain("INSERT INTO user_notifications");
  expect(batch).toContain("UPDATE stockout_referral_routes SET route_status='restock_notified'");
  expect(batch).toContain("WHERE NOT EXISTS (");
  expect(batch).toContain("r.route_status=?");
  expect(batch).toContain("AND (SELECT COUNT(*) FROM user_notifications n");
  expect(batch).toContain("n.user_id IN (?,?)");
  expect(batch).toContain("route_status='listing_hidden'");
  expect(batch).toContain("INSERT INTO user_notifications (id,user_id,kind,route_id,title,message)");
  expect(batch).toContain("SELECT ?,NULL,'stockout_referral'");
  expect(handler).toContain("const expectedChanges = finalAttempt ? [1,1,1,1,1,0] : [1,1,1,1,0]");
  expect(handler).toContain("results.length !== expectedChanges.length");
  expect(handler).toContain("expectedChanges.some((expected,index) => Number(results[index]?.meta?.changes ?? 0) !== expected)");
  expect(handler).toContain("!results.every((result) => result.success === true)");
  expect(handler).toContain("p.status='paused' AND p.stock=0");
  expect(handler).not.toContain("p.deleted_at IS NOT NULL");

});


test("routed-order fulfillment persists matching stockout evidence and requires it in the commit guard", () => {
  const fulfillmentStart = api.indexOf("export const updateOrderStatus");
  const stockoutStart = api.indexOf("export const createStockoutReferral", fulfillmentStart + 1);
  const handler = api.slice(fulfillmentStart, stockoutStart > fulfillmentStart ? stockoutStart : undefined);

  expect(orderFulfillmentAtomicStatementPlan).toContain("buildRouteFulfilledEvidenceStatement");
  expect(routeFulfilledEvidenceWriter).toContain("INSERT INTO stockout_route_fulfilled_evidence");
  expect(routeFulfilledEvidenceWriter).toContain("i.route_id");
  expect(routeFulfilledEvidenceWriter).toContain("i.id");
  expect(routeFulfilledEvidenceWriter).toContain("a.id=? AND a.order_id=o.id");
  expect(routeFulfilledEvidenceWriter).toContain("NOT EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id)");
  expect(terminalFulfillmentGuardWriter).toContain("EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.allocation_id=a.id");
});


test("stockout-routed order creation atomically binds the route intent to the exact idempotent order", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const updateOrderStatus", start + 1);
  const handler = api.slice(start, end);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain("stockoutRouteId: z.string().trim().min(1).max(120).optional()");
  expect(handler).toContain("stockout_route_order_intents");
  expect(handler).toContain("data.idempotencyKey");
  expect(handler).toContain("routeIntent.receiving_product_id !== product.id");
  expect(handler).toContain("routeIntent.receiving_merchant_id !== product.owner_id");
  expect(handler).toContain("routeIntent.canonical_product_id !== product.canonical_product_id");
  expect(handler).toContain("INSERT INTO stockout_route_order_intents");
  expect(handler).toContain("WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending' AND product_id=? AND merchant_id=? AND canonical_product_id=?)");
  expect(handler).toContain("EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_referral_routes r ON r.id=i.route_id");
  expect(handler).toContain("i.order_id=o.id AND i.route_id=?");
  expect(handler).toContain("s.path_snapshot_sha256=i.path_snapshot_sha256");
  expect(handler).toContain("const prior = await (async () => {");
  expect(handler).toContain("stockout_route_id: string | null");
  expect(handler).toContain("stockoutRouteId: data.stockoutRouteId ?? null");
});

test("stockout route creation enforces exact verified identity, three real fulfilled sales, and the three-attempt ceiling", () => {
  const start = api.indexOf("export const createStockoutReferral");
  const end = api.indexOf("export const listStockoutReferralCandidates", start + 1);
  const handler = api.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain("json_extract(c.canonical_key,'$[2]') AS manufacturing_year");
  expect(handler).toContain("o.status='fulfilled'");
  expect(handler).toContain("o.canonical_product_id=p.canonical_product_id");
  expect(handler).toContain("origin.fulfilled_sales < 3");
  expect(handler).toContain("origin.merchant_product_stock !== 0");
  expect(handler).toContain("origin.open_stockout_episode_count !== 1");
  expect(handler).toContain("origin.verification_status !== \"verified\"");
  expect(handler).toContain("receiver.stock < 1");
  expect(handler).toContain("receiver.canonical_product_id !== origin.canonical_product_id");
  expect(handler).toContain("attemptNo > 3");
  expect(handler).toContain("receiver.owner_id === actor.id");
});

test("stockout route database guard independently requires three persisted sales for the exact canonical identity", () => {
  const migration = readFileSync(new URL("../migrations/0123_stockout_route_requires_real_sales.sql", import.meta.url), "utf8");
  expect(migration).toContain("completed.status = 'fulfilled'");
  expect(migration).toContain("completed.merchant_id = NEW.original_merchant_id");
  expect(migration).toContain("completed.canonical_product_id = NEW.canonical_product_id");
  expect(migration).toContain(") >= 3");
  expect(migration).toContain("NEW.confirmed_fulfilled_sales <= (");
});

test("disabled reporting FX endpoint performs no order lookup or financial conversion write", () => {
  const handlerStart = api.indexOf("export const createOrderReportingConversion");
  const handlerEnd = api.indexOf("export const ", handlerStart + 1);
  const handler = api.slice(handlerStart, handlerEnd);
  expect(handler).toContain("ok: false as const");
  expect(handler).not.toContain("orders WHERE");
  expect(handler).not.toContain("exchange_rate_snapshots");
  expect(handler).not.toContain("currency_conversions");
  expect(handler).not.toContain("resolveFulfilledOrderReportingConversion(");
});

test("retired fulfilled-order reporting service rejects before database or runtime precision access", () => {
  const service = readFileSync(new URL("../src/lib/commerce/fulfilled-order-reporting-conversion.ts", import.meta.url), "utf8");
  expect(service).toContain("Financial reporting FX conversions are disabled");
  expect(service).not.toContain("findExistingCurrencyConversionForRetry");
  expect(service).not.toContain("getCurrencyMinorDigits");
  expect(service).not.toContain("getRuntimeCurrencyFractionDigits");
  expect(service).not.toContain("db.prepare");
  expect(service).not.toContain("currency_conversions");
  expect(service).not.toContain("exchange_rate_snapshots");
});


test("TAHAWY aggregation read path selects every FX context field and fails closed until context-aware grouping exists", () => {
  const start = api.indexOf("export const getMyTahawyAggregationLedgerStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain("source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context");
  expect(handler).toContain("row.source_fx_snapshot_id !== null");
  expect(handler).toContain("row.source_fx_rule_version !== null");
  expect(handler).toContain("row.source_fx_rate_source !== null");
  expect(handler).toContain("row.source_fx_effective_at !== null");
  expect(handler).toContain("row.source_fx_context !== null");
  expect(handler).toContain("يحتاج إلى مراجعة قبل عرض الإجمالي");
  expect(handler).toContain("summarizeTahawyAggregationByCurrencyContext");
});


test("TAHAWY aggregation idempotent replay does not report a compensated claim as active", () => {
  const start = api.indexOf("export const recordMyTahawyAggregationChoice");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("b.entry_kind='claim'");
  expect(handler).toContain("NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries reversal");
  expect(handler).toContain("reversal.compensates_entry_id=b.id");
  expect(handler).toContain('source.status !== "held"');
  expect(handler.match(/NOT EXISTS \(SELECT 1 FROM tahawy_aggregation_book_entries reversal/g)).toHaveLength(2);
});


test("held referral settlement replay is owner-only and verifies every persisted destination", () => {
  const start = api.indexOf("export const materializeOwnerReferralEntitlements");
  const end = api.indexOf("export const getOwnerReferralSettlementAudit", start);
  const handler = api.slice(start, end);
  expect(handler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain('if (existing?.status === "preparing")');
  expect(handler).toContain("if (existing)");
  expect(handler).toContain("verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId");
  expect(handler).toContain("},materialization)");
  expect(handler).toContain("created:false, repeated:true");
  expect(handler).toContain("writeReferralSettlementMaterialization(db,");
  expect(handler).toContain("financialBoundary:{reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false}");
});

test("settlement read-back binds every reclassification and reward to its original order and reserve", () => {
  const verifier = settlementMaterializationVerifier;
  expect(verifier).toContain("settlement_id,allocation_id,reserve_id");
  expect(verifier).toContain("id,allocation_id,order_id,beneficiary_user_id");
  expect(verifier).toContain("id,allocation_id,order_id,beneficiary_merchant_id");
  expect(verifier).toContain("id,allocation_id,bucket_key,amount_minor");
  expect(verifier).toContain("allocation_id:context.allocationId");
  expect(verifier).toContain("settlement_id:expected.settlementId");
  expect(verifier).toContain("reserve_id:context.reserveId");
  expect(verifier).toContain("order_id:context.orderId");
});


test("owner referral settlement audit is read-only and checks reserve conservation", () => {
  const start = api.indexOf("export const getOwnerReferralSettlementAudit");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain("loadReferralSettlementPreviewEvidence(db,data.orderId,true)");
  expect(handler).toContain("verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId");
  const exactReadbackIndex = handler.indexOf("if (!await verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId");
  const aggregateReconciliationIndex = handler.indexOf("const reconciliation = reconcileHeldReferralSettlement({");
  expect(exactReadbackIndex).toBeGreaterThanOrEqual(0);
  expect(aggregateReconciliationIndex).toBeGreaterThan(exactReadbackIndex);
  expect(handler).toContain("reconcileHeldReferralSettlement({");
  expect(handler).toContain("reclassifications: reclassificationRows");
  expect(handler).toContain("if (!reconciliation)");
  expect(handler).toContain("reconciliation.conserved");

  expect(handler).toContain("readOnly:true");
  expect(handler).toContain("reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false");
  expect(handler).not.toContain(".run()");
  expect(handler).not.toContain("db.batch(");
});


test("V2 fulfillment ancestry preflight queries the accepted order state, not the route-session state", () => {
  const helper = orderReferralChannelAvailability;
  expect(helper).toContain('const orderStatus = expectedJourneyStatus === "order_pending" ? "accepted" : "fulfilled";');
  expect(helper).toContain('loadVerifiedReferralV3RoleAncestry(db, order.id, executingMerchantId, "merchant", orderStatus)');
  expect(helper).toContain('loadVerifiedReferralV3RoleAncestry(db, order.id, order.customer_user_id, "customer", orderStatus)');
});


test("V4 fulfillment persists the canonical pending referral plan in the order batch", () => {
  const source = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const updateOrderStatus");
  const handler = source.slice(start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("buildCommissionReferralV4PendingPlan");
  expect(handler).toContain("buildCommissionReferralV4PendingTahawyPlan");
  expect(handler).toContain("v4Persistence");
  expect(handler).toContain("v4TahawyPersistence");
  expect(handler).toContain("await db.batch(statements as never)");
  expect(handler).not.toContain("prepareReferralV2FulfillmentEvidence");
});

test("V2 settlement preview consumes the immutable fulfillment snapshot, not live referral edges", () => {
  const start = api.indexOf("async function loadReferralSettlementPreviewEvidence");
  const end = api.indexOf("async function buildReferralSettlementMaterialization", start);
  const handler = api.slice(start, end);
  expect(handler).toContain("loadReferralV2VerticalEvidenceSnapshot");
  expect(handler).toContain("V2 fulfillment-time vertical evidence snapshot is missing or invalid");
  expect(handler).not.toContain("loadVerifiedReferralV3RoleAncestry(db, source.order_id");
});


test("fulfilled V2 retry replay uses the immutable V2 snapshot for vertical attribution", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const ", start + 1);
  const handler = api.slice(start, end);
  expect(handler).toContain("replayV3Enrollment");
  expect(handler).toContain("replayVerticalSnapshot = order.referral_distribution_policy_version");
  expect(handler).toContain("loadReferralV2VerticalEvidenceSnapshot(db");
  expect(handler).toContain("replayAllocation.id,replayVerticalSnapshot ?? undefined");
  expect(handler).toContain("replayV3Enrollment.results.length === 1,");
  expect(orderReferralChannelAvailability).toContain("order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2 && !skipVerticalEvidence");
  expect(handler).toContain("لقطة أدلة V2 الرأسية غير موجودة أو غير صالحة");
  expect(handler).toContain("replayV3Enrollment.results.length === 1 && !v3Enrollment");
  expect(handler).toContain("تعذر تحميل سجل سياسة V3 المرتبط بالتخصيص");
});
test("new order placement snapshots the final V1 geometric weighting rule", () => {
  const orderSource = readFileSync(new URL("../src/lib/api/order.functions.ts", import.meta.url), "utf8");
  const start = orderSource.indexOf("export const placeOrder");
  const handler = orderSource.slice(start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("REGISTRATION_TREE_RULE_V1");
  expect(handler).toContain("referral_tree_rule_version");
  expect(handler).not.toContain("REGISTRATION_TREE_RULE_V2");
});


test("Budget Surplus corrections require independent owner approval and exact linked reversal", () => {
  const requestStart = api.indexOf("export const requestMyBudgetSurplusCorrection");
  const approvalStart = api.indexOf("export const approveOwnerBudgetSurplusCorrection", requestStart);
  const requestHandler = api.slice(requestStart, approvalStart);
  const approvalHandler = api.slice(approvalStart);
  expect(requestStart).toBeGreaterThanOrEqual(0);
  expect(requestHandler).toContain("currentUser()");
  expect(requestHandler).toContain("actor.id === ownerId");
  expect(requestHandler).toContain("allowBudgetSurplusOperation(db, actor.id");
  expect(requestHandler).toContain('"budget-surplus-correction-request"');
  expect(requestHandler).toContain("loadBudgetSurplusCorrectionSource");
  expect(requestHandler).toContain("correctionAmountText");
  expect(requestHandler).toContain("await db.batch");
  expect(requestHandler).toContain("idempotencyKey");
  expect(approvalHandler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(approvalHandler).toContain("requester_user_id===actor.id");
  expect(approvalHandler).toContain("source_snapshot_changed");
  expect(approvalHandler).toContain("await db.batch");
  expect(approvalHandler).toContain("budget_surplus_correction_reversal_entries");
  expect(approvalHandler).toContain("terminal_actor");
  expect(approvalHandler).toContain("correction.source_amount_text");
  expect(approvalHandler).not.toContain("UPDATE budget_surplus_entries");
  expect(approvalHandler).not.toContain("UPDATE budget_surplus_tahawy_entries");
  expect(approvalHandler).not.toContain("DELETE FROM budget_surplus_entries");
  expect(approvalHandler).not.toContain("DELETE FROM budget_surplus_tahawy_entries");
});

test("notification read mutation requires verified-IP throttling before the write", () => {
  const source = readFileSync(new URL("../src/lib/api/notification.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const markMyNotificationRead");
  const handler = source.slice(start);
  const auth = handler.indexOf("if (!actor)");
  const limiter = handler.indexOf('digestKey("notification-read:" + actor.id + ":" + ip)');
  const write = handler.indexOf("const result = await db.prepare(");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("requireSameOriginRequest()");
  expect(handler).toContain("requestIp()");
  expect(handler).toContain("incrementRateLimit(db, rateKey) > 120");
  expect(limiter).toBeGreaterThan(auth);
  expect(write).toBeGreaterThan(limiter);
});

test("Budget Surplus correction request and approval throttles require verified IP and preserve replay", () => {
  const source = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");
  const helperStart = source.indexOf("async function allowBudgetSurplusOperation");
  const helperEnd = source.indexOf("\n}", helperStart);
  const helper = source.slice(helperStart, helperEnd);
  expect(helper).toContain("requestIp()");
  expect(helper).toContain("if (!ip) return false");
  expect(helper).toContain('digestKey(scope + ":" + actorId + ":" + ip)');
  expect(helper).toContain("incrementRateLimit(db, rateKey)");

  const requestStart = source.indexOf("export const requestMyBudgetSurplusCorrection");
  const approvalStart = source.indexOf("export const approveOwnerBudgetSurplusCorrection", requestStart);
  const request = source.slice(requestStart, approvalStart);
  const approval = source.slice(approvalStart);
  const requestReplay = request.indexOf("if (prior)");
  const requestGate = request.indexOf('"budget-surplus-correction-request"');
  const requestSource = request.indexOf("loadBudgetSurplusCorrectionSource(db, data.sourceKind");
  expect(requestReplay).toBeGreaterThanOrEqual(0);
  expect(requestGate).toBeGreaterThan(requestReplay);
  expect(requestSource).toBeGreaterThan(requestGate);
  expect(request).toContain("allowBudgetSurplusOperation(db, actor.id");
  expect(request).toContain(", 5)");

  const approvalReplay = approval.indexOf("if (priorByKey)");
  const approvalGate = approval.indexOf('"budget-surplus-correction-approve"');
  const correctionRead = approval.indexOf("FROM budget_surplus_correction_cases WHERE id=?");
  expect(approvalReplay).toBeGreaterThanOrEqual(0);
  expect(approvalGate).toBeGreaterThan(approvalReplay);
  expect(correctionRead).toBeGreaterThan(approvalGate);
  expect(approval).toContain("allowBudgetSurplusOperation(db, actor.id");
  expect(approval).toContain(", 10)");
});

test("expensive owner Budget Surplus reads require verified-IP throttling after owner authorization", () => {
  const source = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");
  const gapStart = source.indexOf("export const getOwnerLegacyOrderCommissionSnapshotGapPreview");
  const myRequestsStart = source.indexOf("export const getMyBudgetSurplusCorrectionRequests", gapStart);
  const gap = source.slice(gapStart, myRequestsStart);
  const ledgerStart = source.indexOf("export const getOwnerBudgetSurplusLedger");
  const ledger = source.slice(ledgerStart);
  for (const [handler, scope, firstRead] of [
    [gap, "legacy-commission-snapshot-gap-preview", "SELECT COUNT(*) AS total_count FROM orders"],
    [ledger, "owner-budget-surplus-ledger-read", "SELECT id,allocation_id,bucket_key"],
  ] as const) {
    const auth = handler.indexOf("canReadBudgetSurplus(actor.id, ownerId)");
    const gate = handler.indexOf('"' + scope + '"');
    const read = handler.indexOf(firstRead);
    expect(handler).toContain("allowBudgetSurplusOperation(db, actor.id");
    expect(handler).toContain(", 30)");
    expect(gate).toBeGreaterThan(auth);
    expect(read).toBeGreaterThan(gate);
  }
});

test("customer Budget Surplus correction history read requires verified-IP throttling before its bounded join", () => {
  const source = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const getMyBudgetSurplusCorrectionRequests");
  const end = source.indexOf("export const getOwnerBudgetSurplusLedger", start);
  const handler = source.slice(start, end);
  const auth = handler.indexOf("if (!actor)");
  const gate = handler.indexOf('"my-budget-surplus-correction-requests-read"');
  const query = handler.indexOf("SELECT c.id,c.source_kind");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(handler).toContain("allowBudgetSurplusOperation(db, actor.id");
  expect(handler).toContain("requester_user_id=?");
  expect(handler).toContain("LIMIT 100");
  expect(handler).toContain(", 60)");
  expect(gate).toBeGreaterThan(auth);
  expect(query).toBeGreaterThan(gate);
});

test("public aggregate platform statistics require verified-IP throttling before table-wide counts", () => {
  const source = readFileSync(new URL("../src/lib/api/public-stats.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const getPublicStats");
  const handler = source.slice(start);
  const gate = handler.indexOf('digestKey("public-platform-stats:" + ip)');
  const query = handler.indexOf("SELECT (SELECT COUNT(*) FROM users)");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("requestIp()");
  expect(handler).toContain("if (!ip)");
  expect(handler).toContain("incrementRateLimit(db, rateKey) > 60");
  expect(gate).toBeGreaterThanOrEqual(0);
  expect(query).toBeGreaterThan(gate);
});

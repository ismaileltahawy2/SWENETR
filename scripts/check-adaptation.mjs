import { existsSync, readFileSync } from "node:fs";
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

const commerceApi = read("src/lib/api/commerce.functions.ts");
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

if (!orderHandler.includes("await db.batch([") ||
    !orderHandler.includes("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND stock>=?") ||
    !orderHandler.includes("WHERE changes()=1")) {
  failures.push("Order creation must atomically reserve available stock and create the order only when reservation succeeds");
}

if (!orderHandler.includes("INSERT INTO orders") ||
    !orderHandler.includes("WHERE changes()=1") ||
    !orderHandler.includes("WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)") ||
    !orderHandler.includes("if (!created) return { ok: false as const")) {
  failures.push("Order placement must gate order insertion on a successful stock claim, gate its creation event on the persisted order, and fail closed if the order cannot be confirmed");
}
if (!orderHandler.includes("'order_creation_guard'") ||
    !orderHandler.includes("NOT EXISTS (SELECT 1 FROM order_events WHERE order_id=? AND event_type='created')")) {
  failures.push("Order placement must roll back the stock claim and order if the creation audit event silently affects zero rows");
}

if (!orderHandler.includes("try {") ||
    !orderHandler.includes("catch {") ||
    !orderHandler.includes("const created = await db.prepare(\"SELECT id FROM orders WHERE id=?\")") ||
    !orderHandler.includes("if (!created) return { ok: false as const")) {
  failures.push("Order placement must reconcile ambiguous batch errors by querying the unique order ID and return failure if persistence cannot be confirmed");
}

const statusStart = commerceApi.indexOf("export const updateOrderStatus");
const statusEnd = commerceApi.indexOf("export const ", statusStart + 1);
const statusHandler = statusStart >= 0
  ? commerceApi.slice(statusStart, statusEnd > statusStart ? statusEnd : undefined)
  : "";
if (!statusHandler.includes("merchant_id=?") ||
    !statusHandler.includes("status IN ('pending','accepted')") ||
    !statusHandler.includes("stock=stock+(SELECT quantity FROM orders") ||
    !statusHandler.includes("WHERE changes()=1")) {
  failures.push("Order status updates must be merchant-scoped, state-checked, and restore stock only on a successful cancellation");
}

const fulfillmentTransition = statusHandler.match(/UPDATE orders SET status='fulfilled'[^"]*/)?.[0] ?? "";
const allocationInsert = statusHandler.match(/INSERT INTO commission_allocations[^"]*/)?.[0] ?? "";
if (!fulfillmentTransition.includes("commission_status='eligible'") ||
    !fulfillmentTransition.includes("EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")) {
  failures.push("Fulfillment must mark commission eligible only when the matching commission allocation exists");
}
if (!statusHandler.includes("'fulfillment_guard'") || !statusHandler.includes("NOT EXISTS (SELECT 1 FROM order_events WHERE id=?)")) {
  failures.push("Fulfillment must require the exact commission-allocation audit event ID");
}
if (!statusHandler.includes("SET status='cancelled', commission_status='cancelled'")) {
  failures.push("Cancellation must mark commission cancelled for every order, independent of referral attribution");
}
if (!statusHandler.includes("'cancellation_guard'") ||
    !statusHandler.includes("NOT EXISTS (SELECT 1 FROM order_events WHERE order_id=? AND event_type='cancelled')") ||
    !statusHandler.includes("تعذر إلغاء الطلب وإعادة المخزون وتسجيل الحدث معًا")) {
  failures.push("Cancellation must roll back if stock restoration or the cancellation audit event silently affects zero rows");
}

if (!statusHandler.includes("'acceptance_guard'") ||
    !statusHandler.includes("NOT EXISTS (SELECT 1 FROM order_events WHERE order_id=? AND event_type='accepted')") ||
    !statusHandler.includes("تعذر تحديث الطلب وتسجيل حدث التدقيق معًا")) {
  failures.push("Order acceptance must roll back if the accepted-state audit event silently affects zero rows");
}
if (!orderHandler.includes("'pending'") ||
    orderHandler.includes('data.referralCode ? "pending" : "not_applicable"')) {
  failures.push("Every newly placed order must begin with pending commission status regardless of referral attribution");
}
if (!statusHandler.includes("distribution.eligibleMerchantIds.length,expectedRewardCount,reserveReason") || !statusHandler.includes("CASE WHEN ?=1 THEN")) {
  failures.push("Association reserve reason must distinguish no eligible merchants from eligible merchants whose per-merchant reward rounds to zero");
}
const reserveGuardMigration = read("migrations/0015_commission_reserve_amount_guards.sql");
if (!reserveGuardMigration.includes("trg_commission_reserve_amount_within_bucket_share") ||
    !reserveGuardMigration.includes("trg_commission_reserve_total_within_commission") ||
    !reserveGuardMigration.includes("FROM association_pool_rewards reward") ||
    !reserveGuardMigration.includes("reward.allocation_id = a.id") ||
    !reserveGuardMigration.includes("referral_share_minor + association_pool_minor") ||
    !reserveGuardMigration.includes("reserves and Association rewards exceed distributable commission shares") ||
    !reserveGuardMigration.includes("trg_commission_reserve_reversed_terminal") ||
    !reserveGuardMigration.includes("OLD.status = 'reversed'") ||
    !reserveGuardMigration.includes("SUM(r.amount_minor)") ||
    reserveGuardMigration.includes("r.status <> 'reversed'")) {
  failures.push("Commission reserve inserts must conserve each allocation bucket and distributable shares, retaining reversed reserve amounts in historical caps");
}
const terminalAllocationWritesMigration = read("migrations/0019_terminal_allocation_write_guards.sql");
if (!terminalAllocationWritesMigration.includes("trg_commission_reserve_requires_open_allocation") ||
    !terminalAllocationWritesMigration.includes("trg_association_reward_requires_open_allocation") ||
    !terminalAllocationWritesMigration.includes("a.status NOT IN ('cancelled','reversed','paid')")) {
  failures.push("Terminal commission allocations must reject new reserve and Association reward writes");
}
const associationRewardMigration = read("migrations/0018_association_reward_allocation_guards.sql");
if (!associationRewardMigration.includes("trg_association_reward_matches_eligible_allocation") ||
    !associationRewardMigration.includes("trg_association_reward_within_pool_share") ||
    !associationRewardMigration.includes("o.status = 'fulfilled'") ||
    !associationRewardMigration.includes("o.commission_status = 'eligible'") ||
    !associationRewardMigration.includes("reserve.bucket_key = 'association'") ||
    !associationRewardMigration.includes("association_pool_minor")) {
  failures.push("Association rewards must match a fulfilled eligible order and verified product while conserving the full Association pool including reserves");
}
const orderAuditMigration = read("migrations/0017_order_audit_immutability.sql");
if (!orderAuditMigration.includes("trg_order_events_no_update") ||
    !orderAuditMigration.includes("trg_order_events_no_delete") ||
    !orderAuditMigration.includes("trg_order_with_history_no_delete")) {
  failures.push("Order audit events and orders with audit/financial history must be immutable against deletion or rewriting");
}
const terminalCommissionMigration = read("migrations/0016_terminal_commission_statuses.sql");
if (!terminalCommissionMigration.includes("trg_commission_allocation_terminal_status") ||
    !terminalCommissionMigration.includes("trg_association_reward_terminal_status") ||
    !terminalCommissionMigration.includes("OLD.status IN ('cancelled','reversed','paid')")) {
  failures.push("Cancelled, reversed, and paid commission ledger statuses must not be reactivated");
}
const commissionLifecycleMigration = read("migrations/0014_order_commission_status_consistency.sql");
if (!commissionLifecycleMigration.includes("trg_fulfilled_order_requires_eligible_commission_status") ||
    !commissionLifecycleMigration.includes("NEW.commission_status <> 'eligible'") ||
    !commissionLifecycleMigration.includes("trg_cancelled_order_requires_cancelled_commission_status") ||
    !commissionLifecycleMigration.includes("NEW.commission_status <> 'cancelled'") ||
    !commissionLifecycleMigration.includes("trg_terminal_order_commission_status_immutable") ||
    !commissionLifecycleMigration.includes("trg_cancelled_order_insert_requires_cancelled_commission_status") ||
    !commissionLifecycleMigration.includes("trg_eligible_commission_requires_fulfilled_order") ||
    !commissionLifecycleMigration.includes("trg_eligible_commission_insert_requires_fulfilled_order")) {
  failures.push("Database migration must enforce matching, immutable terminal order and commission statuses");
}
if (!allocationInsert.includes("WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted')") ||
    !allocationInsert.includes("NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)")) {
  failures.push("Commission allocation creation must require an accepted merchant-owned order and prevent duplicate ledger entries");
}

const registerStart = commerceApi.indexOf("export const registerAccount");
const loginStart = commerceApi.indexOf("export const loginAccount");
const registerHandler = registerStart >= 0 && loginStart > registerStart
  ? commerceApi.slice(registerStart, loginStart)
  : "";
if (!registerHandler.includes("await db.batch([") ||
    !registerHandler.includes('INSERT INTO users (id,full_name,email,password_hash,password_salt,role)') ||
    !registerHandler.includes('INSERT INTO sessions (id,user_id,expires_at)')) {
  failures.push("Account creation and initial session must be persisted atomically");
}

if (!commerceApi.includes('digestKey("order:" + ip)')) {
  failures.push("src/lib/api/commerce.functions.ts is missing: public order rate limiting");
}
if (!commerceApi.includes('digestKey("public-message:" + ip)')) {
  failures.push("src/lib/api/commerce.functions.ts is missing: public message rate limiting");
}

const publicMessageStart = commerceApi.indexOf("export const submitPublicMessage");
const publicMessageEnd = commerceApi.indexOf("export const getPublicStats", publicMessageStart + 1);
const publicMessageHandler = publicMessageStart >= 0
  ? commerceApi.slice(publicMessageStart, publicMessageEnd > publicMessageStart ? publicMessageEnd : undefined)
  : "";
if (!publicMessageHandler.includes("const ip = requestIp();") ||
    !publicMessageHandler.includes('if (!ip) return { ok: false as const') ||
    !publicMessageHandler.includes('digestKey("public-message:" + ip)') ||
    !publicMessageHandler.includes("incrementRateLimit(db, rateKey) > 5")) {
  failures.push("Public contact/suggestion submissions must fail closed without a verified client IP and enforce the intended rate limit");
}
if (!commerceApi.includes("incrementRateLimit")) {
  failures.push("src/lib/api/commerce.functions.ts is missing: shared rate-limit helper");
}
if (!commerceApi.includes("function isValidClientIp(value: string): boolean") ||
    !commerceApi.includes("Number(part) <= 255") ||
    !commerceApi.includes("new URL(`http://[${ip}]/`)") ||
    !commerceApi.includes("return ip && isValidClientIp(ip) ? ip : null;") ||
    !commerceApi.includes("function requestIp(): string | null") ||
    commerceApi.includes('"unknown-ip"')) {
  failures.push("src/lib/api/commerce.functions.ts must strictly validate Cloudflare-provided IPv4/IPv6 addresses and fail closed without a trusted IP");
}
if ((commerceApi.match(/if \(!ip\) return \{ ok: false as const/g) ?? []).length < 4) {
  failures.push("src/lib/api/commerce.functions.ts must fail closed when client IP is unavailable on rate-limited endpoints");
}

const appRoute = read("src/routes/app.tsx");
if (!appRoute.includes('<Navigate to="/dashboard" />')) {
  failures.push("The generic /app template must not be exposed; redirect it to the SWENETR dashboard");
}

const loginRoute = read("src/routes/login.tsx");
if (!loginRoute.includes('result.user.role === "merchant" ? "/dashboard" : "/"')) {
  failures.push("Successful login must route merchants to the dashboard and customer/supplier accounts to the public home");
}
if (!loginRoute.includes('r.user.role === "merchant" ? "/dashboard" : "/"')) {
  failures.push("An already-authenticated account must be redirected according to its role too");
}
const dashboardRoute = read("src/routes/dashboard.tsx");
if (!dashboardRoute.includes('else if (d.user.role !== "merchant") window.location.replace("/")')) {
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
if (!createProductHandler.includes("Math.round(price * 100) >= 1")) {
  failures.push("Product prices must remain at least one minor currency unit after conversion to stored cents");
}


const localD1Harness = read("scripts/test-d1-local.sh");
const localD1Config = read("wrangler.d1-test.jsonc");
if (!localD1Harness.includes('export SWENETR_D1_TEST_MODE=local') ||
    !localD1Harness.includes('test "${SWENETR_D1_TEST_MODE:-}" = "local"') ||
    !localD1Harness.includes('CONFIG="wrangler.d1-test.jsonc"') ||
    !localD1Harness.includes('DATABASE="swenetr-d1-test-only"') ||
    !localD1Harness.includes('grep -Fq \'"database_id": "00000000-0000-0000-0000-000000000000"\' "$CONFIG"') ||
    !localD1Harness.includes('grep -c \'"database_id"\' "$CONFIG")" -eq 1') ||
    !localD1Harness.includes('grep -c \'"database_name"\' "$CONFIG")" -eq 1') ||
    !localD1Harness.includes("D1_COMMANDS=") ||
    !localD1Harness.includes("bun[[:space:]]+run[[:space:]]+wrangler[[:space:]]+d1[[:space:]]") ||
    !localD1Harness.includes('test -n "$D1_COMMANDS"') ||
    !localD1Harness.includes('[[ "$command" == *"--local"* ]]') ||
    !localD1Harness.includes('[[ "$command" != *"--remote"* && "$command" != *"--preview"* ]]') ||
    !localD1Harness.includes('migrations apply "$DATABASE" --local --config "$CONFIG"') ||
    localD1Harness.includes('--yes') ||
    !localD1Harness.includes('migrations list "$DATABASE" --local --config "$CONFIG"') ||
    !localD1Config.includes('"name": "swenetr-d1-test-only"') ||
    !localD1Config.includes('"database_name": "swenetr-d1-test-only"') ||
    !localD1Config.includes('"database_id": "00000000-0000-0000-0000-000000000000"') ||
    !localD1Config.includes('"migrations_dir": "migrations"')) {
  failures.push("Local D1 test harness must fail closed on unexpected test config and keep every Wrangler D1 command local-only");
}

const reserveImmutabilityMigration = read("migrations/0020_commission_reserve_immutability.sql");
if (!reserveImmutabilityMigration.includes("CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_update") ||
    !reserveImmutabilityMigration.includes("CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_delete") ||
    !reserveImmutabilityMigration.includes("BEFORE UPDATE ON commission_reserves") ||
    !reserveImmutabilityMigration.includes("BEFORE DELETE ON commission_reserves")) {
  failures.push("Commission reserve records must be immutable append-only monetary audit records");
}

const exactCommissionSplitMigration = read("migrations/0022_exact_commission_split_guard.sql");
if (!exactCommissionSplitMigration.includes("trg_commission_allocation_exact_50_40_10") ||
    !exactCommissionSplitMigration.includes("NEW.project_share_minor") ||
    !exactCommissionSplitMigration.includes("NEW.referral_share_minor") ||
    !exactCommissionSplitMigration.includes("NEW.association_pool_minor") ||
    !exactCommissionSplitMigration.includes("NEW.gross_minor / 100") ||
    !exactCommissionSplitMigration.includes("NEW.gross_minor % 100 >= 50") ||
    !exactCommissionSplitMigration.includes("largest-remainder split")) {
  failures.push("Database must enforce the exact approved 50/40/10 commission split using largest-remainder apportionment");
}

const roundingReserveGuard = read("migrations/0023_disable_unallocated_rounding_bucket.sql");
if (!roundingReserveGuard.includes("trg_commission_rounding_reserve_disabled") ||
    !roundingReserveGuard.includes("NEW.bucket_key = 'rounding'") ||
    !roundingReserveGuard.includes("rounding reserves are not a distributable commission bucket")) {
  failures.push("Database must prevent generic rounding reserves from consuming already allocated commission shares");
}

const reserveReasonBucketGuard = read("migrations/0024_commission_reserve_reason_bucket_guard.sql");
if (!reserveReasonBucketGuard.includes("trg_commission_reserve_reason_matches_bucket") ||
    !reserveReasonBucketGuard.includes("no_verified_referral") ||
    !reserveReasonBucketGuard.includes("no_eligible_merchants") ||
    !reserveReasonBucketGuard.includes("fractional_minor_unit_remainder")) {
  failures.push("Database must enforce consistency between commission reserve reasons and accounting buckets");
}

const positiveCommissionAmounts = read("migrations/0025_positive_commission_ledger_amounts.sql");
if (!positiveCommissionAmounts.includes("trg_commission_reserve_positive_amount") ||
    !positiveCommissionAmounts.includes("trg_association_reward_positive_amount") ||
    !positiveCommissionAmounts.includes("NEW.amount_minor <= 0")) {
  failures.push("Commission reserves and Association rewards must reject zero-value ledger rows");
}

const commissionRuleVersionGuard = read("migrations/0026_commission_rule_version_guard.sql");
if (!commissionRuleVersionGuard.includes("trg_commission_allocation_rule_version_guard") ||
    !commissionRuleVersionGuard.includes("commission-split-v1-50-40-10")) {
  failures.push("Commission allocations must identify the approved commission calculation rule version");
}

const appendOnlyReplaceGuards = read("migrations/0021_append_only_replace_guards.sql");
for (const trigger of [
  "trg_commission_allocations_no_replace",
  "trg_association_rewards_no_replace",
  "trg_commission_reserves_no_replace",
  "trg_identity_review_events_no_replace",
  "trg_order_events_no_replace",
]) {
  if (!appendOnlyReplaceGuards.includes(`CREATE TRIGGER IF NOT EXISTS ${trigger}`)) {
    failures.push(`Append-only ledger migration must block SQLite REPLACE bypass: ${trigger}`);
  }
}
if ((appendOnlyReplaceGuards.match(/BEFORE INSERT ON/g) ?? []).length !== 5 ||
    !appendOnlyReplaceGuards.includes("REPLACE conflict algorithm")) {
  failures.push("Append-only ledger migration must guard all five immutable record tables before conflict replacement");
}

if (failures.length > 0) {
  console.error("SWENETR adaptation contract failed:\n");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("SWENETR commerce-route adaptation check passed.");

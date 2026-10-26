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
const clientIpValidator = read("src/lib/commerce/client-ip.ts");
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
if (!fulfillmentTransition.includes("EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)")) {
  failures.push("Fulfillment must transition only when the matching commission allocation exists");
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
    !publicMessageHandler.includes("incrementRateLimit(requireDb(), rateKey) > 5")) {
  failures.push("Public contact/suggestion submissions must fail closed without a verified client IP and enforce the intended rate limit");
}
if (!clientIpValidator.includes("export function isValidClientIp(value: string): boolean") ||
    !commerceApi.includes('import { isValidClientIp } from "../commerce/client-ip"') ||
    !commerceApi.includes('getRequestHeader("cf-connecting-ip")') ||
    !commerceApi.includes("return isValidClientIp(ip) ? ip : null") ||
    commerceApi.includes('getRequestHeader("x-forwarded-for")')) {
  failures.push("Rate-limited endpoints must validate the trusted Cloudflare client IP and reject malformed or client-spoofable proxy headers");
}
if (!commerceApi.includes("incrementRateLimit")) {
  failures.push("src/lib/api/commerce.functions.ts is missing: shared rate-limit helper");
}
if (!commerceApi.includes("function requestIp(): string | null") || commerceApi.includes('"unknown-ip"')) {
  failures.push("src/lib/api/commerce.functions.ts must not use a shared fallback IP rate-limit bucket");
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
const orderTotalMigration = read("migrations/0017_order_total_uses_order_commission_snapshot.sql");
const ledgerSqliteTests = read("tests/commerce-ledger-sqlite.test.ts");
const packageJson = JSON.parse(read("package.json"));
if (!orderTotalMigration.includes("DROP TRIGGER IF EXISTS trg_order_total_matches_quantity_and_unit_price_on_insert") ||
    !orderTotalMigration.includes("DROP TRIGGER IF EXISTS trg_order_total_matches_quantity_and_unit_price_on_update") ||
    !orderTotalMigration.includes("COALESCE(NEW.swenetr_commission_rate_bps, 0) > 0") ||
    !orderTotalMigration.includes("COALESCE(NEW.swenetr_commission_total_minor, 0)") ||
    !orderTotalMigration.includes("COALESCE(NEW.swenetr_commission_unit_minor, 0) * NEW.quantity") ||
    !orderTotalMigration.includes("external_platform_fee_total_minor") ||
    /\\bUPDATE\\s+orders\\b/i.test(orderTotalMigration) ||
    !ledgerSqliteTests.includes("order-level commission rounding is accepted when it differs from per-unit rounding") ||
    !ledgerSqliteTests.includes("order-level commission rounding can be lower than the sum of per-unit rounded fees")) {
  failures.push("Order-total database guards must use the saved order-level commission for current orders, preserve legacy arithmetic, and test both rounding directions");
}
const wranglerD1Commands = localD1Harness
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.startsWith("bunx wrangler d1"));
const configValidationPosition = localD1Harness.indexOf("const valid = exactKeys(config, expectedTopLevelKeys)");
const firstD1OperationPosition = localD1Harness.indexOf("\nbunx wrangler d1");
if (!localD1Harness.includes('CONFIG="wrangler.d1-test.jsonc"') ||
    !localD1Harness.includes('DATABASE="swenetr-d1-test-only"') ||
    !localD1Harness.includes('if [[ "${SWENETR_D1_TEST_MODE:-}" != "1" ]]') ||
    !localD1Harness.includes('node - "$CONFIG"') ||
    !localD1Harness.includes("const exactKeys = (value, expected)") ||
    !localD1Harness.includes("expectedTopLevelKeys") ||
    !localD1Harness.includes("expectedDatabaseKeys") ||
    !localD1Harness.includes('Object.keys(value).sort().join(",")') ||
    !localD1Harness.includes("process.exit(1)") ||
    configValidationPosition < 0 ||
    firstD1OperationPosition < 0 ||
    configValidationPosition > firstD1OperationPosition ||
    !localD1Harness.includes('config.database_id') && !localD1Harness.includes('databases[0].database_id === "00000000-0000-0000-0000-000000000000"') ||
    !localD1Harness.includes('databases[0].database_name === "swenetr-d1-test-only"') ||
    !localD1Harness.includes('databases[0].migrations_dir === "migrations"') ||
    !localD1Harness.includes('bunx wrangler d1 migrations apply "$DATABASE" --local --config "$CONFIG" --yes') ||
    !localD1Harness.includes('bunx wrangler d1 migrations list "$DATABASE" --local --config "$CONFIG"') ||
    wranglerD1Commands.length < 3 ||
    wranglerD1Commands.some((command) => !command.startsWith("bunx wrangler d1 ") || !command.includes("--local")) ||
    wranglerD1Commands.some((command) => /--remote|--preview/.test(command)) ||
    !localD1Config.includes('"name": "swenetr-d1-test-only"') ||
    !localD1Config.includes('"database_name": "swenetr-d1-test-only"') ||
    !localD1Config.includes('"database_id": "00000000-0000-0000-0000-000000000000"') ||
    !packageJson.scripts ||
    packageJson.scripts["test:d1:local"] !== "SWENETR_D1_TEST_MODE=1 bash scripts/test-d1-local.sh") {
  failures.push("Local D1 harness must strictly reject unknown config keys/values before database operations and keep every Wrangler D1 command local-only");
}
if (failures.length > 0) {
  console.error("SWENETR adaptation contract failed:\n");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("SWENETR commerce-route adaptation check passed.");

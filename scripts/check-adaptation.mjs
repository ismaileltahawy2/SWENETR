import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const activeFiles = [
  "src/routes/index.tsx",
  "src/routes/app.tsx",
  "src/routes/login.tsx",
  "src/routes/dashboard.tsx",
  "src/lib/api/commerce.functions.ts",
];
const failures = [];

for (const relativePath of activeFiles) {
  const path = join(root, relativePath);
  if (!existsSync(path)) {
    failures.push(`Missing active SWENETR file: ${relativePath}`);
    continue;
  }
  const source = readFileSync(path, "utf8");
  if (/\/presets\/|unsplash\.com|picsum\.photos|placehold\.co/.test(source)) {
    failures.push(`${relativePath} still references placeholder media`);
  }
}

const home = readFileSync(join(root, "src/routes/index.tsx"), "utf8");
for (const marker of ["component: HomePage", "listProducts", "getPublicStats", "listPublicMerchants"]) {
  if (!home.includes(marker)) failures.push(`Public home page is missing expected SWENETR feature: ${marker}`);
}

const appRoute = readFileSync(join(root, "src/routes/app.tsx"), "utf8");
if (!appRoute.includes('<Navigate to="/dashboard" />')) {
  failures.push("The generic /app template must not be exposed; redirect it to the real SWENETR dashboard");
}

const dashboard = readFileSync(join(root, "src/routes/dashboard.tsx"), "utf8");
for (const marker of ["createProduct", "deleteMerchantProduct", "getMerchantDashboard", "updateOrderStatus", 'd.user.role !== "merchant"']) {
  if (!dashboard.includes(marker)) failures.push(`Merchant dashboard is missing expected commerce function: ${marker}`);
}

const login = readFileSync(join(root, "src/routes/login.tsx"), "utf8");
if (!login.includes('result.user.role === "merchant" ? "/dashboard" : "/account"')) {
  failures.push("Successful login must route merchants to the dashboard and customers/suppliers to their account page");
}
if (!login.includes('r.user.role === "merchant" ? "/dashboard" : "/account"')) {
  failures.push("Existing sessions must route merchants to the dashboard and customers/suppliers to their account page");
}
const account = readFileSync(join(root, "src/routes/account.tsx"), "utf8");
for (const marker of ["getAccount", "user?.referral_code", "navigator.clipboard.writeText(user.referral_code)"]) {
  if (!account.includes(marker)) failures.push(`Customer/supplier account page is missing referral access: ${marker}`);
}

const commerce = readFileSync(join(root, "src/lib/api/commerce.functions.ts"), "utf8");
for (const marker of ["submitPublicMessage", "incrementRateLimit", "deleteMerchantProduct", "placeOrder"]) {
  if (!commerce.includes(marker)) failures.push(`Commerce server functions are missing expected control: ${marker}`);
}
if (!commerce.includes("Account creation and its initial session must succeed or fail together") || !commerce.includes("await db.batch([")) {
  failures.push("Account creation and initial session must be committed atomically");
}
if (!commerce.includes('digestKey("login-ip:" + ip)') || !commerce.includes("ipRateKey && await incrementRateLimit(db, ipRateKey) > 40")) {
  failures.push("Login must enforce the IP-wide rate limit when a trusted edge IP exists");
}
if (!commerce.includes('"login-email:" + data.email.toLowerCase()') || !commerce.includes("incrementRateLimit(db, rateKey) > 10")) {
  failures.push("Login must enforce the per-IP/email or fallback per-email rate limit");
}
if (!commerce.includes("Clear only the email-specific counter.") || !commerce.includes('DELETE FROM rate_limits WHERE rate_key=?").bind(rateKey).run()')) {
  failures.push("Successful login must clear the email-specific counter");
}
if (commerce.includes('DELETE FROM rate_limits WHERE rate_key=?").bind(ipRateKey)')) {
  failures.push("Successful login must not reset the shared IP-wide login budget");
}
if (!commerce.includes('digestKey("place-order:" + orderIp)') || !commerce.includes("orderIp && await incrementRateLimit(db")) {
  failures.push("Public order creation must enforce its IP rate limit when a trusted edge IP exists");
}
if (!commerce.includes('getRequestHeader("cf-connecting-ip")?.trim()') || !commerce.includes("return ip || null")) {
  failures.push("Rate limiting must not put all visitors without a trusted edge IP into one shared bucket");
}
if (!commerce.includes("messageIp && await incrementRateLimit(requireDb()")) {
  failures.push("Public message rate limiting must not create a shared unknown-IP bucket");
}

const metaPath = join(root, "src/app-meta.json");
if (!existsSync(metaPath)) {
  failures.push("src/app-meta.json is required");
} else {
  const meta = JSON.parse(readFileSync(metaPath, "utf8"));
  for (const field of ["og_title", "og_description", "favicon_url", "marketplace_cover_url"]) {
    if (typeof meta[field] !== "string" || meta[field].trim() === "") {
      failures.push(`src/app-meta.json must define ${field}`);
    }
  }
}

if (failures.length > 0) {
  console.error("SWENETR adaptation contract failed:\n");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`SWENETR adaptation contract passed (${activeFiles.length} active files checked).`);

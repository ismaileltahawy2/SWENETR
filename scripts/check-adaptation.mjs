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
if (!login.includes('result.user.role === "merchant" ? "/dashboard" : "/"')) {
  failures.push("Successful login must route users according to account role");
}
if (!login.includes('r.user.role === "merchant" ? "/dashboard" : "/"')) {
  failures.push("Existing sessions must route users according to account role");
}

const commerce = readFileSync(join(root, "src/lib/api/commerce.functions.ts"), "utf8");
for (const marker of ["submitPublicMessage", "incrementRateLimit", "deleteMerchantProduct", "placeOrder"]) {
  if (!commerce.includes(marker)) failures.push(`Commerce server functions are missing expected control: ${marker}`);
}

const integrityPath = join(root, "migrations/0005_commerce_integrity.sql");
if (!existsSync(integrityPath)) {
  failures.push("migrations/0005_commerce_integrity.sql is required for additive order-integrity guards");
} else {
  const integrity = readFileSync(integrityPath, "utf8");
  for (const marker of [
    "trg_orders_total_insert",
    "trg_orders_total_update",
    "NEW.total_minor != NEW.quantity * NEW.unit_price_minor",
  ]) {
    if (!integrity.includes(marker)) failures.push(`Commerce integrity migration is missing guard: ${marker}`);
  }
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

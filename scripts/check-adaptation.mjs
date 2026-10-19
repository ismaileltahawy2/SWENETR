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

const schemaPath = join(root, "migrations/0002_commerce_schema.sql");
if (!existsSync(schemaPath)) {
  failures.push("migrations/0002_commerce_schema.sql is required for the commerce database schema");
} else {
  const schema = readFileSync(schemaPath, "utf8");
  for (const table of ["users", "sessions", "rate_limits", "products", "orders", "order_events", "public_messages"]) {
    if (!new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+${table}\\b`, "i").test(schema)) {
      failures.push(`Commerce database schema is missing table definition: ${table}`);
    }
  }
  for (const column of ["password_hash", "password_salt", "expires_at", "deleted_at", "price_minor", "total_minor", "commission_status", "actor_user_id"]) {
    if (!schema.includes(column)) failures.push(`Commerce database schema is missing required column: ${column}`);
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

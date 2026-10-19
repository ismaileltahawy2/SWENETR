import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const failures = [];

// SWENETR's actual public homepage is the commerce network at "/". The
// legacy app-landing template is not the active public route, so verify the
// live architecture instead of requiring its unused LandingPage wrapper.
const landingRoutePath = join(root, "src/routes/index.tsx");
if (!existsSync(landingRoutePath)) {
  failures.push("src/routes/index.tsx is required");
} else {
  const landingRoute = readFileSync(landingRoutePath, "utf8");
  for (const [description, pattern] of [
    ["public commerce homepage", /component:\s*HomePage/],
    ["product search and catalog", /storeSearch|visibleProducts/],
    ["public network statistics", /getPublicStats/],
    ["merchant search", /listPublicMerchants|visibleMerchants/],
    ["language selector", /LANGUAGE_CATALOG|chooseLanguage/],
  ]) {
    if (!pattern.test(landingRoute)) failures.push(`public homepage is missing ${description}`);
  }
}

const appRoutePath = join(root, "src/routes/app.tsx");
if (!existsSync(appRoutePath) || !readFileSync(appRoutePath, "utf8").includes("previewMode")) {
  failures.push("src/routes/app.tsx must expose the full app and previewMode");
}

const customLayoutPath = join(root, "src/layouts/custom.tsx");
if (!existsSync(customLayoutPath)) {
  failures.push("src/layouts/custom.tsx is required");
} else {
  const customLayout = readFileSync(customLayoutPath, "utf8");
  for (const marker of [
    "Custom App",
    "Workspace overview",
    "Keep your workspace moving",
    "First workflow completed",
    "A concise view of current performance",
  ]) {
    if (customLayout.includes(marker)) failures.push(`src/layouts/custom.tsx still contains mock copy: ${marker}`);
  }
}

const meta = JSON.parse(readFileSync(join(root, "src/app-meta.json"), "utf8"));
for (const field of ["og_title", "og_description", "favicon_url", "marketplace_cover_url"]) {
  if (typeof meta[field] !== "string" || meta[field].trim() === "") {
    failures.push(`src/app-meta.json must define ${field}`);
  }
}

// Security regression contracts for the real server-function source.
const commercePath = join(root, "src/lib/api/commerce.functions.ts");
if (!existsSync(commercePath)) {
  failures.push("src/lib/api/commerce.functions.ts is required for commerce security checks");
} else {
  const commerce = readFileSync(commercePath, "utf8");
  const contract = (name, start, end, checks) => {
    const startIndex = commerce.indexOf(start);
    const endIndex = end ? commerce.indexOf(end, startIndex + start.length) : commerce.length;
    if (startIndex < 0 || endIndex < 0) {
      failures.push(`commerce security contract could not locate ${name}`);
      return;
    }
    const section = commerce.slice(startIndex, endIndex);
    for (const [description, pattern] of checks) {
      if (!pattern.test(section)) failures.push(`${name} is missing security condition: ${description}`);
    }
  };

  contract("placeOrder", "export const placeOrder", "export const getMerchantDashboard", [
    ["IP-keyed request limit", /digestKey\("place-order:"\s*\+\s*requestIp\(\)\)/],
    ["limit checked before product lookup", /incrementRateLimit\(db,\s*ipKey\)\s*>\s*20[\s\S]*?SELECT id,owner_id,title,price_minor/],
    ["stock guarded in atomic update", /UPDATE products SET stock=stock-\? WHERE id=\? AND status='active' AND stock>=\?/],
    ["order inserted only after stock update succeeds", /INSERT INTO orders[\s\S]*?WHERE changes\(\)=1/],
  ]);

  contract("submitPublicMessage", "export const submitPublicMessage", "export const getPublicStats", [
    ["IP-keyed request limit", /digestKey\("public-message:"\s*\+\s*requestIp\(\)\)/],
    ["limit checked before insert", /incrementRateLimit\(db,\s*ipKey\)\s*>\s*5[\s\S]*?INSERT INTO public_messages/],
  ]);

  contract("deleteMerchantProduct", "export const deleteMerchantProduct", "export const listPublicMerchants", [
    ["merchant role check", /user\.role\s*!==\s*"merchant"/],
    ["product owner check", /WHERE id=\? AND owner_id=\? AND deleted_at IS NULL/],
  ]);

  contract("updateOrderStatus", "export const updateOrderStatus", "export const submitPublicMessage", [
    ["merchant role check", /user\.role\s*!==\s*"merchant"/],
    ["cancel only pending or accepted orders", /status IN \('pending','accepted'\)/],
    ["restore stock only after successful cancellation", /UPDATE products SET stock=stock\+\(SELECT quantity FROM orders WHERE id=\? AND status='cancelled'\)[\s\S]*?AND changes\(\)=1/],
    ["accepted/fulfilled transitions require expected previous state", /WHERE id=\? AND merchant_id=\? AND status=\?/],
  ]);
}

if (failures.length > 0) {
  console.error("Custom template is not fully adapted:\n");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Custom template adaptation check passed.");

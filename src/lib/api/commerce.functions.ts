import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { COMMISSION_RATE_RULE_VERSION, calculateCommissionMinor, calculateFixedCommissionComponents, distributeAssociationPool } from "../commerce/commission-allocation";
import { calculateCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";
import { calculateCommissionRateRestatementPreview } from "../commerce/commission-restatement-preview";
import { summarizeCommissionRestatementRowsByCurrency } from "../commerce/commission-restatement-batch-summary";
import { distributeReferralTreePool, distributeReferralTreePoolTahawy } from "../commerce/referral-distribution";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { calculateTahawyNetTotals } from "../commerce/budget-surplus-net";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { calculateMerchantListedOrderPrice } from "../commerce/merchant-listed-price";
import { calculateBuyerPaidCommissionOrderPrice, hasValidBuyerPaidCommissionOrderSnapshot } from "../commerce/buyer-paid-commission-pricing";
import { matchesOrderPlacementRequest } from "../commerce/order-placement-idempotency";
import { majorToMinorUnits } from "../commerce/major-to-minor-units";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";
import { resolveOrderReferralAncestry } from "../commerce/referral-ancestry-resolver";
import { loadVerifiedReferralAncestry } from "../commerce/referral-ancestry-loader";
import { loadVerifiedReferralV3RoleAncestry, type ReferralV3RoleAncestryResult } from "../commerce/referral-v3-role-ancestry-loader";
import { buildVersionedVerifiedReferralAttributionPlan } from "../commerce/verified-referral-attribution-plan";
import { type RegistrationTreeRuleVersion } from "../commerce/registration-referral-weighting";
import { buildReferralSettlementDestinations } from "../commerce/referral-settlement-destinations";
import {
  REFERRAL_CHANNEL_RULE_VERSION_V1,REFERRAL_CHANNEL_RULE_VERSION_V2,
  REFERRAL_DISTRIBUTION_POLICY_V1,REFERRAL_DISTRIBUTION_POLICY_V2,
  resolveReferralDistributionMinorShares,resolveReferralDistributionTahawyShares,
} from "../commerce/referral-channel-allocation";
import { deriveHorizontalRouteReferrers, type StockoutJourneyHopAttributionInput } from "../commerce/stockout-route-referral-attribution";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION, LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION, hasEligibleHorizontalReferralChannel, resolveEligibleHorizontalRouteReferrers, type HorizontalReferralEligibilityReason } from "../commerce/horizontal-referral-eligibility";
import { validateReferralSettlementEvidence } from "../commerce/referral-settlement-evidence";
import { writeReferralSettlementMaterialization, type ReferralSettlementMaterialization } from "../commerce/referral-settlement-writer";
import { reconcileHeldReferralSettlement } from "../commerce/referral-settlement-audit";
import { verifyReferralSettlementMaterialization } from "../commerce/referral-settlement-materialization-verifier";
import { buildReferralV2VerticalEvidenceInsertPlan, loadReferralV2VerticalEvidenceSnapshot } from "../commerce/referral-v2-vertical-evidence";
import { buildReferralV3RoleAncestryBatchGuard } from "../commerce/referral-v3-ancestry-batch-guard";
import { buildStockoutRouteJourneySnapshot } from "../commerce/stockout-route-journey-snapshot";
import { isCustomerDisplayCurrency } from "../commerce/customer-display-currency";
import { fetchCbeOfficialRates } from "../commerce/cbe-official-rates-provider";
import { addCbeIndicativeDisplayPrices } from "../commerce/customer-product-display-price";
import { buildReferralV3FulfillmentBatchPlan, isReferralV3FulfillmentEnabled, loadReferralV3FulfillmentPreflights } from "../commerce/referral-v3-fulfillment-batch-plan";
import { resolveReferralV3ReplaySourcePools } from "../commerce/referral-v3-replay-allocation";
import { prepareReferralV3FulfillmentSettlement } from "../commerce/referral-v3-fulfillment-settlement";

type UserRole = "customer" | "merchant" | "supplier";
type PublicUser = { id: string; full_name: string; email: string; role: UserRole };
type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: string; currency: string; status: string; referral_code: string | null; commission_status: string; commission_snapshot_required?: number; referral_distribution_policy_version?: string; created_at: string };
type MerchantDashboardOrderRow = Omit<Order, "total_minor"> & { total_minor: number; total_minor_text: string };
const COOKIE = "swenetr_session";
const uuid = () => crypto.randomUUID();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function randomSalt() { const salt = new Uint8Array(16); crypto.getRandomValues(salt); return base64(salt); }
async function digestKey(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
}
async function digestHex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function requestIp(): string | null {
  // Cloudflare sets this header at the edge; never merge unrelated visitors into a shared fallback bucket.
  const ip = getRequestHeader("cf-connecting-ip");
  return ip && ip.trim() ? ip : null;
}
async function incrementRateLimit(db: ReturnType<typeof requireDb>, key: string) {
  // Keep the auxiliary table bounded; stale counters have no security value.
  await db.prepare("DELETE FROM rate_limits WHERE window_started_at < datetime('now','-2 days')").run();
  await db.prepare("INSERT INTO rate_limits (rate_key,attempt_count,window_started_at) VALUES (?,1,datetime('now')) ON CONFLICT(rate_key) DO UPDATE SET attempt_count=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE rate_limits.attempt_count+1 END, window_started_at=CASE WHEN rate_limits.window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE rate_limits.window_started_at END").bind(key).run();
  const row = await db.prepare("SELECT attempt_count FROM rate_limits WHERE rate_key=?").bind(key).first<{attempt_count:number}>();
  return row?.attempt_count ?? 1;
}
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromBase64(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return base64(new Uint8Array(bits));
}
function cookieValue() {
  const cookie = getRequestHeader("cookie") ?? "";
  const part = cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(`${COOKIE}=`));
  if (!part) return null;
  try { return decodeURIComponent(part.slice(COOKIE.length + 1)); } catch { return null; }
}
function setSessionCookie(value: string, maxAge: number) {
  setResponseHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
function requireDb() {
  const { DB } = bindings();
  if (!DB) throw new Error("قاعدة البيانات غير مفعّلة بعد. أعد النشر بعد تفعيل إعداد قاعدة البيانات.");
  return DB;
}
async function currentUser(): Promise<PublicUser | null> {
  const token = cookieValue();
  if (!token) return null;
  const db = requireDb();
  const row = await db.prepare(`SELECT users.id, users.full_name, users.email, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND sessions.expires_at > datetime('now')`).bind(token).first<PublicUser>();
  return row ?? null;
}
const authInput = z.object({ fullName: z.string().trim().min(2).max(90), email: z.string().trim().email().max(180), password: z.string().min(10).max(128), role: z.enum(["customer", "merchant", "supplier"]), referralCode: z.string().trim().max(40).optional().default("") });
export const registerAccount = createServerFn({ method: "POST" }).validator(authInput).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  const ipKey = await digestKey("register:" + ip);
  if (await incrementRateLimit(db, ipKey) > 5) return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
  if (exists) return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  const suppliedReferralCode = data.referralCode.trim();
  let referrerUserId: string | null = null;
  if (suppliedReferralCode) {
    const referrer = await db.prepare("SELECT user_id FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active' LIMIT 1")
      .bind(suppliedReferralCode).first<{user_id:string}>();
    if (!referrer) return { ok: false as const, message: "كود الإحالة غير صحيح أو غير مفعّل. راجع الكود أو أنشئ الحساب دون إحالة." };
    referrerUserId = referrer.user_id;
  }
  const salt = randomSalt();
  const hash = await passwordHash(data.password, salt);
  const id = uuid();
  const token = uuid();
  // Keep account creation, its initial session, and verified registration-code ancestry atomic.
  const statements = [
    db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)").bind(id,data.fullName,email,hash,salt,data.role),
    db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,id)
  ];
  if (referrerUserId) {
    const edgeId = uuid();
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,verified_at,parent_role_at_creation,child_role_at_creation) SELECT ?,user_referral_codes.user_id,?,user_referral_codes.referral_code,'verified',json_object('method','registration_code','sessionId',?,'verifiedAt',datetime('now')),datetime('now'),parent.role,child.role FROM user_referral_codes JOIN users parent ON parent.id=user_referral_codes.user_id JOIN users child ON child.id=? WHERE user_referral_codes.user_id=? AND upper(user_referral_codes.referral_code)=upper(?) AND user_referral_codes.status='active' AND user_referral_codes.user_id<>?")
      .bind(edgeId,id,token,id,referrerUserId,suppliedReferralCode,id));
    // If the code was disabled or the edge could not be recorded during the batch,
    // force a NOT NULL failure so account, session and ancestry all roll back together.
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) SELECT ?,NULL,?,'invalid','verified','registration_edge_guard' WHERE NOT EXISTS (SELECT 1 FROM referral_tree_edges WHERE child_user_id=?)")
      .bind(uuid(),id,id));
  }
  await db.batch(statements);
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id, full_name: data.fullName, email, role: data.role } satisfies PublicUser };
});
export const loginAccount = createServerFn({ method: "POST" }).validator(z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) })).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  // Apply both an IP-wide limit and a per-IP/per-account limit. A per-account-only
  // key lets an attacker bypass throttling by cycling through many email addresses.
  const ipRateKey = await digestKey("login-ip:" + ip);
  const accountRateKey = await digestKey("login-account:" + ip + ":" + data.email.toLowerCase());
  const [ipAttempts, accountAttempts] = await Promise.all([
    incrementRateLimit(db, ipRateKey),
    incrementRateLimit(db, accountRateKey),
  ]);
  if (ipAttempts > 30 || accountAttempts > 10) return { ok: false as const, message: "تم تجاوز عدد محاولات تسجيل الدخول. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const row = await db.prepare("SELECT id,full_name,email,role,password_hash,password_salt FROM users WHERE email=?").bind(data.email.toLowerCase()).first<PublicUser & {password_hash:string;password_salt:string}>();
  // Perform the same expensive password derivation for unknown emails to reduce
  // account-enumeration timing differences. This salt is only a dummy, never stored.
  const saltForCheck = row?.password_salt ?? "AAAAAAAAAAAAAAAAAAAAAA==";
  const candidateHash = await passwordHash(data.password, saltForCheck);
  if (!row || candidateHash !== row.password_hash) return { ok: false as const, message: "بيانات الدخول غير صحيحة." };
  // Clear only this account's limiter. Keep the IP-wide counter so a successful
  // login cannot reset the shared budget and enable repeated attempts against other accounts.
  await db.prepare("DELETE FROM rate_limits WHERE rate_key=?").bind(accountRateKey).run();
  const token = uuid();
  await db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,row.id).run();
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role } satisfies PublicUser };
});
export const logoutAccount = createServerFn({ method: "POST" }).handler(async () => {
  const token = cookieValue();
  if (token) await requireDb().prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
  setSessionCookie("", 0);
  return { ok: true };
});
export const getAccount = createServerFn({ method: "GET" }).handler(async () => ({ user: await currentUser() }));
export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const products = await db.prepare("SELECT id,title,description,category,price_minor,currency,stock,status,created_at FROM products WHERE status='active' AND deleted_at IS NULL ORDER BY CASE WHEN owner_id IS NULL THEN 0 ELSE 1 END, created_at DESC LIMIT 60").all<Product>();
  const rows = products.results ?? [];

  // Public visitors, merchants, suppliers, and customers without a foreign
  // display preference always receive the original merchant-listed prices.
  const actor = await currentUser();
  if (!actor || actor.role !== "customer") return { products: rows };
  const preference = await db.prepare(
    "SELECT customer_display_currency FROM users WHERE id=? AND role='customer' LIMIT 1",
  ).bind(actor.id).first<{ customer_display_currency: string | null }>();
  const targetCurrency = preference?.customer_display_currency;
  if (!targetCurrency || targetCurrency === "EGP" || !isCustomerDisplayCurrency(targetCurrency)) {
    return { products: rows };
  }
  const hasEligibleEgpPrice = rows.some((product) =>
    product.currency === "EGP"
    && Number.isSafeInteger(product.price_minor)
    && product.price_minor > 0
  );
  if (!hasEligibleEgpPrice) return { products: rows };

  // Customer-specific price output must never be shared by a browser or edge
  // cache. One direct CBE fetch serves all eligible EGP products in this request;
  // the observation stays in memory and is discarded after the response.
  setResponseHeader("Cache-Control", "private, no-store");
  try {
    const observation = await fetchCbeOfficialRates({ fetcher: fetch });
    return {
      products: addCbeIndicativeDisplayPrices(rows, targetCurrency, observation),
    };
  } catch {
    // FX display is optional. Never hide or replace the merchant's original price.
    return { products: rows };
  }
});

export const listPublicStockoutRouteOptions = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const rows = await db.prepare(
    `WITH RECURSIVE route_paths AS (
       SELECT r.id AS starting_route_id,
              r.id AS terminal_route_id,
              r.receiving_product_id,
              r.receiving_merchant_id,
              r.canonical_product_id,
              r.manufacturing_year,
              r.attempt_no,
              1 AS hop_count,
              json_array(r.id) AS route_ids_json,
              origin.title AS original_product_title,
              original_owner.full_name AS original_merchant_name
       FROM stockout_referral_routes r
       JOIN products receiving
         ON receiving.id=r.receiving_product_id
        AND receiving.owner_id=r.receiving_merchant_id
        AND receiving.canonical_product_id=r.canonical_product_id
        AND receiving.status='active'
        AND receiving.deleted_at IS NULL
       JOIN products origin ON origin.id=r.original_product_id
        AND origin.owner_id=r.original_merchant_id
        AND origin.canonical_product_id=r.canonical_product_id
        AND origin.status='active' AND origin.deleted_at IS NULL
       JOIN users original_owner
         ON original_owner.id=r.original_merchant_id
        AND original_owner.role='merchant'
       JOIN canonical_product_identities c
         ON c.id=r.canonical_product_id
        AND c.verification_status='verified'
        AND json_extract(c.canonical_key,'$[2]')=r.manufacturing_year
       WHERE r.route_status IN ('restock_notified','listing_hidden')
         AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
                     WHERE episode.merchant_id=r.original_merchant_id
                       AND episode.canonical_product_id=r.canonical_product_id
                       AND episode.status='open')=1
         AND (SELECT COUNT(*) FROM orders eligible
              WHERE eligible.merchant_id=r.original_merchant_id
                AND eligible.status='fulfilled'
                AND eligible.canonical_product_id=r.canonical_product_id)>=3
         AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
              WHERE inventory.owner_id=r.original_merchant_id
                AND inventory.canonical_product_id=r.canonical_product_id
                AND inventory.deleted_at IS NULL)=0
         AND (
           r.route_status='listing_hidden'
           OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
           OR EXISTS (
             SELECT 1 FROM stockout_referral_routes terminal
             WHERE terminal.original_product_id=r.original_product_id
               AND terminal.route_status='listing_hidden'
           )
         )
       UNION ALL
       SELECT p.starting_route_id,
              next.id,
              next.receiving_product_id,
              next.receiving_merchant_id,
              next.canonical_product_id,
              next.manufacturing_year,
              p.attempt_no,
              p.hop_count + 1,
              json_insert(p.route_ids_json,'$[#]',next.id),
              p.original_product_title,
              p.original_merchant_name
       FROM route_paths p
       JOIN stockout_referral_routes next
         ON next.original_product_id=p.receiving_product_id
        AND next.original_merchant_id=p.receiving_merchant_id
        AND next.canonical_product_id=p.canonical_product_id
        AND next.manufacturing_year=p.manufacturing_year
        AND next.route_status IN ('restock_notified','listing_hidden')
       JOIN products source
         ON source.id=next.original_product_id
        AND source.owner_id=next.original_merchant_id
        AND source.status='active'
        AND source.deleted_at IS NULL
        AND source.stock=0
        AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
                    WHERE episode.merchant_id=next.original_merchant_id
                      AND episode.canonical_product_id=next.canonical_product_id
                      AND episode.status='open')=1
        AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
             WHERE inventory.owner_id=source.owner_id
               AND inventory.canonical_product_id=source.canonical_product_id
               AND inventory.deleted_at IS NULL)=0
       JOIN products next_receiving
         ON next_receiving.id=next.receiving_product_id
        AND next_receiving.owner_id=next.receiving_merchant_id
        AND next_receiving.status='active'
        AND next_receiving.deleted_at IS NULL
        AND next_receiving.stock>0
        AND next_receiving.canonical_product_id=next.canonical_product_id
       JOIN users next_owner
         ON next_owner.id=next.receiving_merchant_id
        AND next_owner.role='merchant'
       JOIN canonical_product_identities identity
         ON identity.id=next.canonical_product_id
        AND identity.verification_status='verified'
        AND json_extract(identity.canonical_key,'$[2]')=next.manufacturing_year
       WHERE p.hop_count < 4
         AND (SELECT COUNT(*) FROM orders eligible
              WHERE eligible.merchant_id=source.owner_id
                AND eligible.status='fulfilled'
                AND eligible.canonical_product_id=source.canonical_product_id) >= 3
         AND NOT EXISTS (
           SELECT 1
           FROM json_each(p.route_ids_json) visited_id
           JOIN stockout_referral_routes visited ON visited.id=visited_id.value
           WHERE visited.original_product_id=next.receiving_product_id
              OR visited.receiving_product_id=next.receiving_product_id
              OR visited.original_merchant_id=next.receiving_merchant_id
              OR visited.receiving_merchant_id=next.receiving_merchant_id
         )
     )
     SELECT p.starting_route_id AS route_id,
            p.terminal_route_id,
            p.receiving_product_id,
            p.original_product_title,
            p.original_merchant_name,
            p.attempt_no,
            p.hop_count
     FROM route_paths p
     JOIN products final_product
       ON final_product.id=p.receiving_product_id
      AND final_product.owner_id=p.receiving_merchant_id
      AND final_product.status='active'
      AND final_product.deleted_at IS NULL
      AND final_product.stock>0
     ORDER BY p.receiving_product_id,p.hop_count DESC,p.starting_route_id
     LIMIT 300`,
  ).all<{
    route_id:string;
    terminal_route_id:string;
    receiving_product_id:string;
    original_product_title:string;
    original_merchant_name:string;
    attempt_no:number;
    hop_count:number;
  }>();
  return { routes: rows.results ?? [] };
});
export const createProduct = createServerFn({ method: "POST" }).validator(z.object({ title: z.string().trim().min(2).max(100), description: z.string().trim().max(600).default(""), category: z.string().trim().min(2).max(120), price: z.number().positive().max(100000000).refine((price) => { try { return majorToMinorUnits(price, 2) >= 1; } catch { return false; } }, "السعر يجب أن يكون قرشًا واحدًا على الأقل"), stock: z.number().int().min(0).max(1000000), brand: z.string().trim().max(80).optional().default(""), model: z.string().trim().max(120).optional().default(""), manufacturingYear: z.string().trim().max(10).optional().default(""), variant: z.string().trim().max(120).optional().default(""), capacitySpec: z.string().trim().max(80).optional().default(""), memorySpec: z.string().trim().max(80).optional().default(""), color: z.string().trim().max(60).optional().default(""), condition: z.enum(["new","used","refurbished","other"]).default("other"), regionVersion: z.string().trim().max(80).optional().default(""), barcode: z.string().trim().max(80).optional().default("") })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "يجب تسجيل الدخول بحساب تاجر لإضافة منتج." };
  const db = requireDb();
  const id = uuid();
  let canonicalProductId: string | null = null;
  if (data.brand && data.model) {
    const canonicalKey = createCanonicalProductKey(data);
    await db.prepare("INSERT OR IGNORE INTO canonical_product_identities (id,brand,model,variant,capacity_spec,memory_spec,color,condition,region_version,barcode,canonical_key,verification_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'unverified')").bind(uuid(),data.brand,data.model,data.variant,data.capacitySpec,data.memorySpec,data.color,data.condition,data.regionVersion,data.barcode,canonicalKey).run();
    const identity = await db.prepare("SELECT id FROM canonical_product_identities WHERE canonical_key=?").bind(canonicalKey).first<{id:string}>();
    canonicalProductId = identity?.id ?? null;
  }
  const statements = [
    db.prepare("INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,?,?,?,'EGP',?,'active',?)")
      .bind(id,user.id,data.title,data.description,data.category,majorToMinorUnits(data.price, 2),data.stock,canonicalProductId),
  ];
  if (data.stock > 0) {
    statements.push(
      db.prepare("INSERT INTO merchant_product_restock_events (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key) VALUES (?,?,?,?,?,'new_listing_stock',?,0,?,?)")
        .bind(uuid(),user.id,id,canonicalProductId,user.id,data.stock,data.stock,"new-listing-stock:"+id),
    );
  }
  await db.batch(statements);
  return { ok: true as const, id, canonicalProductId, identityStatus: canonicalProductId ? "unverified" as const : "missing" as const };
});
/** Add inventory to a merchant-owned listing and explicitly close its stockout episode. */
export const restockMerchantProduct = createServerFn({ method: "POST" })
  .validator(z.object({
    productId: z.string().trim().min(1).max(120),
    quantity: z.number().int().min(1).max(1000000),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "سجّل الدخول بحساب التاجر المالك لإضافة مخزون." };
    }
    const db = requireDb();
    const existing = await db.prepare(
      "SELECT id,merchant_id,product_id,quantity_added FROM merchant_product_restock_events WHERE idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{
      id:string;merchant_id:string;product_id:string;quantity_added:number;
    }>();
    if (existing) {
      if (existing.merchant_id !== actor.id || existing.product_id !== data.productId
        || existing.quantity_added !== data.quantity) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لإعادة تخزين مختلفة؛ استخدم مفتاحًا جديدًا." };
      }
      return { ok: true as const, repeated: true as const, eventId: existing.id };
    }

    const product = await db.prepare(
      "SELECT id,owner_id,canonical_product_id,stock,status,deleted_at FROM products WHERE id=? LIMIT 1",
    ).bind(data.productId).first<{
      id:string;owner_id:string|null;canonical_product_id:string|null;stock:number;
      status:string;deleted_at:string|null;
    }>();
    if (!product || product.owner_id !== actor.id || product.status !== "active"
      || product.deleted_at !== null || !Number.isSafeInteger(product.stock)
      || product.stock < 0 || product.stock > Number.MAX_SAFE_INTEGER - data.quantity) {
      return { ok: false as const, message: "المنتج لا يتبع حسابك أو غير متاح لإضافة المخزون أو أن الكمية تتجاوز الحد الآمن." };
    }

    const eventId = uuid();
    try {
      const results = await db.batch([
        db.prepare("UPDATE products SET stock=stock+? WHERE id=? AND owner_id=? AND stock=? AND status='active' AND deleted_at IS NULL AND stock<=?")
          .bind(data.quantity,product.id,actor.id,product.stock,Number.MAX_SAFE_INTEGER-data.quantity),
        db.prepare("INSERT INTO merchant_product_restock_events (id,merchant_id,product_id,canonical_product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key) SELECT ?,?,?,?,?, 'merchant_restock',?,?,?,? WHERE changes()=1")
          .bind(eventId,actor.id,product.id,product.canonical_product_id,actor.id,data.quantity,product.stock,product.stock+data.quantity,data.idempotencyKey),
        db.prepare("INSERT INTO merchant_product_restock_events (id,merchant_id,product_id,actor_user_id,event_kind,quantity_added,stock_before,stock_after,idempotency_key) SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL WHERE NOT EXISTS (SELECT 1 FROM merchant_product_restock_events WHERE id=? AND idempotency_key=?)")
          .bind(eventId,data.idempotencyKey),
      ]);
      if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) {
        // A competing exact request can commit first while this batch's
        // conditional UPDATE/INSERT statements safely affect zero rows.
        // Resolve that lost race through the same idempotency readback used
        // for thrown batch errors instead of returning a false failure.
        const concurrentWinner = await db.prepare(
          "SELECT id,merchant_id,product_id,quantity_added FROM merchant_product_restock_events WHERE idempotency_key=? LIMIT 1",
        ).bind(data.idempotencyKey).first<{
          id:string;merchant_id:string;product_id:string;quantity_added:number;
        }>();
        if (concurrentWinner && concurrentWinner.merchant_id === actor.id
          && concurrentWinner.product_id === data.productId
          && concurrentWinner.quantity_added === data.quantity) {
          return { ok: true as const, repeated: true as const, eventId: concurrentWinner.id };
        }
        return { ok: false as const, message: "لم يتم تسجيل إضافة المخزون وسجل إعادة التزويد معًا؛ لم نعتبر العملية ناجحة." };
      }
    } catch {
      const retry = await db.prepare(
        "SELECT id,merchant_id,product_id,quantity_added FROM merchant_product_restock_events WHERE idempotency_key=? LIMIT 1",
      ).bind(data.idempotencyKey).first<{
        id:string;merchant_id:string;product_id:string;quantity_added:number;
      }>();
      if (retry && retry.merchant_id === actor.id && retry.product_id === data.productId
        && retry.quantity_added === data.quantity) {
        return { ok: true as const, repeated: true as const, eventId: retry.id };
      }
      return { ok: false as const, message: "تعذر تأكيد إضافة المخزون؛ راجع المخزون وسجل إعادة التزويد قبل إعادة المحاولة." };
    }
    return { ok: true as const, repeated: false as const, eventId, stock: product.stock + data.quantity };
  });

export const deleteMerchantProduct = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const result = await requireDb().prepare("UPDATE products SET status='paused', deleted_at=datetime('now') WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(data.productId, user.id).run();
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم حذف المنتج؛ ربما لا يتبع حسابك أو أنه محذوف بالفعل." };
  return { ok: true as const };
});
export const listPublicMerchants = createServerFn({ method: "GET" }).handler(async () => {
  const rows = await requireDb().prepare("SELECT users.full_name, COUNT(products.id) AS product_count FROM users LEFT JOIN products ON products.owner_id=users.id AND products.status='active' AND products.deleted_at IS NULL WHERE users.role='merchant' GROUP BY users.id, users.full_name HAVING COUNT(products.id)>0 ORDER BY product_count DESC, users.full_name ASC LIMIT 100").all<{full_name:string;product_count:number}>();
  return { merchants: rows.results ?? [] };
});
export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1), stockoutRouteId: z.string().trim().min(1).max(120).optional(), journeyId: z.string().trim().min(1).max(120).optional(), customerName: z.string().trim().min(2).max(90), phone: z.string().trim().min(7).max(30), address: z.string().trim().min(5).max(400), quantity: z.number().int().min(1).max(100), referralCode: z.string().trim().max(80).optional().default(""), idempotencyKey: z.string().uuid() })).handler(async ({ data }) => {
  const db = requireDb();
  const actor = await currentUser();
  const customerUserId = actor?.role === "customer" ? actor.id : null;
  // A retry reuses the client-generated key. Resolve an already committed order
  // before rate limiting or touching inventory so a lost response cannot
  // reserve stock twice.
  const prior = await db.prepare("SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.delivery_address,o.quantity,o.unit_price_minor,o.total_minor,o.commission_basis_minor,o.commission_snapshot_required,o.commission_policy_version,o.commission_transaction_kind,o.commission_rate_rule_version,o.commission_rate_basis_points,o.commission_payer_rule_version,o.commission_payer,o.commission_split_rule_version,o.commission_total_minor,o.buyer_commission_minor,o.seller_commission_minor,o.buyer_payable_total_minor,o.seller_net_minor,o.currency,o.referral_code,o.customer_user_id,COALESCE((SELECT s.starting_route_id FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE i.order_id=o.id),(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id)) AS stockout_route_id,(SELECT i.journey_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_journey_id,(SELECT i.journey_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS journey_id,(SELECT s.idempotency_key FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE i.order_id=o.id) AS journey_session_key,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?").bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;delivery_address:string;quantity:number;unit_price_minor:number;total_minor:number;commission_basis_minor:number;commission_snapshot_required:number;commission_policy_version:string|null;commission_transaction_kind:string|null;commission_rate_rule_version:string|null;commission_rate_basis_points:number|null;commission_payer_rule_version:string|null;commission_payer:string|null;commission_split_rule_version:string|null;commission_total_minor:number|null;buyer_commission_minor:number|null;seller_commission_minor:number|null;buyer_payable_total_minor:number|null;seller_net_minor:number|null;currency:string;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;stockout_journey_id:string|null;journey_id:string|null;journey_session_key:string|null;has_created_event:number}>();
  if (prior) {
    const sameRequest = matchesOrderPlacementRequest(prior, {
      productId: data.productId,
      customerName: data.customerName,
      phone: data.phone,
      address: data.address,
      quantity: data.quantity,
      referralCode: data.referralCode || null,
      customerUserId,
      stockoutRouteId: data.stockoutRouteId ?? null,
      stockoutJourneyId: data.journeyId ?? null,
    });
    if (!sameRequest || (data.journeyId !== undefined && prior.journey_id !== data.journeyId)
      || (prior.journey_session_key?.startsWith("stockout-journey-start:") && prior.journey_id !== data.journeyId)) {
      return { ok: false as const, message: "مفتاح المحاولة مرتبط بطلب أو رحلة ببيانات مختلفة؛ لم يتم إنشاء طلب جديد. راجع حالة الطلب السابق قبل بدء محاولة جديدة." };
    }
    if (!prior.merchant_id || prior.has_created_event !== 1) return { ok: false as const, message: "تعذر تأكيد سجل الطلب السابق؛ لا تعِد الإرسال بهذا المفتاح قبل مراجعة حالة الطلب." };
    if (prior.commission_snapshot_required === 1 && !hasValidBuyerPaidCommissionOrderSnapshot({
      unitPriceMinor: prior.unit_price_minor,
      quantity: prior.quantity,
      currency: prior.currency,
      totalMinor: prior.total_minor,
      commissionBasisMinor: prior.commission_basis_minor,
      commissionSnapshotRequired: prior.commission_snapshot_required,
      commissionPolicyVersion: prior.commission_policy_version,
      commissionTransactionKind: prior.commission_transaction_kind,
      commissionRateRuleVersion: prior.commission_rate_rule_version,
      commissionRateBasisPoints: prior.commission_rate_basis_points,
      commissionPayerRuleVersion: prior.commission_payer_rule_version,
      commissionPayer: prior.commission_payer,
      commissionSplitRuleVersion: prior.commission_split_rule_version,
      commissionTotalMinor: prior.commission_total_minor,
      buyerCommissionMinor: prior.buyer_commission_minor,
      sellerCommissionMinor: prior.seller_commission_minor,
      buyerPayableTotalMinor: prior.buyer_payable_total_minor,
      sellerNetMinor: prior.seller_net_minor,
    })) return { ok: false as const, message: "تعذر إثبات لقطة العمولة الأصلية للطلب السابق؛ أوقفنا إعادة التأكيد دون إعادة حساب العمولة أو إنشاء طلب جديد." };
    return { ok: true as const, orderId: prior.id, totalMinor: prior.total_minor, buyerCommissionMinor: prior.buyer_commission_minor, buyerPayableTotalMinor: prior.buyer_payable_total_minor, commissionPolicyVersion: prior.commission_policy_version, currency: prior.currency, message: "تم تأكيد الطلب المسجل سابقًا؛ لم يُخصم المخزون مرة أخرى." };
  }
  // Existing idempotent retries can be reconciled without an IP-based rate-limit key.
  // New order attempts still fail closed when the request IP cannot be established.
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const rateKey = await digestKey("order:" + ip);
  if (await incrementRateLimit(db, rateKey) > 20) return { ok: false as const, message: "تم تجاوز عدد الطلبات المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const product = await db.prepare("SELECT id,owner_id,title,price_minor,currency,stock,status,canonical_product_id,deleted_at FROM products WHERE id=?").bind(data.productId).first<Pick<Product,"id"|"owner_id"|"title"|"price_minor"|"currency"|"stock"|"status"|"canonical_product_id"> & { deleted_at: string | null }>();
  // Seed/demo products have no merchant owner; never create an orphan order for them.
  if (!product || product.status !== "active" || product.deleted_at !== null || !product.owner_id) {
    return { ok: false as const, message: "المنتج غير متاح للطلب حاليًا؛ يجب أن يكون تابعًا لتاجر مسجل." };
  }
  let routeIntent: { id: string; original_product_id: string; original_merchant_id: string; receiving_product_id: string; receiving_merchant_id: string; canonical_product_id: string; manufacturing_year: string; route_status: string } | null = null;
  if (data.stockoutRouteId && !data.journeyId) {
    return { ok: false as const, message: "يجب إنشاء رحلة موثقة والتحقق من جميع مراحل المسار قبل ربطه بالطلب." };
  }
  if (data.journeyId && !data.stockoutRouteId) {
    return { ok: false as const, message: "يجب تحديد المسار الأول للرحلة." };
  }
  if (data.stockoutRouteId) {
    let routeLookupId = data.stockoutRouteId;
    if (data.journeyId) {
      const journeyStart = await db.prepare(
        "SELECT starting_route_id,status,order_id FROM stockout_route_chain_sessions WHERE id=? LIMIT 1",
      ).bind(data.journeyId).first<{starting_route_id:string;status:string;order_id:string|null}>();
      const terminal = await db.prepare(
        "SELECT route_id FROM stockout_route_chain_hops WHERE journey_id=? ORDER BY hop_index DESC LIMIT 1",
      ).bind(data.journeyId).first<{route_id:string}>();
      if (!journeyStart || journeyStart.starting_route_id !== data.stockoutRouteId
        || journeyStart.status !== "resolved" || journeyStart.order_id !== null || !terminal) {
        return { ok: false as const, message: "جلسة الرحلة لا تطابق المسار الأول أو لم تعد مفتوحة؛ لم يتم حجز المخزون." };
      }
      routeLookupId = terminal.route_id;
    }
    routeIntent = await db.prepare("SELECT id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status FROM stockout_referral_routes WHERE id=?").bind(routeLookupId).first<{id:string;original_product_id:string;original_merchant_id:string;receiving_product_id:string;receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;route_status:string}>();
    if (!routeIntent || !["restock_notified","listing_hidden"].includes(routeIntent.route_status)
      || routeIntent.receiving_product_id !== product.id
      || routeIntent.receiving_merchant_id !== product.owner_id
      || !product.canonical_product_id
      || routeIntent.canonical_product_id !== product.canonical_product_id) {
      return { ok: false as const, message: "مسار الإحالة غير صالح لهذا المنتج أو لم يكتمل إشعار أطرافه؛ لم يتم حجز المخزون." };
    }
    const verifiedIdentity = await db.prepare("SELECT verification_status FROM canonical_product_identities WHERE id=?").bind(routeIntent.canonical_product_id).first<{verification_status:string}>();
    if (verifiedIdentity?.verification_status !== "verified") {
      return { ok: false as const, message: "هوية المنتج المرتبط بالمسار تحتاج إلى تحقق؛ لم يتم حجز المخزون." };
    }
  }
  if (!Number.isSafeInteger(product.price_minor) || product.price_minor < 1) {
    return { ok: false as const, message: "تعذر التحقق من سعر المنتج بشكل آمن. تواصل مع التاجر." };
  }
  if (product.currency !== "EGP") {
    return { ok: false as const, message: "عمولة الطلبات غير مفعلة لهذه العملة حتى اعتماد دقة عملتها؛ لم يتم حجز المخزون." };
  }
  if (!Number.isSafeInteger(product.stock) || product.stock < data.quantity) {
    return { ok: false as const, message: "الكمية المطلوبة أكبر من المخزون المتاح." };
  }
  let orderPrice: ReturnType<typeof calculateMerchantListedOrderPrice>;
  try {
    orderPrice = calculateMerchantListedOrderPrice(product.price_minor, data.quantity);
  } catch {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  const unitPayableMinor = orderPrice.payableUnitMinor;
  const total = orderPrice.payableTotalMinor;
  const commissionBasis = orderPrice.commissionBasisMinor;
  let buyerCommissionPrice: ReturnType<typeof calculateBuyerPaidCommissionOrderPrice>;
  try {
    buyerCommissionPrice = calculateBuyerPaidCommissionOrderPrice(product.price_minor, data.quantity);
  } catch {
    return { ok: false as const, message: "تعذر حساب عمولة المشتري بصورة آمنة. تواصل مع التاجر." };
  }
  if (buyerCommissionPrice.grossSaleMinor !== commissionBasis) {
    return { ok: false as const, message: "تعذر مطابقة أساس العمولة مع إجمالي سعر التاجر." };
  }
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(commissionBasis) || commissionBasis < 1 || commissionBasis > total) {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  if (data.journeyId && !routeIntent) {
    return { ok: false as const, message: "لا يمكن ربط رحلة إحالة بطلب لا يحمل مسار إحالة نهائيًا." };
  }
  type ExistingJourneyRow = { id:string; starting_route_id:string; status:string; order_id:string|null; resolution_policy_version:string };
  let existingJourney: ExistingJourneyRow | null = null;
  let journeyHopRows: Array<{
    id:string; hop_index:number; route_id:string; predecessor_hop_id:string|null;
    original_product_id:string; original_merchant_id:string; receiving_product_id:string;
    receiving_merchant_id:string; canonical_product_id:string; manufacturing_year:string;
    route_status_snapshot:string; current_route_status:string;
  }> = [];
  if (data.journeyId && routeIntent) {
    existingJourney = await db.prepare(
      "SELECT id,starting_route_id,status,order_id,resolution_policy_version FROM stockout_route_chain_sessions WHERE id=? LIMIT 1",
    ).bind(data.journeyId).first<ExistingJourneyRow>();
    const hopResult = await db.prepare(
      "SELECT h.id,h.hop_index,h.route_id,h.predecessor_hop_id,h.original_product_id,h.original_merchant_id,h.receiving_product_id,h.receiving_merchant_id,h.canonical_product_id,h.manufacturing_year,h.route_status_snapshot,r.route_status AS current_route_status FROM stockout_route_chain_hops h JOIN stockout_referral_routes r ON r.id=h.route_id WHERE h.journey_id=? ORDER BY h.hop_index",
    ).bind(data.journeyId).all<typeof journeyHopRows[number]>();
    journeyHopRows = hopResult.results ?? [];
    const lastHop = journeyHopRows[journeyHopRows.length - 1];
    const validPath = !!existingJourney && existingJourney.status === "resolved"
      && existingJourney.order_id === null && journeyHopRows.length >= 1 && journeyHopRows.length <= 4
      && journeyHopRows[0]?.route_id === existingJourney.starting_route_id
      && lastHop?.route_id === routeIntent.id
      && lastHop.receiving_product_id === product.id
      && lastHop.receiving_merchant_id === product.owner_id
      && lastHop.canonical_product_id === routeIntent.canonical_product_id
      && journeyHopRows.every((hop,index) =>
        hop.hop_index === index + 1
        && hop.route_status_snapshot === hop.current_route_status
        && ["restock_notified","listing_hidden"].includes(hop.current_route_status)
        && (index === 0
          ? hop.predecessor_hop_id === null
          : hop.predecessor_hop_id === journeyHopRows[index - 1].id
            && journeyHopRows[index - 1].receiving_product_id === hop.original_product_id
            && journeyHopRows[index - 1].receiving_merchant_id === hop.original_merchant_id
            && journeyHopRows[index - 1].canonical_product_id === hop.canonical_product_id
            && journeyHopRows[index - 1].manufacturing_year === hop.manufacturing_year));
    if (!validPath) {
      return { ok: false as const, message: "جلسة الرحلة غير مفتوحة أو أن سلسلة المراحل لا تطابق المسار النهائي والمنتج المطلوب؛ لم يتم حجز المخزون." };
    }
  }
  const orderId = uuid();
  const creationEventId = uuid();
  const journeySessionId = routeIntent ? (data.journeyId ?? uuid()) : null;
  const journeyHopId = routeIntent
    ? (data.journeyId ? journeyHopRows[journeyHopRows.length - 1]?.id ?? null : uuid())
    : null;
  const journeyPolicyVersion = existingJourney?.resolution_policy_version ?? "stockout-route-resolution-v1";
  const journeySnapshotJson = routeIntent && journeySessionId && journeyHopId
    ? buildStockoutRouteJourneySnapshot(journeyPolicyVersion, data.journeyId
        ? journeyHopRows.map(hop => ({
            hopIndex: hop.hop_index, routeId: hop.route_id,
            originalProductId: hop.original_product_id, originalMerchantId: hop.original_merchant_id,
            receivingProductId: hop.receiving_product_id, receivingMerchantId: hop.receiving_merchant_id,
            canonicalProductId: hop.canonical_product_id, manufacturingYear: hop.manufacturing_year,
            routeStatus: hop.route_status_snapshot as "restock_notified" | "listing_hidden",
          }))
        : [{
            hopIndex: 1, routeId: routeIntent.id,
            originalProductId: routeIntent.original_product_id, originalMerchantId: routeIntent.original_merchant_id,
            receivingProductId: routeIntent.receiving_product_id, receivingMerchantId: routeIntent.receiving_merchant_id,
            canonicalProductId: routeIntent.canonical_product_id, manufacturingYear: routeIntent.manufacturing_year,
            routeStatus: routeIntent.route_status as "restock_notified" | "listing_hidden",
          }])
    : null;
  const journeySnapshotHash = journeySnapshotJson ? await digestHex(journeySnapshotJson) : null;
  const journeyIdempotencyKey = routeIntent
    ? (data.journeyId ? "stockout-journey-bind:" + data.idempotencyKey : "stockout-journey:" + data.idempotencyKey)
    : null;
  try {
    const statements = [
      db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?").bind(data.quantity,product.id,data.quantity,product.owner_id,product.price_minor,product.currency,product.canonical_product_id ?? null),
      db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,referral_tree_rule_version,referral_distribution_policy_version) SELECT ?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE changes()=1").bind(orderId,product.id,product.owner_id,data.customerName,data.phone,data.address,data.quantity,unitPayableMinor,total,commissionBasis,product.currency,data.referralCode || null,data.referralCode ? "pending" : "not_applicable",product.canonical_product_id ?? null,data.idempotencyKey,customerUserId,1,buyerCommissionPrice.commissionPolicyVersion,buyerCommissionPrice.commissionTransactionKind,buyerCommissionPrice.commissionRateRuleVersion,buyerCommissionPrice.commissionRateBasisPoints,buyerCommissionPrice.payerRuleVersion,"buyer",buyerCommissionPrice.commissionSplitRuleVersion,buyerCommissionPrice.commissionMinor,buyerCommissionPrice.buyerCommissionMinor,buyerCommissionPrice.sellerCommissionMinor,buyerCommissionPrice.buyerPayableTotalMinor,total,REGISTRATION_TREE_RULE_V1,REFERRAL_DISTRIBUTION_POLICY_V2),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','تم تسجيل الطلب من واجهة SWENETR' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)").bind(creationEventId,orderId,orderId),
    ];
    if (routeIntent && journeySessionId && journeyHopId && journeySnapshotHash && journeyIdempotencyKey && journeySnapshotJson) {
      if (!data.journeyId) {
        statements.push(
          db.prepare("INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending') AND EXISTS (SELECT 1 FROM stockout_referral_routes WHERE id=? AND route_status IN ('restock_notified','listing_hidden'))")
            .bind(journeySessionId,routeIntent.id,journeyIdempotencyKey,journeyPolicyVersion,orderId,routeIntent.id),
          db.prepare("INSERT INTO stockout_route_chain_hops (id,journey_id,hop_index,route_id,predecessor_hop_id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status_snapshot) SELECT ?,?,1,r.id,NULL,r.original_product_id,r.original_merchant_id,r.receiving_product_id,r.receiving_merchant_id,r.canonical_product_id,r.manufacturing_year,r.route_status FROM stockout_referral_routes r JOIN stockout_route_chain_sessions s ON s.id=? AND s.status='resolved' WHERE r.id=? AND r.route_status IN ('restock_notified','listing_hidden') AND r.route_status=?")
            .bind(journeyHopId,journeySessionId,journeySessionId,routeIntent.id,routeIntent.route_status),
          db.prepare("INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) SELECT ?,?,'resolved',?,'Server resolved the initial stockout route edge' WHERE EXISTS (SELECT 1 FROM stockout_route_chain_hops WHERE id=? AND journey_id=?)")
            .bind(uuid(),journeySessionId,journeyIdempotencyKey + ":resolved",journeyHopId,journeySessionId),
        );
      }
      statements.push(
        db.prepare("INSERT INTO stockout_route_order_intents (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,journey_id,terminal_hop_id,path_snapshot_sha256) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending' AND product_id=? AND merchant_id=? AND canonical_product_id=?)")
          .bind(uuid(),routeIntent.id,orderId,data.idempotencyKey,routeIntent.original_product_id,routeIntent.original_merchant_id,routeIntent.receiving_product_id,routeIntent.receiving_merchant_id,routeIntent.canonical_product_id,routeIntent.manufacturing_year,journeySessionId,journeyHopId,journeySnapshotHash,orderId,product.id,product.owner_id,product.canonical_product_id),
        db.prepare("UPDATE stockout_route_chain_sessions SET status='order_pending',order_id=?,terminal_hop_id=?,path_snapshot_json=?,path_snapshot_sha256=? WHERE id=? AND status='resolved' AND order_id IS NULL AND EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=? AND i.journey_id=? AND i.terminal_hop_id=? AND i.path_snapshot_sha256=?)")
          .bind(orderId,journeyHopId,journeySnapshotJson,journeySnapshotHash,journeySessionId,orderId,journeySessionId,journeyHopId,journeySnapshotHash),
        db.prepare("INSERT INTO stockout_route_chain_events (id,journey_id,order_id,from_status,to_status,idempotency_key,note) SELECT ?,?,?,'resolved','order_pending',?,'Journey bound to the pending order and immutable full path snapshot' WHERE EXISTS (SELECT 1 FROM stockout_route_chain_sessions WHERE id=? AND status='order_pending' AND order_id=?)")
          .bind(uuid(),journeySessionId,orderId,journeyIdempotencyKey + ":order_pending",journeySessionId,orderId),
      );
    } else if (routeIntent) {
      throw new Error("journey snapshot preparation failed");
    }
    // Conditional statements may affect zero rows without aborting D1 batch.
    // The NOT NULL sentinel verifies the order, route intent, session, hop and audit facts.
    statements.push(
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,NULL,'order_creation_guard','' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=? AND o.commission_snapshot_required=1 AND o.buyer_payable_total_minor IS NOT NULL AND (? IS NULL OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_referral_routes r ON r.id=i.route_id JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_hops h ON h.id=i.terminal_hop_id WHERE i.order_id=o.id AND i.route_id=? AND r.route_status IN ('restock_notified','listing_hidden') AND r.receiving_product_id=o.product_id AND r.receiving_merchant_id=o.merchant_id AND r.canonical_product_id IS o.canonical_product_id AND s.status='order_pending' AND s.order_id=o.id AND s.path_snapshot_sha256=i.path_snapshot_sha256 AND h.journey_id=s.id AND EXISTS (SELECT 1 FROM stockout_route_chain_events je WHERE je.journey_id=s.id AND je.to_status='resolved') AND EXISTS (SELECT 1 FROM stockout_route_chain_events je WHERE je.journey_id=s.id AND je.to_status='order_pending'))))")
        .bind(uuid(),creationEventId,orderId,product.owner_id,routeIntent?.id ?? null,routeIntent?.id ?? null),
    );
    await db.batch(statements);
  } catch {
    // Reconcile by this request’s unique order ID below instead of assuming the batch outcome.
  }
  // Do not infer success from an order row alone after a batch error. Confirm this
  // request's exact creation event and merchant-owned order before reporting success.
  let created: { id: string; buyer_commission_minor: number; buyer_payable_total_minor: number; commission_policy_version: string } | null;
  try {
    created = await db.prepare("SELECT o.id,o.buyer_commission_minor,o.buyer_payable_total_minor,o.commission_policy_version FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=?").bind(creationEventId,orderId,product.owner_id).first<{id:string;buyer_commission_minor:number;buyer_payable_total_minor:number;commission_policy_version:string}>();
  } catch {
    // If reconciliation itself is unavailable, the commit outcome is unknown.
    // Do not encourage an immediate retry that could create a duplicate order.
    return { ok: false as const, message: "تعذر التحقق من نتيجة تسجيل الطلب مؤقتًا؛ لا تعِد إرسال الطلب قبل مراجعة حالة الطلب." };
  }
  if (created) {
    return { ok: true as const, orderId, totalMinor: total, buyerCommissionMinor: created.buyer_commission_minor, buyerPayableTotalMinor: created.buyer_payable_total_minor, commissionPolicyVersion: created.commission_policy_version, currency: product.currency, message: "تم تسجيل الطلب. عمولة SWENETR ظاهرة كبند منفصل يتحمله المشتري؛ الدفع الإلكتروني غير مفعّل في هذه النسخة." };
  }
  // A concurrent retry may have won the unique-key race while this batch rolled
  // back. Reconcile by the stable client key and verify the full request payload.
  let concurrent: { id: string; product_id: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; total_minor: number; commission_policy_version: string | null; buyer_commission_minor: number | null; buyer_payable_total_minor: number | null; currency: string; referral_code: string | null; customer_user_id: string | null; stockout_route_id: string | null; stockout_journey_id: string | null; has_created_event: number } | null;
  try {
    concurrent = await db.prepare("SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.delivery_address,o.quantity,o.total_minor,o.commission_policy_version,o.buyer_commission_minor,o.buyer_payable_total_minor,o.currency,o.referral_code,o.customer_user_id,(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_route_id,(SELECT i.journey_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_journey_id,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?").bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;delivery_address:string;quantity:number;total_minor:number;commission_policy_version:string|null;buyer_commission_minor:number|null;buyer_payable_total_minor:number|null;currency:string;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;stockout_journey_id:string|null;has_created_event:number}>();
  } catch {
    return { ok: false as const, message: "تعذر التحقق من نتيجة تسجيل الطلب مؤقتًا؛ لا تعِد إرسال الطلب قبل مراجعة حالة الطلب." };
  }
  if (concurrent) {
    const sameRequest = matchesOrderPlacementRequest(concurrent, {
      productId: data.productId,
      customerName: data.customerName,
      phone: data.phone,
      address: data.address,
      quantity: data.quantity,
      referralCode: data.referralCode || null,
      customerUserId,
      stockoutRouteId: data.stockoutRouteId ?? null,
      stockoutJourneyId: data.journeyId ?? null,
    });
    if (sameRequest && concurrent.merchant_id && concurrent.has_created_event === 1) {
      return { ok: true as const, orderId: concurrent.id, totalMinor: concurrent.total_minor, buyerCommissionMinor: concurrent.buyer_commission_minor, buyerPayableTotalMinor: concurrent.buyer_payable_total_minor, commissionPolicyVersion: concurrent.commission_policy_version, currency: concurrent.currency, message: "تم تأكيد الطلب المسجل سابقًا؛ لم يُخصم المخزون مرة أخرى." };
    }
    if (!sameRequest) return { ok: false as const, message: "مفتاح المحاولة مرتبط بطلب ببيانات مختلفة؛ لم يتم إنشاء طلب جديد. راجع حالة الطلب السابق قبل بدء محاولة جديدة." };
  }
  return { ok: false as const, message: "لم يتم تأكيد تسجيل الطلب وسجل التدقيق؛ لم نعتبر الطلب ناجحًا." };
});
export const getMerchantDashboard = createServerFn({ method: "GET" }).handler(async () => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { user, products: [] as Product[], orders: [] as Order[], stats: { products: 0, orders: 0, pending: 0, fulfilledOrders: 0 } };
  const db = requireDb();
  const [products, orders, stats] = await Promise.all([
    db.prepare(`SELECT p.id,p.owner_id,p.title,p.description,p.category,p.price_minor,p.currency,p.stock,p.status,p.created_at,p.canonical_product_id,
        (SELECT COUNT(*) FROM orders o WHERE o.product_id=p.id AND o.status='fulfilled') AS fulfilled_sales,
        (SELECT c.verification_status FROM canonical_product_identities c WHERE c.id=p.canonical_product_id) AS identity_verification_status,
        (SELECT json_extract(c.canonical_key,'$[2]') FROM canonical_product_identities c WHERE c.id=p.canonical_product_id) AS manufacturing_year
        FROM products p WHERE p.owner_id=? AND p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 50`).bind(user.id).all<Product>(),
    db.prepare("SELECT orders.*, CAST(orders.total_minor AS TEXT) AS total_minor_text, products.title AS product_title FROM orders JOIN products ON products.id=orders.product_id AND products.owner_id=orders.merchant_id WHERE orders.merchant_id=? ORDER BY orders.created_at DESC LIMIT 50").bind(user.id).all<MerchantDashboardOrderRow>(),
    db.prepare("SELECT COUNT(DISTINCT CASE WHEN products.status='active' AND products.deleted_at IS NULL THEN products.id END) AS products, COUNT(orders.id) AS orders, SUM(CASE WHEN orders.status='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN orders.status='fulfilled' THEN 1 ELSE 0 END) AS fulfilledOrders FROM products LEFT JOIN orders ON orders.product_id=products.id AND orders.merchant_id=products.owner_id WHERE products.owner_id=?").bind(user.id).first<{products:number;orders:number;pending:number;fulfilledOrders:number|null}>()
  ]);
  return { user, products: products.results ?? [], orders: (orders.results ?? []).map(({ total_minor_text, ...order }) => ({ ...order, total_minor: total_minor_text })), stats: { products: stats?.products ?? 0, orders: stats?.orders ?? 0, pending: stats?.pending ?? 0, fulfilledOrders: stats?.fulfilledOrders ?? 0 } };
});
type HorizontalReferralEligibilityDecision = {
  merchantId: string;
  hopIndex: number;
  routeHopId: string;
  canonicalProductId: string;
  priorFulfilledSales: number;
  stockAtDecision: number;
  stockoutEpisodeId: string | null;
  entitlementCountBefore: number;
  entitlementSequence: number | null;
  eligible: boolean;
  reason: HorizontalReferralEligibilityReason;
  snapshotJson: string;
};
function toVerifiedRoleAncestry(
  result: ReferralV3RoleAncestryResult,
): ReturnType<typeof resolveOrderReferralAncestry> {
  if (result.evidence.state === "unverified") {
    return {
      ok: false, reason: "unverified_ancestry",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    };
  }
  if (result.evidence.state === "verified_absent") {
    return resolveOrderReferralAncestry(result.evidence.subjectId, []);
  }
  return {
    ok: true,
    rootToLeafUserIds: result.beneficiaryIdsRootToLeaf,
    edgeIdsRootToLeaf: result.edgeIdsRootToLeaf,
    ruleVersions: result.ruleVersions,
  };
}

type ReferralChannelAvailabilityEvidence = {
  treeAvailable: boolean;
  transactionAvailable: boolean;
  evidenceVerified: boolean;
  routeValid: boolean;
  horizontalReferralRuleVersion: string;
  horizontalReferralEligibilitySnapshotJson: string | null;
  horizontalReferralEligibilitySnapshotSha256: string | null;
  horizontalReferralEligibilityDecisions: HorizontalReferralEligibilityDecision[];
};

type HorizontalReferralEligibilitySnapshot = {
  policyVersion: string;
  canonicalProductId: string | null;
  executingMerchantId: string;
  decisions: Array<Omit<HorizontalReferralEligibilityDecision, "snapshotJson">>;
};

async function resolveHorizontalReferralEligibilityEvidence(input: {
  db: ReturnType<typeof requireDb>;
  order: { id:string; canonical_product_id:string|null };
  executingMerchantId: string;
  expectedJourneyStatus: "order_pending" | "fulfilled";
  allocationId?: string;
  journeyHops: Array<StockoutJourneyHopAttributionInput & { id: string }>;
  referrers: ReturnType<typeof deriveHorizontalRouteReferrers>;
}): Promise<{
  transactionAvailable: boolean;
  evidenceVerified: boolean;
  horizontalReferralRuleVersion: string;
  horizontalReferralEligibilitySnapshotJson: string | null;
  horizontalReferralEligibilitySnapshotSha256: string | null;
  horizontalReferralEligibilityDecisions: HorizontalReferralEligibilityDecision[];
}> {
  if (input.expectedJourneyStatus === "fulfilled") {
    if (!input.allocationId) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    const allocation = await input.db.prepare(
      "SELECT horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256 FROM commission_allocations WHERE id=? AND order_id=? LIMIT 1",
    ).bind(input.allocationId,input.order.id).first<{
      horizontal_referral_rule_version:string;
      horizontal_referral_eligibility_snapshot:string|null;
      horizontal_referral_eligibility_snapshot_sha256:string|null;
    }>();
    if (!allocation) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    if (allocation.horizontal_referral_rule_version === "horizontal-referral-eligibility-legacy") {
      const unexpectedRows = await input.db.prepare(
        "SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE order_id=? AND allocation_id=?",
      ).bind(input.order.id,input.allocationId).first<{count:number}>();
      return {
        transactionAvailable: hasEligibleHorizontalReferralChannel({
          ruleVersion: allocation.horizontal_referral_rule_version,
          routeParticipantCount: input.referrers.length,
          decisions: [],
        }),
        evidenceVerified: (unexpectedRows?.count ?? 0) === 0,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    if (allocation.horizontal_referral_rule_version !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
      || !allocation.horizontal_referral_eligibility_snapshot
      || !allocation.horizontal_referral_eligibility_snapshot_sha256) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    try {
      const parsed = JSON.parse(allocation.horizontal_referral_eligibility_snapshot) as HorizontalReferralEligibilitySnapshot;
      const digest = await digestHex(allocation.horizontal_referral_eligibility_snapshot);
      if (digest !== allocation.horizontal_referral_eligibility_snapshot_sha256
        || parsed.policyVersion !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
        || parsed.canonicalProductId !== (input.order.canonical_product_id ?? null)
        || parsed.executingMerchantId !== input.executingMerchantId
        || !Array.isArray(parsed.decisions)
        || parsed.decisions.length !== input.referrers.length) {
        throw new Error("horizontal eligibility snapshot header mismatch");
      }
      const rows = await input.db.prepare(
        `SELECT decision.*,hop.hop_index
         FROM horizontal_referral_eligibility_decisions decision
         JOIN stockout_route_chain_hops hop ON hop.id=decision.route_hop_id
         WHERE decision.order_id=? AND decision.allocation_id=?
         ORDER BY hop.hop_index ASC`,
      ).bind(input.order.id,input.allocationId).all<{
        id:string;order_id:string;allocation_id:string;merchant_id:string;canonical_product_id:string;
        route_hop_id:string;policy_version:string;prior_fulfilled_sales:number;stock_at_decision:number;
        stockout_episode_id:string|null;entitlement_count_before:number;entitlement_sequence:number|null;
        eligible:number;reason:HorizontalReferralEligibilityReason;snapshot_json:string;idempotency_key:string;
        hop_index:number;
      }>();
      if (rows.results.length !== parsed.decisions.length) throw new Error("horizontal eligibility decision row count mismatch");
      const decisions: HorizontalReferralEligibilityDecision[] = [];
      for (let index=0; index<rows.results.length; index+=1) {
        const row=rows.results[index];
        const snapshotDecision=parsed.decisions[index];
        const referrer=input.referrers[index];
        if (row.merchant_id!==referrer.merchantId || row.hop_index!==referrer.hopIndex
          || row.route_hop_id!==snapshotDecision.routeHopId
          || row.snapshot_json!==JSON.stringify(snapshotDecision)
          || snapshotDecision.merchantId!==row.merchant_id
          || snapshotDecision.hopIndex!==row.hop_index
          || snapshotDecision.canonicalProductId!==row.canonical_product_id
          || snapshotDecision.priorFulfilledSales!==row.prior_fulfilled_sales
          || snapshotDecision.stockAtDecision!==row.stock_at_decision
          || snapshotDecision.stockoutEpisodeId!==row.stockout_episode_id
          || snapshotDecision.entitlementCountBefore!==row.entitlement_count_before
          || snapshotDecision.entitlementSequence!==row.entitlement_sequence
          || snapshotDecision.eligible!==(row.eligible===1)
          || snapshotDecision.reason!==row.reason) {
          throw new Error("horizontal eligibility decision does not match immutable snapshot");
        }
        decisions.push({
          merchantId:row.merchant_id,hopIndex:row.hop_index,routeHopId:row.route_hop_id,
          canonicalProductId:row.canonical_product_id,priorFulfilledSales:row.prior_fulfilled_sales,
          stockAtDecision:row.stock_at_decision,stockoutEpisodeId:row.stockout_episode_id,
          entitlementCountBefore:row.entitlement_count_before,entitlementSequence:row.entitlement_sequence,
          eligible:row.eligible===1,reason:row.reason,snapshotJson:row.snapshot_json,
        });
      }
      return {
        transactionAvailable: hasEligibleHorizontalReferralChannel({
          ruleVersion: allocation.horizontal_referral_rule_version,
          routeParticipantCount: input.referrers.length,
          decisions,
        }),
        evidenceVerified: true,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: allocation.horizontal_referral_eligibility_snapshot,
        horizontalReferralEligibilitySnapshotSha256: allocation.horizontal_referral_eligibility_snapshot_sha256,
        horizontalReferralEligibilityDecisions: decisions,
      };
    } catch {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
  }

  const canonicalProductId=input.order.canonical_product_id ?? null;
  const emptySnapshot: HorizontalReferralEligibilitySnapshot = {
    policyVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId,
    executingMerchantId:input.executingMerchantId,
    decisions:[],
  };
  if (input.referrers.length===0) {
    const snapshotJson=JSON.stringify(emptySnapshot);
    return {
      transactionAvailable:false,evidenceVerified:true,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:snapshotJson,
      horizontalReferralEligibilitySnapshotSha256:await digestHex(snapshotJson),
      horizontalReferralEligibilityDecisions:[],
    };
  }
  if (!canonicalProductId || !input.executingMerchantId
    || input.journeyHops.some((hop)=>hop.canonicalProductId!==canonicalProductId)) {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const identity=await input.db.prepare(
    "SELECT verification_status FROM canonical_product_identities WHERE id=? LIMIT 1",
  ).bind(canonicalProductId).first<{verification_status:string}>();
  if (identity?.verification_status!=="verified") {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }

  let evidence: Array<{
    merchantId:string;
    eligibility:{
      stock:number;confirmedFulfilledSalesForExactProduct:number;stockoutEpisodeActive:boolean;
      postStockoutEntitlementsInCurrentEpisode:number;productIdentityVerified:boolean;exactCanonicalProductMatch:boolean;
    };
    priorFulfilledSales:number;stockAtDecision:number;stockoutEpisodeId:string|null;entitlementCountBefore:number;
  }>;
  try {
    evidence=await Promise.all(input.referrers.map(async(referrer)=>{
    const state=await input.db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM orders completed
         WHERE completed.merchant_id=? AND completed.canonical_product_id=? AND completed.status='fulfilled') AS prior_fulfilled_sales,
        (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
         WHERE inventory.owner_id=? AND inventory.canonical_product_id=? AND inventory.deleted_at IS NULL) AS stock_at_decision,
        (SELECT episode.id FROM merchant_product_stockout_episodes episode
         WHERE episode.merchant_id=? AND episode.canonical_product_id=? AND episode.status='open' LIMIT 1) AS stockout_episode_id`,
    ).bind(referrer.merchantId,canonicalProductId,referrer.merchantId,canonicalProductId,referrer.merchantId,canonicalProductId)
      .first<{prior_fulfilled_sales:number;stock_at_decision:number;stockout_episode_id:string|null}>();
    const stockoutEpisodeId=state?.stockout_episode_id ?? null;
    const entitlementCount=stockoutEpisodeId
      ? await input.db.prepare(
          "SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE stockout_episode_id=? AND eligible=1 AND entitlement_sequence IS NOT NULL",
        ).bind(stockoutEpisodeId).first<{count:number}>()
      : {count:0};
    if (!state || !Number.isSafeInteger(state.prior_fulfilled_sales) || state.prior_fulfilled_sales < 0
      || !Number.isSafeInteger(state.stock_at_decision) || state.stock_at_decision < 0
      || !Number.isSafeInteger(entitlementCount?.count ?? 0)
      || (entitlementCount?.count ?? 0) < 0 || (entitlementCount?.count ?? 0) > 3) {
      throw new Error("horizontal eligibility source state is incomplete or outside safe bounds");
    }
    return {
      merchantId:referrer.merchantId,
      eligibility:{
        stock:state.stock_at_decision,
        confirmedFulfilledSalesForExactProduct:state.prior_fulfilled_sales,
        stockoutEpisodeActive:stockoutEpisodeId!==null,
        postStockoutEntitlementsInCurrentEpisode:entitlementCount?.count ?? 0,
        productIdentityVerified:true,
        exactCanonicalProductMatch:true,
      },
      priorFulfilledSales:state.prior_fulfilled_sales,
      stockAtDecision:state.stock_at_decision,
      stockoutEpisodeId,
      entitlementCountBefore:entitlementCount?.count ?? 0,
    };
    }));
  } catch {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  let resolved;
  try {
    resolved=resolveEligibleHorizontalRouteReferrers({
      executingMerchantId:input.executingMerchantId,
      routeParticipants:input.referrers,
      participantEvidence:evidence.map((item)=>({merchantId:item.merchantId,eligibility:item.eligibility})),
    });
  } catch {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const decisions:HorizontalReferralEligibilityDecision[]=resolved.decisions.map((decision)=>{
    const source=evidence.find((item)=>item.merchantId===decision.merchantId)!;
    const routeHop=input.journeyHops[decision.hopIndex-1];
    const entitlementSequence=decision.eligible && source.stockoutEpisodeId
      ? source.entitlementCountBefore+1 : null;
    const snapshotDecision={
      policyVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      merchantId:decision.merchantId,
      hopIndex:decision.hopIndex,
      routeHopId:routeHop.id,
      canonicalProductId,
      priorFulfilledSales:source.priorFulfilledSales,
      stockAtDecision:source.stockAtDecision,
      stockoutEpisodeId:source.stockoutEpisodeId,
      entitlementCountBefore:source.entitlementCountBefore,
      entitlementSequence,
      eligible:decision.eligible,
      reason:decision.reason,
    };
    return {...snapshotDecision,snapshotJson:JSON.stringify(snapshotDecision)};
  });
  const snapshot:HorizontalReferralEligibilitySnapshot={
    ...emptySnapshot,
    decisions:decisions.map(({snapshotJson: _snapshotJson,...decision})=>decision),
  };
  const snapshotJson=JSON.stringify(snapshot);
  return {
    transactionAvailable:hasEligibleHorizontalReferralChannel({
      ruleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      routeParticipantCount:input.referrers.length,
      decisions,
    }),
    evidenceVerified:true,
    horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    horizontalReferralEligibilitySnapshotJson:snapshotJson,
    horizontalReferralEligibilitySnapshotSha256:await digestHex(snapshotJson),
    horizontalReferralEligibilityDecisions:decisions,
  };
}

async function loadOrderReferralChannelAvailability(
  db: ReturnType<typeof requireDb>,
  order: { id:string; product_id:string; canonical_product_id:string|null; customer_user_id:string|null; referral_distribution_policy_version:string },
  executingMerchantId: string,
  expectedJourneyStatus: "order_pending"|"fulfilled",
  allocationId?: string,
  verticalEvidenceSnapshot?: { merchant: ReferralV3RoleAncestryResult; customer: ReferralV3RoleAncestryResult },
  skipVerticalEvidence = false,
): Promise<ReferralChannelAvailabilityEvidence> {
  const orderStatus = expectedJourneyStatus === "order_pending" ? "accepted" : "fulfilled";
  let merchantAncestry = resolveOrderReferralAncestry(executingMerchantId, []);
  let customerAncestry = resolveOrderReferralAncestry(order.customer_user_id, []);
  if (order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2 && !skipVerticalEvidence) {
    const [merchantRolePath, customerRolePath] = verticalEvidenceSnapshot
      ? [verticalEvidenceSnapshot.merchant, verticalEvidenceSnapshot.customer]
      : await Promise.all([
          loadVerifiedReferralV3RoleAncestry(db, order.id, executingMerchantId, "merchant", orderStatus),
          order.customer_user_id
            ? loadVerifiedReferralV3RoleAncestry(db, order.id, order.customer_user_id, "customer", orderStatus)
            : Promise.resolve(null),
        ]);
    merchantAncestry = merchantRolePath
      ? toVerifiedRoleAncestry(merchantRolePath)
      : resolveOrderReferralAncestry(null, []);
    customerAncestry = customerRolePath
      ? toVerifiedRoleAncestry(customerRolePath)
      : resolveOrderReferralAncestry(null, []);
  } else if (order.customer_user_id) {
    customerAncestry = await loadVerifiedReferralAncestry(db, order.customer_user_id);
  } else {
    customerAncestry = resolveOrderReferralAncestry(null, []);
  }
  const ancestryValid = (merchantAncestry.ok || merchantAncestry.reason === "no_referral_attribution")
    && (customerAncestry.ok || customerAncestry.reason === "no_referral_attribution");
  const treeAvailable = (merchantAncestry.ok && merchantAncestry.rootToLeafUserIds.length > 0)
    || (customerAncestry.ok && customerAncestry.rootToLeafUserIds.length > 0);
  const [intentResult,orphanResult] = await Promise.all([
    db.prepare(`SELECT i.id AS intent_id,i.route_id AS intent_route_id,i.order_id,i.journey_id,
        i.terminal_hop_id AS intent_terminal_hop_id,i.path_snapshot_sha256 AS intent_snapshot_sha256,
        i.canonical_product_id AS intent_canonical_product_id,
        i.receiving_product_id AS intent_receiving_product_id,
        i.receiving_merchant_id AS intent_receiving_merchant_id,
        s.status AS session_status,s.id AS session_id,s.starting_route_id,
        s.resolution_policy_version,s.order_id AS session_order_id,
        s.terminal_hop_id AS session_terminal_hop_id,s.path_snapshot_json,s.path_snapshot_sha256,
        (SELECT COUNT(*) FROM stockout_route_chain_events je
          WHERE je.journey_id=s.id AND je.order_id=s.order_id
            AND je.from_status='order_pending' AND je.to_status='fulfilled'
            AND je.idempotency_key='journey-fulfilled:' || s.order_id) AS fulfilled_event_count,
        fe.route_id AS evidence_route_id,fe.route_intent_id AS evidence_route_intent_id,
        fe.allocation_id AS evidence_allocation_id,fe.journey_id AS evidence_journey_id,
        fe.terminal_hop_id AS evidence_terminal_hop_id,
        fe.path_snapshot_sha256 AS evidence_snapshot_sha256
      FROM stockout_route_order_intents i
      LEFT JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
      LEFT JOIN stockout_route_fulfilled_evidence fe ON fe.order_id=i.order_id AND fe.route_intent_id=i.id
      WHERE i.order_id=?`).bind(order.id).all<{
        intent_id:string;intent_route_id:string;order_id:string;journey_id:string|null;
        intent_terminal_hop_id:string|null;intent_snapshot_sha256:string|null;
        intent_canonical_product_id:string|null;intent_receiving_product_id:string|null;
        intent_receiving_merchant_id:string|null;session_status:string|null;session_id:string|null;
        starting_route_id:string|null;resolution_policy_version:string|null;session_order_id:string|null;
        session_terminal_hop_id:string|null;path_snapshot_json:string|null;path_snapshot_sha256:string|null;
        fulfilled_event_count:number;evidence_route_id:string|null;evidence_route_intent_id:string|null;
        evidence_allocation_id:string|null;evidence_journey_id:string|null;
        evidence_terminal_hop_id:string|null;evidence_snapshot_sha256:string|null;
      }>(),
    db.prepare(`SELECT
        (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id=?) AS session_count,
        (SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id=?) AS evidence_count`)
      .bind(order.id,order.id).first<{session_count:number;evidence_count:number}>(),
  ]);
  const intents = intentResult.results ?? [];
  if (intents.length === 0) {
    const noOrphans = orphanResult?.session_count === 0 && orphanResult?.evidence_count === 0;
    const horizontal = await resolveHorizontalReferralEligibilityEvidence({
      db,order,executingMerchantId,expectedJourneyStatus,allocationId,journeyHops:[],referrers:[],
    });
    return {
      treeAvailable,...horizontal,
      evidenceVerified:ancestryValid && noOrphans && horizontal.evidenceVerified,
      routeValid:noOrphans,
    };
  }
  if (intents.length !== 1) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const intent = intents[0];
  const expectedEvidenceCount = expectedJourneyStatus === "fulfilled" ? 1 : 0;
  if (!intent.journey_id || !intent.session_id || !intent.path_snapshot_json || !intent.path_snapshot_sha256
    || !intent.resolution_policy_version || orphanResult?.session_count !== 1
    || intent.order_id !== order.id || intent.session_order_id !== order.id
    || intent.session_status !== expectedJourneyStatus || !intent.session_terminal_hop_id
    || intent.intent_terminal_hop_id !== intent.session_terminal_hop_id
    || intent.intent_snapshot_sha256 !== intent.path_snapshot_sha256
    || intent.fulfilled_event_count !== expectedEvidenceCount
    || orphanResult?.evidence_count !== expectedEvidenceCount
    || (expectedJourneyStatus === "fulfilled" && (
      intent.evidence_route_intent_id !== intent.intent_id
      || intent.evidence_route_id !== intent.intent_route_id
      || intent.evidence_journey_id !== intent.session_id
      || intent.evidence_terminal_hop_id !== intent.session_terminal_hop_id
      || intent.evidence_snapshot_sha256 !== intent.path_snapshot_sha256
      || (allocationId && intent.evidence_allocation_id !== allocationId)
    ))
    || (expectedJourneyStatus === "order_pending" && intent.evidence_route_intent_id !== null)) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const hopResult = await db.prepare(`SELECT id,journey_id,hop_index,route_id,predecessor_hop_id,
      original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
      canonical_product_id,manufacturing_year,route_status_snapshot
    FROM stockout_route_chain_hops WHERE journey_id=? ORDER BY hop_index`)
    .bind(intent.session_id).all<{
      id:string;journey_id:string;hop_index:number;route_id:string;predecessor_hop_id:string|null;
      original_product_id:string;original_merchant_id:string;receiving_product_id:string;
      receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;
      route_status_snapshot:"restock_notified"|"listing_hidden";
    }>();
  const rows = hopResult.results ?? [];
  if (rows.length < 1 || rows.length > 4 || rows[0]?.route_id !== intent.starting_route_id
    || rows[rows.length-1]?.id !== intent.session_terminal_hop_id
    || rows[rows.length-1]?.route_id !== intent.intent_route_id
    || rows[rows.length-1]?.receiving_product_id !== intent.intent_receiving_product_id
    || rows[rows.length-1]?.receiving_product_id !== order.product_id
    || rows[rows.length-1]?.canonical_product_id !== order.canonical_product_id
    || rows[rows.length-1]?.receiving_merchant_id !== intent.intent_receiving_merchant_id
    || rows[rows.length-1]?.canonical_product_id !== intent.intent_canonical_product_id
    || rows[rows.length-1]?.receiving_merchant_id !== executingMerchantId
    || rows.some((hop,index)=>hop.journey_id!==intent.session_id || hop.hop_index!==index+1
      || (index===0 ? hop.predecessor_hop_id!==null : hop.predecessor_hop_id!==rows[index-1]?.id
        || rows[index-1]?.receiving_product_id!==hop.original_product_id
        || rows[index-1]?.receiving_merchant_id!==hop.original_merchant_id
        || rows[index-1]?.canonical_product_id!==hop.canonical_product_id
        || rows[index-1]?.manufacturing_year!==hop.manufacturing_year))) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  try {
    const journeyHops: Array<StockoutJourneyHopAttributionInput & { routeId: string }> = rows.map(hop=>({
      hopIndex:hop.hop_index,routeId:hop.route_id,originalProductId:hop.original_product_id,
      originalMerchantId:hop.original_merchant_id,receivingProductId:hop.receiving_product_id,
      receivingMerchantId:hop.receiving_merchant_id,canonicalProductId:hop.canonical_product_id,
      manufacturingYear:hop.manufacturing_year,routeStatus:hop.route_status_snapshot,
    }));
    const referrers = deriveHorizontalRouteReferrers(journeyHops);
    const snapshot = buildStockoutRouteJourneySnapshot(intent.resolution_policy_version,journeyHops);
    if (snapshot !== intent.path_snapshot_json || await digestHex(snapshot)!==intent.path_snapshot_sha256
      || !/^[0-9a-f]{64}$/.test(intent.path_snapshot_sha256)) {
      return {
        treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
        horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson:null,
        horizontalReferralEligibilitySnapshotSha256:null,
        horizontalReferralEligibilityDecisions:[],
      };
    }
    const journeyHopRows = rows.map((hop) => ({
      id:hop.id,hopIndex:hop.hop_index,originalProductId:hop.original_product_id,
      originalMerchantId:hop.original_merchant_id,receivingProductId:hop.receiving_product_id,
      receivingMerchantId:hop.receiving_merchant_id,canonicalProductId:hop.canonical_product_id,
      manufacturingYear:hop.manufacturing_year,routeStatus:hop.route_status_snapshot,
    }));
    const horizontal = await resolveHorizontalReferralEligibilityEvidence({
      db,order,executingMerchantId,expectedJourneyStatus,allocationId,journeyHops:journeyHopRows,referrers,
    });
    return {
      treeAvailable,...horizontal,
      evidenceVerified:ancestryValid && horizontal.evidenceVerified,
      routeValid:true,
    };
  } catch {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
}

export const updateOrderStatus = createServerFn({ method: "POST" }).validator(z.object({ orderId: z.string().min(1), status: z.enum(["accepted","fulfilled","cancelled"]) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const db = requireDb();
  let result;
  const eventNote = data.status === "cancelled" ? "تم إلغاء الطلب وإعادة الكمية إلى المخزون" : "تم تحديث الحالة إلى " + data.status;
  if (data.status === "cancelled") {
    // A single atomic batch enforces valid transitions, restores stock once, and records the event.
    // The final sentinel must fail the batch unless this exact attempt recorded its cancellation
    // event. This also detects a missing product/stock-restoration update before commit.
    const cancellationEventId = uuid();
    let results;
    try {
      const cancellationStatements = [
        db.prepare("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").bind(data.orderId,user.id),
        db.prepare("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").bind(data.orderId,data.orderId),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(cancellationEventId,data.orderId,data.status,eventNote,user.id),
        db.prepare("UPDATE stockout_route_chain_sessions SET status='cancelled' WHERE order_id=? AND status='order_pending' AND EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=? AND i.journey_id=stockout_route_chain_sessions.id)").bind(data.orderId,data.orderId),
        db.prepare("INSERT INTO stockout_route_chain_events (id,journey_id,order_id,from_status,to_status,idempotency_key,note) SELECT ?,s.id,o.id,'order_pending','cancelled',?,'Bound order cancelled before commission allocation' FROM stockout_route_chain_sessions s JOIN orders o ON o.id=s.order_id JOIN stockout_route_order_intents i ON i.order_id=o.id AND i.journey_id=s.id WHERE o.id=? AND o.status='cancelled' AND s.status='cancelled' AND NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id) AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.id=? AND e.event_type='cancelled')").bind(uuid(),"journey-cancel:"+data.orderId+":"+cancellationEventId,data.orderId,cancellationEventId),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'cancellation_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='cancelled' WHERE o.id=? AND o.merchant_id=? AND o.status='cancelled' AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL) OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='cancelled' AND je.to_status='cancelled' AND je.order_id=o.id)))").bind(uuid(),user.id,cancellationEventId,data.orderId,user.id)
      ];
      results = await db.batch(cancellationStatements);
    } catch {
      return { ok: false as const, message: "تعذر إلغاء الطلب بالكامل؛ تم التراجع عن العملية للحفاظ على حالة الطلب والمخزون وسجل التدقيق." };
    }
    result = results[0];
  } else {
    // Enforce the state machine on the server, not only through the UI.
    if (data.status === "fulfilled") {
      const order = await db.prepare("SELECT id,product_id,total_minor,unit_price_minor,quantity,commission_basis_minor,currency,referral_code,status,canonical_product_id,customer_user_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,referral_tree_rule_version,referral_distribution_policy_version FROM orders WHERE id=? AND merchant_id=?").bind(data.orderId,user.id).first<{
        id:string;product_id:string;total_minor:number;unit_price_minor:number;quantity:number;commission_basis_minor:number;currency:string;
        referral_code:string|null;status:string;canonical_product_id:string|null;customer_user_id:string|null;
        commission_snapshot_required:number;commission_policy_version:string|null;commission_transaction_kind:string|null;
        commission_rate_rule_version:string|null;commission_rate_basis_points:number|null;commission_payer_rule_version:string|null;
        commission_payer:string|null;commission_split_rule_version:string|null;commission_total_minor:number|null;
        buyer_commission_minor:number|null;seller_commission_minor:number|null;buyer_payable_total_minor:number|null;seller_net_minor:number|null;referral_tree_rule_version:RegistrationTreeRuleVersion;referral_distribution_policy_version:string;
      }>();
      if (!order) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
      if (!hasValidBuyerPaidCommissionOrderSnapshot({
        unitPriceMinor: order.unit_price_minor,
        quantity: order.quantity,
        currency: order.currency,
        totalMinor: order.total_minor,
        commissionBasisMinor: order.commission_basis_minor,
        commissionSnapshotRequired: order.commission_snapshot_required,
        commissionPolicyVersion: order.commission_policy_version,
        commissionTransactionKind: order.commission_transaction_kind,
        commissionRateRuleVersion: order.commission_rate_rule_version,
        commissionRateBasisPoints: order.commission_rate_basis_points,
        commissionPayerRuleVersion: order.commission_payer_rule_version,
        commissionPayer: order.commission_payer,
        commissionSplitRuleVersion: order.commission_split_rule_version,
        commissionTotalMinor: order.commission_total_minor,
        buyerCommissionMinor: order.buyer_commission_minor,
        sellerCommissionMinor: order.seller_commission_minor,
        buyerPayableTotalMinor: order.buyer_payable_total_minor,
        sellerNetMinor: order.seller_net_minor,
      })) {
        return {
          ok: false as const,
          message: "لا يمكن إكمال الطلب ماليًا لأن لقطة عمولة المشتري غير موجودة أو لا تطابق سعر التاجر وسياسة 2.5% المعتمدة. تم إيقاف التخصيص للمراجعة دون إنشاء قيود مالية.",
        };
      }
      if (order.status === "fulfilled") {
        // A lost response may cause the client to retry after the original atomic
        // fulfillment batch committed. Verify the persisted financial and audit
        // facts; never recreate or mutate any ledger entry on this replay path.
        const expectedCommissionMinor = calculateCommissionMinor(order.commission_basis_minor);
        const baseExpected = calculateFixedCommissionComponents(expectedCommissionMinor);
        const replayAllocation = await db.prepare(
          "SELECT id,referral_channel_rule_version,referral_tree_rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot_sha256 FROM commission_allocations WHERE order_id=?",
        ).bind(order.id).first<{
          id:string;referral_channel_rule_version:string;referral_tree_rule_version:RegistrationTreeRuleVersion;
          referral_tree_share_minor:number;transaction_referral_share_minor:number;
          referral_tree_share_tahawy:string;transaction_referral_share_tahawy:string;
          horizontal_referral_rule_version:string|null;horizontal_referral_eligibility_snapshot_sha256:string|null;
        }>();
        if (!replayAllocation || ![
          REFERRAL_CHANNEL_RULE_VERSION_V1,REFERRAL_CHANNEL_RULE_VERSION_V2,
        ].includes(replayAllocation.referral_channel_rule_version)
          || replayAllocation.referral_tree_rule_version !== order.referral_tree_rule_version) {
          return { ok:false as const, message:"إصدار توزيع الإحالة غير معروف؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        const replayV3Enrollment = await db.prepare(
          "SELECT id FROM commission_referral_v3_policy_enrollments WHERE allocation_id=? AND order_id=? LIMIT 2",
        ).bind(replayAllocation.id,order.id).all<{id:string}>();
        if (!Array.isArray(replayV3Enrollment.results) || replayV3Enrollment.results.length > 1) {
          return { ok:false as const, message:"سجل اشتراك V3 غير حاسم؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        const replayVerticalSnapshot = order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2
          && replayV3Enrollment.results.length === 0
          ? await loadReferralV2VerticalEvidenceSnapshot(db, {
              orderId:order.id,allocationId:replayAllocation.id,merchantId:user.id,
              customerId:order.customer_user_id ?? "",treeRuleVersion:order.referral_tree_rule_version,
              distributionPolicyVersion:REFERRAL_DISTRIBUTION_POLICY_V2,
            })
          : null;
        if (order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2
          && replayV3Enrollment.results.length === 0 && !replayVerticalSnapshot) {
          return { ok:false as const, message:"لقطة أدلة V2 الرأسية غير موجودة أو غير صالحة؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        const channelAvailability = await loadOrderReferralChannelAvailability(
          db,order,user.id,"fulfilled",replayAllocation.id,replayVerticalSnapshot ?? undefined,
          replayV3Enrollment.results.length === 1,
        );
        if (!channelAvailability.routeValid) {
          return { ok:false as const, message:"تعذر إثبات مسار الإحالة المحفوظ؛ أوقفنا إعادة اعتماد التسوية للمراجعة." };
        }
        const baseExpectedTahawy = splitCommissionTahawy(calculateCommissionTahawy(BigInt(order.commission_basis_minor)));
        const v3Enrollment = replayV3Enrollment.results.length === 1
          ? await db.prepare(
              "SELECT policy_version,currency,vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,tree_weighting_rule_version,horizontal_referral_rule_version,horizontal_eligibility_snapshot_sha256 FROM commission_referral_v3_policy_enrollments WHERE allocation_id=? AND order_id=? LIMIT 1",
            ).bind(replayAllocation.id,order.id).first<{
              policy_version:string;currency:string;vertical_source_pool_minor:number;horizontal_source_pool_minor:number;
              vertical_source_pool_tahawy:string;horizontal_source_pool_tahawy:string;tree_weighting_rule_version:string;
              horizontal_referral_rule_version:string;horizontal_eligibility_snapshot_sha256:string;
            }>()
          : null;
        if (replayV3Enrollment.results.length === 1 && !v3Enrollment) {
          return { ok:false as const, message:"تعذر تحميل سجل سياسة V3 المرتبط بالتخصيص؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        let expected: typeof baseExpected;
        let expectedTahawy: typeof baseExpectedTahawy;
        if (v3Enrollment) {
          const v3Pools = resolveReferralV3ReplaySourcePools(v3Enrollment, {
            currency: order.currency,
            treeWeightingRuleVersion: order.referral_tree_rule_version,
            verticalSourcePoolMinor: baseExpected.referralTreeShareMinor,
            horizontalSourcePoolMinor: baseExpected.transactionReferralShareMinor,
            verticalSourcePoolTahawy: baseExpectedTahawy.referralTreeTahawy.toString(),
            horizontalSourcePoolTahawy: baseExpectedTahawy.transactionReferralTahawy.toString(),
            horizontalReferralRuleVersion: replayAllocation.horizontal_referral_rule_version ?? "",
            horizontalEligibilitySnapshotSha256: replayAllocation.horizontal_referral_eligibility_snapshot_sha256 ?? "",
          });
          if (!v3Pools
            || replayAllocation.referral_tree_share_minor !== v3Pools.referralTreeShareMinor
            || replayAllocation.transaction_referral_share_minor !== v3Pools.transactionReferralShareMinor
            || replayAllocation.referral_tree_share_tahawy !== v3Pools.referralTreeShareTahawy
            || replayAllocation.transaction_referral_share_tahawy !== v3Pools.transactionReferralShareTahawy) {
            return { ok:false as const, message:"لقطة مصادر V3 لا تطابق توزيع العمولة الأصلي؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
          }
          const evidenceSnapshots = await db.prepare(
            "SELECT id FROM commission_referral_v3_evidence_snapshots WHERE enrollment_id=? AND allocation_id=? AND order_id=? LIMIT 2",
          ).bind("referral-v3-enrollment:" + replayAllocation.id, replayAllocation.id, order.id)
            .all<{id:string}>();
          const evidenceRows = evidenceSnapshots.results ?? [];
          if (evidenceRows.length !== 1 || evidenceRows[0]?.id !== "referral-v3-evidence:" + replayAllocation.id) {
            return { ok:false as const, message:"دليل التسوية المحفوظ لمسار V3 غير مكتمل؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
          }
          expected = {
            ...baseExpected,
            referralTreeShareMinor: v3Pools.referralTreeShareMinor,
            transactionReferralShareMinor: v3Pools.transactionReferralShareMinor,
          };
          expectedTahawy = {
            ...baseExpectedTahawy,
            referralTreeTahawy: BigInt(v3Pools.referralTreeShareTahawy),
            transactionReferralTahawy: BigInt(v3Pools.transactionReferralShareTahawy),
          };
        } else {
          const versionedChannelAvailability = {
            ...channelAvailability,
            evidenceVerified:channelAvailability.evidenceVerified
              && replayAllocation.referral_channel_rule_version===REFERRAL_CHANNEL_RULE_VERSION_V2,
          };
          expected = {
            ...baseExpected,
            ...resolveReferralDistributionMinorShares(
              order.referral_distribution_policy_version,baseExpected.referralTreeShareMinor,baseExpected.transactionReferralShareMinor,versionedChannelAvailability,
            ),
          };
          expectedTahawy = {
            ...baseExpectedTahawy,
            ...resolveReferralDistributionTahawyShares(
              order.referral_distribution_policy_version,baseExpectedTahawy.referralTreeTahawy,baseExpectedTahawy.transactionReferralTahawy,versionedChannelAvailability,
            ),
          };
        }
        const replay = await db.prepare(`
          SELECT o.id
          FROM orders o
          JOIN commission_allocations a ON a.order_id=o.id
          JOIN order_events e ON e.order_id=o.id AND e.event_type='commission_allocated'
          WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled'
            AND (SELECT COUNT(*) FROM commission_allocations x WHERE x.order_id=o.id)=1
            AND a.idempotency_key='commission:' || o.id
            AND (SELECT COUNT(*) FROM order_events audit WHERE audit.order_id=o.id AND audit.event_type='commission_allocated')=1
            AND a.currency=o.currency
            AND a.gross_minor=o.commission_basis_minor
            AND a.commission_minor=?
            AND a.project_share_minor=?
            AND a.referral_tree_share_minor=?
            AND a.transaction_referral_share_minor=?
            AND a.association_pool_minor=?
            AND a.commission_rate_rule_version=?
            AND a.rule_version=?
            AND a.referral_channel_rule_version=?
            AND a.referral_tree_rule_version=o.referral_tree_rule_version
            AND a.referral_distribution_policy_version=o.referral_distribution_policy_version
            AND a.commission_tahawy=?
            AND a.project_share_tahawy=?
            AND a.referral_tree_share_tahawy=?
            AND a.transaction_referral_share_tahawy=?
            AND a.association_share_tahawy=?
            AND a.tahawy_rule_version=?
            AND a.referral_share_minor=a.referral_tree_share_minor+a.transaction_referral_share_minor
            AND (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='project' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':project' AND ca.amount_tahawy=?)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':referral_tree' AND ca.amount_tahawy=?)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':transaction_referral' AND ca.amount_tahawy=?)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='association' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':association' AND ca.amount_tahawy=?)
            AND COALESCE((SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor) FROM commission_referral_reserve_balances b WHERE b.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)=a.referral_share_minor
            AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)
              + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)=a.association_pool_minor
            AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id)
              OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe JOIN stockout_route_order_intents i ON i.id=fe.route_intent_id WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND i.order_id=o.id))
            AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL)
              OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='fulfilled' AND je.to_status='fulfilled' AND je.order_id=o.id AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.journey_id=s.id AND fe.terminal_hop_id=s.terminal_hop_id AND fe.path_snapshot_sha256=s.path_snapshot_sha256 AND fe.allocation_id=a.id)))
        `).bind(
          order.id, user.id, expectedCommissionMinor, expected.projectShareMinor,
          expected.referralTreeShareMinor, expected.transactionReferralShareMinor,
          expected.associationPoolMinor, COMMISSION_RATE_RULE_VERSION, expected.ruleVersion,
          replayAllocation.referral_channel_rule_version,
          expectedTahawy.commissionTahawy.toString(), expectedTahawy.projectTahawy.toString(),
          expectedTahawy.referralTreeTahawy.toString(), expectedTahawy.transactionReferralTahawy.toString(),
          expectedTahawy.associationTahawy.toString(), TAHAWY_COMMISSION_RULE_VERSION,
          expectedTahawy.projectTahawy.toString(), expectedTahawy.referralTreeTahawy.toString(),
          expectedTahawy.transactionReferralTahawy.toString(), expectedTahawy.associationTahawy.toString(),
        ).first<{id:string}>();
        if (replay?.id === order.id) {
          const [associationRewards, associationSurplus, associationMinorRewards] = await Promise.all([
            db.prepare("SELECT order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,status FROM association_reward_tahawy WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?)")
              .bind(order.id).all<{order_id:string;merchant_id:string;matched_product_id:string;amount_tahawy:string;currency:string;rule_version:string;status:string}>(),
            db.prepare("SELECT amount_tahawy,currency,reason,idempotency_key FROM budget_surplus_tahawy_entries WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?) AND component_key='association'")
              .bind(order.id).all<{amount_tahawy:string;currency:string;reason:string;idempotency_key:string}>(),
            db.prepare("SELECT merchant_id,matched_product_id FROM association_pool_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?)")
              .bind(order.id).all<{merchant_id:string;matched_product_id:string}>(),
          ]);
          const rewardRows = associationRewards.results ?? [];
          const surplusRows = associationSurplus.results ?? [];
          const minorRewardRows = associationMinorRewards.results ?? [];
          const minorRewardProducts = new Map(minorRewardRows.map((row) => [row.merchant_id, row.matched_product_id]));
          const tahawyRecipientIdentityMatch = rewardRows.every((row) =>
            !minorRewardProducts.has(row.merchant_id)
            || minorRewardProducts.get(row.merchant_id) === row.matched_product_id
          );
          const minorRecipientsHaveTahawyMatch = minorRewardRows.every((row) =>
            rewardRows.some((reward) => reward.merchant_id === row.merchant_id && reward.matched_product_id === row.matched_product_id)
          );
          const rewardIdentityMatch = tahawyRecipientIdentityMatch && minorRecipientsHaveTahawyMatch;
          let associationDistributionValid = rewardRows.length === 0 && surplusRows.length === 0 && minorRewardRows.length === 0;
          if (rewardRows.length > 0) {
            const rewardCount = BigInt(rewardRows.length);
            const expectedBase = expectedTahawy.associationTahawy / rewardCount;
            const expectedRemainder = expectedTahawy.associationTahawy % rewardCount;
            const rewardsMatch = expectedBase > 0n && rewardRows.every((row) =>
              row.order_id === order.id
              && row.amount_tahawy === expectedBase.toString()
              && row.currency === order.currency
              && row.rule_version === expected.ruleVersion
              && row.status === "held"
            );
            const surplusMatch = expectedRemainder === 0n
              ? surplusRows.length === 0
              : surplusRows.length === 1
                && surplusRows[0].amount_tahawy === expectedRemainder.toString()
                && surplusRows[0].currency === order.currency
                && surplusRows[0].reason === "fractional_settlement_remainder"
                && surplusRows[0].idempotency_key === "budget-surplus-tahawy:" + replay.id + ":association-floor-remainder";
            associationDistributionValid = rewardsMatch && surplusMatch && rewardIdentityMatch;
          }
          associationDistributionValid = associationDistributionValid && rewardIdentityMatch;
          if (associationDistributionValid) {
            return { ok: true as const, message: "الطلب مكتمل بالفعل، وتم التحقق من دفتر العمولة ومكونات TAHAWY وتوزيع الجمعية وسجل التدقيق. لم تُنشأ قيود جديدة." };
          }
        }
        return { ok: false as const, message: "الطلب مكتمل، لكن تعذّر إثبات تطابق جميع القيود المالية وسجل التدقيق. أوقفنا إعادة التنفيذ وأحلنا الحالة للمراجعة." };
      }
      if (order.status !== "accepted") return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
      const allocationId = uuid();
      // Preserve the independent vertical and horizontal commission pools.
      // Sole-present-path fallback is applied only between the two vertical role paths.
      const commissionMinor = calculateCommissionMinor(order.commission_basis_minor);
      const baseAllocation = calculateFixedCommissionComponents(commissionMinor);
      const channelAvailability = await loadOrderReferralChannelAvailability(
        db,order,user.id,"order_pending",
      );
      if (!channelAvailability.routeValid) {
        return { ok:false as const, message:"مسار الإحالة المرتبط بالطلب غير مكتمل أو غير متطابق؛ لم يتم إنشاء أي قيد مالي." };
      }
      if (!channelAvailability.horizontalReferralEligibilitySnapshotJson
        || !channelAvailability.horizontalReferralEligibilitySnapshotSha256) {
        return { ok:false as const, message:"تعذر تثبيت دليل أهلية الإحالة الأفقية وقت إتمام الطلب؛ أوقفنا إنشاء القيود حتى تكتمل أدلة المخزون." };
      }
      const allocation = {
        ...baseAllocation,
        ...resolveReferralDistributionMinorShares(
          order.referral_distribution_policy_version,baseAllocation.referralTreeShareMinor,baseAllocation.transactionReferralShareMinor,channelAvailability,
        ),
      };
      const baseTahawyAllocation = splitCommissionTahawy(calculateCommissionTahawy(BigInt(order.commission_basis_minor)));
      const tahawyAllocation = {
        ...baseTahawyAllocation,
        ...resolveReferralDistributionTahawyShares(
          order.referral_distribution_policy_version,baseTahawyAllocation.referralTreeTahawy,baseTahawyAllocation.transactionReferralTahawy,channelAvailability,
        ),
      };
      const referralV3FulfillmentEnabled = isReferralV3FulfillmentEnabled(bindings().SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED);
      let fulfillmentAllocation = allocation;
      let fulfillmentTahawyAllocation = tahawyAllocation;
      let referralV3Preflights: Awaited<ReturnType<typeof loadReferralV3FulfillmentPreflights>> | null = null;
      let referralV2VerticalEvidencePlan: Awaited<ReturnType<typeof buildReferralV2VerticalEvidenceInsertPlan>> | null = null;
      let referralV2VerticalAncestryGuard: ReturnType<typeof buildReferralV3RoleAncestryBatchGuard> = null;
      if (!referralV3FulfillmentEnabled
        && order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2) {
        if (!order.customer_user_id) {
          return { ok:false as const, message:"لا يمكن تثبيت لقطة الإحالة الرأسية لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية." };
        }
        const [merchantPath, customerPath] = await Promise.all([
          loadVerifiedReferralV3RoleAncestry(db, order.id, user.id, "merchant", "accepted"),
          loadVerifiedReferralV3RoleAncestry(db, order.id, order.customer_user_id, "customer", "accepted"),
        ]);
        referralV2VerticalEvidencePlan = await buildReferralV2VerticalEvidenceInsertPlan({
          orderId: order.id,
          allocationId,
          merchantId: user.id,
          customerId: order.customer_user_id,
          treeRuleVersion: order.referral_tree_rule_version,
          distributionPolicyVersion: REFERRAL_DISTRIBUTION_POLICY_V2,
          merchantPath,
          customerPath,
        });
        if (!referralV2VerticalEvidencePlan) {
          return { ok:false as const, message:"تعذر تثبيت أدلة مساري الإحالة الرأسية وقت إتمام الطلب؛ أوقفنا العملية دون إنشاء قيود مالية." };
        }
        referralV2VerticalAncestryGuard = buildReferralV3RoleAncestryBatchGuard(db as never, {
          orderId: order.id,
          merchantId: user.id,
          customerId: order.customer_user_id,
          actorId: user.id,
          guardId: `referral-v2-ancestry-guard:${allocationId}`,
          merchant: { role:"merchant", subjectId:user.id, result:merchantPath },
          customer: { role:"customer", subjectId:order.customer_user_id, result:customerPath },
        });
        if (!referralV2VerticalAncestryGuard) {
          return { ok:false as const, message:"تعذر بناء حارس ثبات أدلة الإحالة الرأسية؛ أوقفنا العملية دون إنشاء قيود مالية." };
        }
      }
      if (referralV3FulfillmentEnabled && (allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor > 0
        || tahawyAllocation.referralTreeTahawy + tahawyAllocation.transactionReferralTahawy > 0n)) {
        if (!order.customer_user_id) {
          return { ok:false as const, message:"لا يمكن تشغيل مسار V3 لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية." };
        }
        try {
          referralV3Preflights = await loadReferralV3FulfillmentPreflights(
            db as never, order.id, user.id, order.customer_user_id,
          );
        } catch {
          return { ok:false as const, message:"تعذر قراءة أدلة الإحالة اللازمة لمسار V3؛ أوقفنا إتمام الطلب دون إنشاء قيود مالية." };
        }
        const { merchantAncestry, customerAncestry, routePreflight } = referralV3Preflights;
        if (!merchantAncestry.evidence.authoritativeComplete
          || !customerAncestry.evidence.authoritativeComplete
          || !routePreflight.evidence.authoritativeComplete) {
          return { ok:false as const, message:"تعذر التحقق الكامل من مسارات الإحالة الرأسية والأفقية؛ أوقفنا إتمام الطلب دون إنشاء قيود مالية." };
        }
        // Keep the original broad-mechanism source pools immutable at fulfillment.
        // V3 evidence-driven transfers are calculated and ledgered only by settlement.
        fulfillmentAllocation = {
          ...allocation,
          referralTreeShareMinor: baseAllocation.referralTreeShareMinor,
          transactionReferralShareMinor: baseAllocation.transactionReferralShareMinor,
        };
        fulfillmentTahawyAllocation = {
          ...tahawyAllocation,
          referralTreeTahawy: baseTahawyAllocation.referralTreeTahawy,
          transactionReferralTahawy: baseTahawyAllocation.transactionReferralTahawy,
        };
      }
      const referralShareMinor = fulfillmentAllocation.referralTreeShareMinor + fulfillmentAllocation.transactionReferralShareMinor;
      // Verified registration ancestry is resolved independently from the order's free-text referral code.
      const identity = order.canonical_product_id
        ? await db.prepare("SELECT verification_status FROM canonical_product_identities WHERE id=?").bind(order.canonical_product_id).first<{verification_status:string}>()
        : null;
      const candidates = identity?.verification_status === "verified" && order.canonical_product_id
        ? await db.prepare("SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id FROM products p JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=p.owner_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3 GROUP BY p.owner_id ORDER BY p.owner_id")
            .bind(order.canonical_product_id,user.id).all<{merchant_id:string;product_id:string}>()
        : { results: [] as Array<{merchant_id:string;product_id:string}> };
      const candidateRows = candidates.results ?? [];
      const distribution = distributeAssociationPool(allocation.associationPoolMinor,user.id,candidateRows.map((row) => row.merchant_id));
      const matchedProductByMerchant = new Map(candidateRows.map((row) => [row.merchant_id,row.product_id]));
      // Hoist immutable row identities once so later evidence snapshots can bind
      // to the exact rows inserted by this same fulfillment statement plan.
      const routeFulfilledEvidenceId = uuid();
      const routeFulfilledEventId = uuid();
      const horizontalEligibilityDecisionRows = channelAvailability.horizontalReferralEligibilityDecisions.map((decision) => ({
        id: uuid(),
        decision,
      }));
      const allocationInsertSql = "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,referral_user_id,status,rule_version,referral_tree_rule_version,referral_distribution_policy_version,referral_channel_rule_version,horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'pending',?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted' AND commission_basis_minor=? AND canonical_product_id IS ? AND referral_code IS ? AND referral_distribution_policy_version=?) AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)";
      const allocationInsertValues = [
        allocationId,order.id,"commission:"+order.id,order.currency,order.commission_basis_minor,
        fulfillmentAllocation.commissionMinor,COMMISSION_RATE_RULE_VERSION,fulfillmentAllocation.projectShareMinor,
        referralShareMinor,fulfillmentAllocation.associationPoolMinor,fulfillmentAllocation.referralTreeShareMinor,
        fulfillmentAllocation.transactionReferralShareMinor,fulfillmentTahawyAllocation.commissionTahawy.toString(),
        fulfillmentTahawyAllocation.projectTahawy.toString(),fulfillmentTahawyAllocation.referralTreeTahawy.toString(),
        fulfillmentTahawyAllocation.transactionReferralTahawy.toString(),fulfillmentTahawyAllocation.associationTahawy.toString(),
        TAHAWY_COMMISSION_RULE_VERSION,allocation.ruleVersion,order.referral_tree_rule_version,
        order.referral_distribution_policy_version,REFERRAL_CHANNEL_RULE_VERSION_V2,channelAvailability.horizontalReferralRuleVersion,
        channelAvailability.horizontalReferralEligibilitySnapshotJson,
        channelAvailability.horizontalReferralEligibilitySnapshotSha256,order.id,user.id,
        order.commission_basis_minor,order.canonical_product_id ?? null,order.referral_code,
        order.referral_distribution_policy_version,order.id,
      ];
      const statements = [
        // Create the unique ledger entry while the order is still accepted.
        // The database trigger then prevents fulfillment unless this entry exists.
        db.prepare(allocationInsertSql).bind(...allocationInsertValues),
        db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)").bind(data.orderId,user.id,allocationId),
        db.prepare("INSERT INTO stockout_route_fulfilled_evidence (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,receiving_product_id,receiving_merchant_id,journey_id,terminal_hop_id,path_snapshot_sha256) SELECT ?,i.route_id,o.id,?,i.id,i.canonical_product_id,i.receiving_product_id,i.receiving_merchant_id,i.journey_id,i.terminal_hop_id,i.path_snapshot_sha256 FROM orders o JOIN stockout_route_order_intents i ON i.order_id=o.id WHERE o.id=? AND o.status='fulfilled' AND o.merchant_id=i.receiving_merchant_id AND o.product_id=i.receiving_product_id AND o.canonical_product_id=i.canonical_product_id AND EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=? AND a.order_id=o.id) AND NOT EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id)").bind(routeFulfilledEvidenceId,allocationId,order.id,allocationId),
        db.prepare("UPDATE stockout_route_chain_sessions SET status='fulfilled' WHERE order_id=? AND status='order_pending' AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=? AND e.allocation_id=? AND e.journey_id=stockout_route_chain_sessions.id AND e.terminal_hop_id=stockout_route_chain_sessions.terminal_hop_id AND e.path_snapshot_sha256=stockout_route_chain_sessions.path_snapshot_sha256)").bind(order.id,order.id,allocationId),
        db.prepare("INSERT INTO stockout_route_chain_events (id,journey_id,order_id,from_status,to_status,idempotency_key,note) SELECT ?,s.id,o.id,'order_pending','fulfilled',?,'Bound order fulfilled with allocation and immutable path evidence' FROM stockout_route_chain_sessions s JOIN orders o ON o.id=s.order_id WHERE o.id=? AND o.status='fulfilled' AND s.status='fulfilled' AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id AND e.journey_id=s.id AND e.allocation_id=? AND e.path_snapshot_sha256=s.path_snapshot_sha256)").bind(routeFulfilledEventId,"journey-fulfilled:"+order.id,order.id,allocationId),
      ];
      const horizontalEligibilityDecisionStatements = horizontalEligibilityDecisionRows.map(({ id, decision }) =>
        db.prepare(`INSERT INTO horizontal_referral_eligibility_decisions
          (id,order_id,allocation_id,merchant_id,canonical_product_id,route_hop_id,policy_version,
           prior_fulfilled_sales,stock_at_decision,stockout_episode_id,entitlement_count_before,
           entitlement_sequence,eligible,reason,snapshot_json,idempotency_key)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .bind(
            id,order.id,allocationId,decision.merchantId,decision.canonicalProductId,decision.routeHopId,
            HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,decision.priorFulfilledSales,decision.stockAtDecision,
            decision.stockoutEpisodeId,decision.entitlementCountBefore,decision.entitlementSequence,
            decision.eligible ? 1 : 0,decision.reason,decision.snapshotJson,
            "horizontal-referral-eligibility:"+order.id+":"+decision.merchantId,
          ),
      );
      const componentAccrualStatements = [
        ["project", fulfillmentTahawyAllocation.projectTahawy],
        ["referral_tree", fulfillmentTahawyAllocation.referralTreeTahawy],
        ["transaction_referral", fulfillmentTahawyAllocation.transactionReferralTahawy],
        ["association", fulfillmentTahawyAllocation.associationTahawy],
      ].map(([componentKey, amountTahawy]) => db.prepare(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) SELECT ?,?,?,?,?,?,?,'held',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)"
      ).bind(
        uuid(), allocationId, order.id, componentKey as string, (amountTahawy as bigint).toString(),
        order.currency, allocation.ruleVersion, "commission:" + allocationId + ":" + componentKey, allocationId
      ));
      // Persist per-merchant eligibility decisions before the fulfillment transition.
      // The database rechecks sales, aggregate stock, open episode and remaining allowance.
      statements.splice(1, 0, ...horizontalEligibilityDecisionStatements);
      // Preserve exact TAHAWY pools in the same atomic transaction as the order and allocation.
      statements.splice(1 + horizontalEligibilityDecisionStatements.length, 0, ...componentAccrualStatements);
      if (referralShareMinor > 0) {
        // The two 20% mechanisms are distinct. A missing registration code does not
        // prove that no merchant reroute occurred, so keep the combined 40% in review
        // until both attribution paths are independently verified and reconciled.
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'held_for_review' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)").bind(uuid(),allocationId,referralShareMinor,allocationId));
      }
      for (const reward of distribution.rewards) {
        const matchedProductId = matchedProductByMerchant.get(reward.merchantId);
        if (reward.amountMinor <= 0 || !matchedProductId) continue;
        // Re-check eligibility at the write boundary. Candidate discovery above is advisory;
        // a membership suspension, product deletion, or identity review may race with fulfillment.
        statements.push(db.prepare("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)").bind(uuid(),allocationId,order.id,reward.merchantId,matchedProductId,reward.amountMinor,order.currency,reward.merchantId,matchedProductId,order.canonical_product_id,user.id,allocationId,reward.merchantId,matchedProductId,order.canonical_product_id,user.id));
      }
      // Split the Association's exact TAHAWY pool equally across every verified distinct
      // same-product merchant. Any eligibility race remains held in the parent component pool.
      const associationCount = BigInt(distribution.eligibleMerchantIds.length);
      // Owner policy: equal integer-unit shares always round down. Never give
      // remainder units to merchants based on array order or merchant ID.
      const associationBaseTahawy = associationCount > 0n ? tahawyAllocation.associationTahawy / associationCount : 0n;
      const associationRemainderTahawy = associationCount > 0n ? tahawyAllocation.associationTahawy % associationCount : 0n;
      for (const merchantId of distribution.eligibleMerchantIds) {
        const matchedProductId = matchedProductByMerchant.get(merchantId);
        if (!matchedProductId || !order.canonical_product_id) continue;
        const amountTahawy = associationBaseTahawy;
        // Zero-value rewards are forbidden by the schema. If the base is zero,
        // leave the pool held until a reviewed path can prove the full eligible set.
        if (amountTahawy <= 0n) continue;
        statements.push(db.prepare("INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot) SELECT ?,?,?,?,?,?,?,?,json_object('canonicalProductId',?,'matchedProductId',?,'ruleVersion','association-tahawy-v2-floor-remainder','eligibilityCheckedAtWrite',datetime('now')) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)").bind(uuid(),allocationId,order.id,merchantId,matchedProductId,amountTahawy.toString(),order.currency,allocation.ruleVersion,order.canonical_product_id,matchedProductId,allocationId,merchantId,matchedProductId,order.canonical_product_id,user.id));
      }
      // Send only a mathematically confirmed floor-division remainder to the
      // separate TAHAWY surplus ledger. If eligibility changes during the batch,
      // the reward-count guard fails and the remainder stays held for review.
      const expectedTahawyRewardCount = associationBaseTahawy > 0n
        ? distribution.eligibleMerchantIds.filter((merchantId) => matchedProductByMerchant.has(merchantId)).length
        : 0;
      if (associationRemainderTahawy > 0n && expectedTahawyRewardCount > 0) {
        statements.push(db.prepare("INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) SELECT ?,?,'association',?,?, 'fractional_settlement_remainder',? FROM commission_allocations a WHERE a.id=? AND a.association_share_tahawy IS NOT NULL AND (SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.allocation_id=a.id)=? AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries s WHERE s.allocation_id=a.id AND s.component_key='association' AND s.reason='fractional_settlement_remainder')").bind(uuid(),allocationId,associationRemainderTahawy.toString(),order.currency,"budget-surplus-tahawy:"+allocationId+":association-floor-remainder",allocationId,expectedTahawyRewardCount));
      }
      // Only rewards that actually survived the database eligibility guards count as awarded.
      // Ambiguous identity or a race stays in review reserve; clearly unearned shares and indivisible
      // minor-unit remainders go directly to the separate Budget Surplus ledger.
      const expectedRewardCount = distribution.rewards.filter((reward) => reward.amountMinor > 0 && matchedProductByMerchant.has(reward.merchantId)).length;
      if (allocation.associationPoolMinor > 0) {
        const identityNeedsReview = identity?.verification_status !== "verified";
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE ?=1 AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,identityNeedsReview ? 1 : 0,allocationId));
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE ?=0 AND (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id) < ? AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,identityNeedsReview ? 1 : 0,expectedRewardCount,allocationId));
        statements.push(db.prepare("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),a.currency,CASE WHEN ?=0 THEN 'no_eligible_merchants' ELSE 'fractional_minor_unit_remainder' END,? FROM commission_allocations a WHERE ?=0 AND (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id)>=? AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,distribution.eligibleMerchantIds.length,"budget-surplus:"+allocationId+":association",identityNeedsReview ? 1 : 0,expectedRewardCount,allocationId));
      }
      const commissionEventId = uuid();
      statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated','تم تسجيل تقسيم العمولة؛ الحصص المستحقة محمية، وغير المستحقة حُوّلت لفائض الميزانية، والمبالغ الملتبسة قيد المراجعة',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)").bind(commissionEventId,order.id,user.id,allocationId));
      // Component accrual statements are inserted before the fulfillment transition.
      // Keep the result index explicit so we verify the order update, not the first accrual.
      const fulfillmentTransitionResultIndex = 1 + horizontalEligibilityDecisionStatements.length + componentAccrualStatements.length;
      // D1 batch is atomic on SQL errors, but a conditional statement may affect zero rows without throwing.
      // Require the exact commission event as well as the allocation and fulfilled transition;
      // otherwise a suppressed audit insert could silently commit a financially incomplete batch.
      statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'fulfillment_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='commission_allocated' WHERE (SELECT COUNT(*) FROM order_events audit WHERE audit.order_id=o.id AND audit.event_type='commission_allocated')=1 AND o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=? AND a.horizontal_referral_rule_version='horizontal-referral-eligibility-v1' AND a.horizontal_referral_eligibility_snapshot IS NOT NULL AND a.horizontal_referral_eligibility_snapshot_sha256 IS NOT NULL AND (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions d WHERE d.order_id=o.id AND d.allocation_id=a.id)=json_array_length(json_extract(a.horizontal_referral_eligibility_snapshot,'$.decisions')) AND COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='referral'),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)=a.referral_share_minor AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)+COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)=a.association_pool_minor AND (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4 AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id) OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND fe.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i WHERE i.order_id=o.id))) AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL) OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='fulfilled' AND je.to_status='fulfilled' AND je.order_id=o.id AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.journey_id=s.id AND fe.terminal_hop_id=s.terminal_hop_id AND fe.path_snapshot_sha256=s.path_snapshot_sha256 AND fe.allocation_id=a.id))) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='project' AND ca.amount_tahawy=a.project_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree' AND ca.amount_tahawy=a.referral_tree_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral' AND ca.amount_tahawy=a.transaction_referral_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='association' AND ca.amount_tahawy=a.association_share_tahawy) AND (SELECT COUNT(*) FROM association_reward_tahawy ar WHERE ar.allocation_id=a.id)=? AND NOT EXISTS (SELECT 1 FROM association_reward_tahawy ar WHERE ar.allocation_id=a.id AND (ar.amount_tahawy<>? OR ar.currency<>a.currency OR ar.rule_version<>a.rule_version OR ar.status<>'held' OR ar.order_id<>o.id)) AND (SELECT COUNT(*) FROM budget_surplus_tahawy_entries bs WHERE bs.allocation_id=a.id AND bs.component_key='association')=? AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries bs WHERE bs.allocation_id=a.id AND bs.component_key='association' AND (bs.amount_tahawy<>? OR bs.currency<>a.currency OR bs.reason<>'fractional_settlement_remainder' OR bs.idempotency_key<>'budget-surplus-tahawy:' || a.id || ':association-floor-remainder')))").bind(uuid(),user.id,commissionEventId,order.id,user.id,allocationId,expectedTahawyRewardCount,associationBaseTahawy.toString(),associationRemainderTahawy>0n && expectedTahawyRewardCount>0 ? 1 : 0,associationRemainderTahawy.toString()));
      if (referralV2VerticalEvidencePlan && referralV2VerticalAncestryGuard) {
        statements.splice(fulfillmentTransitionResultIndex + 1, 0,
          db.prepare(referralV2VerticalEvidencePlan.sql).bind(...referralV2VerticalEvidencePlan.values));
        statements.push(referralV2VerticalAncestryGuard as never);
        statements.push(db.prepare(`INSERT INTO order_events (id,order_id,event_type,note,actor_user_id)
          SELECT ?,NULL,'fulfillment_guard','',?
          WHERE NOT EXISTS (
            SELECT 1 FROM commission_referral_v2_vertical_evidence_snapshots s
            WHERE s.id=? AND s.allocation_id=? AND s.order_id=? AND s.merchant_id=?
              AND s.customer_user_id=? AND s.snapshot_sha256=?
          )`).bind(uuid(),user.id,referralV2VerticalEvidencePlan.expected.id,
            allocationId,order.id,user.id,order.customer_user_id,
            referralV2VerticalEvidencePlan.expected.snapshot_sha256));
      }
      let batchStatements: unknown[] = statements;
      let actualFulfillmentTransitionResultIndex = fulfillmentTransitionResultIndex;
      if (referralV3FulfillmentEnabled && (referralShareMinor > 0
        || fulfillmentTahawyAllocation.referralTreeTahawy + fulfillmentTahawyAllocation.transactionReferralTahawy > 0n)) {
        if (!order.customer_user_id) {
          return { ok:false as const, message:"لا يمكن تشغيل مسار V3 لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية." };
        }
        const v3Batch = await buildReferralV3FulfillmentBatchPlan(db as never, {
          orderId: order.id,
          merchantId: user.id,
          customerId: order.customer_user_id,
          productId: order.product_id,
          canonicalProductId: order.canonical_product_id,
          allocationId,
          currency: order.currency,
          treeWeightingRuleVersion: order.referral_tree_rule_version,
          verticalSourcePoolMinor: fulfillmentAllocation.referralTreeShareMinor,
          horizontalSourcePoolMinor: fulfillmentAllocation.transactionReferralShareMinor,
          verticalSourcePoolTahawy: fulfillmentTahawyAllocation.referralTreeTahawy.toString(),
          horizontalSourcePoolTahawy: fulfillmentTahawyAllocation.transactionReferralTahawy.toString(),
          horizontalReferralRuleVersion: channelAvailability.horizontalReferralRuleVersion,
          horizontalEligibilitySnapshotJson: channelAvailability.horizontalReferralEligibilitySnapshotJson!,
          horizontalEligibilitySnapshotSha256: channelAvailability.horizontalReferralEligibilitySnapshotSha256!,
          eligibilityDecisions: horizontalEligibilityDecisionRows,
          allocationInsert: {
            sql: allocationInsertSql,
            values: allocationInsertValues,
            expected: { id: allocationId, order_id: order.id },
          },
          preTransitionStatements: statements.slice(1, fulfillmentTransitionResultIndex) as never,
          fulfillmentTransition: statements[fulfillmentTransitionResultIndex] as never,
          postTransitionStatements: statements.slice(fulfillmentTransitionResultIndex + 1) as never,
          fulfilledEventId: routeFulfilledEventId,
          fulfilledEvidenceId: routeFulfilledEvidenceId,
          actorId: user.id,
          preflights: referralV3Preflights!,
        });
        if (!v3Batch) {
          return { ok:false as const, message:"تعذر استكمال فحوص V3 المسبقة أو بناء أدلة التسوية الذرية؛ أوقفنا إتمام الطلب دون إنشاء قيود." };
        }
        batchStatements = v3Batch;
        actualFulfillmentTransitionResultIndex = fulfillmentTransitionResultIndex + 1;
      }
      let results;
      try {
        results = await db.batch(batchStatements as never);
      } catch {
        return { ok: false as const, message: "لم تكتمل عملية البيع ودفتر العمولة معًا؛ تم رفض العملية. راجع حالة الطلب قبل إعادة المحاولة." };
      }
      if (!results[0]?.meta?.changes) return { ok: false as const, message: "تعذر تسجيل دفتر العمولة بشكل فريد؛ يلزم مراجعة سجل الطلب قبل أي تسوية." };
      if (!results[actualFulfillmentTransitionResultIndex]?.meta?.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. ربما تغيّرت حالته في طلب متزامن." };
      return { ok: true as const, message: "تم إتمام الطلب وتسجيل تقسيم العمولة الثابت 50% للمشروع و20% لشجرة الإحالات و20% لإحالة الصفقة و10% للجمعية. حصص الإحالة والجمعية تظل محجوزة حتى التحقق والتسوية." };
    }
    const acceptanceEventId = uuid();
    let results;
    try {
      results = await db.batch([
        db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'").bind(data.orderId,user.id),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(acceptanceEventId,data.orderId,data.status,eventNote,user.id),
        // Conditional inserts can silently affect zero rows. Require the exact accepted
        // event and state so an audit-event failure rolls the state transition back.
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'acceptance_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='accepted' WHERE o.id=? AND o.merchant_id=? AND o.status='accepted')").bind(uuid(),user.id,acceptanceEventId,data.orderId,user.id)
      ]);
    } catch {
      return { ok: false as const, message: "تعذر تحديث الطلب وتسجيل حدث التدقيق معًا؛ تم التراجع عن العملية." };
    }
    result = results[0];
  }
  if (!result.meta.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
  return { ok: true as const };
});


/** Legacy compatibility endpoint: FX is display-only, not a financial reporting conversion. */
export const createOrderReportingConversion = createServerFn({ method: "POST" }).validator(z.object({
  orderId: z.string().trim().min(1).max(120),
  rateSnapshotId: z.string().trim().min(1).max(120),
})).handler(async () => {
  return {
    ok: false as const,
    message: "تحويلات أسعار الصرف للتقارير المالية متوقفة؛ أسعار الصرف مخصصة لعرض المنتجات الأجنبية فقط.",
  };
});

/** Owner-only canonical product review. Fails closed until SWENETR_ADMIN_USER_ID is configured as a protected server binding. */
export const reviewCanonicalProductIdentity = createServerFn({ method: "POST" }).validator(z.object({
  identityId: z.string().min(1).max(120),
  status: z.enum(["verified","held","rejected"]),
  note: z.string().trim().min(5).max(500),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const configuredAdminId = bindings().SWENETR_ADMIN_USER_ID?.trim();
  if (!actor || !configuredAdminId || actor.id !== configuredAdminId) {
    return { ok: false as const, message: "مراجعة هوية المنتج متاحة للمراجع المخوّل فقط." };
  }
  const db = requireDb();
  const identity = await db.prepare("SELECT id,verification_status FROM canonical_product_identities WHERE id=?")
    .bind(data.identityId).first<{id:string;verification_status:"unverified"|"verified"|"held"|"rejected"}>();
  if (!identity) return { ok: false as const, message: "هوية المنتج غير موجودة." };
  const verifiedAt = data.status === "verified";
  const reviewEventId = uuid();
  let results;
  try {
    results = await db.batch([
      db.prepare("UPDATE canonical_product_identities SET verification_status=?, verified_at=CASE WHEN ?=1 THEN datetime('now') ELSE NULL END WHERE id=? AND verification_status=?")
        .bind(data.status,verifiedAt ? 1 : 0,data.identityId,identity.verification_status),
      db.prepare("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) SELECT ?,?,?,?,?,? WHERE changes()=1")
        .bind(reviewEventId,data.identityId,actor.id,identity.verification_status,data.status,data.note),
      // Conditional writes can affect zero rows without aborting a D1 batch.
      // A NULL note deliberately violates NOT NULL unless this exact review event exists,
      // forcing the status change and audit evidence to commit or roll back together.
      db.prepare("INSERT INTO canonical_product_identity_events (id,canonical_product_id,actor_user_id,previous_status,new_status,note) SELECT ?,?,?,?,?,NULL WHERE NOT EXISTS (SELECT 1 FROM canonical_product_identity_events WHERE id=? AND canonical_product_id=? AND actor_user_id=? AND previous_status=? AND new_status=?)")
        .bind(uuid(),data.identityId,actor.id,identity.verification_status,data.status,reviewEventId,data.identityId,actor.id,identity.verification_status,data.status),
    ]);
  } catch {
    return { ok: false as const, message: "تعذر حفظ مراجعة هوية المنتج وسجل التدقيق معًا؛ تم التراجع عن العملية." };
  }
  if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) {
    return { ok: false as const, message: "تعذر تأكيد مراجعة هوية المنتج وسجل التدقيق معًا." };
  }
  return { ok: true as const, status: data.status, message: data.status === "verified"
    ? "تم توثيق هوية المنتج. ستظل المكافآت خاضعة لقواعد الاستحقاق والتسوية."
    : data.status === "held" ? "تم تعليق هوية المنتج للمراجعة." : "تم رفض هوية المنتج." };
});

export const submitPublicMessage = createServerFn({ method: "POST" }).validator(z.object({ kind: z.enum(["contact", "suggestion"]), name: z.string().trim().max(90).default(""), email: z.string().trim().email().max(180).or(z.literal("")).default(""), subject: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(3000) })).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const rateKey = await digestKey("public-message:" + ip);
  if (await incrementRateLimit(requireDb(), rateKey) > 5) return { ok: false as const, message: "تم تجاوز عدد الرسائل المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const id = uuid();
  await requireDb().prepare("INSERT INTO public_messages (id,kind,name,email,subject,message) VALUES (?,?,?,?,?,?)").bind(id,data.kind,data.name,data.email,data.subject,data.message).run();
  return { ok: true as const, reference: id.slice(0, 8).toUpperCase() };
});

/** Public, aggregate-only counters. Never exposes user or order-level data. */
export const getPublicStats = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const row = await db.prepare("SELECT (SELECT COUNT(*) FROM users) AS registrations, (SELECT COUNT(*) FROM products WHERE status='active' AND deleted_at IS NULL) AS products, (SELECT COUNT(*) FROM orders) AS orders, (SELECT COUNT(*) FROM orders WHERE status='fulfilled') AS completed").first<{registrations:number;products:number;orders:number;completed:number}>();
  return { registrations: row?.registrations ?? 0, products: row?.products ?? 0, orders: row?.orders ?? 0, completed: row?.completed ?? 0 };
});



/**
 * Owner-only, read-only referral settlement evidence preview.
 * All facts are loaded from D1 by order ID; no client-supplied beneficiary IDs
 * are accepted. This endpoint never inserts rewards or changes reserve state.
 */
async function loadReferralSettlementPreviewEvidence(
  db: ReturnType<typeof requireDb>,
  orderId: string,
  allowExistingMaterialization = false,
) {
  const source = await db.prepare(`
    SELECT o.id AS order_id,o.product_id AS order_product_id,o.canonical_product_id AS order_canonical_product_id,o.status AS order_status,o.customer_user_id,
      o.merchant_id AS executing_merchant_id,o.currency AS order_currency,o.commission_basis_minor,
      o.referral_tree_rule_version AS order_referral_tree_rule_version,
      o.referral_distribution_policy_version AS order_referral_distribution_policy_version,
      a.id AS allocation_id,a.order_id AS allocation_order_id,a.idempotency_key,a.currency AS allocation_currency,
      a.gross_minor,a.commission_minor,a.project_share_minor,a.association_pool_minor,
      a.referral_share_minor,a.referral_tree_share_minor,a.transaction_referral_share_minor,
      a.project_share_tahawy,a.referral_tree_share_tahawy,a.transaction_referral_share_tahawy,a.association_share_tahawy,a.rule_version,a.commission_rate_rule_version,a.referral_channel_rule_version,
      a.referral_tree_rule_version AS allocation_referral_tree_rule_version,
      a.referral_distribution_policy_version AS allocation_referral_distribution_policy_version,
      (SELECT COUNT(*) FROM commission_allocations x WHERE x.order_id=o.id) AS allocation_count,
      (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id) AS component_accrual_count,
      (SELECT COUNT(*) FROM referral_tree_rewards rr WHERE rr.allocation_id=a.id) AS existing_tree_reward_count,
      (SELECT COUNT(*) FROM transaction_referral_rewards tr WHERE tr.allocation_id=a.id) AS existing_transaction_reward_count,
      (SELECT COUNT(*) FROM budget_surplus_entries bs WHERE bs.allocation_id=a.id AND bs.bucket_key='referral') AS existing_referral_surplus_count,
      (SELECT COUNT(*) FROM budget_surplus_tahawy_entries bt WHERE bt.allocation_id=a.id AND bt.component_key IN ('referral_tree','transaction_referral')) AS existing_referral_tahawy_surplus_count,
      (SELECT COUNT(*) FROM commission_referral_settlements cs WHERE cs.allocation_id=a.id) AS existing_referral_settlement_count,
      (SELECT COUNT(*) FROM commission_reserve_reclassifications rc WHERE rc.allocation_id=a.id) AS existing_referral_reclassification_count,
      (SELECT COUNT(*) FROM stockout_route_order_intents ri WHERE ri.order_id=o.id) AS route_intent_count,
      (SELECT COUNT(*) FROM stockout_route_chain_sessions rs WHERE rs.order_id=o.id) AS route_session_count,
      (SELECT COUNT(*) FROM stockout_route_fulfilled_evidence re WHERE re.order_id=o.id) AS route_fulfilled_evidence_count
    FROM orders o
    LEFT JOIN commission_allocations a ON a.order_id=o.id
    WHERE o.id=?
  `).bind(orderId).first<{
    order_id:string;order_product_id:string;order_canonical_product_id:string|null;order_status:string;customer_user_id:string|null;executing_merchant_id:string;
    order_currency:string;commission_basis_minor:number;order_referral_tree_rule_version:string;order_referral_distribution_policy_version:string;allocation_referral_tree_rule_version:string|null;allocation_referral_distribution_policy_version:string|null;allocation_id:string|null;allocation_order_id:string|null;idempotency_key:string|null;
    gross_minor:number|null;commission_minor:number|null;project_share_minor:number|null;association_pool_minor:number|null;
    allocation_currency:string|null;referral_share_minor:number|null;referral_tree_share_minor:number|null;
    transaction_referral_share_minor:number|null;project_share_tahawy:string|null;referral_tree_share_tahawy:string|null;
    transaction_referral_share_tahawy:string|null;association_share_tahawy:string|null;rule_version:string|null;commission_rate_rule_version:string|null;referral_channel_rule_version:string|null;allocation_count:number;component_accrual_count:number;existing_tree_reward_count:number;existing_transaction_reward_count:number;existing_referral_surplus_count:number;existing_referral_tahawy_surplus_count:number;existing_referral_settlement_count:number;existing_referral_reclassification_count:number;route_intent_count:number;route_session_count:number;route_fulfilled_evidence_count:number;
  }>();
  if (!source) return { ok: false as const, message: "الطلب غير موجود." };
  if (!["registration-tree-v1-child-double-parent","registration-tree-v2-parent-double-child"].includes(source.order_referral_tree_rule_version)
    || source.allocation_referral_tree_rule_version !== source.order_referral_tree_rule_version
    || source.allocation_referral_distribution_policy_version !== source.order_referral_distribution_policy_version
    || (source.order_referral_distribution_policy_version !== REFERRAL_DISTRIBUTION_POLICY_V1
      && source.order_referral_distribution_policy_version !== REFERRAL_DISTRIBUTION_POLICY_V2)) {
    return { ok:false as const,reason:"allocation_mismatch" as const };
  }
  if (source.allocation_count !== 1 || !source.allocation_id) {
    return { ok: false as const, reason: "allocation_mismatch" as const };
  }
  if (source.component_accrual_count !== 4) return { ok: false as const, reason: "component_accrual_mismatch" as const };
  if (!allowExistingMaterialization && (
    source.existing_tree_reward_count > 0 || source.existing_transaction_reward_count > 0
    || source.existing_referral_surplus_count > 0 || source.existing_referral_tahawy_surplus_count > 0
    || source.existing_referral_settlement_count > 0 || source.existing_referral_reclassification_count > 0
  )) {
    return { ok: false as const, reason: "settlement_already_materialized" as const };
  }
  if (
    source.route_intent_count > 1
    || (source.route_intent_count === 0 && (source.route_session_count > 0 || source.route_fulfilled_evidence_count > 0))
    || (source.route_intent_count === 1 && (source.route_session_count !== 1 || source.route_fulfilled_evidence_count !== 1))
  ) {
    return { ok: false as const, reason: "journey_mismatch" as const };
  }
  if (!Number.isSafeInteger(source.commission_basis_minor) || source.commission_basis_minor < 0) {
    return { ok: false as const, reason: "allocation_mismatch" as const };
  }
  const expectedCommission = calculateFixedCommissionComponents(calculateCommissionMinor(source.commission_basis_minor));
  if (
    source.allocation_order_id !== source.order_id
    || source.idempotency_key !== "commission:" + source.order_id
    || source.gross_minor !== source.commission_basis_minor
    || source.commission_minor !== expectedCommission.commissionMinor
    || source.project_share_minor !== expectedCommission.projectShareMinor
    || source.referral_share_minor !== expectedCommission.referralTreeShareMinor + expectedCommission.transactionReferralShareMinor
    || source.association_pool_minor !== expectedCommission.associationPoolMinor
  ) return { ok: false as const, reason: "allocation_mismatch" as const };

  const [accrualResult,reserveResult,journeyResult,loadedAncestry] = await Promise.all([
    db.prepare(`SELECT component_key,allocation_id,order_id,currency,status,amount_tahawy,rule_version,idempotency_key
      FROM commission_component_accruals
      WHERE allocation_id=?
      ORDER BY component_key`).bind(source.allocation_id).all<{
        component_key:"project"|"referral_tree"|"transaction_referral"|"association";allocation_id:string;order_id:string;
        currency:string;status:string;amount_tahawy:string;rule_version:string;idempotency_key:string;
      }>(),
    db.prepare(`SELECT id,allocation_id,bucket_key,reason,status,amount_minor
      FROM commission_reserves WHERE allocation_id=? AND bucket_key='referral'`).bind(source.allocation_id).all<{
        id:string;allocation_id:string;bucket_key:string;reason:string;status:string;amount_minor:number;
      }>(),
    db.prepare(`SELECT i.id AS intent_id,i.route_id AS intent_route_id,i.order_id,i.journey_id,i.terminal_hop_id AS intent_terminal_hop_id,
        i.path_snapshot_sha256 AS intent_snapshot_sha256,
        s.status AS session_status,s.id AS session_id,s.starting_route_id,
        s.resolution_policy_version,s.order_id AS session_order_id,
        s.terminal_hop_id AS session_terminal_hop_id,s.path_snapshot_json,s.path_snapshot_sha256,
        (SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.journey_id=s.id AND je.order_id=s.order_id AND je.from_status='order_pending' AND je.to_status='fulfilled' AND je.idempotency_key='journey-fulfilled:' || s.order_id) AS fulfilled_event_count,
        fe.route_id AS evidence_route_id,fe.route_intent_id AS evidence_route_intent_id,fe.allocation_id AS evidence_allocation_id,fe.journey_id AS evidence_journey_id,
        fe.terminal_hop_id AS evidence_terminal_hop_id,
        fe.path_snapshot_sha256 AS evidence_snapshot_sha256
      FROM stockout_route_order_intents i
      LEFT JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
      LEFT JOIN stockout_route_fulfilled_evidence fe ON fe.order_id=i.order_id AND fe.route_intent_id=i.id
      WHERE i.order_id=?`).bind(orderId).all<{
        intent_id:string;intent_route_id:string;order_id:string;journey_id:string|null;intent_terminal_hop_id:string|null;intent_snapshot_sha256:string|null;
        session_status:string|null;session_id:string|null;starting_route_id:string|null;resolution_policy_version:string|null;
        session_order_id:string|null;session_terminal_hop_id:string|null;path_snapshot_json:string|null;
        path_snapshot_sha256:string|null;fulfilled_event_count:number;evidence_route_id:string|null;evidence_route_intent_id:string|null;evidence_allocation_id:string|null;evidence_journey_id:string|null;
        evidence_terminal_hop_id:string|null;evidence_snapshot_sha256:string|null;
      }>(),
    (async () => {
      if (source.order_referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2) {
        const v3EnrollmentRows = await db.prepare(
          "SELECT id FROM commission_referral_v3_policy_enrollments WHERE allocation_id=? AND order_id=? LIMIT 2",
        ).bind(source.allocation_id!,source.order_id).all<{id:string}>();
        if (!Array.isArray(v3EnrollmentRows.results) || v3EnrollmentRows.results.length > 1) {
          throw new TypeError("V3 enrollment identity is ambiguous");
        }
        if (v3EnrollmentRows.results.length === 1) {
          // Preserve the separately gated V3 path; the V2 snapshot is required only
          // for standard V2 allocations that were not enrolled in the opt-in V3 flow.
          if (!source.customer_user_id) throw new TypeError("V3 evidence requires the order customer principal");
          const [merchantResult, customerResult] = await Promise.all([
            loadVerifiedReferralV3RoleAncestry(db,source.order_id,source.executing_merchant_id,"merchant","fulfilled"),
            loadVerifiedReferralV3RoleAncestry(db,source.order_id,source.customer_user_id,"customer","fulfilled"),
          ]);
          return {
            merchantResult,
            customerResult,
            merchant: merchantResult ? toVerifiedRoleAncestry(merchantResult) : resolveOrderReferralAncestry(null,[]),
            customer: customerResult ? toVerifiedRoleAncestry(customerResult) : resolveOrderReferralAncestry(null,[]),
          };
        }
        if (!source.customer_user_id) throw new TypeError("V2 vertical evidence snapshot requires the order customer principal");
        const snapshot = await loadReferralV2VerticalEvidenceSnapshot(db, {
          orderId: source.order_id,
          allocationId: source.allocation_id!,
          merchantId: source.executing_merchant_id,
          customerId: source.customer_user_id,
          treeRuleVersion: source.order_referral_tree_rule_version as RegistrationTreeRuleVersion,
          distributionPolicyVersion: REFERRAL_DISTRIBUTION_POLICY_V2,
        });
        if (!snapshot) throw new TypeError("V2 fulfillment-time vertical evidence snapshot is missing or invalid");
        const merchantResult = snapshot.merchant;
        const customerResult = snapshot.customer;
        return {
          merchantResult,
          customerResult,
          merchant: toVerifiedRoleAncestry(merchantResult),
          customer: toVerifiedRoleAncestry(customerResult),
        };
      }
      if (source.order_referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V1) {
        const customer = source.customer_user_id
          ? await loadVerifiedReferralAncestry(db, source.customer_user_id)
          : resolveOrderReferralAncestry(null, []);
        return {
          merchantResult: null,
          customerResult: null,
          merchant: resolveOrderReferralAncestry(null, []),
          customer,
        };
      }
      throw new TypeError("unknown order-bound referral distribution policy version");
    })(),
  ]);

  const accrualRows = accrualResult.results ?? [];
  const expectedAccrualAmounts = new Map<string, string | null>([
    ["project", source.project_share_tahawy],
    ["referral_tree", source.referral_tree_share_tahawy],
    ["transaction_referral", source.transaction_referral_share_tahawy],
    ["association", source.association_share_tahawy],
  ]);
  if (accrualRows.length !== 4 || new Set(accrualRows.map((row) => row.component_key)).size !== 4
    || accrualRows.some((row) => {
      const expectedAmount = expectedAccrualAmounts.get(row.component_key);
      return row.allocation_id !== source.allocation_id
        || row.order_id !== source.order_id
        || row.currency !== source.allocation_currency
        || row.status !== "held"
        || row.rule_version !== source.rule_version
        || row.idempotency_key !== "commission:" + source.allocation_id + ":" + row.component_key
        || typeof expectedAmount !== "string"
        || !/^(0|[1-9][0-9]*)$/.test(expectedAmount)
        || row.amount_tahawy !== expectedAmount;
    })) return { ok: false as const, reason: "component_accrual_mismatch" as const };
  const reserves = reserveResult.results ?? [];
  if (reserves.length > 1 || (source.referral_share_minor === 0 ? reserves.length !== 0 : reserves.length !== 1)) return { ok: false as const, reason: "reserve_mismatch" as const };
  const journeys = journeyResult.results ?? [];
  if (journeys.length > 1 || (source.route_intent_count === 1 && journeys.length !== 1)
    || (source.route_intent_count === 0 && journeys.length !== 0)) {
    return { ok: false as const, reason: "journey_mismatch" as const };
  }
  let journey: {
    orderId:string;sessionId:string;status:string;terminalHopId:string;snapshotSha256:string;
    fulfilledEvidenceAllocationId:string;fulfilledEvidenceTerminalHopId:string;fulfilledEvidenceSnapshotSha256:string;
  } | null = null;
  let fulfilledJourneyHops: Array<{
    hopIndex:number;originalProductId:string;originalMerchantId:string;receivingProductId:string;
    receivingMerchantId:string;canonicalProductId:string;manufacturingYear:string;routeStatus:"restock_notified"|"listing_hidden";
  }> = [];
  let fulfilledJourneyHopRows: Array<StockoutJourneyHopAttributionInput & { id:string }> = [];

  if (journeys.length === 1) {
    const j = journeys[0];
    if (!j.journey_id || !j.session_id || !j.resolution_policy_version || !j.path_snapshot_json || !j.path_snapshot_sha256
      || !j.session_order_id || j.session_order_id !== orderId
      || j.session_status !== "fulfilled" || j.fulfilled_event_count !== 1 || !j.session_terminal_hop_id
      || j.intent_terminal_hop_id !== j.session_terminal_hop_id
      || j.evidence_route_intent_id !== j.intent_id
      || j.evidence_route_id !== j.intent_route_id
      || j.intent_snapshot_sha256 !== j.path_snapshot_sha256
      || j.evidence_allocation_id !== source.allocation_id
      || j.evidence_journey_id !== j.session_id
      || j.evidence_terminal_hop_id !== j.session_terminal_hop_id
      || j.evidence_snapshot_sha256 !== j.path_snapshot_sha256) {
      return { ok: false as const, reason: "journey_mismatch" as const };
    }
    const hopRows = await db.prepare(`SELECT id,journey_id,hop_index,route_id,predecessor_hop_id,
        original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
        canonical_product_id,manufacturing_year,route_status_snapshot
      FROM stockout_route_chain_hops WHERE journey_id=? ORDER BY hop_index`)
      .bind(j.session_id).all<{
        id:string;journey_id:string;hop_index:number;route_id:string;predecessor_hop_id:string|null;
        original_product_id:string;original_merchant_id:string;receiving_product_id:string;
        receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;
        route_status_snapshot:"restock_notified"|"listing_hidden";
      }>();
    const rows = hopRows.results ?? [];
    if (rows.length < 1 || rows.length > 4 || rows[0]?.route_id !== j.starting_route_id
      || rows[rows.length-1]?.id !== j.session_terminal_hop_id
      || rows[rows.length-1]?.route_id !== j.intent_route_id
      || rows[rows.length-1]?.receiving_product_id !== source.order_product_id
      || rows[rows.length-1]?.canonical_product_id !== source.order_canonical_product_id
      || rows[rows.length-1]?.receiving_merchant_id !== source.executing_merchant_id
      || rows.some((h,i) => h.hop_index !== i+1 || h.journey_id !== j.session_id
        || (i===0 ? h.predecessor_hop_id !== null : h.predecessor_hop_id !== rows[i-1]?.id
          || rows[i-1]?.receiving_product_id !== h.original_product_id
          || rows[i-1]?.receiving_merchant_id !== h.original_merchant_id
          || rows[i-1]?.canonical_product_id !== h.canonical_product_id
          || rows[i-1]?.manufacturing_year !== h.manufacturing_year))) {
      return { ok: false as const, reason: "journey_mismatch" as const };
    }
    const snapshot = buildStockoutRouteJourneySnapshot(j.resolution_policy_version, rows.map(h => ({
      hopIndex:h.hop_index,routeId:h.route_id,originalProductId:h.original_product_id,
      originalMerchantId:h.original_merchant_id,receivingProductId:h.receiving_product_id,
      receivingMerchantId:h.receiving_merchant_id,canonicalProductId:h.canonical_product_id,
      manufacturingYear:h.manufacturing_year,routeStatus:h.route_status_snapshot,
    })));
    if (snapshot !== j.path_snapshot_json || await digestHex(snapshot) !== j.path_snapshot_sha256
      || !/^[0-9a-f]{64}$/.test(j.path_snapshot_sha256)) {
      return { ok: false as const, reason: "journey_mismatch" as const };
    }
    fulfilledJourneyHopRows = rows.map(h => ({
      id:h.id,hopIndex:h.hop_index,originalProductId:h.original_product_id,originalMerchantId:h.original_merchant_id,
      receivingProductId:h.receiving_product_id,receivingMerchantId:h.receiving_merchant_id,
      canonicalProductId:h.canonical_product_id,manufacturingYear:h.manufacturing_year,routeStatus:h.route_status_snapshot,
    }));
    fulfilledJourneyHops = fulfilledJourneyHopRows.map(({id:_id,...hop}) => hop);
    journey = {
      orderId:orderId,sessionId:j.session_id,status:j.session_status,
      terminalHopId:j.session_terminal_hop_id,snapshotSha256:j.path_snapshot_sha256,
      fulfilledEvidenceAllocationId:j.evidence_allocation_id,
      fulfilledEvidenceTerminalHopId:j.evidence_terminal_hop_id,
      fulfilledEvidenceSnapshotSha256:j.evidence_snapshot_sha256,
    };
  }

  const ancestry = loadedAncestry.customer;
  const merchantAncestry = loadedAncestry.merchant;
  if (!ancestry.ok && ancestry.reason !== "no_referral_attribution"
    && loadedAncestry.customerResult?.evidence.state !== "unverified") {
    return { ok:false as const,reason:ancestry.reason };
  }
  if (!merchantAncestry.ok && merchantAncestry.reason !== "no_referral_attribution"
    && loadedAncestry.merchantResult?.evidence.state !== "unverified") {
    return { ok:false as const,reason:merchantAncestry.reason };
  }
  const horizontalReferrers = fulfilledJourneyHops.length>0
    ? deriveHorizontalRouteReferrers(fulfilledJourneyHops) : [];
  const horizontalEligibility = await resolveHorizontalReferralEligibilityEvidence({
    db,
    order:{id:source.order_id,canonical_product_id:source.order_canonical_product_id},
    executingMerchantId:source.executing_merchant_id,
    expectedJourneyStatus:"fulfilled",
    allocationId:source.allocation_id,
    journeyHops:fulfilledJourneyHopRows,
    referrers:horizontalReferrers,
  });
  if (!horizontalEligibility.evidenceVerified) {
    return {ok:false as const,reason:"journey_mismatch" as const};
  }
  const channelAvailability = {
    treeAvailable:(ancestry.ok && ancestry.rootToLeafUserIds.length>0)
      || (merchantAncestry.ok && merchantAncestry.rootToLeafUserIds.length>0),
    transactionAvailable:horizontalEligibility.transactionAvailable,
    evidenceVerified:source.referral_channel_rule_version===REFERRAL_CHANNEL_RULE_VERSION_V2
      && horizontalEligibility.evidenceVerified,
  };
  const expectedReferralChannels = resolveReferralDistributionMinorShares(
    source.order_referral_distribution_policy_version,expectedCommission.referralTreeShareMinor,expectedCommission.transactionReferralShareMinor,channelAvailability,
  );
  const expectedTahawyBase = splitCommissionTahawy(calculateCommissionTahawy(BigInt(source.commission_basis_minor)));
  const expectedReferralTahawyChannels = resolveReferralDistributionTahawyShares(
    source.order_referral_distribution_policy_version,expectedTahawyBase.referralTreeTahawy,expectedTahawyBase.transactionReferralTahawy,channelAvailability,
  );
  if (source.referral_tree_share_minor !== expectedReferralChannels.referralTreeShareMinor
    || source.transaction_referral_share_minor !== expectedReferralChannels.transactionReferralShareMinor
    || source.referral_tree_share_tahawy !== expectedReferralTahawyChannels.referralTreeShareTahawy.toString()
    || source.transaction_referral_share_tahawy !== expectedReferralTahawyChannels.transactionReferralShareTahawy.toString()) {
    return { ok:false as const,reason:"allocation_mismatch" as const };
  }
  const attribution = {
    allocationReferralShareMinor:source.referral_share_minor ?? -1,
    referralTreeShareMinor:source.referral_tree_share_minor ?? -1,
    transactionReferralShareMinor:source.transaction_referral_share_minor ?? -1,
    treeWeightingRuleVersion:source.order_referral_tree_rule_version as RegistrationTreeRuleVersion,
    excludedPrincipalUserIds:[source.executing_merchant_id,...(source.customer_user_id?[source.customer_user_id]:[])],
    ancestry,merchantAncestry,
    merchantAncestryEvidence:loadedAncestry.merchantResult?.evidence ?? null,
    customerAncestryEvidence:loadedAncestry.customerResult?.evidence ?? null,
    fulfilledJourneyHops,
    ...(horizontalEligibility.horizontalReferralRuleVersion===HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
      ? {eligibleHorizontalMerchantIds:horizontalEligibility.horizontalReferralEligibilityDecisions
          .filter((decision)=>decision.eligible).map((decision)=>decision.merchantId)}
      : {}),
    horizontalReferralEligibility:{
      ruleVersion:horizontalEligibility.horizontalReferralRuleVersion,
      snapshotJson:horizontalEligibility.horizontalReferralEligibilitySnapshotJson,
      snapshotSha256:horizontalEligibility.horizontalReferralEligibilitySnapshotSha256,
      decisions:horizontalEligibility.horizontalReferralEligibilityDecisions.map(({snapshotJson:_snapshotJson,...decision})=>decision),
    },
  };
  const evidence = {
    order:{id:source.order_id,status:source.order_status,customerUserId:source.customer_user_id,
      executingMerchantId:source.executing_merchant_id,currency:source.order_currency,
      referralTreeRuleVersion:source.order_referral_tree_rule_version},
    allocation:{id:source.allocation_id,orderId:source.allocation_order_id ?? "",currency:source.allocation_currency ?? "",
      projectShareMinor:source.project_share_minor ?? -1,
      referralShareMinor:source.referral_share_minor ?? -1,referralTreeShareMinor:source.referral_tree_share_minor ?? -1,
      transactionReferralShareMinor:source.transaction_referral_share_minor ?? -1,
      associationShareMinor:source.association_pool_minor ?? -1,
      projectShareTahawy:source.project_share_tahawy ?? "",
      referralTreeShareTahawy:source.referral_tree_share_tahawy ?? "",
      transactionReferralShareTahawy:source.transaction_referral_share_tahawy ?? "",
      associationShareTahawy:source.association_share_tahawy ?? "",
      ruleVersion:source.rule_version ?? "",
      referralTreeRuleVersion:source.allocation_referral_tree_rule_version ?? ""},
    componentAccruals:accrualRows.map(x=>({
      componentKey:x.component_key,allocationId:x.allocation_id,orderId:x.order_id,currency:x.currency,
      status:x.status,amountTahawy:x.amount_tahawy,idempotencyKey:x.idempotency_key,ruleVersion:x.rule_version,
    })),
    referralReserve:reserves.length === 1 ? {
      id:reserves[0].id,
      allocationId:reserves[0].allocation_id,
      bucketKey:reserves[0].bucket_key,
      reason:reserves[0].reason,
      status:reserves[0].status,
      amountMinor:reserves[0].amount_minor,
    } : null,journey,attribution,
  };
  const validation = validateReferralSettlementEvidence(evidence);
  if (!validation.ok) return { ok:false as const,reason:validation.reason };
  if (source.rule_version !== "commission-split-v2-50-20-20-10" || source.commission_rate_rule_version !== "commission-rate-v2-250bp"
    || (source.referral_channel_rule_version !== REFERRAL_CHANNEL_RULE_VERSION_V1
      && source.referral_channel_rule_version !== REFERRAL_CHANNEL_RULE_VERSION_V2)) {
    return { ok:false as const,reason:"unsupported_rule_version" as const };
  }
  try {
    const plan = buildVersionedVerifiedReferralAttributionPlan(attribution);
    // Tree weights are BigInt in the pure arithmetic layer; convert them before
    // hashing or returning the Worker RPC payload, both of which require JSON-safe values.
    const serializableTreeRewards = plan.treeRewards.map(({ weight, ...reward }) => ({
      ...reward,
      weight: weight.toString(),
    }));
    const serializablePlan = { ...plan, treeRewards: serializableTreeRewards };
    const snapshot = JSON.stringify({
      order: { ...evidence.order, productId: source.order_product_id, canonicalProductId: source.order_canonical_product_id, commissionBasisMinor: source.commission_basis_minor },
      allocation: {
        ...evidence.allocation,
        grossMinor: source.gross_minor,
        commissionMinor: source.commission_minor,
        projectShareMinor: source.project_share_minor,
        associationPoolMinor: source.association_pool_minor,
        commissionRateRuleVersion: source.commission_rate_rule_version,
        referralChannelRuleVersion: source.referral_channel_rule_version,
        commissionIdempotencyKey: source.idempotency_key,
      },
      componentAccruals: accrualRows,
      referralReserve: evidence.referralReserve,
      journey: evidence.journey,
      attribution,
      plan: serializablePlan,
    });
    return {
      ok:true as const,orderId:validation.orderId,allocationId:validation.allocationId,
      reserveId:validation.reserveId,journeySessionId:validation.journeySessionId,
      evidenceSha256:await digestHex(snapshot),
      preview:{treeRewards:serializableTreeRewards,transactionRewards:plan.transactionRewards,
        treeSurplusMinor:plan.treeSurplusMinor,treeHeldMinor:plan.treeHeldMinor,
        transactionSurplusMinor:plan.transactionSurplusMinor,
        totalReclassifiedMinor:plan.totalReclassifiedMinor},
      internal:{source,evidence,attribution,plan,snapshot,serializablePlan},
    };
  } catch {
    return { ok:false as const,reason:"attribution_invalid" as const };
  }
}

async function buildReferralSettlementMaterialization(preview: Awaited<ReturnType<typeof loadReferralSettlementPreviewEvidence>>) {
  if (!preview.ok || !preview.internal || !preview.reserveId) {
    throw new Error("validated referral settlement evidence and reserve are required");
  }
  const internal = preview.internal;
  const source = internal.source;
  const allocationId = preview.allocationId;
  const currency = source.allocation_currency;
  const ruleVersion = source.rule_version;
  if (typeof currency !== "string" || !currency.trim()
    || typeof ruleVersion !== "string" || !ruleVersion.trim()) {
    throw new Error("validated allocation currency and split rule version are required");
  }
  const stableId = async (prefix: string, value: string) =>
    prefix + "-" + (await digestHex(value)).slice(0, 48);
  const destinations = buildReferralSettlementDestinations({
    orderId: preview.orderId,
    allocationId,
    currency,
    ruleVersion,
    customerUserId: internal.evidence.order.customerUserId,
    executingMerchantId: internal.evidence.order.executingMerchantId,
    evidenceSha256: preview.evidenceSha256,
    journeySessionId: preview.journeySessionId,
    journeySnapshotSha256: internal.evidence.journey?.snapshotSha256 ?? null,
    ancestry: internal.attribution.ancestry,
    merchantAncestry: internal.attribution.merchantAncestry,
    merchantAncestryEvidence: internal.attribution.merchantAncestryEvidence,
    customerAncestryEvidence: internal.attribution.customerAncestryEvidence,
    fulfilledJourneyHops: internal.attribution.fulfilledJourneyHops,
    plan: internal.plan,
  });
  const settlementId = await stableId("referral-settlement", allocationId);
  const idempotencyKey = "referral-settlement:" + allocationId + ":" + preview.evidenceSha256;

  const treeRewards: ReferralSettlementMaterialization["treeRewards"] = [];
  for (const reward of destinations.treeRewards) {
    treeRewards.push({
      id: await stableId("referral-tree-reward", allocationId + ":" + reward.beneficiaryUserId + ":" + reward.depthFromRoot),
      beneficiaryUserId: reward.beneficiaryUserId,
      childUserId: reward.childUserId,
      depthFromRoot: reward.depthFromRoot,
      amountMinor: reward.amountMinor,
      referralTreeRuleVersion: reward.referralTreeRuleVersion,
      currency,
      ruleVersion,
      ancestrySnapshot: reward.ancestrySnapshot,
      attributionEvidence: reward.attributionEvidence,
    });
  }

  const transactionRewards: ReferralSettlementMaterialization["transactionRewards"] = [];
  for (const reward of destinations.transactionRewards) {
    transactionRewards.push({
      id: await stableId("transaction-referral-reward", allocationId + ":" + reward.beneficiaryMerchantId + ":" + reward.referredToMerchantId),
      beneficiaryMerchantId: reward.beneficiaryMerchantId,
      referredToMerchantId: reward.referredToMerchantId,
      amountMinor: reward.amountMinor,
      currency,
      ruleVersion,
      eligibilitySnapshot: reward.eligibilitySnapshot,
    });
  }

  const surplusDestinations: ReferralSettlementMaterialization["surplusDestinations"] = [];
  for (const surplus of destinations.budgetSurplusDestinations) {
    surplusDestinations.push({
      id: await stableId("referral-surplus", allocationId + ":" + surplus.reason),
      amountMinor: surplus.amountMinor,
      currency,
      reason: surplus.reason,
      idempotencyKey: "referral-surplus:" + allocationId + ":" + surplus.reason,
    });
  }

  const heldComponents: ReferralSettlementMaterialization["heldComponents"] = [];
  for (const held of destinations.heldComponents) {
    heldComponents.push({
      id: await stableId("referral-held-component", allocationId + ":" + held.componentKey),
      componentKey: held.componentKey,
      amountMinor: held.amountMinor,
      currency,
      reason: held.reason,
      evidenceSha256: held.evidenceSha256,
      idempotencyKey: "referral-held-component:" + allocationId + ":" + held.componentKey + ":" + held.evidenceSha256,
    });
  }

  const reclassifications: ReferralSettlementMaterialization["reclassifications"] = [];
  const addReclassification = async (
    componentKey: "referral_tree" | "transaction_referral",
    destinationKind: "referral_tree_reward" | "transaction_referral_reward" | "budget_surplus",
    destinationId: string,
    amountMinor: number,
  ) => {
    const key = [allocationId, componentKey, destinationKind, destinationId].join(":");
    reclassifications.push({
      id: await stableId("referral-reclass", key),
      componentKey,
      destinationKind,
      destinationId,
      amountMinor,
      currency,
      idempotencyKey: "referral-reclass:" + await digestHex(key),
    });
  };
  for (const reward of treeRewards) {
    await addReclassification("referral_tree", "referral_tree_reward", reward.id, reward.amountMinor);
  }
  for (const reward of transactionRewards) {
    await addReclassification("transaction_referral", "transaction_referral_reward", reward.id, reward.amountMinor);
  }
  for (const surplus of destinations.budgetSurplusDestinations) {
    const target = surplusDestinations.find((item) => item.reason === surplus.reason);
    if (!target) throw new Error("referral surplus destination identity is missing");
    for (const component of surplus.componentAmounts) {
      await addReclassification(component.componentKey, "budget_surplus", target.id, component.amountMinor);
    }
  }

  const attributionSnapshot = JSON.stringify({
    version: "referral-settlement-attribution-v1",
    evidenceSha256: preview.evidenceSha256,
    evidenceSnapshot: internal.snapshot,
    destinations: {
      treeRewards, transactionRewards, surplusDestinations, heldComponents, reclassifications,
      totalHeldMinor: destinations.totalHeldMinor,
      totalReclassifiedMinor: destinations.totalReclassifiedMinor,
    },
  });
  return {
    settlementId, treeWeightingRuleVersion:internal.plan.treeWeightingRuleVersion,
    idempotencyKey, attributionSnapshot, reclassifications,
    treeRewards, transactionRewards, surplusDestinations, heldComponents,
  } satisfies ReferralSettlementMaterialization;
}

/**
 * Owner-only materialization of held referral entitlements. This does not release
 * the source reserve, change accrual payout states, move money, or enable payouts.
 */
export const materializeOwnerReferralEntitlements = createServerFn({ method: "POST" }).validator(z.object({
  orderId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok:false as const, message:"إنشاء مستحقات الإحالة المعلّقة متاح لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const existing = await db.prepare(
    "SELECT id,status,referral_tree_rule_version,referral_distribution_policy_version FROM commission_referral_settlements WHERE order_id=?",
  ).bind(data.orderId).first<{id:string;status:"preparing"|"committed";referral_tree_rule_version:RegistrationTreeRuleVersion;referral_distribution_policy_version:string}>();
  if (existing?.status === "preparing") {
    return { ok:false as const, reason:"settlement_incomplete" as const };
  }
  const preview = await loadReferralSettlementPreviewEvidence(db,data.orderId,Boolean(existing));
  if (!preview.ok) return preview;
  if (existing && (existing.referral_tree_rule_version !== preview.internal.plan.treeWeightingRuleVersion
    || existing.referral_distribution_policy_version !== preview.internal.source.order_referral_distribution_policy_version)) {
    return { ok:false as const, reason:"settlement_readback_mismatch" as const };
  }
  if (preview.internal.source.referral_share_minor === 0) {
    if (existing) return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    return { ok:true as const, created:false, repeated:false, noReferralShare:true,
      heldTreeRewardCount:0,heldTransactionRewardCount:0,heldSurplusCount:0,heldVerticalComponentCount:0,
      financialBoundary:{reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false} };
  }
  let materialization: ReferralSettlementMaterialization;
  try {
    materialization = await buildReferralSettlementMaterialization(preview);
  } catch {
    return { ok:false as const, reason:"attribution_invalid" as const };
  }
  if (existing) {
    const verified = await verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId, orderId:preview.orderId, reserveId:preview.reserveId, currency:preview.internal.source.allocation_currency ?? "", referralDistributionPolicyVersion:preview.internal.source.order_referral_distribution_policy_version },materialization);
    if (!verified) return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    return { ok:true as const, created:false, repeated:true,
      settlementId:materialization.settlementId,
      heldTreeRewardCount:materialization.treeRewards.length,
      heldTransactionRewardCount:materialization.transactionRewards.length,
      heldSurplusCount:materialization.surplusDestinations.length,
      heldVerticalComponentCount:materialization.heldComponents.length,
      financialBoundary:{reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false} };
  }

  let batchFailed = false;
  try {
    await writeReferralSettlementMaterialization(db, {
      allocationId: preview.allocationId,
      orderId: preview.orderId,
      reserveId: preview.reserveId,
      currency: preview.internal.source.allocation_currency ?? "",
      referralDistributionPolicyVersion: preview.internal.source.order_referral_distribution_policy_version,
    }, materialization);
  } catch {
    // A competing request or a lost acknowledgement may have committed first.
    batchFailed = true;
  }
  const verified = await verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId, orderId:preview.orderId, reserveId:preview.reserveId, currency:preview.internal.source.allocation_currency ?? "", referralDistributionPolicyVersion:preview.internal.source.order_referral_distribution_policy_version },materialization);
  if (!verified) return { ok:false as const, reason:"settlement_unverified" as const };
  return { ok:true as const, created:!batchFailed, repeated:batchFailed,
    settlementId:materialization.settlementId,
    heldTreeRewardCount:materialization.treeRewards.length,
    heldTransactionRewardCount:materialization.transactionRewards.length,
    heldSurplusCount:materialization.surplusDestinations.length,
    heldVerticalComponentCount:materialization.heldComponents.length,
    financialBoundary:{reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false} };
});

/** Read-only owner reconciliation for an already committed held referral settlement. */
export const getOwnerReferralSettlementAudit = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok:false as const, message:"مراجعة تسوية الإحالات متاحة لصاحب المشروع فقط." };
    }
    const db = requireDb();
    const header = await db.prepare(
      "SELECT id,status,referral_tree_rule_version,referral_distribution_policy_version FROM commission_referral_settlements WHERE order_id=? LIMIT 1",
    ).bind(data.orderId).first<{id:string;status:"preparing"|"committed";referral_tree_rule_version:RegistrationTreeRuleVersion;referral_distribution_policy_version:string}>();
    if (!header) return { ok:false as const, reason:"settlement_not_found" as const };
    if (header.status !== "committed") return { ok:false as const, reason:"settlement_incomplete" as const };

    const preview = await loadReferralSettlementPreviewEvidence(db,data.orderId,true);
    if (!preview.ok) return preview;
    if (header.referral_tree_rule_version !== preview.internal.plan.treeWeightingRuleVersion
      || header.referral_distribution_policy_version !== preview.internal.source.order_referral_distribution_policy_version) {
      return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    }
    let expected: ReferralSettlementMaterialization;
    try {
      expected = await buildReferralSettlementMaterialization(preview);
    } catch {
      return { ok:false as const, reason:"attribution_invalid" as const };
    }
    if (!await verifyReferralSettlementMaterialization(db,{ allocationId:preview.allocationId, orderId:preview.orderId, reserveId:preview.reserveId, currency:preview.internal.source.allocation_currency ?? "", referralDistributionPolicyVersion:preview.internal.source.order_referral_distribution_policy_version },expected)) {
      return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    }

    const [committedHeader,reserve,reclassifications,heldComponents,treeRewards,transactionRewards,surplus] = await Promise.all([
      db.prepare(`SELECT id,allocation_id,order_id,reserve_id,idempotency_key,currency,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version
        FROM commission_referral_settlements WHERE allocation_id=?`).bind(preview.allocationId).first<{
          id:string;allocation_id:string;order_id:string;reserve_id:string;idempotency_key:string;
          currency:string;status:string;committed_at:string|null;referral_tree_rule_version:RegistrationTreeRuleVersion;referral_distribution_policy_version:string;
        }>(),
      db.prepare(`SELECT id,amount_minor,reason,status FROM commission_reserves
        WHERE id=? AND allocation_id=? AND bucket_key='referral'`).bind(preview.reserveId,preview.allocationId).first<{
          id:string;amount_minor:number;reason:string;status:string;
        }>(),
      db.prepare(`SELECT id,component_key,destination_kind,destination_id,amount_minor,currency
        FROM commission_reserve_reclassifications WHERE allocation_id=? ORDER BY id`).bind(preview.allocationId).all<{
          id:string;component_key:"referral_tree"|"transaction_referral";destination_kind:string;
          destination_id:string;amount_minor:number;currency:string;
        }>(),
      db.prepare(`SELECT id,settlement_id,allocation_id,reserve_id,component_key,amount_minor,currency,reason,evidence_sha256
        FROM commission_referral_held_components WHERE allocation_id=? ORDER BY id`).bind(preview.allocationId).all<{
          id:string;settlement_id:string;allocation_id:string;reserve_id:string;component_key:"referral_tree";
          amount_minor:number;currency:string;reason:"unverified_ancestry";evidence_sha256:string;
        }>(),
      db.prepare(`SELECT id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,status,referral_tree_rule_version
        FROM referral_tree_rewards WHERE allocation_id=? ORDER BY id`).bind(preview.allocationId).all<{
          id:string;beneficiary_user_id:string;child_user_id:string;depth_from_root:number;
          amount_minor:number;currency:string;status:string;referral_tree_rule_version:RegistrationTreeRuleVersion;
        }>(),
      db.prepare(`SELECT id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,status
        FROM transaction_referral_rewards WHERE allocation_id=? ORDER BY id`).bind(preview.allocationId).all<{
          id:string;beneficiary_merchant_id:string;referred_to_merchant_id:string;
          amount_minor:number;currency:string;status:string;
        }>(),
      db.prepare(`SELECT id,amount_minor,currency,reason FROM budget_surplus_entries
        WHERE allocation_id=? AND bucket_key='referral' ORDER BY id`).bind(preview.allocationId).all<{
          id:string;amount_minor:number;currency:string;reason:string;
        }>(),
    ]);
    if (!committedHeader || !reserve) return { ok:false as const, reason:"settlement_readback_mismatch" as const };
    const reclassificationRows = reclassifications.results ?? [];
    const heldComponentRows = heldComponents.results ?? [];
    const treeRows = treeRewards.results ?? [];
    const transactionRows = transactionRewards.results ?? [];
    const surplusRows = surplus.results ?? [];
    const reconciliation = reconcileHeldReferralSettlement({
      expectedReferralShareMinor: preview.internal.source.referral_share_minor,
      expectedReferralTreeShareMinor: preview.internal.source.referral_tree_share_minor,
      expectedTransactionReferralShareMinor: preview.internal.source.transaction_referral_share_minor,
      reserve,
      reclassifications: reclassificationRows,
      heldComponents: heldComponentRows,
      treeRewards: treeRows,
      transactionRewards: transactionRows,
    });
    if (!reconciliation) return { ok:false as const, reason:"settlement_conservation_mismatch" as const };

    return {
      ok:true as const,
      readOnly:true as const,
      settlement:{
        id:committedHeader.id,allocationId:committedHeader.allocation_id,orderId:committedHeader.order_id,
        reserveId:committedHeader.reserve_id,idempotencyKey:committedHeader.idempotency_key,
        currency:committedHeader.currency,status:committedHeader.status,committedAt:committedHeader.committed_at,
        referralTreeRuleVersion:committedHeader.referral_tree_rule_version,
        referralDistributionPolicyVersion:committedHeader.referral_distribution_policy_version,
        evidenceSha256:preview.evidenceSha256,
        referralChannelRuleVersion:preview.internal.source.referral_channel_rule_version,
      },
      reserve:{id:reserve.id,amountMinor:reserve.amount_minor,reason:reserve.reason,status:reserve.status},
      reconciliation:{
        expectedReferralShareMinor:preview.internal.source.referral_share_minor,
        reclassifiedMinor:reconciliation.reclassifiedMinor,heldMinor:reconciliation.heldMinor,
        totalAccountedMinor:reconciliation.totalAccountedMinor,conserved:reconciliation.conserved,
        byComponent:reconciliation.byComponent,
      },
      destinations:{
        treeRewards:treeRows,transactionRewards:transactionRows,budgetSurplus:surplusRows,
        heldVerticalComponents:heldComponentRows,
      },
      financialBoundary:{readOnly:true,reserveReleased:false,payoutEnabled:false,liveCurrencyMoved:false},
    };
  });

/**
 * Owner-only preparation of a V3 referral settlement plan. This persists the
 * immutable evidence/recipient plan while keeping the referral reserve held;
 * it never releases a reserve, posts a payout, issues SWENETR, or moves cash.
 */
export const prepareOwnerReferralV3Settlement = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok: false as const, message: "إعداد خطة إحالة V3 متاح لصاحب المشروع فقط." };
    }
    const db = requireDb();
    const rows = await db.prepare(
      "SELECT a.id AS allocation_id,o.status AS order_status FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN commission_referral_v3_policy_enrollments e ON e.order_id=o.id AND e.allocation_id=a.id WHERE o.id=? LIMIT 2"
    ).bind(data.orderId).all<{ allocation_id:string; order_status:string }>();
    if (!Array.isArray(rows.results) || rows.results.length !== 1
      || rows.results[0].order_status !== "fulfilled") {
      return { ok: false as const, reason: "v3_fulfilled_enrollment_not_found" as const };
    }
    const prepared = await prepareReferralV3FulfillmentSettlement(
      db as never, data.orderId, rows.results[0].allocation_id,
    );
    if (!prepared.ok) {
      return { ok: false as const, reason: prepared.reason };
    }
    return {
      ok: true as const,
      repeated: prepared.repeated,
      evidenceRepeated: prepared.evidenceRepeated,
      settlementId: prepared.settlementId,
      lineCount: prepared.lineCount,
      transferCount: prepared.transferCount,
      financialBoundary: {
        referralReserveReleased: false as const,
        rewardPayoutEnabled: false as const,
        swenetrIssuanceEnabled: false as const,
        liveCurrencyMoved: false as const,
      },
    };
  });

export const getOwnerReferralSettlementEvidencePreview = createServerFn({ method: "POST" }).validator(z.object({
  orderId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "معاينة أدلة تسوية الإحالات متاحة لصاحب المشروع فقط." };
  }
  const result = await loadReferralSettlementPreviewEvidence(requireDb(), data.orderId);
  if (!result.ok) return result;
  return {
    ok: true as const,
    orderId: result.orderId,
    allocationId: result.allocationId,
    reserveId: result.reserveId,
    journeySessionId: result.journeySessionId,
    evidenceSha256: result.evidenceSha256,
    preview: result.preview,
    treeWeightingRuleVersion: result.internal.plan.treeWeightingRuleVersion,
    readOnly: true as const,
    settlementExecuted: false as const,
  };
});;

/**
 * Owner-only, read-only preview of a historical 1% allocation at the approved 2.5% rate.
 * This endpoint does not write a preview row, post a receivable, collect cash, or settle a balance.
 */
export const getOwnerCommissionRateRestatementPreview = createServerFn({ method: "GET" }).validator(z.object({
  allocationId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "معاينة التسوية التاريخية متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const source = await db.prepare(
    "SELECT a.id,a.order_id,a.currency,a.gross_minor,a.commission_minor,a.commission_rate_rule_version,a.rule_version,a.status AS allocation_status,o.status AS order_status FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.id=?"
  ).bind(data.allocationId).first<{
    id: string;
    order_id: string;
    currency: string;
    gross_minor: number;
    commission_minor: number;
    commission_rate_rule_version: string;
    rule_version: string;
    allocation_status: string;
    order_status: string;
  }>();
  if (!source) return { ok: false as const, message: "سجل العمولة التاريخي غير موجود." };
  if (source.order_status !== "fulfilled") {
    return { ok: false as const, message: "لا يمكن معاينة طلب غير مكتمل؛ تم عزله للمراجعة." };
  }
  if (!["eligible", "held", "payable", "paid"].includes(source.allocation_status)) {
    return { ok: false as const, message: "حالة سجل العمولة غير نهائية أو ملغاة؛ تم عزله للمراجعة." };
  }
  try {
    const preview = calculateCommissionRateRestatementPreview({
      allocationId: source.id,
      orderId: source.order_id,
      currency: source.currency,
      grossMinor: source.gross_minor,
      commissionMinor: source.commission_minor,
      commissionRateRuleVersion: source.commission_rate_rule_version,
      splitRuleVersion: source.rule_version,
    });
    return { ok: true as const, preview };
  } catch {
    return {
      ok: false as const,
      message: "هذا السجل لا يطابق مصدر العمولة التاريخي المعتمد للتسوية؛ تم إيقاف المعاينة للمراجعة.",
    };
  }
});

export const createOwnerCommissionRateRestatementPreview = createServerFn({ method: "POST" }).validator(z.object({
  allocationId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "تسجيل معاينة التسوية التاريخية متاح لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const source = await db.prepare(
    "SELECT a.id,a.order_id,a.currency,a.gross_minor,a.commission_minor,a.commission_rate_rule_version,a.rule_version,a.status AS allocation_status,o.status AS order_status FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.id=?"
  ).bind(data.allocationId).first<{
    id: string;
    order_id: string;
    currency: string;
    gross_minor: number;
    commission_minor: number;
    commission_rate_rule_version: string;
    rule_version: string;
    allocation_status: string;
    order_status: string;
  }>();
  if (!source) return { ok: false as const, message: "سجل العمولة التاريخي غير موجود." };
  if (source.order_status !== "fulfilled") {
    return { ok: false as const, message: "لا يمكن تسجيل معاينة لطلب غير مكتمل؛ تم عزله للمراجعة." };
  }
  if (!["eligible", "held", "payable", "paid"].includes(source.allocation_status)) {
    return { ok: false as const, message: "حالة سجل العمولة غير نهائية أو ملغاة؛ لا يمكن إنشاء معاينة له." };
  }
  let preview: ReturnType<typeof calculateCommissionRateRestatementPreview>;
  try {
    preview = calculateCommissionRateRestatementPreview({
      allocationId: source.id,
      orderId: source.order_id,
      currency: source.currency,
      grossMinor: source.gross_minor,
      commissionMinor: source.commission_minor,
      commissionRateRuleVersion: source.commission_rate_rule_version,
      splitRuleVersion: source.rule_version,
    });
  } catch {
    return { ok: false as const, message: "مصدر العمولة لا يطابق سجل 1% التاريخي المعتمد؛ لم تُسجل معاينة." };
  }
  const idempotencyKey = "commission-rate-restatement-preview:" + source.id + ":" + preview.targetRateRuleVersion;
  const existing = await db.prepare(
    "SELECT id,source_allocation_id,source_order_id,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor,precision_provenance FROM commission_rate_restatement_previews WHERE source_allocation_id=? AND target_rate_rule_version=?"
  ).bind(source.id, preview.targetRateRuleVersion).first<{
    id: string;
    source_allocation_id: string;
    source_order_id: string;
    currency: string;
    gross_minor: number;
    source_commission_minor: number;
    target_commission_minor: number;
    total_delta_minor: number;
    precision_provenance: "legacy_unknown";
  }>();
  if (existing) {
    const reconciliation = await db.prepare(
      "SELECT component_count,aggregate_source_minor,aggregate_target_minor,aggregate_delta_minor,reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE restatement_id=?"
    ).bind(existing.id).first<{
      component_count: number;
      aggregate_source_minor: number;
      aggregate_target_minor: number;
      aggregate_delta_minor: number;
      reconciliation_state: string;
    }>();
    if (!reconciliation || reconciliation.reconciliation_state !== "balanced") {
      return { ok: false as const, message: "توجد معاينة سابقة غير مكتملة أو غير متوازنة؛ يلزم فحص يدوي ولا يجوز استبدالها.", previewId: existing.id };
    }
    return {
      ok: true as const,
      created: false,
      previewId: existing.id,
      preview,
      reconciliation,
      financialBoundary: {
        previewLedgerWritesPerformed: false as const,
        financialWritesPerformed: false as const,
        buyerReceivableCreatedMinor: "0",
        cashCollectedMinor: null,
        beneficiaryPayableCreatedMinor: "0",
        receivablePostingEnabled: false as const,
        collectionEnabled: false as const,
        settlementEnabled: false as const,
      },
    };
  }

  const previewId = uuid();
  const statements = [
    db.prepare(
      "INSERT INTO commission_rate_restatement_previews (id,source_allocation_id,source_order_id,idempotency_key,source_rate_rule_version,target_rate_rule_version,source_split_rule_version,target_split_rule_version,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM commission_rate_restatement_previews WHERE source_allocation_id=? AND target_rate_rule_version=?) AND NOT EXISTS (SELECT 1 FROM commission_rate_restatement_previews WHERE idempotency_key=?)"
    ).bind(
      previewId,source.id,source.order_id,idempotencyKey,preview.sourceRateRuleVersion,
      preview.targetRateRuleVersion,preview.sourceSplitRuleVersion,preview.targetSplitRuleVersion,
      source.currency,source.gross_minor,preview.sourceCommissionMinor,preview.targetCommissionMinor,
      preview.totalDeltaMinor,source.id,preview.targetRateRuleVersion,idempotencyKey,
    ),
    ...preview.components.map((component) => db.prepare(
      "INSERT INTO commission_rate_restatement_preview_components (id,restatement_id,component_key,reconciliation_role,source_minor,target_minor,delta_minor) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM commission_rate_restatement_previews WHERE id=? AND idempotency_key=?)"
    ).bind(
      uuid(),previewId,component.componentKey,component.reconciliationRole,
      component.sourceMinor,component.targetMinor,component.deltaMinor,previewId,idempotencyKey,
    )),
  ];
  try {
    await db.batch(statements);
  } catch {
    // A concurrent request may have won the unique source/target key. Reconcile below.
  }
  const recorded = await db.prepare(
    "SELECT id,source_allocation_id,source_order_id,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor,precision_provenance FROM commission_rate_restatement_previews WHERE source_allocation_id=? AND target_rate_rule_version=?"
  ).bind(source.id,preview.targetRateRuleVersion).first<{
    id: string;
    source_allocation_id: string;
    source_order_id: string;
    currency: string;
    gross_minor: number;
    source_commission_minor: number;
    target_commission_minor: number;
    total_delta_minor: number;
    precision_provenance: "legacy_unknown";
  }>();
  if (!recorded) {
    return { ok: false as const, message: "تعذر حفظ المعاينة أو تأكيدها؛ لم تُنشأ أي مستحقات أو تحصيلات." };
  }
  const reconciliation = await db.prepare(
    "SELECT component_count,aggregate_source_minor,aggregate_target_minor,aggregate_delta_minor,reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE restatement_id=?"
  ).bind(recorded.id).first<{
    component_count: number;
    aggregate_source_minor: number;
    aggregate_target_minor: number;
    aggregate_delta_minor: number;
    reconciliation_state: string;
  }>();
  if (!reconciliation || reconciliation.reconciliation_state !== "balanced") {
    return { ok: false as const, message: "تم العثور على سجل معاينة غير متوازن؛ تم إيقاف أي إجراء لاحق للمراجعة.", previewId: recorded.id };
  }
  return {
    ok: true as const,
    created: recorded.id === previewId,
    previewId: recorded.id,
    preview,
    reconciliation,
    financialBoundary: {
      previewLedgerWritesPerformed: recorded.id === previewId,
      financialWritesPerformed: false as const,
      buyerReceivableCreatedMinor: "0",
      cashCollectedMinor: null,
      beneficiaryPayableCreatedMinor: "0",
      receivablePostingEnabled: false as const,
      collectionEnabled: false as const,
      settlementEnabled: false as const,
    },
  };
});

export const getOwnerCommissionRateRestatementBatchPreview = createServerFn({ method: "GET" }).validator(z.object({
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(250).default(100),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "معاينة التسوية التاريخية متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const count = await db.prepare(
    "SELECT COUNT(*) AS total_count FROM commission_allocations WHERE commission_rate_rule_version='commission-rate-v1-100bp'"
  ).first<{ total_count: number }>();
  const rows = await db.prepare(
    "SELECT a.id,a.order_id,a.currency,a.gross_minor,a.commission_minor,a.commission_rate_rule_version,a.rule_version,a.status AS allocation_status,o.status AS order_status,EXISTS(SELECT 1 FROM commission_rate_restatement_previews p WHERE p.source_allocation_id=a.id AND p.target_rate_rule_version='commission-rate-v2-250bp') AS already_previewed FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.commission_rate_rule_version='commission-rate-v1-100bp' ORDER BY a.created_at ASC,a.id ASC LIMIT ? OFFSET ?"
  ).bind(data.limit, data.offset).all<{
    id: string;
    order_id: string;
    currency: string;
    gross_minor: number;
    commission_minor: number;
    commission_rate_rule_version: string;
    rule_version: string;
    allocation_status: string;
    order_status: string;
    already_previewed: number;
  }>();
  const previewRows: Array<{
    allocationId: string;
    orderId: string;
    currency: string;
    grossMinor: number;
    sourceCommissionMinor: number;
    targetCommissionMinor: number;
    totalDeltaMinor: number;
    precisionProvenance: "legacy_unknown";
    alreadyPreviewed: boolean;
    components: ReturnType<typeof calculateCommissionRateRestatementPreview>["components"];
  }> = [];
  const quarantinedRows: Array<{
    allocationId: string;
    orderId: string;
    reason: "order_not_fulfilled" | "allocation_not_finalized" | "source_snapshot_mismatch";
  }> = [];
  const eligibleCurrencyRows: Array<{ currency: string; precisionProvenance: "legacy_unknown" }> = [];
  for (const row of rows.results ?? []) {
    if (row.order_status !== "fulfilled") {
      quarantinedRows.push({ allocationId: row.id, orderId: row.order_id, reason: "order_not_fulfilled" });
      continue;
    }
    if (!["eligible", "held", "payable", "paid"].includes(row.allocation_status)) {
      quarantinedRows.push({ allocationId: row.id, orderId: row.order_id, reason: "allocation_not_finalized" });
      continue;
    }
    try {
      const preview = calculateCommissionRateRestatementPreview({
        allocationId: row.id,
        orderId: row.order_id,
        currency: row.currency,
        grossMinor: row.gross_minor,
        commissionMinor: row.commission_minor,
        commissionRateRuleVersion: row.commission_rate_rule_version,
        splitRuleVersion: row.rule_version,
      });
      previewRows.push({
        allocationId: preview.sourceAllocationId,
        orderId: preview.sourceOrderId,
        currency: preview.currency,
        grossMinor: preview.grossMinor,
        sourceCommissionMinor: preview.sourceCommissionMinor,
        targetCommissionMinor: preview.targetCommissionMinor,
        totalDeltaMinor: preview.totalDeltaMinor,
        precisionProvenance: preview.precisionProvenance,
        alreadyPreviewed: row.already_previewed === 1,
        components: preview.components,
      });
      eligibleCurrencyRows.push({
        currency: preview.currency,
        precisionProvenance: preview.precisionProvenance,
      });
    } catch {
      quarantinedRows.push({ allocationId: row.id, orderId: row.order_id, reason: "source_snapshot_mismatch" });
    }
  }
  const pageRows = rows.results ?? [];
  return {
    ok: true as const,
    page: {
      offset: data.offset,
      limit: data.limit,
      returned: pageRows.length,
      totalHistoricalV1Allocations: count?.total_count ?? 0,
      hasMore: pageRows.length === data.limit,
      nextOffset: pageRows.length === data.limit ? data.offset + pageRows.length : null,
    },
    eligible: {
      count: previewRows.length,
      alreadyPreviewedCount: previewRows.filter((row) => row.alreadyPreviewed).length,
      byCurrency: summarizeCommissionRestatementRowsByCurrency(eligibleCurrencyRows),
      precisionProvenance: "legacy_unknown" as const,
      monetaryTotalsAvailable: false as const,
      monetaryTotalsUnavailableReason: "Historical source precision is legacy_unknown; minor units are not aggregated across currencies or assumed to share one verified exponent.",
    },
    quarantined: {
      count: quarantinedRows.length,
      rows: quarantinedRows,
    },
    rows: previewRows,
    financialBoundary: {
      buyerReceivableCreatedByPreviewMinor: "0",
      cashCollectedMinor: null,
      beneficiaryPayableCreatedByPreviewMinor: "0",
      cashCollectionState: "not_verified_not_counted" as const,
      writesPerformed: false as const,
      receivablePostingEnabled: false as const,
      collectionEnabled: false as const,
      settlementEnabled: false as const,
    },
  };
});

export const getOwnerLegacyOrderCommissionSnapshotGapPreview = createServerFn({ method: "GET" }).validator(z.object({
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(250).default(100),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "مراجعة الطلبات القديمة بلا لقطة عمولة متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const count = await db.prepare(
    "SELECT COUNT(*) AS total_count FROM orders WHERE commission_snapshot_required=0"
  ).first<{ total_count: number }>();
  const statusCounts = await db.prepare(
    "SELECT status,COUNT(*) AS order_count FROM orders WHERE commission_snapshot_required=0 GROUP BY status ORDER BY status"
  ).all<{ status: string; order_count: number }>();
  const rows = await db.prepare(
    "SELECT o.id,o.merchant_id,o.status,o.created_at,o.currency,o.total_minor,o.commission_basis_minor,o.commission_status,(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id) AS allocation_count,(SELECT a.commission_rate_rule_version FROM commission_allocations a WHERE a.order_id=o.id LIMIT 1) AS allocation_rate_rule_version,(SELECT a.rule_version FROM commission_allocations a WHERE a.order_id=o.id LIMIT 1) AS allocation_split_rule_version FROM orders o WHERE o.commission_snapshot_required=0 ORDER BY o.created_at ASC,o.id ASC LIMIT ? OFFSET ?"
  ).bind(data.limit, data.offset).all<{
    id: string;
    merchant_id: string | null;
    status: string;
    created_at: string;
    currency: string;
    total_minor: number;
    commission_basis_minor: number;
    commission_status: string;
    allocation_count: number;
    allocation_rate_rule_version: string | null;
    allocation_split_rule_version: string | null;
  }>();
  const pageRows = rows.results ?? [];
  return {
    ok: true as const,
    page: {
      offset: data.offset,
      limit: data.limit,
      returned: pageRows.length,
      totalLegacyOrders: count?.total_count ?? 0,
      hasMore: pageRows.length === data.limit,
      nextOffset: pageRows.length === data.limit ? data.offset + pageRows.length : null,
    },
    statusCounts: statusCounts.results ?? [],
    rows: pageRows.map((row) => ({
      orderId: row.id,
      merchantId: row.merchant_id,
      orderStatus: row.status,
      createdAt: row.created_at,
      currency: row.currency,
      merchantGrossMinor: row.total_minor,
      commissionBasisMinor: row.commission_basis_minor,
      commissionStatus: row.commission_status,
      allocationCount: row.allocation_count,
      allocationRateRuleVersion: row.allocation_rate_rule_version,
      allocationSplitRuleVersion: row.allocation_split_rule_version,
      snapshotProvenance: "legacy_unknown" as const,
      requiresManualReview: row.status === "pending" || row.status === "accepted",
    })),
    financialBoundary: {
      writesPerformed: false as const,
      commissionRecalculated: false as const,
      receivableCreatedMinor: "0",
      cashCollectedMinor: null,
      beneficiaryPayableCreatedMinor: "0",
      fulfillmentEnabled: false as const,
      collectionEnabled: false as const,
      settlementEnabled: false as const,
    },
  };
});

/**
 * Owner-only view of Budget Surplus. Authorization is enforced on the server;
 * an unset owner binding fails closed. Do not expose this result to public stats
 * or role-based dashboards.
 */
export const getOwnerBudgetSurplusLedger = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "دفتر فائض الميزانية متاح لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const rows = await db.prepare(
    "SELECT id,allocation_id,bucket_key,CAST(amount_minor AS TEXT) AS amount_minor,currency,reason,idempotency_key,created_at FROM budget_surplus_entries ORDER BY created_at DESC,id DESC LIMIT 500"
  ).all<{
    id: string; allocation_id: string; bucket_key: string; amount_minor: string;
    currency: string; reason: string; idempotency_key: string; created_at: string;
  }>();
  const totals = await db.prepare(
    "SELECT currency,bucket_key,COUNT(*) AS entries FROM budget_surplus_entries GROUP BY currency,bucket_key ORDER BY currency,bucket_key"
  ).all<{currency:string;bucket_key:string;entries:number}>();
  // TAHAWY is stored as decimal text to preserve precision beyond SQLite's integer range.
  // Never SUM it with SQLite numeric casts; return exact strings for trusted owner-side display.
  const tahawyEntries = await db.prepare(
    "SELECT id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key,created_at FROM budget_surplus_tahawy_entries ORDER BY created_at DESC,id DESC LIMIT 500"
  ).all<{
    id:string; allocation_id:string; component_key:string; amount_tahawy:string;
    currency:string; reason:string; idempotency_key:string; created_at:string;
  }>();
  const tahawyCounts = await db.prepare(
    "SELECT currency,component_key,COUNT(*) AS entries FROM budget_surplus_tahawy_entries GROUP BY currency,component_key ORDER BY currency,component_key"
  ).all<{currency:string;component_key:string;entries:number}>();
  const cashNetTotals = await db.prepare(
    "SELECT allocation_id,bucket_key,currency,CAST(amount_minor AS TEXT) AS amount_minor FROM budget_surplus_cash_net_by_allocation_bucket ORDER BY allocation_id,bucket_key,currency"
  ).all<{allocation_id:string;bucket_key:string;currency:string;amount_minor:string}>();
  const tahawyNetRows = await db.prepare(
    "SELECT allocation_id,component_key,currency,amount_tahawy AS amount_text,'credit' AS entry_side FROM budget_surplus_tahawy_entries UNION ALL SELECT c.allocation_id,c.component_key,c.currency,r.amount_text,'reversal' AS entry_side FROM budget_surplus_correction_reversal_entries r JOIN budget_surplus_correction_cases c ON c.id=r.case_id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text JOIN budget_surplus_correction_approvals a ON a.case_id=c.id JOIN budget_surplus_correction_events e ON e.case_id=c.id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE c.source_kind='tahawy'"
  ).all<{
    allocation_id:string;component_key:string;currency:string;amount_text:string;entry_side:"credit"|"reversal";
  }>();
  const tahawyNetCalculation = calculateTahawyNetTotals(tahawyNetRows.results ?? []);
  if (!tahawyNetCalculation.ok) {
    return { ok: false as const, message: tahawyNetCalculation.message };
  }
  const tahawyNetTotals = tahawyNetCalculation.totals;
  const correctionCases = await db.prepare(
    "SELECT c.id,c.source_kind,c.source_entry_id,c.component_key,c.currency,c.source_amount_text,c.correction_amount_text,c.requester_user_id,c.request_reason,c.created_at,CASE WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a JOIN budget_surplus_correction_events e ON e.case_id=a.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text WHERE a.case_id=c.id) THEN 'reversed' WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a WHERE a.case_id=c.id) THEN 'approved' ELSE 'requested' END AS status,a.approver_user_id FROM budget_surplus_correction_cases c LEFT JOIN budget_surplus_correction_approvals a ON a.case_id=c.id ORDER BY c.created_at DESC,c.id DESC LIMIT 500"
  ).all<{
    id:string;source_kind:"cash_minor"|"tahawy";source_entry_id:string;component_key:string;
    currency:string;source_amount_text:string;correction_amount_text:string;requester_user_id:string;
    request_reason:string;created_at:string;status:"requested"|"approved"|"reversed";approver_user_id:string|null;
  }>();
  const correctionReversals = await db.prepare(
    "SELECT id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key,created_at FROM budget_surplus_correction_reversal_entries ORDER BY created_at DESC,id DESC LIMIT 500"
  ).all<{
    id:string;case_id:string;source_kind:"cash_minor"|"tahawy";source_entry_id:string;
    allocation_id:string;component_key:string;currency:string;amount_text:string;
    idempotency_key:string;created_at:string;
  }>();
  const projectSharePolicy = await db.prepare(
    "SELECT enabled,version,updated_at FROM owner_policy_settings WHERE policy_key='project_share_exception'"
  ).first<{enabled:number;version:number;updated_at:string|null}>();
  const projectShareAudit = await db.prepare(
    "SELECT id,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,reason,created_at FROM owner_policy_audit_events WHERE policy_key='project_share_exception' ORDER BY created_at DESC,id DESC LIMIT 20"
  ).all<{
    id:string;actor_user_id:string;action:"enabled"|"disabled";previous_enabled:number;next_enabled:number;
    previous_version:number;next_version:number;reason:string;created_at:string;
  }>();
  return {
    ok: true as const,
    entries: rows.results ?? [],
    totals: totals.results ?? [],
    tahawyEntries: tahawyEntries.results ?? [],
    tahawyCounts: tahawyCounts.results ?? [],
    correctionCases: correctionCases.results ?? [],
    correctionReversals: correctionReversals.results ?? [],
    cashNetTotals: cashNetTotals.results ?? [],
    tahawyNetTotals,
    projectShareException: projectSharePolicy
      ? { enabled: projectSharePolicy.enabled === 1, version: projectSharePolicy.version, updatedAt: projectSharePolicy.updated_at }
      : null,
    projectShareAudit: projectShareAudit.results ?? [],
  };
});

/**
 * Owner-only, explicitly confirmed project-share policy update.
 * This changes policy metadata only; it does not move funds or bypass ledger guards.
 */
export const updateOwnerProjectShareException = createServerFn({ method: "POST" })
  .validator(z.object({
    enabled: z.boolean(),
    idempotencyKey: z.string().uuid(),
    reason: z.string().trim().min(10).max(500),
    confirmationPhrase: z.literal("تأكيد استثناء حصة المشروع"),
  }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok: false as const, code: "forbidden" as const, message: "إعداد استثناء حصة المشروع متاح لصاحب المشروع فقط." };
    }

    const db = requireDb();
    const prior = await db.prepare(
      "SELECT actor_user_id,next_enabled,next_version,reason FROM owner_policy_audit_events WHERE idempotency_key=? LIMIT 1"
    ).bind(data.idempotencyKey).first<{actor_user_id:string;next_enabled:number;next_version:number;reason:string}>();
    if (prior) {
      if (prior.actor_user_id !== actor.id || prior.next_enabled !== (data.enabled ? 1 : 0) || prior.reason !== data.reason) {
        return { ok: false as const, code: "idempotency_conflict" as const, message: "مفتاح العملية مستخدم لطلب مختلف." };
      }
      return { ok: true as const, replayed: true, changed: true, enabled: prior.next_enabled === 1, version: prior.next_version };
    }

    const attempts = await incrementRateLimit(db, "owner-policy:" + actor.id);
    if (attempts > 10) {
      return { ok: false as const, code: "rate_limited" as const, message: "تم تجاوز عدد محاولات تعديل الإعداد. حاول لاحقًا." };
    }

    const current = await db.prepare(
      "SELECT enabled,version FROM owner_policy_settings WHERE policy_key='project_share_exception'"
    ).first<{enabled:number;version:number}>();
    if (!current) {
      return { ok: false as const, code: "unavailable" as const, message: "إعداد استثناء حصة المشروع غير مهيأ بأمان." };
    }

    const nextEnabled = data.enabled ? 1 : 0;
    if (current.enabled === nextEnabled) {
      return { ok: true as const, replayed: false, changed: false, enabled: current.enabled === 1, version: current.version };
    }

    const nextVersion = current.version + 1;
    const timestamp = new Date().toISOString();
    const eventId = uuid();
    const action = data.enabled ? "enabled" : "disabled";
    try {
      await db.batch([
        db.prepare(
          "INSERT INTO owner_policy_audit_events (id,policy_key,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,idempotency_key,reason,created_at) VALUES (?,'project_share_exception',?,?,?,?,?,?,?,?,?)"
        ).bind(eventId, actor.id, action, current.enabled, nextEnabled, current.version, nextVersion, data.idempotencyKey, data.reason, timestamp),
        db.prepare(
          "UPDATE owner_policy_settings SET enabled=?,version=?,updated_by=?,updated_at=? WHERE policy_key='project_share_exception' AND enabled=? AND version=? AND EXISTS (SELECT 1 FROM owner_policy_audit_events e WHERE e.id=? AND e.policy_key='project_share_exception' AND e.actor_user_id=? AND e.next_enabled=? AND e.next_version=?)"
        ).bind(nextEnabled, nextVersion, actor.id, timestamp, current.enabled, current.version, eventId, actor.id, nextEnabled, nextVersion),
      ]);
    } catch {
      const replay = await db.prepare(
        "SELECT actor_user_id,next_enabled,next_version,reason FROM owner_policy_audit_events WHERE idempotency_key=? LIMIT 1"
      ).bind(data.idempotencyKey).first<{actor_user_id:string;next_enabled:number;next_version:number;reason:string}>();
      if (replay && replay.actor_user_id === actor.id && replay.next_enabled === nextEnabled && replay.reason === data.reason) {
        return { ok: true as const, replayed: true, changed: true, enabled: replay.next_enabled === 1, version: replay.next_version };
      }
      return { ok: false as const, code: "conflict" as const, message: "تغيرت حالة الإعداد بالتزامن أو تعذر تسجيل التدقيق؛ لم يُعتمد التعديل." };
    }

    const saved = await db.prepare(
      "SELECT enabled,version FROM owner_policy_settings WHERE policy_key='project_share_exception'"
    ).first<{enabled:number;version:number}>();
    if (!saved || saved.enabled !== nextEnabled || saved.version !== nextVersion) {
      return { ok: false as const, code: "verification_failed" as const, message: "تعذر التحقق من حفظ الإعداد؛ يلزم تدقيق الحالة قبل إعادة المحاولة." };
    }
    return { ok: true as const, replayed: false, changed: true, enabled: saved.enabled === 1, version: saved.version };
  });

/**
 * Account-scoped, read-only aggregation status. This does not create a claim,
 * issue SWENETR, transfer funds, or settle a live-currency conversion.
 */
export const getMyTahawyAggregationLedgerStatus = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  if (!actor) {
    return { ok: false as const, message: "سجّل الدخول لعرض سجل تجميع الطحاوي الخاص بك." };
  }
  const rows = await requireDb().prepare(
    "SELECT entry_kind,route_choice,amount_tahawy,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context FROM tahawy_aggregation_book_entries WHERE account_user_id=? ORDER BY created_at,id"
  ).bind(actor.id).all<{
    entry_kind:"claim"|"reversal";
    route_choice:"swenetr_threshold"|"direct_live_currency";
    amount_tahawy:string;
    source_currency:string;
    source_minor_digits:number;
    source_fx_snapshot_id:string|null;
    source_fx_rule_version:string|null;
    source_fx_rate_source:string|null;
    source_fx_effective_at:string|null;
    source_fx_context:string|null;
  }>();

  // Until FX-context-aware aggregation is implemented, never silently drop
  // persisted conversion provenance from the account's balance grouping.
  if ((rows.results ?? []).some((row) =>
    row.source_fx_snapshot_id !== null
    || row.source_fx_rule_version !== null
    || row.source_fx_rate_source !== null
    || row.source_fx_effective_at !== null
    || row.source_fx_context !== null
  )) {
    return { ok: false as const, message: "يحتوي سجل التجميع على سياق تحويل عملة يحتاج إلى مراجعة قبل عرض الإجمالي." };
  }

  let currencyContexts;
  try {
    // Never add TAHAWY totals from different source currencies into one threshold.
    currencyContexts = summarizeTahawyAggregationByCurrencyContext(rows.results ?? []);
  } catch {
    // Fail closed if stored ledger facts are malformed or net to an impossible balance.
    return { ok: false as const, message: "تعذر التحقق من سجل الطحاوي. يلزم تدقيق السجل قبل عرض الرصيد." };
  }
  return {
    ok: true as const,
    currencyContexts: currencyContexts.map(({ sourceCurrency, sourceMinorDigits, summary }) => ({
      sourceCurrency,
      sourceMinorDigits,
      eligibleTahawyTotal: summary.eligibleTahawyTotal.toString(),
      thresholdPathTahawy: summary.thresholdPathTahawy.toString(),
      // Provisional arithmetic only; never present it as an enabled threshold while denomination is unresolved.
      plannedSwenetrUnits: summary.plan.plannedSwenetrUnits.toString(),
      planningOnly: true as const,
      swenetrDenominationReconciled: false as const,
      tahawyRemainder: summary.plan.tahawyRemainder.toString(),
      // Fail closed operationally: the provisional ratio cannot unlock a user choice.
      choiceThresholdReached: false as const,
      recordedLiveCurrencyChoiceTahawy: summary.liveCurrencyChoiceTahawy.toString(),
    })),
    issuanceEnabled: false as const,
    liveCurrencySettlementEnabled: false as const,
    marketTradingEnabled: false as const,
  };
});


/**
 * Record an account holder's explicit TAHAWY aggregation route choice.
 * This is a ledger-choice record only: it never settles cash or issues SWENETR.
 * Source amount/currency and beneficiary are derived server-side, never trusted
 * from client-supplied financial fields.
 */
export const recordMyTahawyAggregationChoice = createServerFn({ method: "POST" })
  .validator(z.object({
    sourceEntitlementType: z.enum(["association_reward_tahawy", "referral_tree_reward", "referral_v3_settlement_line", "referral_v3_tahawy_only_settlement_line"]),
    sourceEntitlementId: z.string().trim().min(1).max(512),
    routeChoice: z.enum(["swenetr_threshold", "direct_live_currency"]),
    idempotencyKey: z.string().trim().min(8).max(180).regex(/^[A-Za-z0-9:_-]+$/),
  }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor) {
      return { ok: false as const, message: "سجّل الدخول أولًا لتسجيل اختيار تجميع الطحاوي." };
    }

    // The current schema stores one route per source claim, but the approved
    // live-wallet option is a single threshold-level decision over the accumulated
    // balance. Do not misrepresent a per-source row as authorization to settle cash.
    if (data.routeChoice === "direct_live_currency") {
      return { ok: false as const, message: "اختيار التحويل إلى المحفظة النقدية يتطلب سجل قرار مستقلًا عند بلوغ العتبة؛ لم يُسجل أي اختيار أو تحويل." };
    }

    const db = requireDb();
    const existing = await db.prepare(
      "SELECT id,account_user_id,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_currency,source_minor_digits,idempotency_key FROM tahawy_aggregation_book_entries b WHERE b.idempotency_key=? AND b.entry_kind='claim' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=b.id) LIMIT 1"
    ).bind(data.idempotencyKey).first<{
      id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
      source_entitlement_id:string; amount_tahawy:string; source_currency:string;
      source_minor_digits:number; idempotency_key:string;
    }>();

    if (existing) {
      const sameRequest = existing.account_user_id === actor.id
        && existing.route_choice === data.routeChoice
        && existing.source_entitlement_type === data.sourceEntitlementType
        && existing.source_entitlement_id === data.sourceEntitlementId;
      if (!sameRequest) {
        return { ok: false as const, message: "مفتاح التكرار مستخدم لطلب مختلف؛ تم رفض التغيير." };
      }
      return { ok: true as const, repeated: true as const, entryId: existing.id,
        routeChoice: existing.route_choice, amountTahawy: existing.amount_tahawy,
        sourceCurrency: existing.source_currency, sourceMinorDigits: existing.source_minor_digits,
        issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
    }

    type Source = { id:string; beneficiary_user_id:string; amount_tahawy:string; currency:string; status:string; amount_minor:string; order_status:string };
    let source: Source | null;
    if (data.sourceEntitlementType === "referral_tree_reward") {
      source = await db.prepare(
        "SELECT r.id,r.beneficiary_user_id,r.amount_tahawy,r.currency,r.status,CAST(r.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM referral_tree_rewards r JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    } else if (data.sourceEntitlementType === "association_reward_tahawy") {
      source = await db.prepare(
        "SELECT r.id,r.merchant_id AS beneficiary_user_id,r.amount_tahawy,r.currency,r.status,CAST(p.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM association_reward_tahawy r JOIN association_pool_rewards p ON p.order_id=r.order_id AND p.allocation_id=r.allocation_id AND p.merchant_id=r.merchant_id AND p.currency=r.currency JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    } else if (data.sourceEntitlementType === "referral_v3_settlement_line") {
      // Cash-backed mixed-unit V3 reward lines require both their exact held
      // TAHAWY hold and the still-reserved cash referral pool.
      source = await db.prepare(
        "SELECT l.id,l.recipient_id AS beneficiary_user_id,l.amount_tahawy,s.currency,CASE WHEN l.disposition='reward' AND l.subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant') AND s.status='committed' AND o.status='fulfilled' THEN 'held' ELSE 'not_held' END AS status,CAST(l.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id AND r.bucket_key='referral' AND r.reason='held_for_review' AND r.status='reserved' AND r.amount_minor=s.vertical_source_pool_minor+s.horizontal_source_pool_minor JOIN orders o ON o.id=s.order_id WHERE l.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    } else {
      // TAHAWY-only V3 lines are backed by the independent immutable hold; they
      // intentionally have no cash reserve and carry a zero minor-unit source.
      source = await db.prepare(
        "SELECT l.id,l.recipient_id AS beneficiary_user_id,l.amount_tahawy,s.currency,CASE WHEN l.disposition='reward' AND s.status='committed' AND h.status='held' AND o.status='fulfilled' AND hl.amount_tahawy=CASE l.source_mechanism WHEN 'vertical' THEN h.vertical_source_pool_tahawy ELSE h.horizontal_source_pool_tahawy END THEN 'held' ELSE 'not_held' END AS status,'0' AS amount_minor,o.status AS order_status FROM commission_referral_v3_tahawy_only_settlement_lines l JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism JOIN orders o ON o.id=s.order_id WHERE l.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    }

    if (!source || source.beneficiary_user_id !== actor.id
      || !/^[1-9][0-9]*$/.test(source.amount_tahawy)
      || !/^(0|[1-9][0-9]*)$/.test(source.amount_minor)
      || !/^[A-Z]{3}$/.test(source.currency)) {
      return { ok: false as const, message: "الاستحقاق غير موجود أو لا يتبع حسابك أو بياناته غير صالحة." };
    }
    // A held reward attached to a pending/accepted order is not a finalized entitlement.
    if (source.order_status !== "fulfilled") {
      return { ok: false as const, message: "لا يمكن اختيار مسار قبل اكتمال البيع وتأكيد الطلب؛ لم يُسجل أي اختيار." };
    }
    if (source.status !== "held") {
      return { ok: false as const, message: "لا يمكن تجميع الاستحقاق إلا وهو محجوز وغير مصروف؛ لم يُسجل أي اختيار." };
    }

    if (source.currency !== "EGP") {
      return { ok: false as const, message: "Currency precision provenance is not approved for this order; no aggregation choice was recorded." };
    }
    const sourceMinorDigits = 2;

    const entryId = uuid();
    const confirmedAt = new Date().toISOString();
    try {
      await db.prepare(
        "INSERT INTO tahawy_aggregation_book_entries (id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id) VALUES (?,?,'claim',?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,?,'tahawy-aggregation-choice-v1',?,NULL)"
      ).bind(
        entryId, actor.id, data.routeChoice, data.sourceEntitlementType, source.id,
        source.amount_tahawy, source.amount_minor, source.currency,
        sourceMinorDigits, confirmedAt, data.idempotencyKey,
      ).run();
    } catch {
      // A concurrent request may have won either the idempotency key or source claim.
      const retry = await db.prepare(
        "SELECT id,account_user_id,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_currency,source_minor_digits,idempotency_key FROM tahawy_aggregation_book_entries b WHERE b.idempotency_key=? AND b.entry_kind='claim' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=b.id) LIMIT 1"
      ).bind(data.idempotencyKey).first<{
        id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
        source_entitlement_id:string; amount_tahawy:string; source_currency:string;
        source_minor_digits:number; idempotency_key:string;
      }>();
      if (retry && retry.account_user_id === actor.id
        && retry.route_choice === data.routeChoice
        && retry.source_entitlement_type === data.sourceEntitlementType
        && retry.source_entitlement_id === data.sourceEntitlementId) {
        return { ok: true as const, repeated: true as const, entryId: retry.id,
          routeChoice: retry.route_choice, amountTahawy: retry.amount_tahawy,
          sourceCurrency: retry.source_currency, sourceMinorDigits: retry.source_minor_digits,
          issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
      }
      return { ok: false as const, message: "تعذر تسجيل الاختيار؛ ربما استُخدم الاستحقاق بالفعل أو حدث تعارض متزامن. لم تُنفذ أي تسوية." };
    }

    return { ok: true as const, repeated: false as const, entryId,
      routeChoice: data.routeChoice, amountTahawy: source.amount_tahawy,
      sourceCurrency: source.currency, sourceMinorDigits,
      issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
  });



type TahawyV3CompensationSource = {
  claimId: string;
  sourceEntitlementType: "referral_v3_settlement_line" | "referral_v3_tahawy_only_settlement_line";
  sourceEntitlementId: string;
  beneficiaryUserId: string;
  sourceSettlementId: string;
  enrollmentId: string;
  reserveId: string | null;
  holdId: string;
  holdLineId: string;
  sourceMechanismMinor: "vertical" | "horizontal" | null;
  sourceMechanismTahawy: "vertical" | "horizontal";
  amountMinor: number;
  amountTahawy: string;
  sourceCurrency: string;
  sourceMinorDigits: number;
  snapshotJson: string;
  snapshotSha256: string;
};

async function loadTahawyV3CompensationSource(
  db: ReturnType<typeof requireDb>,
  claimEntryId: string,
  beneficiaryUserId: string,
): Promise<TahawyV3CompensationSource | null> {
  const cashBacked = await db.prepare(
    "SELECT b.id AS claim_id,b.account_user_id,b.route_choice,b.source_entitlement_type,b.source_entitlement_id,b.amount_tahawy AS claim_amount_tahawy,b.source_amount_minor AS claim_source_amount_minor,b.source_currency AS claim_source_currency,b.source_minor_digits AS claim_source_minor_digits,b.source_fx_snapshot_id,b.source_fx_rule_version,b.source_fx_rate_source,b.source_fx_effective_at,b.source_fx_context,b.choice_confirmed_at,b.choice_policy_version,b.idempotency_key AS claim_idempotency_key,l.id AS source_line_id,l.recipient_id AS beneficiary_user_id,l.disposition AS line_disposition,l.subpath AS line_subpath,l.amount_minor AS line_amount_minor,l.amount_tahawy AS line_amount_tahawy,l.source_mechanism_minor,l.source_mechanism_tahawy,l.effective_mechanism,s.id AS settlement_id,s.enrollment_id,s.reserve_id,s.allocation_id AS settlement_allocation_id,s.order_id AS settlement_order_id,s.evidence_snapshot_id AS settlement_evidence_snapshot_id,s.policy_version AS settlement_policy_version,s.currency AS settlement_currency,s.status AS settlement_status,s.vertical_source_pool_minor,s.horizontal_source_pool_minor,s.vertical_source_pool_tahawy,s.horizontal_source_pool_tahawy,r.status AS reserve_status,r.amount_minor AS reserve_amount_minor,r.bucket_key AS reserve_bucket_key,r.reason AS reserve_reason,h.id AS hold_id,h.status AS hold_status,h.enrollment_id AS hold_enrollment_id,h.evidence_snapshot_id AS hold_evidence_snapshot_id,h.evidence_snapshot_sha256 AS hold_evidence_snapshot_sha256,h.allocation_id AS hold_allocation_id,h.order_id AS hold_order_id,hl.id AS hold_line_id,hl.source_mechanism AS hold_line_source_mechanism,hl.amount_tahawy AS hold_line_amount_tahawy,o.status AS order_status FROM tahawy_aggregation_book_entries b JOIN commission_referral_v3_settlement_lines l ON l.id=b.source_entitlement_id JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.tahawy_hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism_tahawy JOIN orders o ON o.id=s.order_id WHERE b.id=? AND b.account_user_id=? AND b.entry_kind='claim' AND b.route_choice='swenetr_threshold' AND b.source_entitlement_type='referral_v3_settlement_line' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id) LIMIT 2"
  ).bind(claimEntryId, beneficiaryUserId).all<{
    claim_id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
    source_entitlement_id:string; claim_amount_tahawy:string; claim_source_amount_minor:string;
    claim_source_currency:string; claim_source_minor_digits:number;
    source_fx_snapshot_id:string|null; source_fx_rule_version:string|null;
    source_fx_rate_source:string|null; source_fx_effective_at:string|null; source_fx_context:string|null;
    choice_confirmed_at:string; choice_policy_version:string; claim_idempotency_key:string;
    source_line_id:string; beneficiary_user_id:string; line_disposition:string; line_subpath:string;
    line_amount_minor:number; line_amount_tahawy:string; source_mechanism_minor:string;
    source_mechanism_tahawy:string; effective_mechanism:string; settlement_id:string;
    enrollment_id:string; reserve_id:string; settlement_allocation_id:string; settlement_order_id:string;
    settlement_evidence_snapshot_id:string; settlement_policy_version:string;
    settlement_currency:string; settlement_status:string;
    vertical_source_pool_minor:number; horizontal_source_pool_minor:number;
    vertical_source_pool_tahawy:string; horizontal_source_pool_tahawy:string;
    reserve_status:string; reserve_amount_minor:number; reserve_bucket_key:string; reserve_reason:string;
    hold_id:string; hold_status:string; hold_enrollment_id:string; hold_evidence_snapshot_id:string;
    hold_evidence_snapshot_sha256:string; hold_allocation_id:string; hold_order_id:string;
    hold_line_id:string; hold_line_source_mechanism:string; hold_line_amount_tahawy:string;
    order_status:string;
  }>();
  if (cashBacked.results?.length === 1) {
    const row = cashBacked.results[0];
    const poolMinor = row.vertical_source_pool_minor + row.horizontal_source_pool_minor;
    const expectedHoldTahawy = row.source_mechanism_tahawy === "vertical"
      ? row.vertical_source_pool_tahawy : row.horizontal_source_pool_tahawy;
    if (!row || row.account_user_id !== beneficiaryUserId
      || row.beneficiary_user_id !== beneficiaryUserId
      || row.claim_id !== claimEntryId
      || row.source_entitlement_id !== row.source_line_id
      || row.claim_amount_tahawy !== row.line_amount_tahawy
      || row.claim_source_amount_minor !== String(row.line_amount_minor)
      || row.claim_source_currency !== row.settlement_currency
      || row.claim_source_minor_digits !== 2
      || row.settlement_currency !== "EGP"
      || !/^[1-9][0-9]*$/.test(row.line_amount_tahawy)
      || !Number.isSafeInteger(row.line_amount_minor) || row.line_amount_minor < 0
      || !Number.isSafeInteger(poolMinor) || poolMinor < 0
      || row.line_disposition !== "reward"
      || !["vertical_merchant","vertical_customer","horizontal_merchant"].includes(row.line_subpath)
      || !["vertical","horizontal"].includes(row.source_mechanism_minor)
      || !["vertical","horizontal"].includes(row.source_mechanism_tahawy)
      || !["vertical","horizontal"].includes(row.effective_mechanism)
      || row.settlement_status !== "committed"
      || row.reserve_status !== "reserved" || row.reserve_bucket_key !== "referral"
      || row.reserve_reason !== "held_for_review" || row.reserve_amount_minor !== poolMinor
      || row.hold_status !== "held" || row.hold_enrollment_id !== row.enrollment_id
      || row.hold_evidence_snapshot_id !== row.settlement_evidence_snapshot_id
      || row.hold_allocation_id !== row.settlement_allocation_id
      || row.hold_order_id !== row.settlement_order_id
      || row.hold_line_source_mechanism !== row.source_mechanism_tahawy
      || row.hold_line_amount_tahawy !== expectedHoldTahawy
      || row.order_status !== "fulfilled") return null;
    const snapshot = {
      version:"tahawy-v3-compensation-source-v1",
      claim:{
        id:row.claim_id,accountUserId:row.account_user_id,routeChoice:row.route_choice,
        sourceEntitlementType:row.source_entitlement_type,sourceEntitlementId:row.source_entitlement_id,
        amountTahawy:row.claim_amount_tahawy,sourceAmountMinor:row.claim_source_amount_minor,
        sourceCurrency:row.claim_source_currency,sourceMinorDigits:row.claim_source_minor_digits,
        sourceFxSnapshotId:row.source_fx_snapshot_id,sourceFxRuleVersion:row.source_fx_rule_version,
        sourceFxRateSource:row.source_fx_rate_source,sourceFxEffectiveAt:row.source_fx_effective_at,
        sourceFxContext:row.source_fx_context,choiceConfirmedAt:row.choice_confirmed_at,
        choicePolicyVersion:row.choice_policy_version,idempotencyKey:row.claim_idempotency_key,
      },
      source:{
        lineId:row.source_line_id,beneficiaryUserId:row.beneficiary_user_id,
        disposition:row.line_disposition,subpath:row.line_subpath,
        amountMinor:row.line_amount_minor,amountTahawy:row.line_amount_tahawy,
        sourceMechanismMinor:row.source_mechanism_minor,
        sourceMechanismTahawy:row.source_mechanism_tahawy,effectiveMechanism:row.effective_mechanism,
      },
      settlement:{
        id:row.settlement_id,enrollmentId:row.enrollment_id,reserveId:row.reserve_id,
        currency:row.settlement_currency,status:row.settlement_status,
        verticalSourcePoolMinor:row.vertical_source_pool_minor,
        horizontalSourcePoolMinor:row.horizontal_source_pool_minor,
        verticalSourcePoolTahawy:row.vertical_source_pool_tahawy,
        horizontalSourcePoolTahawy:row.horizontal_source_pool_tahawy,
        allocationId:row.settlement_allocation_id,orderId:row.settlement_order_id,
        evidenceSnapshotId:row.settlement_evidence_snapshot_id,policyVersion:row.settlement_policy_version,
      },
      reserve:{
        status:row.reserve_status,amountMinor:row.reserve_amount_minor,
        bucketKey:row.reserve_bucket_key,reason:row.reserve_reason,
      },
      hold:{
        id:row.hold_id,status:row.hold_status,enrollmentId:row.hold_enrollment_id,
        evidenceSnapshotId:row.hold_evidence_snapshot_id,
        evidenceSnapshotSha256:row.hold_evidence_snapshot_sha256,
        allocationId:row.hold_allocation_id,orderId:row.hold_order_id,
      },
      holdLine:{
        id:row.hold_line_id,sourceMechanism:row.hold_line_source_mechanism,
        amountTahawy:row.hold_line_amount_tahawy,
      },
      orderStatus:row.order_status,
    };
    const snapshotJson = JSON.stringify(snapshot);
    return {
      claimId:row.claim_id,sourceEntitlementType:"referral_v3_settlement_line",
      sourceEntitlementId:row.source_line_id,beneficiaryUserId:row.beneficiary_user_id,
      sourceSettlementId:row.settlement_id,enrollmentId:row.enrollment_id,reserveId:row.reserve_id,
      holdId:row.hold_id,holdLineId:row.hold_line_id,
      sourceMechanismMinor:row.source_mechanism_minor as "vertical"|"horizontal",
      sourceMechanismTahawy:row.source_mechanism_tahawy as "vertical"|"horizontal",
      amountMinor:row.line_amount_minor,amountTahawy:row.line_amount_tahawy,
      sourceCurrency:row.settlement_currency,sourceMinorDigits:2,
      snapshotJson,snapshotSha256:await digestHex(snapshotJson),
    };
  }
  if ((cashBacked.results?.length ?? 0) > 1) return null;

  const cashless = await db.prepare(
    "SELECT b.id AS claim_id,b.account_user_id,b.route_choice,b.source_entitlement_type,b.source_entitlement_id,b.amount_tahawy AS claim_amount_tahawy,b.source_amount_minor AS claim_source_amount_minor,b.source_currency AS claim_source_currency,b.source_minor_digits AS claim_source_minor_digits,b.source_fx_snapshot_id,b.source_fx_rule_version,b.source_fx_rate_source,b.source_fx_effective_at,b.source_fx_context,b.choice_confirmed_at,b.choice_policy_version,b.idempotency_key AS claim_idempotency_key,l.id AS source_line_id,l.recipient_id AS beneficiary_user_id,l.disposition AS line_disposition,l.subpath AS line_subpath,l.amount_tahawy AS line_amount_tahawy,l.source_mechanism,l.effective_mechanism,s.id AS settlement_id,s.enrollment_id,s.hold_id,s.allocation_id AS settlement_allocation_id,s.order_id AS settlement_order_id,s.evidence_snapshot_id AS settlement_evidence_snapshot_id,s.policy_version AS settlement_policy_version,s.currency AS settlement_currency,s.status AS settlement_status,s.vertical_source_pool_tahawy,s.horizontal_source_pool_tahawy,h.status AS hold_status,h.enrollment_id AS hold_enrollment_id,h.evidence_snapshot_id AS hold_evidence_snapshot_id,h.evidence_snapshot_sha256 AS hold_evidence_snapshot_sha256,h.allocation_id AS hold_allocation_id,h.order_id AS hold_order_id,hl.id AS hold_line_id,hl.source_mechanism AS hold_line_source_mechanism,hl.amount_tahawy AS hold_line_amount_tahawy,o.status AS order_status FROM tahawy_aggregation_book_entries b JOIN commission_referral_v3_tahawy_only_settlement_lines l ON l.id=b.source_entitlement_id JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism JOIN orders o ON o.id=s.order_id WHERE b.id=? AND b.account_user_id=? AND b.entry_kind='claim' AND b.route_choice='swenetr_threshold' AND b.source_entitlement_type='referral_v3_tahawy_only_settlement_line' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id) AND NOT EXISTS (SELECT 1 FROM commission_reserves cr WHERE cr.allocation_id=s.allocation_id AND cr.bucket_key='referral') LIMIT 2"
  ).bind(claimEntryId, beneficiaryUserId).all<{
    claim_id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
    source_entitlement_id:string; claim_amount_tahawy:string; claim_source_amount_minor:string;
    claim_source_currency:string; claim_source_minor_digits:number;
    source_fx_snapshot_id:string|null; source_fx_rule_version:string|null;
    source_fx_rate_source:string|null; source_fx_effective_at:string|null; source_fx_context:string|null;
    choice_confirmed_at:string; choice_policy_version:string; claim_idempotency_key:string;
    source_line_id:string; beneficiary_user_id:string; line_disposition:string; line_subpath:string;
    line_amount_tahawy:string; source_mechanism:string; effective_mechanism:string;
    settlement_id:string; enrollment_id:string; hold_id:string; settlement_allocation_id:string;
    settlement_order_id:string; settlement_evidence_snapshot_id:string; settlement_policy_version:string;
    settlement_currency:string; settlement_status:string; vertical_source_pool_tahawy:string; horizontal_source_pool_tahawy:string;
    hold_status:string; hold_enrollment_id:string; hold_evidence_snapshot_id:string;
    hold_evidence_snapshot_sha256:string; hold_allocation_id:string; hold_order_id:string;
    hold_line_id:string; hold_line_source_mechanism:string; hold_line_amount_tahawy:string;
    order_status:string;
  }>();
  if (cashless.results?.length !== 1) return null;
  const row = cashless.results[0];
  const expectedHoldTahawy = row.source_mechanism === "vertical"
    ? row.vertical_source_pool_tahawy : row.horizontal_source_pool_tahawy;
  if (!row || row.account_user_id !== beneficiaryUserId
    || row.beneficiary_user_id !== beneficiaryUserId
    || row.claim_id !== claimEntryId
    || row.source_entitlement_id !== row.source_line_id
    || row.claim_amount_tahawy !== row.line_amount_tahawy
    || row.claim_source_amount_minor !== "0"
    || row.claim_source_currency !== row.settlement_currency
    || row.claim_source_minor_digits !== 2
    || row.settlement_currency !== "EGP"
    || !/^[1-9][0-9]*$/.test(row.line_amount_tahawy)
    || row.line_disposition !== "reward"
    || !["vertical_merchant","vertical_customer","horizontal_merchant"].includes(row.line_subpath)
    || !["vertical","horizontal"].includes(row.source_mechanism)
    || !["vertical","horizontal"].includes(row.effective_mechanism)
    || row.settlement_status !== "committed"
    || row.hold_status !== "held" || row.hold_enrollment_id !== row.enrollment_id
    || row.hold_evidence_snapshot_id !== row.settlement_evidence_snapshot_id
    || row.hold_allocation_id !== row.settlement_allocation_id
    || row.hold_order_id !== row.settlement_order_id
    || row.hold_line_source_mechanism !== row.source_mechanism
    || row.hold_line_amount_tahawy !== expectedHoldTahawy
    || row.order_status !== "fulfilled") return null;
  const snapshot = {
    version:"tahawy-v3-compensation-source-v1",
    claim:{
      id:row.claim_id,accountUserId:row.account_user_id,routeChoice:row.route_choice,
      sourceEntitlementType:row.source_entitlement_type,sourceEntitlementId:row.source_entitlement_id,
      amountTahawy:row.claim_amount_tahawy,sourceAmountMinor:row.claim_source_amount_minor,
      sourceCurrency:row.claim_source_currency,sourceMinorDigits:row.claim_source_minor_digits,
      sourceFxSnapshotId:row.source_fx_snapshot_id,sourceFxRuleVersion:row.source_fx_rule_version,
      sourceFxRateSource:row.source_fx_rate_source,sourceFxEffectiveAt:row.source_fx_effective_at,
      sourceFxContext:row.source_fx_context,choiceConfirmedAt:row.choice_confirmed_at,
      choicePolicyVersion:row.choice_policy_version,idempotencyKey:row.claim_idempotency_key,
    },
    source:{
      lineId:row.source_line_id,beneficiaryUserId:row.beneficiary_user_id,
      disposition:row.line_disposition,subpath:row.line_subpath,amountMinor:0,
      amountTahawy:row.line_amount_tahawy,sourceMechanismMinor:null,
      sourceMechanismTahawy:row.source_mechanism,effectiveMechanism:row.effective_mechanism,
    },
    settlement:{
      id:row.settlement_id,enrollmentId:row.enrollment_id,currency:row.settlement_currency,
      status:row.settlement_status,verticalSourcePoolTahawy:row.vertical_source_pool_tahawy,
      horizontalSourcePoolTahawy:row.horizontal_source_pool_tahawy,
      allocationId:row.settlement_allocation_id,orderId:row.settlement_order_id,
      evidenceSnapshotId:row.settlement_evidence_snapshot_id,policyVersion:row.settlement_policy_version,
    },
    hold:{
      id:row.hold_id,status:row.hold_status,enrollmentId:row.hold_enrollment_id,
      evidenceSnapshotId:row.hold_evidence_snapshot_id,
      evidenceSnapshotSha256:row.hold_evidence_snapshot_sha256,
      allocationId:row.hold_allocation_id,orderId:row.hold_order_id,
    },
    holdLine:{
      id:row.hold_line_id,sourceMechanism:row.hold_line_source_mechanism,
      amountTahawy:row.hold_line_amount_tahawy,
    },
    orderStatus:row.order_status,
  };
  const snapshotJson = JSON.stringify(snapshot);
  return {
    claimId:row.claim_id,sourceEntitlementType:"referral_v3_tahawy_only_settlement_line",
    sourceEntitlementId:row.source_line_id,beneficiaryUserId:row.beneficiary_user_id,
    sourceSettlementId:row.settlement_id,enrollmentId:row.enrollment_id,reserveId:null,
    holdId:row.hold_id,holdLineId:row.hold_line_id,sourceMechanismMinor:null,
    sourceMechanismTahawy:row.source_mechanism as "vertical"|"horizontal",
    amountMinor:0,amountTahawy:row.line_amount_tahawy,sourceCurrency:row.settlement_currency,
    sourceMinorDigits:2,snapshotJson,snapshotSha256:await digestHex(snapshotJson),
  };
}

export const requestMyTahawyAggregationCompensation = createServerFn({ method: "POST" })
  .validator(z.object({
    claimEntryId:z.string().trim().min(1).max(180),
    reasonCode:z.enum(["user_requested","incorrect_route_choice","source_data_correction","other"]),
    idempotencyKey:z.string().trim().min(8).max(180).regex(/^[A-Za-z0-9:_-]+$/),
  }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor) return { ok:false as const, message:"سجّل الدخول أولًا لطلب مراجعة اختيار تجميع الطحاوي." };
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (ownerId && actor.id === ownerId) {
      return { ok:false as const, message:"لا يمكن لصاحب المشروع اعتماد طلب تعويض أنشأه بنفسه." };
    }
    const db = requireDb();
    const existing = await db.prepare(
      "SELECT id,claim_entry_id,requester_user_id,reason_code,evidence_snapshot_sha256,idempotency_key FROM tahawy_aggregation_compensation_cases WHERE claim_entry_id=? OR idempotency_key=? LIMIT 2"
    ).bind(data.claimEntryId,data.idempotencyKey).all<{
      id:string;claim_entry_id:string;requester_user_id:string;reason_code:string;
      evidence_snapshot_sha256:string;idempotency_key:string;
    }>();
    if ((existing.results?.length ?? 0)>0) {
      const row=existing.results?.[0];
      if (existing.results?.length===1 && row?.claim_entry_id===data.claimEntryId
        && row.requester_user_id===actor.id && row.reason_code===data.reasonCode
        && row.idempotency_key===data.idempotencyKey) {
        return {ok:true as const,repeated:true as const,caseId:row.id,
          evidenceSnapshotSha256:row.evidence_snapshot_sha256,reviewPending:true as const};
      }
      return {ok:false as const,message:"يوجد طلب تعويض سابق لهذا الاستحقاق أو تعارض في مفتاح التكرار."};
    }
    const source=await loadTahawyV3CompensationSource(db,data.claimEntryId,actor.id);
    if (!source) return {ok:false as const,message:"الاختيار غير مؤهل للتعويض أو لم تعد بيانات مصدره مطابقة؛ لم يُجرَ أي تعديل مالي."};
    const caseId=uuid();
    const eventId=uuid();
    const statements=[
      db.prepare("INSERT INTO tahawy_aggregation_compensation_cases(id,claim_entry_id,source_entitlement_type,source_entitlement_id,beneficiary_user_id,requester_user_id,source_settlement_id,enrollment_id,reserve_id,hold_id,hold_line_id,source_mechanism_minor,source_mechanism_tahawy,amount_minor,amount_tahawy,source_currency,source_minor_digits,reason_code,evidence_snapshot_json,evidence_snapshot_sha256,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(caseId,source.claimId,source.sourceEntitlementType,source.sourceEntitlementId,
          source.beneficiaryUserId,actor.id,source.sourceSettlementId,source.enrollmentId,
          source.reserveId,source.holdId,source.holdLineId,source.sourceMechanismMinor,
          source.sourceMechanismTahawy,source.amountMinor,source.amountTahawy,
          source.sourceCurrency,source.sourceMinorDigits,data.reasonCode,
          source.snapshotJson,source.snapshotSha256,data.idempotencyKey),
      db.prepare("INSERT INTO tahawy_aggregation_compensation_case_events(id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key) VALUES (?, ?,1,'opened',?,?,?)")
        .bind(eventId,caseId,actor.id,JSON.stringify({reasonCode:data.reasonCode,evidenceSnapshotSha256:source.snapshotSha256}),
          "tahawy-compensation-case-opened:"+caseId),
    ];
    try {
      await db.batch(statements);
      return {ok:true as const,repeated:false as const,caseId,
        evidenceSnapshotSha256:source.snapshotSha256,reviewPending:true as const,
        financialBoundary:{reversalCreated:false as const,returnPosted:false as const,payoutEnabled:false as const,liveCurrencyMoved:false as const}};
    } catch {
      const retry=await db.prepare(
        "SELECT id,claim_entry_id,requester_user_id,reason_code,evidence_snapshot_sha256,idempotency_key FROM tahawy_aggregation_compensation_cases WHERE claim_entry_id=? OR idempotency_key=? LIMIT 2"
      ).bind(data.claimEntryId,data.idempotencyKey).all<{
        id:string;claim_entry_id:string;requester_user_id:string;reason_code:string;
        evidence_snapshot_sha256:string;idempotency_key:string;
      }>();
      const row=retry.results?.[0];
      if (retry.results?.length===1 && row?.claim_entry_id===data.claimEntryId
        && row.requester_user_id===actor.id && row.reason_code===data.reasonCode
        && row.idempotency_key===data.idempotencyKey) {
        return {ok:true as const,repeated:true as const,caseId:row.id,
          evidenceSnapshotSha256:row.evidence_snapshot_sha256,reviewPending:true as const};
      }
      return {ok:false as const,message:"تعذر فتح طلب التعويض بسبب تعارض متزامن؛ لم يُنشأ أي إرجاع مالي."};
    }
  });

export const approveOwnerTahawyAggregationCompensation = createServerFn({ method: "POST" })
  .validator(z.object({
    caseId:z.string().trim().min(1).max(180),
    idempotencyKey:z.string().trim().min(8).max(180).regex(/^[A-Za-z0-9:_-]+$/),
  }))
  .handler(async ({ data }) => {
    const actor=await currentUser();
    const ownerId=bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id,ownerId)) {
      return {ok:false as const,message:"اعتماد تعويض تجميع الطحاوي متاح لصاحب المشروع فقط."};
    }
    const db=requireDb();
    const existingApproval=await db.prepare(
      "SELECT a.id,a.approver_user_id,a.idempotency_key,c.claim_entry_id FROM tahawy_aggregation_compensation_approvals a JOIN tahawy_aggregation_compensation_cases c ON c.id=a.case_id WHERE a.case_id=? LIMIT 1"
    ).bind(data.caseId).first<{id:string;approver_user_id:string;idempotency_key:string;claim_entry_id:string}>();
    if (existingApproval) {
      const completed=await db.prepare(
        "SELECT id FROM tahawy_aggregation_compensation_case_events WHERE case_id=? AND event_type='completed' LIMIT 1"
      ).bind(data.caseId).first<{id:string}>();
      if (completed && existingApproval.approver_user_id===actor.id
        && existingApproval.idempotency_key===data.idempotencyKey) {
        const returns=await db.prepare(
          "SELECT id FROM tahawy_aggregation_compensation_return_entries WHERE case_id=? ORDER BY instrument_kind"
        ).bind(data.caseId).all<{id:string}>();
        const reversal=await db.prepare(
          "SELECT id FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id=? LIMIT 1"
        ).bind(existingApproval.claim_entry_id).first<{id:string}>();
        return {ok:true as const,repeated:true as const,caseId:data.caseId,
          reversalEntryId:reversal?.id??null,returnEntryIds:(returns.results??[]).map(row=>row.id),
          financialBoundary:{payoutEnabled:false as const,liveCurrencyMoved:false as const,swenetrIssuanceEnabled:false as const}};
      }
      return {ok:false as const,message:"تم اعتماد هذا الطلب مسبقًا أو أن مفتاح التكرار لا يطابق العملية الأصلية."};
    }
    const c=await db.prepare(
      "SELECT id,claim_entry_id,source_entitlement_type,source_entitlement_id,beneficiary_user_id,requester_user_id,source_settlement_id,enrollment_id,reserve_id,hold_id,hold_line_id,source_mechanism_minor,source_mechanism_tahawy,amount_minor,amount_tahawy,source_currency,source_minor_digits,evidence_snapshot_json,evidence_snapshot_sha256 FROM tahawy_aggregation_compensation_cases WHERE id=? LIMIT 1"
    ).bind(data.caseId).first<{
      id:string;claim_entry_id:string;source_entitlement_type:string;source_entitlement_id:string;
      beneficiary_user_id:string;requester_user_id:string;source_settlement_id:string;enrollment_id:string;
      reserve_id:string|null;hold_id:string;hold_line_id:string;source_mechanism_minor:string|null;
      source_mechanism_tahawy:string;amount_minor:number;amount_tahawy:string;source_currency:string;
      source_minor_digits:number;evidence_snapshot_json:string;evidence_snapshot_sha256:string;
    }>();
    if (!c || c.requester_user_id===actor.id) {
      return {ok:false as const,message:"طلب التعويض غير موجود أو لا يسمح النظام لصاحبه باعتماده ذاتيًا."};
    }
    const source=await loadTahawyV3CompensationSource(db,c.claim_entry_id,c.requester_user_id);
    if (!source || source.snapshotJson!==c.evidence_snapshot_json
      || source.snapshotSha256!==c.evidence_snapshot_sha256
      || source.sourceEntitlementType!==c.source_entitlement_type
      || source.sourceEntitlementId!==c.source_entitlement_id
      || source.beneficiaryUserId!==c.beneficiary_user_id
      || source.sourceSettlementId!==c.source_settlement_id
      || source.enrollmentId!==c.enrollment_id
      || source.reserveId!==c.reserve_id
      || source.holdId!==c.hold_id || source.holdLineId!==c.hold_line_id
      || source.sourceMechanismMinor!==c.source_mechanism_minor
      || source.sourceMechanismTahawy!==c.source_mechanism_tahawy
      || source.amountMinor!==c.amount_minor || source.amountTahawy!==c.amount_tahawy
      || source.sourceCurrency!==c.source_currency || source.sourceMinorDigits!==c.source_minor_digits) {
      return {ok:false as const,message:"تغيرت بيانات المصدر منذ فتح الطلب؛ أُوقف الاعتماد دون أي تعديل مالي."};
    }
    const approvalId=uuid();
    const reversalId=uuid();
    const approvedEventId=uuid();
    const completedEventId=uuid();
    const approvedAt=new Date().toISOString();
    const cashReturnId=source.amountMinor>0?uuid():null;
    const tahawyReturnId=uuid();
    const reversalKey="tahawy-compensation-reversal:"+c.id;
    const statements=[
      db.prepare("INSERT INTO tahawy_aggregation_compensation_approvals(id,case_id,approver_user_id,evidence_snapshot_sha256,policy_version,idempotency_key,approved_at) VALUES (?,?,?,?,?,?,?)")
        .bind(approvalId,c.id,actor.id,c.evidence_snapshot_sha256,
          "tahawy-v3-compensation-owner-approval-v1",data.idempotencyKey,approvedAt),
      db.prepare("INSERT INTO tahawy_aggregation_compensation_case_events(id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key) VALUES (?,?,2,'approved',?,?,?)")
        .bind(approvedEventId,c.id,actor.id,JSON.stringify({evidenceSnapshotSha256:c.evidence_snapshot_sha256}),
          "tahawy-compensation-case-approved:"+c.id),
      db.prepare("INSERT INTO tahawy_aggregation_book_entries(id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id) SELECT ?,account_user_id,'reversal',route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,choice_policy_version,?,id FROM tahawy_aggregation_book_entries WHERE id=? AND entry_kind='claim' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=?)")
        .bind(reversalId,reversalKey,c.claim_entry_id,c.claim_entry_id),
    ];
    if (cashReturnId) {
      statements.push(db.prepare("INSERT INTO tahawy_aggregation_compensation_return_entries(id,case_id,approval_id,claim_entry_id,reversal_entry_id,source_entitlement_type,source_entitlement_id,beneficiary_user_id,source_settlement_id,enrollment_id,reserve_id,hold_id,hold_line_id,instrument_kind,source_mechanism,amount_minor,amount_tahawy,source_currency,source_minor_digits,destination_key,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'cash_entitlement',?,?,NULL,?,?,?,?)")
        .bind(cashReturnId,c.id,approvalId,c.claim_entry_id,reversalId,c.source_entitlement_type,
          c.source_entitlement_id,c.beneficiary_user_id,c.source_settlement_id,c.enrollment_id,
          c.reserve_id,c.hold_id,c.hold_line_id,source.sourceMechanismMinor,source.amountMinor,
          c.source_currency,c.source_minor_digits,
          "cash-entitlement:"+c.beneficiary_user_id+":"+c.source_entitlement_id,
          "tahawy-compensation-return:"+c.id+":cash"));
    }
    statements.push(db.prepare("INSERT INTO tahawy_aggregation_compensation_return_entries(id,case_id,approval_id,claim_entry_id,reversal_entry_id,source_entitlement_type,source_entitlement_id,beneficiary_user_id,source_settlement_id,enrollment_id,reserve_id,hold_id,hold_line_id,instrument_kind,source_mechanism,amount_minor,amount_tahawy,source_currency,source_minor_digits,destination_key,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'tahawy_source_pool',?,NULL,?,?,?,?,?)")
      .bind(tahawyReturnId,c.id,approvalId,c.claim_entry_id,reversalId,c.source_entitlement_type,
        c.source_entitlement_id,c.beneficiary_user_id,c.source_settlement_id,c.enrollment_id,
        c.reserve_id,c.hold_id,c.hold_line_id,source.sourceMechanismTahawy,source.amountTahawy,
        c.source_currency,c.source_minor_digits,
        "tahawy-source-pool:"+c.enrollment_id+":"+source.sourceMechanismTahawy,
        "tahawy-compensation-return:"+c.id+":tahawy"));
    statements.push(db.prepare("INSERT INTO tahawy_aggregation_compensation_case_events(id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key) VALUES (?,?,3,'completed',?,?,?)")
      .bind(completedEventId,c.id,actor.id,JSON.stringify({
        reversalEntryId:reversalId,returnEntryIds:[...(cashReturnId?[cashReturnId]:[]),tahawyReturnId],
        evidenceSnapshotSha256:c.evidence_snapshot_sha256,
      }),"tahawy-compensation-case-completed:"+c.id));
    try {
      await db.batch(statements);
      return {ok:true as const,repeated:false as const,caseId:c.id,reversalEntryId:reversalId,
        returnEntryIds:[...(cashReturnId?[cashReturnId]:[]),tahawyReturnId],
        financialBoundary:{payoutEnabled:false as const,liveCurrencyMoved:false as const,swenetrIssuanceEnabled:false as const,budgetSurplusChanged:false as const}};
    } catch {
      const completed=await db.prepare(
        "SELECT id FROM tahawy_aggregation_compensation_case_events WHERE case_id=? AND event_type='completed' LIMIT 1"
      ).bind(c.id).first<{id:string}>();
      const approval=await db.prepare(
        "SELECT id,approver_user_id,idempotency_key FROM tahawy_aggregation_compensation_approvals WHERE case_id=? LIMIT 1"
      ).bind(c.id).first<{id:string;approver_user_id:string;idempotency_key:string}>();
      if (completed && approval?.approver_user_id===actor.id && approval.idempotency_key===data.idempotencyKey) {
        const returns=await db.prepare(
          "SELECT id FROM tahawy_aggregation_compensation_return_entries WHERE case_id=? ORDER BY instrument_kind"
        ).bind(c.id).all<{id:string}>();
        const reversal=await db.prepare(
          "SELECT id FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id=? LIMIT 1"
        ).bind(c.claim_entry_id).first<{id:string}>();
        return {ok:true as const,repeated:true as const,caseId:c.id,reversalEntryId:reversal?.id??null,
          returnEntryIds:(returns.results??[]).map(row=>row.id),
          financialBoundary:{payoutEnabled:false as const,liveCurrencyMoved:false as const,swenetrIssuanceEnabled:false as const}};
      }
      return {ok:false as const,message:"تعذر تنفيذ التعويض؛ لم يُعتمد أي إرجاع جزئي، وتم الحفاظ على السجلات والحجوزات الأصلية."};
    }
  });

/** Authenticated merchant creates a stock-out referral with durable notifications. */
export const createStockoutReferral = createServerFn({ method: "POST" })
  .validator(z.object({
    originalProductId: z.string().trim().min(1).max(120),
    receivingProductId: z.string().trim().min(1).max(120),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "سجّل الدخول بحساب تاجر لإنشاء إحالة نفاد المخزون." };
    }

    const db = requireDb();
    const existing = await db.prepare(
      `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
              r.attempt_no,r.route_status,
              (SELECT COUNT(DISTINCT n.user_id) FROM user_notifications n
               WHERE n.route_id=r.id AND n.kind='stockout_referral'
                 AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id)) AS notification_count,
              (SELECT CASE WHEN p.status='paused' AND p.deleted_at IS NOT NULL AND p.stock=0
                           THEN 1 ELSE 0 END
               FROM products p WHERE p.id=r.original_product_id) AS origin_listing_hidden
       FROM stockout_referral_routes r WHERE r.idempotency_key=? LIMIT 1`,
    ).bind(data.idempotencyKey).first<{
      id: string; original_product_id: string; original_merchant_id: string;
      receiving_product_id: string; attempt_no: number; route_status: string;
      notification_count: number; origin_listing_hidden: number | null;
    }>();

    if (existing) {
      if (existing.original_merchant_id !== actor.id) {
        return { ok: false as const, message: "لا تملك صلاحية الاطلاع على نتيجة هذه الإحالة." };
      }
      if (existing.original_product_id !== data.originalProductId
        || existing.receiving_product_id !== data.receivingProductId) {
        return { ok: false as const, message: "مفتاح العملية مستخدم لإحالة مختلفة؛ استخدم مفتاحًا جديدًا." };
      }
      const expectedStatus = existing.attempt_no === 3 ? "listing_hidden" : "restock_notified";
      if (existing.route_status !== expectedStatus || existing.notification_count !== 2
        || (existing.attempt_no === 3 && existing.origin_listing_hidden !== 1)) {
        return { ok: false as const, message: "يوجد سجل سابق غير مكتمل لهذه الإحالة؛ لم نعتبره نجاحًا، ويلزم مراجعة سجل الإحالة قبل أي إعادة محاولة." };
      }
      return { ok: true as const, repeated: true as const, routeId: existing.id,
        attemptNo: existing.attempt_no, listingHidden: existing.route_status === "listing_hidden",
        message: "الإحالة مكتملة ومسجلة بالفعل؛ لم يتم تكرارها." };
    }

    const origin = await db.prepare(
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id,
              c.verification_status,
              json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o
               WHERE o.merchant_id=p.owner_id AND o.status='fulfilled'
                 AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
               WHERE inventory.owner_id=p.owner_id
                 AND inventory.canonical_product_id=p.canonical_product_id
                 AND inventory.deleted_at IS NULL) AS merchant_product_stock,
              (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
               WHERE episode.merchant_id=p.owner_id
                 AND episode.canonical_product_id=p.canonical_product_id
                 AND episode.status='open') AS open_stockout_episode_count
       FROM products p
       JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? LIMIT 1`,
    ).bind(data.originalProductId).first<{
      id:string; owner_id:string|null; stock:number; status:string; deleted_at:string|null;
      canonical_product_id:string; verification_status:string;
      manufacturing_year:string|null; fulfilled_sales:number;
      merchant_product_stock:number; open_stockout_episode_count:number;
    }>();

    if (!origin || origin.owner_id !== actor.id || origin.stock !== 0
      || origin.merchant_product_stock !== 0 || origin.open_stockout_episode_count !== 1
      || origin.status !== "active" || origin.deleted_at !== null
      || origin.verification_status !== "verified"
      || !origin.manufacturing_year || origin.fulfilled_sales < 3) {
      return { ok: false as const, message: "المنتج الأصلي لا يستوفي شروط الإحالة: يجب أن يكون مخزون التاجر للهوية نفسها نافدًا بالكامل، مع وجود دورة نفاد مفتوحة وهوية موثقة و3 مبيعات مكتملة على الأقل." };
    }

    const receiver = await db.prepare(
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id
       FROM products p
       JOIN users receiver_owner ON receiver_owner.id=p.owner_id AND receiver_owner.role='merchant'
       WHERE p.id=? LIMIT 1`,
    ).bind(data.receivingProductId).first<{
      id:string; owner_id:string|null; stock:number; status:string;
      deleted_at:string|null; canonical_product_id:string|null;
    }>();

    if (!receiver || !receiver.owner_id || receiver.owner_id === actor.id
      || receiver.stock < 1 || receiver.status !== "active"
      || receiver.deleted_at !== null
      || receiver.canonical_product_id !== origin.canonical_product_id) {
      return { ok: false as const, message: "المنتج المستقبِل غير مؤهل؛ يجب أن يكون لتاجر آخر، متوفرًا، ونفس هوية المنتج الموثقة." };
    }

    const previous = await db.prepare(
      "SELECT COUNT(*) AS count FROM stockout_referral_routes WHERE original_product_id=?",
    ).bind(origin.id).first<{count:number}>();
    const attemptNo = (previous?.count ?? 0) + 1;
    if (attemptNo < 1 || attemptNo > 3) {
      return { ok: false as const, message: "تم بلوغ الحد الأقصى وهو 3 إحالات لهذا المنتج." };
    }

    const routeId = uuid();
    const originNotificationId = uuid();
    const receiverNotificationId = uuid();
    const finalAttempt = attemptNo === 3;
    const title = finalAttempt ? "إحالة نفاد المخزون — الإحالة الأخيرة" : "إحالة منتج نافد المخزون";
    const originMessage = finalAttempt
      ? "تم إنشاء الإحالة الثالثة لهذا المنتج. تم إخفاء عرضه من لوحة التاجر وفق حد الإحالات."
      : "تم توجيه طلبات هذا المنتج إلى تاجر آخر موثوق بسبب نفاد المخزون. يمكنك متابعة سجل الإحالة.";
    const receiverMessage = "تم توجيه العملاء إليك لمنتج مطابق لهوية المنتج الموثقة. راجع المخزون والطلبات من لوحة التاجر.";

    try {
      const statements = [
        db.prepare(
          `INSERT INTO stockout_referral_routes
            (id,original_product_id,original_merchant_id,receiving_product_id,
             receiving_merchant_id,canonical_product_id,manufacturing_year,
             confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
             attempt_no,idempotency_key)
           VALUES (?,?,?,?,?,?,?,?,1,0,?,?)`,
        ).bind(routeId,origin.id,actor.id,receiver.id,receiver.owner_id,
          origin.canonical_product_id,origin.manufacturing_year,origin.fulfilled_sales,
          attemptNo,data.idempotencyKey),
        db.prepare(
          "INSERT INTO user_notifications (id,user_id,kind,route_id,title,message) VALUES (?,?,'stockout_referral',?,?,?)",
        ).bind(originNotificationId,actor.id,routeId,title,originMessage),
        db.prepare(
          "INSERT INTO user_notifications (id,user_id,kind,route_id,title,message) VALUES (?,?,'stockout_referral',?,?,?)",
        ).bind(receiverNotificationId,receiver.owner_id,"stockout_referral",routeId,title,receiverMessage),
        db.prepare(
          "UPDATE stockout_referral_routes SET route_status='restock_notified' WHERE id=? AND route_status='created'",
        ).bind(routeId),
      ];

      if (finalAttempt) {
        statements.push(
          db.prepare(
            "UPDATE stockout_referral_routes SET route_status='listing_hidden' WHERE id=? AND route_status='restock_notified' AND attempt_no=3",
          ).bind(routeId),
        );
      }

      // D1 batch statements that affect zero rows do not necessarily abort the batch.
      // This NOT NULL sentinel makes the whole batch roll back unless the route reached
      // its required terminal state, both distinct recipients have notifications, and
      // the third-attempt listing trigger actually hid the origin product.
      statements.push(
        db.prepare(
          `INSERT INTO user_notifications (id,user_id,kind,route_id,title,message)
           SELECT ?,NULL,'stockout_referral',?,'route_commit_guard','route commit guard'
           WHERE NOT EXISTS (
             SELECT 1 FROM stockout_referral_routes r
             WHERE r.id=?
               AND r.route_status=?
               AND (SELECT COUNT(*) FROM user_notifications n
                    WHERE n.route_id=r.id AND n.kind='stockout_referral'
                      AND n.user_id IN (?,?))=2
               AND (?=0 OR EXISTS (
                 SELECT 1 FROM products p
                 WHERE p.id=r.original_product_id AND p.status='paused'
                   AND p.deleted_at IS NOT NULL AND p.stock=0
               ))
           )`,
        ).bind(uuid(),routeId,routeId,finalAttempt ? "listing_hidden" : "restock_notified",
          actor.id,receiver.owner_id,finalAttempt ? 1 : 0),
      );

      const results = await db.batch(statements);
      if (!results[0]?.meta?.changes || !results[1]?.meta?.changes
        || !results[2]?.meta?.changes || !results[3]?.meta?.changes
        || (finalAttempt && !results[4]?.meta?.changes)) {
        return { ok: false as const, message: "لم تكتمل الإحالة والإشعارات وتحديث حالة العرض معًا؛ راجع سجل الإحالة قبل إعادة المحاولة." };
      }
    } catch {
      const retry = await db.prepare(
        `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
                r.attempt_no,r.route_status,
                (SELECT COUNT(DISTINCT n.user_id) FROM user_notifications n
                 WHERE n.route_id=r.id AND n.kind='stockout_referral'
                   AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id)) AS notification_count,
                (SELECT CASE WHEN p.status='paused' AND p.deleted_at IS NOT NULL AND p.stock=0
                             THEN 1 ELSE 0 END
                 FROM products p WHERE p.id=r.original_product_id) AS origin_listing_hidden
         FROM stockout_referral_routes r WHERE r.idempotency_key=? LIMIT 1`,
      ).bind(data.idempotencyKey).first<{
        id:string; original_product_id:string; original_merchant_id:string;
        receiving_product_id:string; attempt_no:number; route_status:string;
        notification_count:number; origin_listing_hidden:number|null;
      }>();
      if (retry && retry.original_merchant_id === actor.id
        && retry.original_product_id === data.originalProductId
        && retry.receiving_product_id === data.receivingProductId) {
        const expectedStatus = retry.attempt_no === 3 ? "listing_hidden" : "restock_notified";
        if (retry.route_status !== expectedStatus || retry.notification_count !== 2
          || (retry.attempt_no === 3 && retry.origin_listing_hidden !== 1)) {
          return { ok: false as const, message: "يوجد سجل سابق غير مكتمل لهذه الإحالة؛ لم نعتبره نجاحًا، ويلزم مراجعة سجل الإحالة قبل أي إعادة محاولة." };
        }
        return { ok: true as const, repeated: true as const, routeId: retry.id,
          attemptNo: retry.attempt_no, listingHidden: retry.route_status === "listing_hidden",
          message: "الإحالة مكتملة ومسجلة بالفعل؛ لم يتم تكرارها." };
      }
      return { ok: false as const, message: "رفضت قاعدة البيانات إنشاء الإحالة؛ تحقق من أهلية المنتج وتسلسل الإحالات قبل إعادة المحاولة." };
    }

    return { ok: true as const, repeated: false as const, routeId, attemptNo,
      listingHidden: finalAttempt,
      message: finalAttempt
        ? "تم إنشاء الإحالة الثالثة، وإخطار الطرفين، وإخفاء عرض المنتج من لوحة التاجر."
        : "تم إنشاء الإحالة وإخطار التاجرين بنجاح." };
  });



/** Resolve and persist a customer traversal from the selected first edge to its selected final edge. */
export const startStockoutRouteJourney = createServerFn({ method: "POST" })
  .validator(z.object({
    routeId: z.string().trim().min(1).max(120),
    terminalRouteId: z.string().trim().min(1).max(120).optional(),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const db = requireDb();
    const terminalRouteId = data.terminalRouteId ?? data.routeId;
    const ip = requestIp();
    if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
    const rateKey = await digestKey("stockout-journey-start:" + ip);
    if (await incrementRateLimit(db, rateKey) > 30) {
      return { ok: false as const, message: "تم تجاوز عدد محاولات بدء المسار مؤقتًا. حاول لاحقًا." };
    }

    const journeyKey = "stockout-journey-start:" + data.idempotencyKey;
    const existing = await db.prepare(
      "SELECT s.id,s.starting_route_id,s.status,(SELECT COUNT(*) FROM stockout_route_chain_hops h WHERE h.journey_id=s.id) AS hop_count,(SELECT h.route_id FROM stockout_route_chain_hops h WHERE h.journey_id=s.id ORDER BY h.hop_index DESC LIMIT 1) AS terminal_route_id,(SELECT COUNT(*) FROM stockout_route_chain_events e WHERE e.journey_id=s.id AND e.to_status='resolved') AS resolved_events FROM stockout_route_chain_sessions s WHERE s.idempotency_key=? LIMIT 1",
    ).bind(journeyKey).first<{
      id:string;starting_route_id:string;status:string;hop_count:number;
      terminal_route_id:string|null;resolved_events:number;
    }>();
    if (existing) {
      if (existing.starting_route_id !== data.routeId || existing.terminal_route_id !== terminalRouteId
        || existing.hop_count < 1 || existing.hop_count > 4 || existing.resolved_events !== 1
        || !["resolved","order_pending","fulfilled","cancelled"].includes(existing.status)) {
        return { ok: false as const, message: "مفتاح بدء الرحلة مرتبط بمسار مختلف أو بسجل غير مكتمل." };
      }
      return { ok: true as const, journeyId: existing.id, repeated: true as const };
    }

    const pathResult = await db.prepare(
      `WITH RECURSIVE paths AS (
         SELECT r.id AS terminal_route_id,r.receiving_product_id,r.receiving_merchant_id,
                r.canonical_product_id,r.manufacturing_year,1 AS hop_count,
                json_array(r.id) AS route_ids_json
         FROM stockout_referral_routes r
         JOIN products origin ON origin.id=r.original_product_id
           AND origin.owner_id=r.original_merchant_id
           AND origin.canonical_product_id=r.canonical_product_id
           AND origin.status='active' AND origin.deleted_at IS NULL
         JOIN products initial_receiving ON initial_receiving.id=r.receiving_product_id
           AND initial_receiving.owner_id=r.receiving_merchant_id
           AND initial_receiving.canonical_product_id=r.canonical_product_id
           AND initial_receiving.status='active' AND initial_receiving.deleted_at IS NULL
         JOIN users initial_owner ON initial_owner.id=r.original_merchant_id
           AND initial_owner.role='merchant'
         JOIN canonical_product_identities c ON c.id=r.canonical_product_id
           AND c.verification_status='verified'
           AND json_extract(c.canonical_key,'$[2]')=r.manufacturing_year
         WHERE r.id=? AND r.route_status IN ('restock_notified','listing_hidden')
           AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
                       WHERE episode.merchant_id=r.original_merchant_id
                         AND episode.canonical_product_id=r.canonical_product_id
                         AND episode.status='open')=1
           AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
                WHERE inventory.owner_id=r.original_merchant_id
                  AND inventory.canonical_product_id=r.canonical_product_id
                  AND inventory.deleted_at IS NULL)=0
           AND (r.route_status='listing_hidden'
             OR (origin.owner_id=r.original_merchant_id AND origin.status='active'
               AND origin.deleted_at IS NULL AND origin.stock=0))
         UNION ALL
         SELECT next.id,next.receiving_product_id,next.receiving_merchant_id,
                next.canonical_product_id,next.manufacturing_year,p.hop_count+1,
                json_insert(p.route_ids_json,'$[#]',next.id)
         FROM paths p
         JOIN stockout_referral_routes next
           ON next.original_product_id=p.receiving_product_id
          AND next.original_merchant_id=p.receiving_merchant_id
          AND next.canonical_product_id=p.canonical_product_id
          AND next.manufacturing_year=p.manufacturing_year
          AND next.route_status IN ('restock_notified','listing_hidden')
         JOIN products source
           ON source.id=next.original_product_id
          AND source.owner_id=next.original_merchant_id
          AND source.stock=0 AND source.status='active' AND source.deleted_at IS NULL
          AND source.canonical_product_id=next.canonical_product_id
          AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
            WHERE episode.merchant_id=next.original_merchant_id
              AND episode.canonical_product_id=next.canonical_product_id
              AND episode.status='open')=1
          AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
               WHERE inventory.owner_id=source.owner_id
                 AND inventory.canonical_product_id=source.canonical_product_id
                 AND inventory.deleted_at IS NULL)=0
         JOIN canonical_product_identities identity
           ON identity.id=source.canonical_product_id
          AND identity.verification_status='verified'
          AND json_extract(identity.canonical_key,'$[2]')=next.manufacturing_year
         JOIN products receiving
           ON receiving.id=next.receiving_product_id
          AND receiving.owner_id=next.receiving_merchant_id
          AND receiving.stock>0 AND receiving.status='active'
          AND receiving.deleted_at IS NULL
          AND receiving.canonical_product_id=next.canonical_product_id
         WHERE p.hop_count<4
           AND (SELECT COUNT(*) FROM orders eligible
                WHERE eligible.merchant_id=source.owner_id
                  AND eligible.status='fulfilled'
                  AND eligible.canonical_product_id=source.canonical_product_id)>=3
           AND NOT EXISTS (
             SELECT 1 FROM json_each(p.route_ids_json) visited_id
             JOIN stockout_referral_routes visited ON visited.id=visited_id.value
             WHERE visited.original_product_id=next.receiving_product_id
                OR visited.receiving_product_id=next.receiving_product_id
                OR visited.original_merchant_id=next.receiving_merchant_id
                OR visited.receiving_merchant_id=next.receiving_merchant_id
           )
       )
       SELECT paths.route_ids_json,paths.hop_count
       FROM paths
       JOIN products final_product ON final_product.id=paths.receiving_product_id
         AND final_product.owner_id=paths.receiving_merchant_id
         AND final_product.status='active' AND final_product.deleted_at IS NULL
         AND final_product.stock>0
       WHERE paths.terminal_route_id=?
       LIMIT 2`,
    ).bind(data.routeId,terminalRouteId).all<{route_ids_json:string;hop_count:number}>();
    const matches = pathResult.results ?? [];
    if (matches.length !== 1 || matches[0].hop_count < 1 || matches[0].hop_count > 4) {
      return { ok: false as const, message: "لم يُعثر على مسار متصل وفريد بين مرحلة البداية والمنتج النهائي؛ لم تُنشأ رحلة." };
    }
    let routeIds: string[];
    try { routeIds = JSON.parse(matches[0].route_ids_json) as string[]; }
    catch { return { ok: false as const, message: "تعذر التحقق من تسلسل المسار؛ لم تُنشأ رحلة." }; }
    if (routeIds.length !== matches[0].hop_count || routeIds[0] !== data.routeId
      || routeIds[routeIds.length - 1] !== terminalRouteId) {
      return { ok: false as const, message: "تسلسل المسار غير مكتمل؛ لم تُنشأ رحلة." };
    }

    const journeyRoutes: Array<{
      id:string;original_product_id:string;original_merchant_id:string;
      receiving_product_id:string;receiving_merchant_id:string;
      canonical_product_id:string;manufacturing_year:string;route_status:string;
    }> = [];
    for (const routeId of routeIds) {
      const route = await db.prepare(
        "SELECT id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status FROM stockout_referral_routes WHERE id=? AND route_status IN ('restock_notified','listing_hidden') LIMIT 1",
      ).bind(routeId).first<typeof journeyRoutes[number]>();
      if (!route) return { ok: false as const, message: "تغيرت إحدى حواف المسار أثناء التحقق؛ أعد المحاولة." };
      journeyRoutes.push(route);
    }
    for (let index=1;index<journeyRoutes.length;index++) {
      const prior=journeyRoutes[index-1], next=journeyRoutes[index];
      if (prior.receiving_product_id!==next.original_product_id
        || prior.receiving_merchant_id!==next.original_merchant_id
        || prior.canonical_product_id!==next.canonical_product_id
        || prior.manufacturing_year!==next.manufacturing_year) {
        return { ok: false as const, message: "فشل التحقق من اتصال إحدى مراحل المسار؛ لم تُنشأ رحلة." };
      }
    }

    const journeyId=uuid();
    const hopIds=journeyRoutes.map(()=>uuid());
    const statements = [
      db.prepare(
        "INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM stockout_referral_routes r JOIN canonical_product_identities c ON c.id=r.canonical_product_id AND c.verification_status='verified' WHERE r.id=? AND r.route_status=?)",
      ).bind(journeyId,data.routeId,journeyKey,"stockout-route-resolution-v1",data.routeId,journeyRoutes[0].route_status),
    ];
    for (let index=0;index<journeyRoutes.length;index++) {
      const route=journeyRoutes[index];
      const priorHopId=index===0?null:hopIds[index-1];
      const appendKey=index===0?null:journeyKey+":hop:"+String(index+1);
      const terminalStockGuard = index === journeyRoutes.length - 1 ? " AND receiving.stock>0" : "";
      statements.push(db.prepare(
        `INSERT INTO stockout_route_chain_hops (id,journey_id,hop_index,route_id,predecessor_hop_id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status_snapshot,append_idempotency_key)
         SELECT ?,?,?,r.id,?,?,?,?,?,?,?,r.route_status,?
         FROM stockout_referral_routes r
         JOIN stockout_route_chain_sessions s ON s.id=? AND s.status='resolved'
         JOIN products origin ON origin.id=r.original_product_id AND origin.owner_id=r.original_merchant_id
           AND origin.status='active' AND origin.deleted_at IS NULL
           AND origin.canonical_product_id=r.canonical_product_id
           AND (r.route_status='listing_hidden' OR origin.stock=0)
           AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
                WHERE inventory.owner_id=origin.owner_id
                  AND inventory.canonical_product_id=origin.canonical_product_id
                  AND inventory.deleted_at IS NULL)=0
         JOIN users origin_owner ON origin_owner.id=r.original_merchant_id AND origin_owner.role='merchant'
         JOIN products receiving ON receiving.id=r.receiving_product_id
           AND receiving.owner_id=r.receiving_merchant_id AND receiving.status='active'
           AND receiving.deleted_at IS NULL AND receiving.canonical_product_id=r.canonical_product_id
         JOIN users receiving_owner ON receiving_owner.id=r.receiving_merchant_id AND receiving_owner.role='merchant'
         JOIN canonical_product_identities identity ON identity.id=r.canonical_product_id
           AND identity.verification_status='verified'
           AND json_extract(identity.canonical_key,'$[2]')=r.manufacturing_year
         WHERE r.id=? AND r.route_status=?
           AND (SELECT COUNT(*) FROM orders eligible WHERE eligible.merchant_id=origin.owner_id
             AND eligible.status='fulfilled' AND eligible.canonical_product_id=origin.canonical_product_id)>=3
           AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
             WHERE episode.merchant_id=r.original_merchant_id
               AND episode.canonical_product_id=r.canonical_product_id AND episode.status='open')=1
           ${terminalStockGuard}`,
      ).bind(hopIds[index],journeyId,index+1,priorHopId,route.original_product_id,route.original_merchant_id,route.receiving_product_id,route.receiving_merchant_id,route.canonical_product_id,route.manufacturing_year,appendKey,journeyId,route.id,route.route_status));
    }
    statements.push(
      db.prepare(
        "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) SELECT ?,?,'resolved',?,'Server resolved the complete verified stockout route path' WHERE (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id=?)=? AND EXISTS (SELECT 1 FROM stockout_route_chain_hops WHERE journey_id=? AND id=? AND route_id=?)",
      ).bind(uuid(),journeyId,journeyKey+":resolved",journeyId,journeyRoutes.length,journeyId,hopIds[hopIds.length-1],terminalRouteId),
      db.prepare(
        "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) SELECT NULL,?,NULL,?,'journey start fail-closed sentinel' WHERE NOT EXISTS (SELECT 1 FROM stockout_route_chain_sessions s JOIN stockout_route_chain_hops h ON h.journey_id=s.id JOIN stockout_route_chain_events e ON e.journey_id=s.id AND e.to_status='resolved' WHERE s.id=? AND s.starting_route_id=? AND h.id=? AND h.route_id=? AND (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id=s.id)=?)",
      ).bind(journeyId,journeyKey+":guard",journeyId,data.routeId,hopIds[hopIds.length-1],terminalRouteId,journeyRoutes.length),
    );
    try {
      await db.batch(statements);
    } catch {
      const committed = await db.prepare(
        "SELECT s.id FROM stockout_route_chain_sessions s WHERE s.id=? AND s.starting_route_id=? AND s.status='resolved' AND EXISTS (SELECT 1 FROM stockout_route_chain_hops h WHERE h.journey_id=s.id AND h.id=? AND h.route_id=?) AND EXISTS (SELECT 1 FROM stockout_route_chain_events e WHERE e.journey_id=s.id AND e.to_status='resolved') AND (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id=s.id)=?",
      ).bind(journeyId,data.routeId,hopIds[hopIds.length-1],terminalRouteId,journeyRoutes.length).first<{id:string}>();
      if (!committed) return { ok: false as const, message: "لم يكتمل إنشاء جلسة المسار؛ لم يتم اعتماد جلسة جزئية." };
    }
    return { ok: true as const, journeyId, repeated: false as const };
  });

/** Append the next edge only when the authenticated merchant owns the prior receiving listing. */
export const appendStockoutRouteJourneyHop = createServerFn({ method: "POST" })
  .validator(z.object({
    journeyId: z.string().trim().min(1).max(120),
    predecessorHopId: z.string().trim().min(1).max(120),
    routeId: z.string().trim().min(1).max(120),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor || actor.role !== "merchant") {
      return { ok: false as const, message: "إضافة مرحلة للمسار متاحة للتاجر الوسيط الموثق فقط." };
    }
    const db = requireDb();
    const ip = requestIp();
    if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى." };
    const rateKey = await digestKey("stockout-journey-hop:" + actor.id + ":" + ip);
    if (await incrementRateLimit(db, rateKey) > 30) {
      return { ok: false as const, message: "تم تجاوز عدد محاولات إضافة مراحل المسار مؤقتًا. حاول لاحقًا." };
    }
    const appendKey = "stockout-journey-hop:" + data.idempotencyKey;
    const replay = await db.prepare(
      "SELECT h.id,h.journey_id,h.route_id,h.predecessor_hop_id,h.hop_index,h.original_merchant_id FROM stockout_route_chain_hops h WHERE h.append_idempotency_key=? LIMIT 1",
    ).bind(appendKey).first<{id:string;journey_id:string;route_id:string;predecessor_hop_id:string|null;hop_index:number;original_merchant_id:string}>();
    if (replay) {
      if (replay.journey_id !== data.journeyId || replay.route_id !== data.routeId
        || replay.predecessor_hop_id !== data.predecessorHopId
        || replay.original_merchant_id !== actor.id) {
        return { ok: false as const, message: "مفتاح إضافة المرحلة مرتبط برحلة أو مسار مختلف." };
      }
      return { ok: true as const, hopId: replay.id, hopIndex: replay.hop_index, repeated: true as const };
    }

    const session = await db.prepare(
      "SELECT id,status,order_id FROM stockout_route_chain_sessions WHERE id=? LIMIT 1",
    ).bind(data.journeyId).first<{id:string;status:string;order_id:string|null}>();
    const predecessor = await db.prepare(
      "SELECT id,journey_id,hop_index,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year FROM stockout_route_chain_hops WHERE id=? AND journey_id=? LIMIT 1",
    ).bind(data.predecessorHopId,data.journeyId).first<{
      id:string;journey_id:string;hop_index:number;receiving_product_id:string;
      receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;
    }>();
    if (!session || session.status !== "resolved" || session.order_id !== null || !predecessor) {
      return { ok: false as const, message: "الرحلة غير مفتوحة لإضافة مرحلة أو أن المرحلة السابقة لا تتبعها." };
    }
    const last = await db.prepare(
      "SELECT hop_index,id FROM stockout_route_chain_hops WHERE journey_id=? ORDER BY hop_index DESC LIMIT 1",
    ).bind(data.journeyId).first<{hop_index:number;id:string}>();
    if (!last || last.id !== predecessor.id || last.hop_index >= 4) {
      return { ok: false as const, message: "يجب الإضافة إلى آخر مرحلة فقط، والحد الأقصى أربع نقاط تجارية شاملة نقطة البداية." };
    }

    const source = await db.prepare(
      `SELECT p.id,p.owner_id,p.stock,p.status,p.deleted_at,p.canonical_product_id,
              c.verification_status,json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o WHERE o.merchant_id=p.owner_id
                AND o.status='fulfilled' AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
               WHERE inventory.owner_id=p.owner_id AND inventory.canonical_product_id=p.canonical_product_id
                 AND inventory.deleted_at IS NULL) AS merchant_product_stock,
              (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
               WHERE episode.merchant_id=p.owner_id AND episode.canonical_product_id=p.canonical_product_id
                 AND episode.status='open') AS open_stockout_episode_count
       FROM products p JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? LIMIT 1`,
    ).bind(predecessor.receiving_product_id).first<{
      id:string;owner_id:string|null;stock:number;status:string;deleted_at:string|null;
      canonical_product_id:string|null;verification_status:string;manufacturing_year:string|null;fulfilled_sales:number;
      merchant_product_stock:number;open_stockout_episode_count:number;
    }>();
    if (!source || source.owner_id !== actor.id || source.stock !== 0
      || source.merchant_product_stock !== 0 || source.open_stockout_episode_count !== 1
      || source.status !== "active" || source.deleted_at !== null
      || source.verification_status !== "verified"
      || source.canonical_product_id !== predecessor.canonical_product_id
      || source.manufacturing_year !== predecessor.manufacturing_year
      || source.fulfilled_sales < 3) {
      return { ok: false as const, message: "لا يملك التاجر المرحلة السابقة أو أن المنتج الوسيط لا يستوفي شروط نفاد المخزون والهوية والمبيعات." };
    }

    const route = await db.prepare(
      `SELECT r.id,r.original_product_id,r.original_merchant_id,r.receiving_product_id,
              r.receiving_merchant_id,r.canonical_product_id,r.manufacturing_year,r.route_status,
              receiving.stock AS receiving_stock,receiving.status AS receiving_status,
              receiving.deleted_at AS receiving_deleted_at
       FROM stockout_referral_routes r
       JOIN products receiving ON receiving.id=r.receiving_product_id
       JOIN users receiver_owner ON receiver_owner.id=receiving.owner_id AND receiver_owner.role='merchant'
       WHERE r.id=? AND r.receiving_merchant_id=receiving.owner_id
         AND receiving.canonical_product_id=r.canonical_product_id LIMIT 1`,
    ).bind(data.routeId).first<{
      id:string;original_product_id:string;original_merchant_id:string;receiving_product_id:string;
      receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;route_status:string;
      receiving_stock:number;receiving_status:string;receiving_deleted_at:string|null;
    }>();
    if (!route || route.original_product_id !== source.id || route.original_merchant_id !== actor.id
      || route.canonical_product_id !== predecessor.canonical_product_id
      || route.manufacturing_year !== predecessor.manufacturing_year
      || !["restock_notified","listing_hidden"].includes(route.route_status)
      || route.receiving_stock < 1 || route.receiving_status !== "active"
      || route.receiving_deleted_at !== null) {
      return { ok: false as const, message: "حافة الإحالة الجديدة لا تطابق ملكية التاجر الوسيط أو هوية المنتج أو حالة المخزون." };
    }

    const hopId = uuid();
    try {
      await db.batch([
        db.prepare(
          "INSERT INTO stockout_route_chain_hops (id,journey_id,hop_index,route_id,predecessor_hop_id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status_snapshot,append_idempotency_key) SELECT ?,?,?,r.id,?,r.original_product_id,r.original_merchant_id,r.receiving_product_id,r.receiving_merchant_id,r.canonical_product_id,r.manufacturing_year,r.route_status,? FROM stockout_referral_routes r JOIN stockout_route_chain_sessions s ON s.id=? AND s.status='resolved' AND s.order_id IS NULL JOIN stockout_route_chain_hops prior ON prior.id=? AND prior.journey_id=s.id JOIN products source ON source.id=prior.receiving_product_id AND source.owner_id=? AND source.stock=0 AND source.status='active' AND source.deleted_at IS NULL AND source.canonical_product_id=prior.canonical_product_id AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory WHERE inventory.owner_id=source.owner_id AND inventory.canonical_product_id=source.canonical_product_id AND inventory.deleted_at IS NULL)=0 JOIN canonical_product_identities identity ON identity.id=source.canonical_product_id AND identity.verification_status='verified' AND json_extract(identity.canonical_key,'$[2]')=prior.manufacturing_year JOIN products receiving ON receiving.id=r.receiving_product_id AND receiving.owner_id=r.receiving_merchant_id AND receiving.stock>0 AND receiving.status='active' AND receiving.deleted_at IS NULL AND receiving.canonical_product_id=r.canonical_product_id WHERE r.id=? AND r.route_status=? AND prior.hop_index=? AND prior.receiving_product_id=r.original_product_id AND prior.receiving_merchant_id=r.original_merchant_id AND r.original_merchant_id=? AND r.canonical_product_id=prior.canonical_product_id AND r.manufacturing_year=prior.manufacturing_year AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode WHERE episode.merchant_id=r.original_merchant_id AND episode.canonical_product_id=r.canonical_product_id AND episode.status='open')=1 AND (SELECT COUNT(*) FROM orders eligible WHERE eligible.merchant_id=source.owner_id AND eligible.status='fulfilled' AND eligible.canonical_product_id=source.canonical_product_id)>=3",
        ).bind(hopId,data.journeyId,last.hop_index + 1,data.predecessorHopId,appendKey,data.journeyId,data.predecessorHopId,actor.id,data.routeId,route.route_status,last.hop_index,actor.id),
        db.prepare(
          "INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) SELECT NULL,?,NULL,?,'journey hop append fail-closed sentinel' WHERE NOT EXISTS (SELECT 1 FROM stockout_route_chain_hops WHERE id=? AND journey_id=? AND route_id=? AND predecessor_hop_id=? AND append_idempotency_key=?)",
        ).bind(data.journeyId,appendKey + ":guard",hopId,data.journeyId,data.routeId,data.predecessorHopId,appendKey),
      ]);
    } catch {
      const committed = await db.prepare(
        "SELECT id,hop_index FROM stockout_route_chain_hops WHERE id=? AND journey_id=? AND route_id=? AND predecessor_hop_id=? AND append_idempotency_key=?",
      ).bind(hopId,data.journeyId,data.routeId,data.predecessorHopId,appendKey).first<{id:string;hop_index:number}>();
      if (!committed) return { ok: false as const, message: "رفضت قاعدة البيانات إضافة المرحلة؛ لم يتم اعتماد مرحلة جزئية أو تغيير المسار السابق." };
      return { ok: true as const, hopId: committed.id, hopIndex: committed.hop_index, repeated: false as const };
    }
    return { ok: true as const, hopId, hopIndex: last.hop_index + 1, repeated: false as const };
  });

/** Return only eligible matching receiver products for an authenticated merchant. */
export const listStockoutReferralCandidates = createServerFn({ method: "POST" })
  .validator(z.object({ originalProductId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor || actor.role !== "merchant") {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;stock:number}> };
    }
    const db = requireDb();
    const origin = await db.prepare(
      `SELECT p.id,p.canonical_product_id,p.stock,p.status,p.deleted_at,
              c.verification_status,
              json_extract(c.canonical_key,'$[2]') AS manufacturing_year,
              (SELECT COUNT(*) FROM orders o
               WHERE o.merchant_id=p.owner_id AND o.status='fulfilled'
                 AND o.canonical_product_id=p.canonical_product_id) AS fulfilled_sales,
              (SELECT COUNT(*) FROM stockout_referral_routes r
               WHERE r.original_product_id=p.id) AS route_count,
              (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
               WHERE inventory.owner_id=p.owner_id
                 AND inventory.canonical_product_id=p.canonical_product_id
                 AND inventory.deleted_at IS NULL) AS merchant_product_stock,
              (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
               WHERE episode.merchant_id=p.owner_id
                 AND episode.canonical_product_id=p.canonical_product_id
                 AND episode.status='open') AS open_stockout_episode_count
       FROM products p
       JOIN canonical_product_identities c ON c.id=p.canonical_product_id
       WHERE p.id=? AND p.owner_id=? LIMIT 1`,
    ).bind(data.originalProductId,actor.id).first<{
      id:string; canonical_product_id:string|null; stock:number; status:string;
      deleted_at:string|null; verification_status:string; manufacturing_year:string|null;
      fulfilled_sales:number; route_count:number; merchant_product_stock:number;
      open_stockout_episode_count:number;
    }>();
    if (!origin || !origin.canonical_product_id || origin.stock !== 0
      || origin.merchant_product_stock !== 0 || origin.open_stockout_episode_count !== 1
      || origin.status !== "active" || origin.deleted_at !== null
      || origin.verification_status !== "verified" || !origin.manufacturing_year
      || origin.fulfilled_sales < 3 || origin.route_count >= 3) {
      return { candidates: [] as Array<{id:string;title:string;price_minor:number;currency:string;stock:number}> };
    }
    const rows = await db.prepare(
      `SELECT p.id,p.title,p.price_minor,p.currency,p.stock
       FROM products p
       JOIN users receiver_owner ON receiver_owner.id=p.owner_id AND receiver_owner.role='merchant'
       WHERE p.canonical_product_id=? AND p.owner_id<>?
         AND p.stock>0 AND p.status='active'
         AND p.deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM stockout_referral_routes r
           WHERE r.original_product_id=? AND r.receiving_merchant_id=p.owner_id
         )
       ORDER BY p.owner_id,p.created_at DESC LIMIT 100`,
    ).bind(origin.canonical_product_id,actor.id,origin.id).all<{
      id:string;title:string;price_minor:number;currency:string;stock:number;
    }>();
    return { candidates: rows.results ?? [] };
  });



/** Read only route records in which the signed-in merchant is an origin or recipient. */
export const listMyStockoutReferrals = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  if (!actor || actor.role !== "merchant") {
    return { routes: [] as Array<{
      id:string; original_product_title:string; original_merchant_name:string;
      receiving_product_title:string; receiving_merchant_name:string;
      attempt_no:number; route_status:string; created_at:string;
      direction:"origin"|"recipient";
    }> };
  }
  const rows = await requireDb().prepare(
    `SELECT r.id,origin.title AS original_product_title,
            original_merchant.full_name AS original_merchant_name,
            receiver.title AS receiving_product_title,
            receiving_merchant.full_name AS receiving_merchant_name,
            r.attempt_no,r.route_status,r.created_at,
            CASE WHEN r.original_merchant_id=? THEN 'origin' ELSE 'recipient' END AS direction
     FROM stockout_referral_routes r
     JOIN products origin ON origin.id=r.original_product_id
     JOIN users original_merchant ON original_merchant.id=r.original_merchant_id
     JOIN products receiver ON receiver.id=r.receiving_product_id
     JOIN users receiving_merchant ON receiving_merchant.id=r.receiving_merchant_id
     WHERE r.original_merchant_id=? OR r.receiving_merchant_id=?
     ORDER BY r.created_at DESC,r.attempt_no DESC LIMIT 50`,
  ).bind(actor.id,actor.id,actor.id).all<{
    id:string; original_product_title:string; original_merchant_name:string;
    receiving_product_title:string; receiving_merchant_name:string;
    attempt_no:number; route_status:string; created_at:string;
    direction:"origin"|"recipient";
  }>();
  return { routes: rows.results ?? [] };
});

/** Read only the signed-in merchant's own durable notifications. */
export const listMyNotifications = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  if (!actor) return { notifications: [] as Array<{
    id:string; kind:string; route_id:string; title:string; message:string;
    created_at:string; read_at:string|null;
  }> };
  const rows = await requireDb().prepare(
    "SELECT id,kind,route_id,title,message,created_at,read_at FROM user_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100",
  ).bind(actor.id).all<{
    id:string; kind:string; route_id:string; title:string; message:string;
    created_at:string; read_at:string|null;
  }>();
  return { notifications: rows.results ?? [] };
});

/** Mark a notification read only when it belongs to the signed-in user. */
export const markMyNotificationRead = createServerFn({ method: "POST" })
  .validator(z.object({ notificationId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const actor = await currentUser();
    if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
    const result = await requireDb().prepare(
      "UPDATE user_notifications SET read_at=COALESCE(read_at,datetime('now')) WHERE id=? AND user_id=?",
    ).bind(data.notificationId,actor.id).run();
    if (!result.meta.changes) return { ok: false as const, message: "الإشعار غير موجود أو لا يتبع حسابك." };
    return { ok: true as const };
  });


/**
 * Read the authenticated customer's display-only currency preference.
 * NULL explicitly means: show the original merchant-listed price only.
 */
export const getMyDisplayCurrencyPreference = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const actor = await currentUser();
  if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
  if (actor.role !== "customer") {
    return { ok: false as const, message: "تفضيل عملة العرض متاح لحسابات العملاء فقط." };
  }
  const row = await requireDb().prepare(
    "SELECT customer_display_currency FROM users WHERE id=? AND role='customer' LIMIT 1",
  ).bind(actor.id).first<{ customer_display_currency: string | null }>();
  if (!row) return { ok: false as const, message: "تعذر العثور على حساب العميل." };
  return { ok: true as const, displayCurrency: row.customer_display_currency };
});

/**
 * Persist only a customer-facing display preference. It is never a deal,
 * checkout, collection, settlement, commission, ledger or payout currency.
 */
export const setMyDisplayCurrencyPreference = createServerFn({ method: "POST" })
  .validator(z.object({ displayCurrency: z.string().length(3).nullable() }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const actor = await currentUser();
    if (!actor) return { ok: false as const, message: "سجّل الدخول أولًا." };
    if (actor.role !== "customer") {
      return { ok: false as const, message: "تفضيل عملة العرض متاح لحسابات العملاء فقط." };
    }
    if (data.displayCurrency !== null && !isCustomerDisplayCurrency(data.displayCurrency)) {
      return { ok: false as const, message: "عملة العرض غير مدعومة. اختر عملة من القائمة المعتمدة." };
    }
    const db = requireDb();
    const result = await db.prepare(
      "UPDATE users SET customer_display_currency=? WHERE id=? AND role='customer'",
    ).bind(data.displayCurrency, actor.id).run();
    if (!result.meta.changes) {
      return { ok: false as const, message: "تعذر حفظ تفضيل عملة العرض لهذا الحساب." };
    }
    return { ok: true as const, displayCurrency: data.displayCurrency };
  });


function compareCanonicalPositiveIntegerText(left: string, right: string): number {
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  return left === right ? 0 : left < right ? -1 : 1;
}

type BudgetSurplusCorrectionSource = {
  id: string;
  allocation_id: string;
  component_key: string;
  amount_text: string;
  currency: string;
};

async function loadBudgetSurplusCorrectionSource(
  db: ReturnType<typeof requireDb>,
  sourceKind: "cash_minor" | "tahawy",
  sourceEntryId: string,
): Promise<BudgetSurplusCorrectionSource | null> {
  if (sourceKind === "cash_minor") {
    return await db.prepare(
      "SELECT id,allocation_id,bucket_key AS component_key,CAST(amount_minor AS TEXT) AS amount_text,currency FROM budget_surplus_entries WHERE id=? LIMIT 1",
    ).bind(sourceEntryId).first<BudgetSurplusCorrectionSource>();
  }
  return await db.prepare(
    "SELECT id,allocation_id,component_key,amount_tahawy AS amount_text,currency FROM budget_surplus_tahawy_entries WHERE id=? LIMIT 1",
  ).bind(sourceEntryId).first<BudgetSurplusCorrectionSource>();
}

/**
 * A signed-in non-owner may submit a correction request for review. This only
 * creates an immutable request; it never changes the surplus balance. The
 * configured project owner is the independent approver and final executor.
 */
export const requestMyBudgetSurplusCorrection = createServerFn({ method: "POST" })
  .validator(z.object({
    sourceKind: z.enum(["cash_minor", "tahawy"]),
    sourceEntryId: z.string().trim().min(1).max(128),
    correctionAmountText: z.string().min(1).max(120).regex(/^[1-9][0-9]*$/),
    requestReason: z.string().trim().min(10).max(500),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const actor = await currentUser();
    if (!actor) return { ok: false as const, code: "unauthenticated" as const, message: "سجّل الدخول لتقديم طلب تصحيح." };
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!ownerId) return { ok: false as const, code: "unavailable" as const, message: "تعذر التحقق من صاحب المشروع؛ أوقف النظام طلب التصحيح." };
    if (actor.id === ownerId) {
      return { ok: false as const, code: "independent_requester_required" as const, message: "يجب أن يصدر طلب التصحيح من حساب مستقل عن صاحب المشروع حتى يتمكن صاحب المشروع من اعتماده بصورة مستقلة." };
    }

    const db = requireDb();
    const prior = await db.prepare(
      "SELECT c.id,c.source_kind,c.source_entry_id,c.correction_amount_text,c.requester_user_id,c.request_reason,CASE WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a JOIN budget_surplus_correction_events e ON e.case_id=a.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text WHERE a.case_id=c.id) THEN 'reversed' WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a WHERE a.case_id=c.id) THEN 'approved' ELSE 'requested' END AS status FROM budget_surplus_correction_cases c WHERE c.idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{
      id:string;source_kind:string;source_entry_id:string;correction_amount_text:string;
      requester_user_id:string;request_reason:string;status:"requested"|"approved"|"reversed";
    }>();
    if (prior) {
      if (prior.requester_user_id !== actor.id || prior.source_kind !== data.sourceKind ||
          prior.source_entry_id !== data.sourceEntryId || prior.correction_amount_text !== data.correctionAmountText ||
          prior.request_reason !== data.requestReason) {
        return { ok: false as const, code: "idempotency_conflict" as const, message: "مفتاح الطلب مستخدم لطلب تصحيح مختلف." };
      }
      return { ok: true as const, replayed: true, caseId: prior.id, status: prior.status };
    }

    const attempts = await incrementRateLimit(db, "budget-surplus-correction-request:" + actor.id);
    if (attempts > 5) return { ok: false as const, code: "rate_limited" as const, message: "تم تجاوز عدد طلبات التصحيح المسموح بها مؤقتًا." };

    const source = await loadBudgetSurplusCorrectionSource(db, data.sourceKind, data.sourceEntryId);
    if (!source || !/^[1-9][0-9]*$/.test(source.amount_text) ||
        compareCanonicalPositiveIntegerText(data.correctionAmountText, source.amount_text) > 0) {
      return { ok: false as const, code: "invalid_source_or_amount" as const, message: "القيد الأصلي غير موجود أو أن مبلغ التصحيح يتجاوز قيمته الأصلية." };
    }

    const caseId = uuid();
    try {
      await db.batch([
        db.prepare(
          "INSERT INTO budget_surplus_correction_cases (id,source_kind,source_entry_id,allocation_id,component_key,currency,source_amount_text,correction_amount_text,requester_user_id,request_reason,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        ).bind(caseId,data.sourceKind,source.id,source.allocation_id,source.component_key,source.currency,source.amount_text,data.correctionAmountText,actor.id,data.requestReason,data.idempotencyKey),
        db.prepare(
          "INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES (?,?,'requested',?)",
        ).bind(uuid(),caseId,actor.id),
      ]);
    } catch {
      const replay = await db.prepare(
        "SELECT c.id,c.source_kind,c.source_entry_id,c.correction_amount_text,c.requester_user_id,c.request_reason,CASE WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a JOIN budget_surplus_correction_events e ON e.case_id=a.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text WHERE a.case_id=c.id) THEN 'reversed' WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a WHERE a.case_id=c.id) THEN 'approved' ELSE 'requested' END AS status FROM budget_surplus_correction_cases c WHERE c.idempotency_key=? LIMIT 1",
      ).bind(data.idempotencyKey).first<{
        id:string;source_kind:string;source_entry_id:string;correction_amount_text:string;
        requester_user_id:string;request_reason:string;status:"requested"|"approved"|"reversed";
      }>();
      if (replay && replay.requester_user_id===actor.id && replay.source_kind===data.sourceKind &&
          replay.source_entry_id===data.sourceEntryId && replay.correction_amount_text===data.correctionAmountText &&
          replay.request_reason===data.requestReason) {
        return { ok: true as const, replayed: true, caseId: replay.id, status: replay.status };
      }
      return { ok: false as const, code: "request_conflict" as const, message: "تعذر تسجيل الطلب بصورة مؤكدة؛ راجع سجل الطلبات قبل إعادة المحاولة." };
    }
    return { ok: true as const, replayed: false, caseId, status: "requested" as const };
  });

/**
 * Owner-only correction execution. Approval, linked reversal, and terminal
 * event are committed in one D1 batch. The original surplus row is untouched.
 */
export const approveOwnerBudgetSurplusCorrection = createServerFn({ method: "POST" })
  .validator(z.object({
    caseId: z.string().trim().min(1).max(128),
    approvalReason: z.string().trim().min(10).max(500),
    idempotencyKey: z.string().uuid(),
    confirmationPhrase: z.literal("اعتماد تصحيح فائض الميزانية"),
  }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok: false as const, code: "forbidden" as const, message: "اعتماد تصحيح فائض الميزانية متاح لصاحب المشروع فقط." };
    }
    const db = requireDb();
    const priorByKey = await db.prepare(
      "SELECT case_id,approver_user_id,approval_reason FROM budget_surplus_correction_approvals WHERE idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{case_id:string;approver_user_id:string;approval_reason:string}>();
    if (priorByKey) {
      if (priorByKey.case_id!==data.caseId || priorByKey.approver_user_id!==actor.id || priorByKey.approval_reason!==data.approvalReason) {
        return { ok: false as const, code: "idempotency_conflict" as const, message: "مفتاح الاعتماد مستخدم لعملية مختلفة." };
      }
      const completed = await db.prepare(
        "SELECT r.id FROM budget_surplus_correction_cases c JOIN budget_surplus_correction_approvals a ON a.case_id=c.id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id JOIN budget_surplus_correction_events e ON e.case_id=c.id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE c.id=? AND a.idempotency_key=? AND a.approver_user_id=? AND a.approval_reason=? AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text LIMIT 1",
      ).bind(data.caseId,data.idempotencyKey,actor.id,data.approvalReason).first<{id:string}>();
      return completed
        ? { ok: true as const, replayed: true, caseId: data.caseId, reversalId: completed.id }
        : { ok: false as const, code: "incomplete_prior_attempt" as const, message: "يوجد اعتماد سابق دون اكتمال مطابق للقيد الأصلي؛ يلزم تدقيق السجل قبل أي إعادة محاولة." };
    }

    const attempts = await incrementRateLimit(db, "budget-surplus-correction-approve:" + actor.id);
    if (attempts > 10) return { ok: false as const, code: "rate_limited" as const, message: "تم تجاوز عدد محاولات الاعتماد المسموح بها مؤقتًا." };

    const correction = await db.prepare(
      "SELECT id,source_kind,source_entry_id,allocation_id,component_key,currency,source_amount_text,correction_amount_text,requester_user_id FROM budget_surplus_correction_cases WHERE id=? LIMIT 1",
    ).bind(data.caseId).first<{
      id:string;source_kind:"cash_minor"|"tahawy";source_entry_id:string;allocation_id:string;
      component_key:string;currency:string;source_amount_text:string;correction_amount_text:string;requester_user_id:string;
    }>();
    if (!correction) return { ok: false as const, code: "not_found" as const, message: "طلب التصحيح غير موجود." };
    if (correction.requester_user_id===actor.id) {
      return { ok: false as const, code: "not_independent" as const, message: "لا يجوز لصاحب الطلب اعتماد طلبه." };
    }

    const existingApproval = await db.prepare(
      "SELECT id,approver_user_id,approval_reason,idempotency_key FROM budget_surplus_correction_approvals WHERE case_id=? LIMIT 1",
    ).bind(data.caseId).first<{id:string;approver_user_id:string;approval_reason:string;idempotency_key:string}>();
    if (existingApproval) {
      if (existingApproval.approver_user_id===actor.id && existingApproval.approval_reason===data.approvalReason && existingApproval.idempotency_key===data.idempotencyKey) {
        const reversal = await db.prepare(
          "SELECT r.id FROM budget_surplus_correction_cases c JOIN budget_surplus_correction_approvals a ON a.case_id=c.id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id JOIN budget_surplus_correction_events e ON e.case_id=c.id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE c.id=? AND a.approver_user_id=? AND a.approval_reason=? AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text LIMIT 1",
        ).bind(data.caseId,actor.id,data.approvalReason).first<{id:string}>();
        return reversal
          ? { ok: true as const, replayed: true, caseId: data.caseId, reversalId: reversal.id }
          : { ok: false as const, code: "incomplete_prior_attempt" as const, message: "يوجد اعتماد دون اكتمال مطابق للقيد الأصلي؛ يلزم تدقيق السجل." };
      }
      return { ok: false as const, code: "already_approved" as const, message: "طلب التصحيح سبق اعتماده بواسطة اعتماد مستقل آخر." };
    }

    const source = await loadBudgetSurplusCorrectionSource(db,correction.source_kind,correction.source_entry_id);
    if (!source || source.id!==correction.source_entry_id || source.allocation_id!==correction.allocation_id ||
        source.component_key!==correction.component_key || source.currency!==correction.currency ||
        source.amount_text!==correction.source_amount_text) {
      return { ok: false as const, code: "source_snapshot_changed" as const, message: "بيانات القيد الأصلي لا تطابق لقطة الطلب؛ أوقف الاعتماد." };
    }
    if (compareCanonicalPositiveIntegerText(correction.correction_amount_text,source.amount_text)>0) {
      return { ok: false as const, code: "amount_exceeds_source" as const, message: "مبلغ التصحيح يتجاوز القيمة الأصلية." };
    }

    const approvalId=uuid();
    const reversalId=uuid();
    try {
      await db.batch([
        db.prepare(
          "INSERT INTO budget_surplus_correction_approvals (id,case_id,approver_user_id,approval_reason,idempotency_key) VALUES (?,?,?,?,?)",
        ).bind(approvalId,data.caseId,actor.id,data.approvalReason,data.idempotencyKey),
        db.prepare(
          "INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES (?,?,'approved',?)",
        ).bind(uuid(),data.caseId,actor.id),
        db.prepare(
          "INSERT INTO budget_surplus_correction_reversal_entries (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
        ).bind(reversalId,data.caseId,correction.source_kind,correction.source_entry_id,correction.allocation_id,correction.component_key,correction.currency,correction.correction_amount_text,"budget-surplus-reversal:"+data.idempotencyKey),
        db.prepare(
          "INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES (?,?,'reversed',?)",
        ).bind(uuid(),data.caseId,actor.id),
      ]);
    } catch {
      const persisted = await db.prepare(
        "SELECT a.approver_user_id,a.approval_reason,a.idempotency_key AS approval_idempotency_key,r.id AS reversal_id,r.source_kind,r.source_entry_id,r.allocation_id,r.component_key,r.currency,r.amount_text,e.actor_user_id AS terminal_actor FROM budget_surplus_correction_approvals a JOIN budget_surplus_correction_reversal_entries r ON r.case_id=a.case_id JOIN budget_surplus_correction_events e ON e.case_id=a.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE a.case_id=? LIMIT 1",
      ).bind(data.caseId).first<{approver_user_id:string;approval_reason:string;approval_idempotency_key:string;reversal_id:string;source_kind:string;source_entry_id:string;allocation_id:string;component_key:string;currency:string;amount_text:string;terminal_actor:string}>();
      if (persisted && persisted.approver_user_id===actor.id && persisted.approval_reason===data.approvalReason && persisted.approval_idempotency_key===data.idempotencyKey && persisted.terminal_actor===actor.id && persisted.source_kind===correction.source_kind && persisted.source_entry_id===correction.source_entry_id && persisted.allocation_id===correction.allocation_id && persisted.component_key===correction.component_key && persisted.currency===correction.currency && persisted.amount_text===correction.correction_amount_text) {
        return { ok: true as const, replayed: true, caseId: data.caseId, reversalId: persisted.reversal_id };
      }
      return { ok: false as const, code: "approval_conflict" as const, message: "لم يمكن إثبات اكتمال الاعتماد والقيد العكسي؛ أوقف إعادة المحاولة لحين تدقيق السجل." };
    }
    const verified = await db.prepare(
      "SELECT r.id FROM budget_surplus_correction_reversal_entries r JOIN budget_surplus_correction_approvals a ON a.case_id=r.case_id JOIN budget_surplus_correction_events e ON e.case_id=r.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE r.case_id=? AND a.approver_user_id=? AND r.source_kind=? AND r.source_entry_id=? AND r.allocation_id=? AND r.component_key=? AND r.currency=? AND r.amount_text=? LIMIT 1",
    ).bind(data.caseId,actor.id,correction.source_kind,correction.source_entry_id,correction.allocation_id,correction.component_key,correction.currency,correction.correction_amount_text).first<{id:string}>();
    if (!verified) {
      return { ok: false as const, code: "verification_failed" as const, message: "تعذر التحقق من اكتمال القيد العكسي؛ يلزم تدقيق السجل قبل إعادة المحاولة." };
    }
    return { ok: true as const, replayed: false, caseId: data.caseId, reversalId: verified.id };
  });


/** Account-scoped read-only status for the authenticated correction requester. */
export const getMyBudgetSurplusCorrectionRequests = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const actor = await currentUser();
  if (!actor) {
    return { ok: false as const, code: "unauthenticated" as const, message: "سجّل الدخول لمتابعة طلبات تصحيح الفائض." };
  }
  const db = requireDb();
  const rows = await db.prepare(
    "SELECT c.id,c.source_kind,c.source_entry_id,c.component_key,c.currency,c.source_amount_text,c.correction_amount_text,c.request_reason,c.created_at,CASE WHEN r.id IS NOT NULL THEN 'reversed' WHEN a.id IS NOT NULL THEN 'approved' ELSE 'requested' END AS status,r.id AS reversal_id,r.amount_text AS reversed_amount_text FROM budget_surplus_correction_cases c LEFT JOIN budget_surplus_correction_approvals a ON a.case_id=c.id LEFT JOIN budget_surplus_correction_events e ON e.case_id=c.id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id LEFT JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text AND e.id IS NOT NULL WHERE c.requester_user_id=? ORDER BY c.created_at DESC,c.id DESC LIMIT 100"
  ).bind(actor.id).all<{
    id:string;source_kind:"cash_minor"|"tahawy";source_entry_id:string;component_key:string;
    currency:string;source_amount_text:string;correction_amount_text:string;request_reason:string;
    created_at:string;status:"requested"|"approved"|"reversed";
    reversal_id:string|null;reversed_amount_text:string|null;
  }>();
  return { ok: true as const, requests: rows.results ?? [] };
});

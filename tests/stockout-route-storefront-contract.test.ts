import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("storefront exposes only verified, available stockout route choices", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/route.functions.ts"), "utf8");
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");
  const episodeBinding = readFileSync(join(import.meta.dir, "../migrations/0390_bind_stockout_routes_to_stockout_episode.sql"), "utf8");

  expect(api).toContain("export const listPublicStockoutRouteOptions");
  expect(api).toContain("route_episode.id=r.stockout_episode_id");
  expect(api).toContain("next_episode.id=next.stockout_episode_id");
  expect(api).toContain("r.stockout_episode_id");
  expect(episodeBinding).toContain("stockout_episode_id TEXT REFERENCES merchant_product_stockout_episodes(id)");
  expect(episodeBinding).toContain("NEW.stockout_episode_id IS NOT OLD.stockout_episode_id");
  expect(episodeBinding).toContain("episode.id=NEW.stockout_episode_id");
  expect(episodeBinding).toContain("pending_order.status IN ('pending','accepted')");
  expect(episodeBinding).toContain("episode.id=NEW.stockout_episode_id");
  expect(episodeBinding).toContain("episode.status='open'");
  expect(episodeBinding).toContain("DROP TRIGGER IF EXISTS trg_stockout_route_chain_session_insert_guard");
  expect(episodeBinding).toContain("DROP TRIGGER IF EXISTS trg_stockout_route_chain_hop_insert_guard");
  expect(episodeBinding).toContain("DROP TRIGGER IF EXISTS trg_stockout_route_intent_journey_insert_guard");
  expect(episodeBinding).toContain("active_episode.id=active_route.stockout_episode_id");
  expect(episodeBinding).toContain("active_episode.status='open'");
  expect(episodeBinding).toContain("episode.id=r.stockout_episode_id");
  expect(episodeBinding).toContain("episode.id=route.stockout_episode_id");
  expect(episodeBinding).toContain("active_episode.id=active_route.stockout_episode_id");
  expect(api).toContain("receiving.stock>0");
  expect(api).toContain("c.verification_status='verified'");
  expect(api).toContain("origin.stock=0");
  expect(api).toContain("origin.status='active' AND origin.deleted_at IS NULL");
  expect(api).toContain("eligible.merchant_id=r.original_merchant_id");
  expect(api).toContain("eligible.status='fulfilled'");
  expect(api).toContain("eligible.canonical_product_id=r.canonical_product_id)>=3");
  expect(api).toContain("terminal.original_product_id=r.original_product_id");
  expect(api).toContain("terminal.route_status='listing_hidden'");
  expect(api).toContain("r.route_status IN ('restock_notified','listing_hidden')");
  expect(storefront).toContain("listPublicStockoutRouteOptions()");
  expect(storefront).toContain('name="stockoutRouteId"');
  expect(storefront).toContain("startStockoutRouteJourney(");
});

test("route-aware order retries must preserve the same route identity", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/order.functions.ts"), "utf8");

  expect(api).toContain("stockoutRouteId: z.string().trim().min(1).max(120).optional()");
  expect(api).toContain("matchesOrderPlacementRequest(prior, {");
  expect(api).toContain("matchesOrderPlacementRequest(concurrent, {");
  expect(api).toContain("stockoutRouteId: data.stockoutRouteId ?? null");
  expect(api).toContain("stockoutJourneyId: data.journeyId ?? null");
  expect(api).toContain("if (data.stockoutRouteId && !data.journeyId)");
  expect(api).toContain("يجب إنشاء رحلة موثقة والتحقق من جميع مراحل المسار قبل ربطه بالطلب.");
});


test("journey APIs isolate each traversal and restrict downstream appends to the intermediate merchant", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/route.functions.ts"), "utf8");
  const migration = readFileSync(join(import.meta.dir, "../migrations/0136_stockout_route_journey_sessions.sql"), "utf8");

  expect(api).toContain("export const startStockoutRouteJourney");
  expect(api).toContain("export const appendStockoutRouteJourneyHop");
  expect(api).toContain("actor.role !== \"merchant\"");
  expect(api).toContain("source.owner_id !== actor.id");
  expect(api).toContain("source.stock !== 0");
  expect(api).toContain("source.fulfilled_sales < 3");
  expect(api).toContain("eligible.merchant_id=source.owner_id");
  expect(api).toContain("eligible.status='fulfilled' AND eligible.canonical_product_id=source.canonical_product_id)>=3");
  expect(api).toContain("prior.receiving_product_id=r.original_product_id");
  expect(api).toContain("prior.receiving_merchant_id=r.original_merchant_id");
  expect(api).toContain("append_idempotency_key");
  expect(migration).toContain("UNIQUE (journey_id, predecessor_hop_id)");
  expect(migration).toContain("hop_index BETWEEN 1 AND 4");
  expect(migration).toContain("journey hops are immutable");
});


test("merchant dashboard exposes owner-only explicit restock with a stable retry key", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  const inventory = readFileSync(join(import.meta.dir, "../src/lib/api/inventory.functions.ts"), "utf8");

  expect(dashboard).toContain('import { restockMerchantProduct } from "@/lib/api/inventory.functions"');
  expect(dashboard).toContain('p.stock === 0 && p.status === "active"');
  expect(dashboard).toContain("restockMerchantProduct({ data: { productId, quantity, idempotencyKey } })");
  expect(dashboard).toContain("restockIdempotencyKeys[productId] ?? crypto.randomUUID()");
  expect(dashboard).toContain("Keep the same key and quantity after an uncertain response");
  expect(dashboard).toContain("إضافة مخزون وإغلاق حالة النفاد");
  expect(inventory).toContain('actor.role !== "merchant"');
  expect(inventory).toContain("product.owner_id !== actor.id");
  expect(inventory).toContain("merchant_product_restock_events");
  expect(inventory).toContain("episode.id=terminal.stockout_episode_id");
});


test("stockout route authentication is enforced before idempotency replay", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/order.functions.ts"), "utf8");
  expect(api).toContain("actor = await currentUser()");
  expect(api).toContain('const customerUserId = actor?.role === "customer" ? actor.id : null');
  // Guest checkout remains allowed; an authenticated non-customer role cannot
  // use a stockout route as a buyer, and the gate precedes idempotency replay.
  const routeAuthGate = api.indexOf('if (data.stockoutRouteId && actor && actor.role !== "customer")');
  const idempotencyLookup = api.indexOf("const prior = await (async () => {");
  expect(routeAuthGate).toBeGreaterThanOrEqual(0);
  expect(idempotencyLookup).toBeGreaterThanOrEqual(0);
  expect(routeAuthGate).toBeLessThan(idempotencyLookup);
});


test("stockout referral creation is merchant-and-IP rate limited without blocking idempotent replay", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/route.functions.ts"), "utf8");
  const start = api.indexOf("export const createStockoutReferral");
  const end = api.indexOf("export const startStockoutRouteJourney", start);
  const branch = api.slice(start, end);
  const replay = branch.indexOf("if (existing)");
  const limiter = branch.indexOf('digestKey("stockout-referral-create:" + actor.id + ":" + ip)');
  const originRead = branch.indexOf("const origin = await db.prepare(");
  const routeInsert = branch.indexOf("INSERT INTO stockout_referral_routes");
  expect(branch).toContain("requestIp()");
  expect(branch).toContain("incrementRateLimit(db, rateKey) > 10");
  expect(replay).toBeGreaterThanOrEqual(0);
  expect(limiter).toBeGreaterThan(replay);
  expect(originRead).toBeGreaterThan(limiter);
  expect(routeInsert).toBeGreaterThan(limiter);
  expect(branch).toContain("requireSameOriginRequest()");
  expect(branch).toContain('actor.role !== "merchant"');
});


test("stockout journey start and hop retries reconcile before consuming rate-limit capacity", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/route.functions.ts"), "utf8");
  const start = api.indexOf("export const startStockoutRouteJourney");
  const append = api.indexOf("export const appendStockoutRouteJourneyHop", start);
  const candidates = api.indexOf("export const listStockoutReferralCandidates", append);
  const startBranch = api.slice(start, append);
  const appendBranch = api.slice(append, candidates);
  const startReplay = startBranch.indexOf("if (existing)");
  const startLimiter = startBranch.indexOf('digestKey("stockout-journey-start:" + ip)');
  const appendReplay = appendBranch.indexOf("if (replay)");
  const appendLimiter = appendBranch.indexOf('digestKey("stockout-journey-hop:" + actor.id + ":" + ip)');
  expect(startReplay).toBeGreaterThanOrEqual(0);
  expect(startLimiter).toBeGreaterThan(startReplay);
  expect(appendReplay).toBeGreaterThanOrEqual(0);
  expect(appendLimiter).toBeGreaterThan(appendReplay);
  expect(startBranch).toContain("rateCount = await incrementRateLimit(db, rateKey)");
  expect(startBranch).toContain("if (rateCount > 30)");
  expect(appendBranch).toContain("incrementRateLimit(db, rateKey) > 30");
});

test("stockout candidate enumeration is merchant-and-IP rate limited before expensive reads", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/route.functions.ts"), "utf8");
  const start = api.indexOf("export const listStockoutReferralCandidates");
  const end = api.indexOf("export const listMyStockoutReferrals", start);
  const branch = api.slice(start, end);
  const auth = branch.indexOf('actor.role !== "merchant"');
  const limiter = branch.indexOf('digestKey("stockout-candidate-list:" + actor.id + ":" + ip)');
  const originRead = branch.indexOf("const origin = await db.prepare(");
  expect(branch).toContain("requireSameOriginRequest()");
  expect(branch).toContain("requestIp()");
  expect(branch).toContain("incrementRateLimit(db, rateKey) > 60");
  expect(auth).toBeGreaterThanOrEqual(0);
  expect(limiter).toBeGreaterThan(auth);
  expect(originRead).toBeGreaterThan(limiter);
});


test("stockout route attempts are counted once per original listing across restock episodes", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/route.functions.ts"), "utf8");
  const createStart = api.indexOf("export const createStockoutReferral");
  const createEnd = api.indexOf("export const startStockoutRouteJourney", createStart);
  const createBranch = api.slice(createStart, createEnd);
  const previousStart = createBranch.indexOf("const previous = await db.prepare(");
  const previousEnd = createBranch.indexOf("const attemptNo", previousStart);
  const previousQuery = createBranch.slice(previousStart, previousEnd);

  const candidateStart = api.indexOf("export const listStockoutReferralCandidates");
  const candidateEnd = api.indexOf("export const listMyStockoutReferrals", candidateStart);
  const candidateBranch = api.slice(candidateStart, candidateEnd);

  expect(previousQuery).toContain("WHERE original_product_id=?");
  expect(previousQuery).toContain(".bind(origin.id)");
  expect(previousQuery).not.toContain("stockout_episode_id");
  expect(candidateBranch).toContain("WHERE r.original_product_id=p.id) AS route_count");
  expect(candidateBranch).toContain("origin.route_count >= 3");
  expect(candidateBranch).not.toContain("open_episode_route_count");
  expect(createBranch).toContain("origin.open_stockout_episode_id");
  expect(createBranch).toContain("stockout_episode_id");
});

test("merchant restock reconciles idempotent replay before applying its IP throttle", () => {
  const api = readFileSync(join(import.meta.dir, "../src/lib/api/inventory.functions.ts"), "utf8");
  const replay = api.indexOf("if (existing)");
  const limiter = api.indexOf('digestKey("merchant-restock:" + actor.id + ":" + ip)');
  const productRead = api.indexOf("product = await db.prepare(");
  const stockWrite = api.indexOf("UPDATE products SET stock=stock+?");
  expect(api).toContain("requireSameOriginRequest()");
  expect(api).toContain('actor.role !== "merchant"');
  expect(api).toContain("requestIp()");
  expect(api).toContain("incrementRateLimit(db, rateKey) > 30");
  expect(replay).toBeGreaterThanOrEqual(0);
  expect(limiter).toBeGreaterThan(replay);
  expect(productRead).toBeGreaterThan(limiter);
  expect(stockWrite).toBeGreaterThan(limiter);
});

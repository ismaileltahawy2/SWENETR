import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0295_automatic_partial_order_cancellation.sql", import.meta.url), "utf8");
const snapshotlessMigration = readFileSync(new URL("../migrations/0307_snapshotless_order_partial_cancellation.sql", import.meta.url), "utf8");
const zeroSentinelMigration = readFileSync(new URL("../migrations/0316_closed_commission_gate_uses_zero_basis_sentinel.sql", import.meta.url), "utf8");
const api = readFileSync(new URL("../src/lib/api/order-partial-cancellation.functions.ts", import.meta.url), "utf8");
const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
const fullCancellation = readFileSync(new URL("../src/lib/api/order-cancellation.functions.ts", import.meta.url), "utf8");
const customerApi = readFileSync(new URL("../src/lib/api/customer-orders.functions.ts", import.meta.url), "utf8");
const merchantApi = readFileSync(new URL("../src/lib/api/merchant-dashboard.functions.ts", import.meta.url), "utf8");
const customerUi = readFileSync(new URL("../src/routes/account.tsx", import.meta.url), "utf8");
const merchantUi = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
const nonAllocatingMinorProjectionMigration = readFileSync(new URL("../migrations/0349_non_allocating_minor_payer_projections.sql", import.meta.url), "utf8");
const legacyProjectionCompatibilityMigration = readFileSync(new URL("../migrations/0351_preserve_legacy_shared_payer_projection_cancellation.sql", import.meta.url), "utf8");
const nonAllocatingAdjustmentProjectionMigration = readFileSync(new URL("../migrations/0353_non_allocating_partial_cancellation_projection_constraints.sql", import.meta.url), "utf8");
const splitTahawyPayerGuardMigration = readFileSync(new URL("../migrations/0396_split_partial_cancellation_tahawy_payer_guard.sql", import.meta.url), "utf8");
const d1SmokeScript = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");
const httpRpcScript = readFileSync(new URL("../scripts/test-http-rpc-security.mjs", import.meta.url), "utf8");

test("partial cancellation schema is append-only, actor-bound, idempotent and pre-fulfillment only", () => {
  expect(migration).toContain("CREATE TABLE order_quantity_adjustments");
  expect(migration).toContain("UNIQUE(order_id,sequence_number)");
  expect(migration).toContain("idempotency_key TEXT NOT NULL UNIQUE");
  expect(migration).toContain("NEW.sequence_number=COALESCE");
  expect(migration).toContain("o.status IN ('pending','accepted')");
  expect(migration).toContain("o.customer_user_id=NEW.actor_user_id");
  expect(migration).toContain("o.merchant_id=NEW.actor_user_id");
  expect(migration).toContain("NOT EXISTS(SELECT 1 FROM commission_pending_vault");
  expect(migration).toContain("NOT EXISTS(SELECT 1 FROM commission_allocations");
  expect(migration).toContain("s.status='order_pending'");
  expect(migration).toContain("CREATE TRIGGER trg_order_quantity_adjustment_no_update");
  expect(migration).toContain("CREATE TRIGGER trg_order_quantity_adjustment_no_delete");
});

test("gate-closed snapshotless orders retain partial-cancellation rights with zero commission deltas", () => {
  expect(snapshotlessMigration).toContain("DROP TRIGGER IF EXISTS trg_order_quantity_adjustment_insert_guard");
  expect(snapshotlessMigration).toContain("o.commission_snapshot_required=0");
  expect(snapshotlessMigration).toContain("o.commission_basis_minor IS NULL");
  expect(snapshotlessMigration).toContain("NEW.original_gross_minor=o.total_minor");
  expect(snapshotlessMigration).toContain("NEW.original_commission_minor=0");
  expect(snapshotlessMigration).toContain("NEW.remaining_commission_minor=0");
  expect(snapshotlessMigration).toContain("NEW.cancelled_commission_minor=0");
  expect(snapshotlessMigration).toContain("NEW.payer_rule_version IS NULL");
  expect(snapshotlessMigration).toContain("NEW.original_payer_commission_total_tahawy IS NULL");
  expect(zeroSentinelMigration).toContain("o.commission_basis_minor IS 0");
  expect(zeroSentinelMigration).toContain("o.referral_tree_rule_version IS 'registration-tree-v1-child-double-parent'");
  expect(zeroSentinelMigration).toContain("o.referral_distribution_policy_version IS 'referral-distribution-v1-customer-tree-channel-fallback'");
  expect(api).toContain("const hasLegacySnapshotlessProvenance = order.commission_basis_minor === null");
  expect(api).toContain("&& order.referral_tree_rule_version === null");
  expect(api).toContain("&& order.referral_distribution_policy_version === null");
  expect(api).toContain("const hasCurrentSnapshotlessProvenance = order.commission_basis_minor === 0");
  expect(api).toContain("&& order.referral_tree_rule_version === REGISTRATION_TREE_RULE_V1");
  expect(api).toContain("&& order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V1");
  expect(api).toContain("(hasLegacySnapshotlessProvenance || hasCurrentSnapshotlessProvenance)");
  expect(api).toContain("const snapshotlessOrder = order.commission_snapshot_required === 0 && commissionSnapshotFieldsAreEmpty");
  expect(api).toContain("if (snapshotlessOrder)");
  expect(api).toContain("originalCommissionMinor:0,remainingCommissionMinor:0,cancelledCommissionMinor:0");
});

test("partial cancellation records exact incremental and cumulative commission deltas", () => {
  expect(migration).toContain("adjustment_cancelled_commission_minor");
  expect(migration).toContain("adjustment_cancelled_buyer_commission_minor");
  expect(migration).toContain("adjustment_cancelled_seller_commission_minor");
  expect(migration).toContain("NEW.remaining_commission_minor=CAST((NEW.remaining_gross_minor*250+5000)/10000 AS INTEGER)");
  expect(migration).toContain("NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor");
  expect(migration).toContain("NEW.remaining_quantity>0");
  expect(migration).toContain("EXISTS (SELECT 1 FROM commission_allocations a");
  expect(migration).toContain("OR EXISTS (");
});

test("new shared-payer minor projections never allocate an indivisible unit to either payer", () => {
  expect(nonAllocatingMinorProjectionMigration).toContain("NEW.buyer_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)");
  expect(nonAllocatingMinorProjectionMigration).toContain("NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)");
  expect(nonAllocatingMinorProjectionMigration).not.toContain("(NEW.commission_total_minor+1)/2");
  expect(nonAllocatingMinorProjectionMigration).toContain("NEW.adjustment_cancelled_buyer_commission_minor=CASE");
  expect(nonAllocatingMinorProjectionMigration).toContain("CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER)");
  expect(nonAllocatingMinorProjectionMigration).toContain("NEW.cancelled_buyer_commission_minor=CASE");
  expect(nonAllocatingMinorProjectionMigration).toContain("CAST(NEW.cancelled_commission_minor/2 AS INTEGER)");
  expect(nonAllocatingMinorProjectionMigration).toContain("DROP TRIGGER IF EXISTS trg_orders_idempotent_insert_requires_shared_snapshot");
  expect(nonAllocatingMinorProjectionMigration).toContain("DROP TRIGGER IF EXISTS trg_orders_validate_commission_snapshot_activation_guard_03");
  expect(legacyProjectionCompatibilityMigration).toContain("o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL");
  expect(legacyProjectionCompatibilityMigration).toContain("o.buyer_commission_minor-NEW.remaining_buyer_commission_minor");
  expect(legacyProjectionCompatibilityMigration).toContain("o.seller_commission_minor-NEW.remaining_seller_commission_minor");
  expect(legacyProjectionCompatibilityMigration).toContain("CAST((NEW.remaining_commission_minor+1)/2 AS INTEGER)");
  expect(legacyProjectionCompatibilityMigration).toContain("ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END");
  expect(legacyProjectionCompatibilityMigration).toContain("ELSE CAST(NEW.adjustment_cancelled_commission_minor/2 AS INTEGER) END");
  expect(legacyProjectionCompatibilityMigration).toContain("ELSE CAST(NEW.cancelled_commission_minor/2 AS INTEGER) END");
  expect(legacyProjectionCompatibilityMigration).toContain("ELSE CAST(NEW.remaining_commission_minor/2 AS INTEGER) END");
  expect(d1SmokeScript).toContain("trg_orders_idempotent_insert_requires_shared_snapshot");
  expect(d1SmokeScript).toContain("trg_orders_validate_commission_snapshot_activation_guard_03");
  expect(d1SmokeScript).toContain("trg_order_quantity_adjustment_commission_math_required_guard_01");
  expect(d1SmokeScript).toContain("trg_order_quantity_adjustment_commission_math_required_guard_02");
  expect(d1SmokeScript).toContain("legacy ceil payer projection remains");
});

test("partial cancellation preserves the unallocated minor-unit remainder instead of assigning it to either payer", () => {
  for (const constraint of [
    "original_commission_minor-original_buyer_commission_minor-original_seller_commission_minor BETWEEN 0 AND 1",
    "remaining_commission_minor-remaining_buyer_commission_minor-remaining_seller_commission_minor BETWEEN 0 AND 1",
    "adjustment_cancelled_commission_minor-adjustment_cancelled_buyer_commission_minor-adjustment_cancelled_seller_commission_minor BETWEEN 0 AND 1",
    "cancelled_commission_minor-cancelled_buyer_commission_minor-cancelled_seller_commission_minor BETWEEN 0 AND 1",
  ]) expect(nonAllocatingAdjustmentProjectionMigration).toContain(constraint);

  expect(api).toContain("const legacyAsymmetricSharedProjection=order.commission_policy_version===\"commission-policy-v5-ordinary-250bp-shared-payers\"");
  expect(api).toContain("? previousRevision.remainingBuyerCommissionMinor-revised.remainingBuyerCommissionMinor");
  expect(api).toContain("? previousRevision.remainingSellerCommissionMinor-revised.remainingSellerCommissionMinor");
  expect(api).toContain(": Math.floor(adjustmentCancelledCommissionMinor/2)");
  expect(api).toContain("const adjustmentCancelledSellerCommissionMinor=snapshotlessOrder||legacyBuyerPaidProjection");
});

test("customer and merchant identity are derived from the authenticated server session", () => {
  expect(api).toContain("let actor: Awaited<ReturnType<typeof currentUser>>");
  expect(api).toContain("actor=await currentUser()");
  expect(api).toContain("actor.role!==\"customer\" && actor.role!==\"merchant\"");
  expect(api).toContain("customer_user_id=?");
  expect(api).toContain("merchant_id=?");
  expect(api).toContain("idempotencyKey:z.string()");
  expect(api).toContain("await db.batch([");
  expect(api).toContain("UPDATE products SET stock=stock+?");
  expect(api).toContain("event_type='partially_cancelled'");
  expect(api).toContain("e.actor_user_id=a.actor_user_id");
  expect(api).toContain("prior=await findCommittedReplay(db,data.idempotencyKey)");
  expect(api).toContain("تعذر التحقق من سجل الإلغاء السابق");
  expect(api).toContain("تعذر تأكيد نتيجة الإلغاء الجزئي بعد تعثر الدفعة");
  expect(api).toContain("try { replay=await findCommittedReplay(db,data.idempotencyKey); } catch");
});

test("fulfillment derives the remaining quantity and commission from immutable adjustments", () => {
  expect(fulfillment).toContain("ORDER BY sequence_number ASC");
  expect(fulfillment).toContain("const snapshotlessActivationExists = activationEvent?.count === 1");
  expect(fulfillment).toContain("if (!snapshotlessActivationExists) throw new Error(\"TAHAWY adjustment evidence is missing without a snapshotless activation event\")");
  expect(fulfillment).toContain("const hasUnversionedTahawyPayerData = order.commission_payer_tahawy_rule_version === null");
  expect(fulfillment).toContain("if (hasUnversionedTahawyPayerData)");
  expect(fulfillment).toContain("const hasPersistedTahawyAdjustment = [");
  expect(fulfillment).toContain("adjustment.payer_rule_version,adjustment.original_payer_commission_total_tahawy");
  expect(api).toContain("const hasUnversionedTahawyPayerData = order.commission_payer_tahawy_rule_version === null");
  expect(api).toContain("if (hasUnversionedTahawyPayerData)");
  expect(fulfillment).toContain("reviseBuyerPaidCommissionOrderSnapshot");
  expect(api).toContain("commissionPayerTahawyRuleVersion:order.commission_payer_tahawy_rule_version");
  expect(fulfillment).toContain("commissionPayerTahawyRuleVersion:order.commission_payer_tahawy_rule_version");
  expect(fulfillment).toContain("quantityAdjustmentEvidenceSha256");
  expect(fulfillment).toContain("originalQuantity:originalOrderQuantity");
  expect(fulfillment).toContain("quantityAdjustmentIds:quantityAdjustments.map");
});

test("customer and merchant order projections expose remaining quantity and financial values", () => {
  expect(customerApi).toContain("AS remaining_quantity");
  expect(customerApi).toContain("AS remaining_buyer_commission_minor");
  expect(merchantApi).toContain("AS remaining_quantity");
  expect(merchantApi).toContain("AS remaining_seller_net_minor");
  expect(fullCancellation).toContain("o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)");
  expect(customerUi).toContain("partiallyCancelOrder");
  expect(merchantUi).toContain("partiallyCancelOrder");
  expect(merchantUi).toContain("async function refreshDashboard(): Promise<boolean>");
  const merchantHandler = merchantUi.slice(
    merchantUi.indexOf("async function partiallyCancelMerchantOrder"),
    merchantUi.indexOf("async function loadReferralCandidates"),
  );
  expect(merchantHandler).toContain("const refreshed = await refresh();");
  expect(merchantHandler.indexOf("if (!refreshed)"))
    .toBeLessThan(merchantHandler.indexOf("delete next[orderId]"));
  const customerHandler = customerUi.slice(
    customerUi.indexOf("async function submitPartialCancellation"),
    customerUi.indexOf("async function requestGuestClaim"),
  );
  expect(customerHandler).toContain("if (!refreshed.ok)");
  expect(customerHandler.indexOf("if (!refreshed.ok)"))
    .toBeLessThan(customerHandler.indexOf("delete next[orderId]"));
});

test("adjustment events are bound to the exact immutable actor and order", () => {
  expect(migration).toContain("ALTER TABLE order_events ADD COLUMN quantity_adjustment_id TEXT REFERENCES order_quantity_adjustments(id)");
  expect(migration).toContain("CREATE UNIQUE INDEX idx_order_events_quantity_adjustment");
  expect(migration).toContain("a.order_id=NEW.order_id");
  expect(migration).toContain("a.actor_user_id=NEW.actor_user_id");
  expect(migration).toContain("NEW.event_type='partially_cancelled'");
});

test("pending-vault evidence binds the complete ordered adjustment set and effective line", () => {
  expect(migration).toContain("quantityAdjustmentIds");
  expect(migration).toContain("quantityAdjustmentsSha256");
  expect(migration).toContain("json_array_length(json_extract(NEW.payload_json,'$.snapshot.quantityAdjustmentIds'))");
  expect(migration).toContain("CAST(j.key AS INTEGER)=a.sequence_number-1");
  expect(migration).toContain("json_extract(NEW.payload_json,'$.snapshot.quantity') IS o.quantity-COALESCE");
  expect(migration).toContain("json_extract(NEW.payload_json,'$.snapshot.grossMinor') IS NEW.gross_minor");
  expect(migration).toContain("NOT EXISTS(SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id)");
});

test("partial cancellation writes are atomic and never rewrite the original order snapshot", () => {
  expect(api).toContain("await db.batch([");
  expect(api).toContain("INSERT INTO order_quantity_adjustments");
  expect(api).toContain("UPDATE products SET stock=stock+?");
  expect(api).toContain("event_type='partially_cancelled'");
  expect(api).toContain("partial_adjustment_insert_guard");
  expect(api).toContain("partial_stock_restore_guard");
  expect(api).toContain("partial_event_guard");
  expect(api).not.toContain("UPDATE orders SET quantity=");
  expect(api).not.toContain("UPDATE orders SET total_minor=");
});

test("failed conditional writes force the whole D1 batch to roll back through NOT NULL sentinels", () => {
  const schema = readFileSync(new URL("../migrations/0002_commerce_core.sql", import.meta.url), "utf8");
  expect(schema).toMatch(/CREATE TABLE IF NOT EXISTS order_events \([\s\S]*?order_id TEXT NOT NULL REFERENCES orders\(id\)/);
  expect(api).toContain("SELECT ?,NULL,'partial_adjustment_insert_guard'");
  expect(api).toContain("SELECT ?,NULL,'partial_stock_restore_guard'");
  expect(api).toContain("SELECT ?,NULL,'partial_event_guard'");
  expect(api).toContain("WHERE changes()<>1");
  expect(fullCancellation).toContain("SELECT ?,NULL,'cancellation_guard'");
  expect(fullCancellation).toContain("WHERE NOT EXISTS");
});

test("fulfilled-order gate accepts the effective pending-vault snapshot but preserves legacy allocation evidence", () => {
  expect(migration).toContain("DROP TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot");
  expect(migration).toContain("v.gross_minor=NEW.unit_price_minor*(NEW.quantity-COALESCE");
  expect(migration).toContain("v.buyer_payable_total_minor=v.gross_minor+v.buyer_commission_minor");
  expect(migration).toContain("v.seller_net_minor=v.gross_minor-v.seller_commission_minor");
  expect(migration).toContain("a.gross_minor=NEW.commission_basis_minor");
});


const pendingVaultTriggerBody = (name: string) => {
  const start = migration.indexOf(`CREATE TRIGGER ${name}`);
  const end = migration.indexOf("END;", start);
  return start >= 0 && end > start ? migration.slice(start, end + 4) : "";
};

test("pending-vault effective snapshot proof is split across bounded independent guards", () => {
  for (const name of [
    "trg_commission_pending_vault_insert_guard",
    "trg_commission_pending_vault_quantity_adjustment_snapshot_guard",
    "trg_commission_pending_vault_payload_pricing_guard",
    "trg_commission_pending_vault_payload_payer_guard",
    "trg_commission_pending_vault_payload_amounts_guard",
    "trg_commission_pending_vault_no_posted_allocation_guard",
  ]) {
    expect(pendingVaultTriggerBody(name).length).toBeGreaterThan(0);
  }

  const base = pendingVaultTriggerBody("trg_commission_pending_vault_insert_guard");
  expect(base).toContain("NEW.gross_minor=o.unit_price_minor*");
  expect(base).toContain("NEW.commission_total_minor=CAST((NEW.gross_minor*250+5000)/10000 AS INTEGER)");
  expect(base).not.toContain("json_extract");
  expect(base).not.toContain("quantityAdjustmentIds");

  const quantity = pendingVaultTriggerBody("trg_commission_pending_vault_quantity_adjustment_snapshot_guard");
  expect(quantity).toContain("quantityAdjustmentIds");
  expect(quantity).toContain("quantityAdjustmentsSha256");
  expect(quantity).toContain("CAST(j.key AS INTEGER)=a.sequence_number-1");
  expect(quantity).toContain("json_extract(NEW.payload_json,'$.snapshot.quantity') IS o.quantity-COALESCE");
  expect(quantity).toContain("json_extract(NEW.payload_json,'$.snapshot.grossMinor') IS NEW.gross_minor");

  const pricing = pendingVaultTriggerBody("trg_commission_pending_vault_payload_pricing_guard");
  expect(pricing).toContain("commissionPolicyVersion");
  expect(pricing).not.toContain("o.commission_basis_minor=NEW.gross_minor");

  const payer = pendingVaultTriggerBody("trg_commission_pending_vault_payload_payer_guard");
  expect(payer).toContain("commissionPayerRuleVersion");
  expect(payer).toContain("commissionSplitRuleVersion");

  const amounts = pendingVaultTriggerBody("trg_commission_pending_vault_payload_amounts_guard");
  expect(amounts).toContain("IS NEW.buyer_commission_minor");
  expect(amounts).toContain("IS NEW.seller_net_minor");

  const allocation = pendingVaultTriggerBody("trg_commission_pending_vault_no_posted_allocation_guard");
  expect(allocation).toContain("EXISTS (");
  expect(allocation).toContain("a.order_id=NEW.order_id");

  for (const name of [
    "trg_commission_pending_vault_payload_pricing_guard",
    "trg_commission_pending_vault_payload_payer_guard",
    "trg_commission_pending_vault_payload_amounts_guard",
    "trg_commission_pending_vault_no_posted_allocation_guard",
  ]) {
    expect(migration).toContain(`DROP TRIGGER ${name};`);
  }
});

test("new partial-cancellation mutations require verified-IP throttling after idempotent replay", () => {
  const start = api.indexOf("export const partiallyCancelOrder");
  const handler = api.slice(start);
  const replay = handler.indexOf("if(prior)");
  const limiter = handler.indexOf('digestKey("partial-order-cancellation:"+actor.id+":"+ip)');
  const orderRead = handler.indexOf("order=await db.prepare(");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("requireSameOriginRequest()");
  expect(handler).toContain("requestIp()");
  expect(handler).toContain("if(!ip)");
  expect(handler).toContain("rateCount=await incrementRateLimit(db,rateKey)");
  expect(handler).toContain("if(rateCount>20)");
  expect(handler).toContain("let ip:string|null");
  expect(handler).toContain("let rateCount:number");
  expect(handler).toContain("ip=requestIp()");
  expect(handler).toContain("rateCount=await incrementRateLimit(db,rateKey)");
  expect(handler).toContain("if(rateCount>20)");
  expect(handler).toContain("تعذر التحقق من اتصالك بشكل آمن");
  expect(handler).toContain("originalSnapshotSha256=await digestHex(JSON.stringify(originalSnapshot))");
  expect(handler).toContain("adjustmentSnapshotSha256=await digestHex(JSON.stringify(adjustmentEvidence))");
  expect(handler).toContain("تعذر إنشاء بصمة لقطة الطلب الأصلية");
  expect(handler).toContain("تعذر إنشاء بصمة إثبات الإلغاء الجزئي");
  expect(replay).toBeGreaterThanOrEqual(0);
  expect(limiter).toBeGreaterThan(replay);
  expect(orderRead).toBeGreaterThan(limiter);
  expect(handler).toContain("findCommittedReplay(db,data.idempotencyKey)");
  expect(handler).toContain("replayed:true");
});

test("committed partial-cancellation replay remains available after the actor/IP limiter is exhausted", () => {
  const limiterStart = httpRpcScript.indexOf("const partialCancellationRateLimitIp");
  const limiter = httpRpcScript.slice(limiterStart);
  const blocked = limiter.indexOf("const partialCancellationRateLimitBlocked = await postServerFunction");
  const replay = limiter.indexOf("const partialCancellationRateLimitReplay = await postServerFunction");
  expect(limiterStart).toBeGreaterThanOrEqual(0);
  expect(blocked).toBeGreaterThanOrEqual(0);
  expect(replay).toBeGreaterThan(blocked);
  const replayRequest = limiter.slice(replay, limiter.indexOf("const partialCancellationRateLimitSideEffects", replay));
  expect(replayRequest).toContain("partiallyCancelOrderId, partialCancellationPayload");
  expect(replayRequest).toContain("cookie: \"swenetr_session=rpc-session-customer-a\"");
  expect(replayRequest).toContain("clientIp: partialCancellationRateLimitIp");
  expect(replayRequest).toContain("isSuccessfulServerFunctionResult(partialCancellationRateLimitReplay)");
  expect(limiter).toContain("PARTIAL_RATE_BASELINE=0=END");
  expect(limiter).toContain("PARTIAL_RATE_COUNT=21=END");
});

test("partial cancellation requires all six atomic D1 result envelopes and exact write counts", () => {
  const start = api.indexOf("export const partiallyCancelOrder");
  const handler = api.slice(start);
  const batch = handler.indexOf("const results = await db.batch([");
  const confirmation = handler.indexOf("results.length !== 6", batch);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(batch).toBeGreaterThanOrEqual(0);
  expect(confirmation).toBeGreaterThan(batch);
  for (const clause of [
    "results.some(result => result.success !== true)",
    "Number(results[0]?.meta?.changes ?? 0) !== 1",
    "Number(results[1]?.meta?.changes ?? 0) !== 0",
    "Number(results[2]?.meta?.changes ?? 0) !== 1",
    "Number(results[3]?.meta?.changes ?? 0) !== 0",
    "Number(results[4]?.meta?.changes ?? 0) !== 1",
    "Number(results[5]?.meta?.changes ?? 0) !== 0",
    "partial cancellation D1 batch was not fully confirmed",
  ]) expect(handler).toContain(clause);
  expect(handler.indexOf("return {ok:true as const,replayed:false")).toBeGreaterThan(confirmation);
});


test("partial cancellation preflight database and rate-limit failures fail closed before mutation", () => {
  expect(api).toContain("تعذر التحقق من جلسة المستخدم؛ لم يتم تعديل الطلب أو المخزون");
  expect(api).toContain("خدمة الإلغاء الجزئي غير متاحة حاليًا");
  expect(api).toContain("تعذر التحقق من حد محاولات الإلغاء الجزئي");
  expect(api).toContain("تعذر قراءة لقطة الطلب؛ لم يتم تعديل الطلب أو المخزون");
  expect(api).toContain("تعذر قراءة سجل الكميات الملغاة");
  expect(api).toContain("تعذر تحديد تسلسل الإلغاء الجزئي");
  expect(api).toContain("const nextSequence=cancelledQuantityBefore===0?1:await (async()=>{");
  expect(api).toContain("SELECT COALESCE(MAX(sequence_number),0)+1 AS next_sequence FROM order_quantity_adjustments WHERE order_id=?");
  expect(api).toContain('throw new Error("unable to resolve adjustment sequence")');
  expect(api).toContain("if (nextSequence===null) return {ok:false as const,message:");
  expect(api).toContain("تعذر تحديد تسلسل الإلغاء الجزئي؛ لم يتم تعديل الطلب أو المخزون.");
});


test("partial cancellation converts every pre-batch infrastructure failure into a no-write result", () => {
  const start = api.indexOf("export const partiallyCancelOrder");
  const handler = api.slice(start);
  const batch = handler.indexOf("const results = await db.batch([");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(batch).toBeGreaterThan(0);
  const preBatch = handler.slice(0, batch);
  const failureBoundaries = [
    ["actor=await currentUser()", "تعذر التحقق من جلسة المستخدم"],
    ["db=requireDb()", "خدمة الإلغاء الجزئي غير متاحة حاليًا"],
    ["prior=await findCommittedReplay(db,data.idempotencyKey)", "تعذر التحقق من سجل الإلغاء السابق"],
    ["rateCount=await incrementRateLimit(db,rateKey)", "تعذر التحقق من حد محاولات الإلغاء الجزئي بأمان"],
    ["order=await db.prepare(", "تعذر قراءة لقطة الطلب"],
    ["existing=await db.prepare(", "تعذر قراءة سجل الكميات الملغاة"],
    ["adjustmentId=crypto.randomUUID()", "تعذر إنشاء هوية آمنة لتعديل الكمية"],
    ["originalSnapshotSha256=await digestHex(JSON.stringify(originalSnapshot))", "تعذر إنشاء بصمة لقطة الطلب الأصلية"],
    ["adjustmentSnapshotSha256=await digestHex(JSON.stringify(adjustmentEvidence))", "تعذر إنشاء بصمة إثبات الإلغاء الجزئي"],
  ] as const;

  for (const [operation, failureMessage] of failureBoundaries) {
    const operationIndex = preBatch.indexOf(operation);
    const failureIndex = preBatch.indexOf(failureMessage);
    expect(operationIndex).toBeGreaterThanOrEqual(0);
    expect(failureIndex).toBeGreaterThan(operationIndex);
  }

  expect(handler.slice(batch)).toContain("results.length !== 6");
  expect(preBatch).not.toContain("await db.batch([");
});

const replaceProtectionMigration = readFileSync(
  new URL("../migrations/0373_block_replace_on_partial_cancellation_evidence.sql", import.meta.url),
  "utf8",
);

test("SQLite REPLACE cannot erase append-only partial-cancellation evidence", () => {
  expect(replaceProtectionMigration).toContain("trg_order_quantity_adjustment_reject_replacement");
  expect(replaceProtectionMigration).toContain("existing.id=NEW.id");
  expect(replaceProtectionMigration).toContain("existing.idempotency_key=NEW.idempotency_key");
  expect(replaceProtectionMigration).toContain("existing.order_id=NEW.order_id");
  expect(replaceProtectionMigration).toContain("existing.sequence_number=NEW.sequence_number");
  expect(replaceProtectionMigration).toContain("trg_order_event_reject_replacement");
  expect(replaceProtectionMigration).toContain("existing.quantity_adjustment_id=NEW.quantity_adjustment_id");
  expect(replaceProtectionMigration).toContain("order event evidence is append-only and cannot be replaced");

  expect(replaceProtectionMigration).toContain("trg_order_event_quantity_adjustment_no_update");
  expect(replaceProtectionMigration).toContain("OLD.quantity_adjustment_id IS NOT NULL OR NEW.quantity_adjustment_id IS NOT NULL");
  expect(replaceProtectionMigration).toContain("trg_order_event_quantity_adjustment_no_delete");
  expect(replaceProtectionMigration).toContain("OLD.quantity_adjustment_id IS NOT NULL");
});


test("D1 smoke requires every bounded partial-cancellation TAHAWY payer guard from migration 0396", () => {
  const guards = [
    "trg_order_quantity_adjustment_exact_tahawy_payer_guard",
    "trg_order_quantity_adjustment_exact_tahawy_required_fields",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_1",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_2",
    "trg_order_quantity_adjustment_exact_tahawy_canonical_group_3",
    "trg_order_quantity_adjustment_exact_tahawy_sequence_guard",
    "trg_order_quantity_adjustment_exact_tahawy_legacy_absence_guard",
  ];

  for (const guard of guards) {
    expect(splitTahawyPayerGuardMigration).toContain("CREATE TRIGGER " + guard);
    expect(d1SmokeScript).toContain(guard);
  }

  expect(splitTahawyPayerGuardMigration).toContain("NEW.payer_rule_version IS NOT o.commission_payer_tahawy_rule_version");
  expect(splitTahawyPayerGuardMigration).toContain("NEW.remaining_payer_commission_total_tahawy IS NULL");
  expect(splitTahawyPayerGuardMigration).toContain("NEW.original_payer_commission_total_tahawy GLOB '*[^0-9]*'");
  expect(splitTahawyPayerGuardMigration).toContain("NEW.cancelled_payer_seller_commission_tahawy GLOB '*[^0-9]*'");
  expect(splitTahawyPayerGuardMigration).toContain("previous.sequence_number=NEW.sequence_number-1");
  expect(splitTahawyPayerGuardMigration).toContain("o.commission_payer_tahawy_rule_version IS NULL");
  expect(d1SmokeScript).toContain("NEW.original_payer_buyer_commission_tahawy IS NOT NEW.original_payer_seller_commission_tahawy");
  expect(d1SmokeScript).toContain("NEW.remaining_payer_commission_total_tahawy IS NULL");
  expect(d1SmokeScript).toContain("NEW.original_payer_commission_total_tahawy GLOB '*[^0-9]*'");
  expect(d1SmokeScript).toContain("NEW.remaining_payer_commission_total_tahawy GLOB '*[^0-9]*'");
  expect(d1SmokeScript).toContain("NEW.cancelled_payer_seller_commission_tahawy GLOB '*[^0-9]*'");
  expect(d1SmokeScript).toContain("previous.sequence_number=NEW.sequence_number-1");
  expect(d1SmokeScript).toContain("o.commission_payer_tahawy_rule_version IS NULL");
});

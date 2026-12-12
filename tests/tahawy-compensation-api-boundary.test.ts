import { expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../src/lib/api/tahawy.functions.ts", import.meta.url),
).text();


function queueHandler() {
  const start = source.indexOf("export const getOwnerTahawyAggregationCompensationQueue");
  const end = source.indexOf("export const requestMyTahawyAggregationCompensation", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

function compensationSourceLoader() {
  const start = source.indexOf("async function loadTahawyV3CompensationSource");
  const end = source.indexOf("\n}", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

function requestHandler() {
  const start = source.indexOf("export const requestMyTahawyAggregationCompensation");
  const end = source.indexOf("export const approveOwnerTahawyAggregationCompensation", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

function approvalHandler() {
  const start = source.indexOf("export const approveOwnerTahawyAggregationCompensation");
  const end = source.indexOf("/** Authenticated merchant creates a stock-out referral", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

test("a compensation request is beneficiary-authenticated and cannot be self-approved by the owner", () => {
  const handler = requestHandler();
  expect(handler).toContain("currentUser()");
  expect(handler).toContain("actor.id === ownerId");
  expect(handler).toContain("loadTahawyV3CompensationSource(db,data.claimEntryId,actor.id)");
  expect(handler).toContain("reviewPending:true as const");
  expect(handler).toContain("reversalCreated:false as const");
  expect(handler).toContain("returnPosted:false as const");
});

test("compensation approval requires the configured owner and a requester distinct from the approver", () => {
  const handler = approvalHandler();
  expect(handler).toContain("canReadBudgetSurplus(actor.id,ownerId)");
  expect(handler).toContain("c.requester_user_id===actor.id");
  expect(handler).toContain("loadTahawyV3CompensationSource(db,c.claim_entry_id,c.requester_user_id)");
  expect(handler).toContain("source.snapshotJson!==c.evidence_snapshot_json");
  expect(handler).toContain("source.snapshotSha256!==c.evidence_snapshot_sha256");
  expect(handler).toContain("INSERT INTO tahawy_aggregation_compensation_approvals");
  expect(handler).toContain("INSERT INTO tahawy_aggregation_book_entries");
  expect(handler).toContain("entry_kind='reversal'");
});

test("cashless compensation returns only the exact TAHAWY source pool and never creates a zero cash return", () => {
  const handler = approvalHandler();
  expect(handler).toContain("let cashReturnId: string | null;");
  expect(handler).toContain("cashReturnId=source.amountMinor>0?uuid():null");
  expect(handler).toContain("if (cashReturnId)");
  expect(handler).toContain("'cash_entitlement'");
  expect(handler).toContain("'tahawy_source_pool'");
  expect(handler).toContain("payoutEnabled:false as const");
  expect(handler).toContain("liveCurrencyMoved:false as const");
  expect(handler).toContain("swenetrIssuanceEnabled:false as const");
});


test("owner compensation queue is read-only and revalidates every pending evidence snapshot", () => {
  const handler = queueHandler();
  expect(handler).toContain("setPrivateNoStore()");
  expect(handler).toContain("canReadBudgetSurplus(actor.id,ownerId)");
  expect(handler).toContain("NOT EXISTS (SELECT 1 FROM tahawy_aggregation_compensation_approvals");
  expect(handler).toContain("loadTahawyV3CompensationSource(db,row.claim_entry_id,row.beneficiary_user_id)");
  expect(handler).toContain("current.snapshotJson!==row.evidence_snapshot_json");
  expect(handler).toContain("current.snapshotSha256!==row.evidence_snapshot_sha256");
  expect(handler).toContain("current.reserveId!==row.reserve_id");
  const sourceLoader = compensationSourceLoader();
  expect(sourceLoader).toContain("AND NOT EXISTS (SELECT 1 FROM commission_reserves cr WHERE cr.allocation_id=s.allocation_id AND cr.bucket_key='referral') LIMIT 2");
  expect(handler).toContain("current.holdId!==row.hold_id || current.holdLineId!==row.hold_line_id");
  expect(handler).toContain("c.reserve_id,c.hold_id,c.hold_line_id");
  expect(handler).toContain("reserveId:row.reserve_id");
  expect(handler).toContain("holdId:row.hold_id,holdLineId:row.hold_line_id");
  expect(handler).toContain("reviewOnly:true as const");
  expect(handler).toContain("reversalCreated:false as const");
  expect(handler).not.toContain("INSERT INTO");
  expect(handler).not.toContain("UPDATE ");
});

test("owner compensation approval requires a reason and typed confirmation and binds replay to both", () => {
  const handler = approvalHandler();
  expect(handler).toContain('approvalReason:z.string().trim().min(10).max(500)');
  expect(handler).toContain('confirmationPhrase:z.literal("اعتماد تعويض تجميع الطحاوي")');
  expect(handler).toContain("approvalReason:data.approvalReason");
  expect(handler).toContain("completed.approval_reason===data.approvalReason");
  expect(handler).toContain("completed.evidence_snapshot_sha256===existingApproval.evidence_snapshot_sha256");
});

const aggregationChoiceSource = await Bun.file(
  new URL("../src/lib/api/tahawy.functions.ts", import.meta.url),
).text();

test("TAHAWY-only aggregation choice excludes allocations with a referral cash reserve", () => {
  const start = aggregationChoiceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = aggregationChoiceSource.indexOf("type TahawyV3CompensationSource", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const handler = aggregationChoiceSource.slice(start, end);
  expect(handler).toContain("commission_referral_v3_tahawy_only_settlement_lines");
  expect(handler).toContain("NOT EXISTS (");
  expect(handler).toContain("SELECT 1 FROM commission_reserves cr");
  expect(handler).toContain("cr.allocation_id=s.allocation_id AND cr.bucket_key='referral'");
  // Both the initial idempotent replay and the concurrent-insert recovery must
  // reject a legacy TAHAWY-only claim that now conflicts with a cash reserve.
  expect(handler.split("b.source_entitlement_type <> 'referral_v3_tahawy_only_settlement_line'").length - 1).toBe(2);
  expect(handler).toContain("JOIN commission_reserves cr ON cr.allocation_id=s.allocation_id AND cr.bucket_key='referral'");
});


test("Association rewards remain excluded from the TAHAWY aggregation API", () => {
  const start = aggregationChoiceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = aggregationChoiceSource.indexOf("type TahawyV3CompensationSource", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const handler = aggregationChoiceSource.slice(start, end);
  expect(handler).toContain('sourceEntitlementType: z.enum(["referral_tree_reward", "referral_v3_settlement_line", "referral_v3_tahawy_only_settlement_line"])');
  expect(handler).not.toContain("association_reward_tahawy");
  expect(handler).not.toContain("LEFT JOIN association_pool_rewards");
  expect(handler).toContain("Association rewards remain in the independent Association ledger and cannot enter TAHAWY aggregation");
});

test("TAHAWY compensation request throttles only new cases after idempotent replay", () => {
  const handler = requestHandler();
  const replay = handler.indexOf("if (existing.results.length>0)");
  const limiter = handler.indexOf('digestKey("tahawy-compensation-request:" + actor.id + ":" + ip)');
  const sourceLoad = handler.indexOf("loadTahawyV3CompensationSource(db,data.claimEntryId,actor.id)");
  expect(handler).toContain("requestIp()");
  expect(handler).toContain("incrementRateLimit(db, rateKey) <= 10");
  expect(handler).toContain("تعذر تأكيد حد أمان طلب تعويض TAHAWY؛ لم يُنشأ طلب.");
  expect(handler).toContain("تعذر إنشاء معرفات آمنة لطلب تعويض TAHAWY؛ لم يُنشأ طلب.");
  expect(handler).toContain("let caseId: string;");
  expect(handler).toContain("let eventId: string;");
  expect(handler).toContain("caseId=uuid();");
  expect(handler).toContain("eventId=uuid();");
  expect(handler).toContain("تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى.");
  expect(replay).toBeGreaterThanOrEqual(0);
  expect(limiter).toBeGreaterThan(replay);
  expect(sourceLoad).toBeGreaterThan(limiter);
});

test("TAHAWY compensation approval throttles new approvals after completed replay checks", () => {
  const handler = approvalHandler();
  const replay = handler.indexOf("if (existingApproval)");
  const limiter = handler.indexOf('digestKey("tahawy-compensation-approval:" + actor.id + ":" + ip)');
  const caseRead = handler.indexOf("WHERE id=? LIMIT 1");
  expect(handler).toContain("requestIp()");
  expect(handler).toContain("incrementRateLimit(db, rateKey) <= 10");
  expect(handler).toContain("تعذر تأكيد حد أمان اعتماد تعويض TAHAWY؛ لم يُعتمد الطلب.");
  expect(handler).toContain("تعذر إنشاء معرفات آمنة لاعتماد تعويض TAHAWY؛ لم يُعتمد الطلب.");
  expect(handler).toContain("let approvalId: string;");
  expect(handler).toContain("let reversalId: string;");
  expect(handler).toContain("let approvedEventId: string;");
  expect(handler).toContain("let completedEventId: string;");
  expect(handler).toContain("let cashReturnId: string | null;");
  expect(handler).toContain("let tahawyReturnId: string;");
  expect(replay).toBeGreaterThanOrEqual(0);
  expect(limiter).toBeGreaterThan(replay);
  expect(caseRead).toBeGreaterThan(limiter);
});

test("TAHAWY aggregation choice throttles new source claims after idempotent replay", () => {
  const start = aggregationChoiceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = aggregationChoiceSource.indexOf("type TahawyV3CompensationSource", start);
  const handler = aggregationChoiceSource.slice(start, end);
  const replay = handler.indexOf("if (existing)");
  const limiter = handler.indexOf('digestKey("tahawy-aggregation-choice:" + actor.id + ":" + ip)');
  const sourceRead = handler.indexOf("let source: Source | null");
  expect(handler).toContain("requestIp()");
  expect(handler).toContain("rateAllowed = await incrementRateLimit(db, rateKey) <= 20");
  expect(handler).toContain("if (!rateAllowed)");
  expect(replay).toBeGreaterThanOrEqual(0);
  expect(limiter).toBeGreaterThan(replay);
  expect(sourceRead).toBeGreaterThan(limiter);
});


test("TAHAWY compensation request refuses success when post-batch replay reconciliation cannot be read", () => {
  const handler = requestHandler();
  expect(handler).toContain("retry.success !== true || !Array.isArray(retry.results)");
  expect(handler).toContain("تعذر تأكيد نتيجة طلب تعويض TAHAWY بعد تعثر الدفعة");
  expect(handler).toContain("لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل التعويضات");
});

test("TAHAWY compensation approval refuses success when post-batch approval or reversal readback fails", () => {
  const handler = approvalHandler();
  expect(handler).toContain("تعذر تأكيد نتيجة اعتماد تعويض TAHAWY بعد تعثر الدفعة");
  expect(handler).toContain("تعذر تأكيد قيد عكس استحقاق TAHAWY");
  expect(handler).toContain("لا تكرر الاعتماد قبل مراجعة سجل التعويضات");
});

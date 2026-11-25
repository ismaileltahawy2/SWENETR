import { attributeReferralV3TahawyLineOrigins } from "./referral-v3-source-attribution";
import { REFERRAL_MECHANISM_POOL_RULE_V2 } from "./referral-channel-allocation";

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ results?: T[] }>;
};
export type ReferralV3TahawyOnlySettlementDb = {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
};

type Mechanism = "vertical" | "horizontal";
type PlanLine = {
  mechanism: Mechanism;
  amountTahawy: string;
  subpath: "vertical_merchant" | "vertical_customer" | "horizontal_merchant" | null;
  recipientId: string | null;
  disposition: "reward" | "budget_surplus" | "held";
  dispositionReason: "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified";
  depthFromRoot: number | null;
};
type Transfer = { sourceMechanism: Mechanism; destinationMechanism: Mechanism; amountTahawy: string };

const canonical = (value: unknown): value is string =>
  typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);
const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;
const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

type PersistedLine = {
  id: string; settlement_id: string; source_mechanism: Mechanism; effective_mechanism: Mechanism;
  subpath: string | null; recipient_id: string | null; disposition: string;
  disposition_reason: string; amount_tahawy: string; depth_from_root: number | null; idempotency_key: string;
};
type PersistedTransfer = {
  id: string; settlement_id: string; source_mechanism: Mechanism;
  destination_mechanism: Mechanism; amount_tahawy: string; idempotency_key: string;
};

export async function persistReferralV3TahawyOnlySettlementPlan(
  db: ReferralV3TahawyOnlySettlementDb,
  input: {
    enrollmentId: string;
    evidenceSnapshotId: string;
    evidenceSnapshotSha256: string;
    holdId: string;
    preparedByUserId: string;
    allocationId: string;
    orderId: string;
    currency: string;
    policyVersion: string;
    sourcePools: { vertical: string; horizontal: string };
    plan: {
      ruleVersion: string;
      poolAllocationRuleVersion: string;
      treeWeightingRuleVersion: string;
      orderId: string;
      lines: readonly PlanLine[];
      poolTransfers: readonly Transfer[];
      totalInputTahawy: string;
      totalAccountedTahawy: string;
    };
  },
): Promise<{ ok: true; repeated: boolean; settlementId: string; lineCount: number; transferCount: number }
  | { ok: false; reason: "settlement_unverified" }> {
  let readBack: (() => Promise<{ lines: PersistedLine[]; transfers: PersistedTransfer[] } | null>) | undefined;
  const settlementId = `referral-v3-tahawy-only-settlement:${input.allocationId}`;
  try {
    if (![input.enrollmentId,input.evidenceSnapshotId,input.holdId,input.allocationId,input.orderId,
      input.policyVersion,input.currency,input.preparedByUserId].every(clean)
      || !/^[A-Z]{3}$/.test(input.currency)
      || !/^[0-9a-f]{64}$/.test(input.evidenceSnapshotSha256)
      || input.policyVersion !== "referral-channel-v3-sole-available-mechanism-transfer"
      || input.plan.ruleVersion !== input.policyVersion
      || input.plan.poolAllocationRuleVersion !== REFERRAL_MECHANISM_POOL_RULE_V2
      || input.plan.poolTransfers.length !== 0
      || input.plan.orderId !== input.orderId
      || !canonical(input.sourcePools.vertical) || !canonical(input.sourcePools.horizontal)
      || BigInt(input.sourcePools.vertical) + BigInt(input.sourcePools.horizontal) <= 0n
      || !canonical(input.plan.totalInputTahawy) || !canonical(input.plan.totalAccountedTahawy)
      || input.plan.totalInputTahawy !== input.plan.totalAccountedTahawy
      || BigInt(input.plan.totalInputTahawy) !== BigInt(input.sourcePools.vertical) + BigInt(input.sourcePools.horizontal)
      || input.plan.poolTransfers.length > 1) {
      return { ok: false, reason: "settlement_unverified" };
    }

    const transfers = [...input.plan.poolTransfers].map((transfer) => {
      if (!["vertical","horizontal"].includes(transfer.sourceMechanism)
        || !["vertical","horizontal"].includes(transfer.destinationMechanism)
        || transfer.sourceMechanism === transfer.destinationMechanism
        || !canonical(transfer.amountTahawy) || BigInt(transfer.amountTahawy) <= 0n
        || BigInt(transfer.amountTahawy) !== BigInt(input.sourcePools[transfer.sourceMechanism])) {
        throw new TypeError("Invalid TAHAWY-only transfer");
      }
      return {
        id: `referral-v3-tahawy-only-transfer:referral-v3-tahawy-only-settlement:${input.allocationId}:${transfer.sourceMechanism}`,
        settlementId: `referral-v3-tahawy-only-settlement:${input.allocationId}`,
        sourceMechanism: transfer.sourceMechanism,
        destinationMechanism: transfer.destinationMechanism,
        amountTahawy: transfer.amountTahawy,
        idempotencyKey: `referral-v3-tahawy-only-transfer:referral-v3-tahawy-only-settlement:${input.allocationId}:${transfer.sourceMechanism}`,
      };
    });

    const origins = attributeReferralV3TahawyLineOrigins(
      input.plan.lines,
      { vertical: BigInt(input.sourcePools.vertical), horizontal: BigInt(input.sourcePools.horizontal) },
      input.plan.poolTransfers[0] ?? null,
    );
    const segmentIndex = new Map<number, number>();
    const lines: PersistedLine[] = origins.map((origin) => {
      const template = input.plan.lines[origin.lineIndex];
      if (!template || !canonical(origin.amountTahawy) || BigInt(origin.amountTahawy) <= 0n) {
        throw new TypeError("Invalid TAHAWY-only line origin");
      }
      const index = segmentIndex.get(origin.lineIndex) ?? 0;
      segmentIndex.set(origin.lineIndex, index + 1);
      const id = `referral-v3-tahawy-only-line:${input.allocationId}:${origin.lineIndex}:${origin.sourceMechanism}:${index}`;
      return {
        id, settlement_id: settlementId, source_mechanism: origin.sourceMechanism,
        effective_mechanism: template.mechanism, subpath: template.subpath,
        recipient_id: template.recipientId, disposition: template.disposition,
        disposition_reason: template.dispositionReason, amount_tahawy: origin.amountTahawy,
        depth_from_root: template.depthFromRoot, idempotency_key: id,
      };
    });
    if (!lines.length || new Set(lines.map((line) => line.idempotency_key)).size !== lines.length) {
      return { ok: false, reason: "settlement_unverified" };
    }

    const sourceTotals = {
      vertical: lines.filter((line) => line.source_mechanism === "vertical").reduce((sum,line)=>sum+BigInt(line.amount_tahawy),0n),
      horizontal: lines.filter((line) => line.source_mechanism === "horizontal").reduce((sum,line)=>sum+BigInt(line.amount_tahawy),0n),
    };
    if (sourceTotals.vertical !== BigInt(input.sourcePools.vertical)
      || sourceTotals.horizontal !== BigInt(input.sourcePools.horizontal)) {
      return { ok: false, reason: "settlement_unverified" };
    }

    const canonicalPlan = {
      preparedByUserId: input.preparedByUserId,
      policyVersion: input.policyVersion, poolAllocationRuleVersion: REFERRAL_MECHANISM_POOL_RULE_V2,
      orderId: input.orderId, allocationId: input.allocationId,
      enrollmentId: input.enrollmentId, evidenceSnapshotId: input.evidenceSnapshotId,
      evidenceSnapshotSha256: input.evidenceSnapshotSha256, holdId: input.holdId,
      currency: input.currency,
      sourcePools: { verticalTahawy: input.sourcePools.vertical, horizontalTahawy: input.sourcePools.horizontal },
      transfers: transfers.map(({id,settlementId,...row})=>row),
      lines: lines.map(({id,settlement_id,...row})=>row),
    };
    const planJson = JSON.stringify(canonicalPlan);
    const planSha256 = await sha256Hex(planJson);
    const header = {
      id: settlementId, prepared_by_user_id: input.preparedByUserId, hold_id: input.holdId,
      enrollment_id: input.enrollmentId, evidence_snapshot_id: input.evidenceSnapshotId,
      allocation_id: input.allocationId,
      order_id: input.orderId, policy_version: input.policyVersion, currency: input.currency,
      vertical_source_pool_tahawy: input.sourcePools.vertical,
      horizontal_source_pool_tahawy: input.sourcePools.horizontal,
      plan_json: planJson, plan_sha256: planSha256, idempotency_key: settlementId,
    };

    readBack = async () => {
      const headers = await db.prepare(`
        SELECT id,prepared_by_user_id,hold_id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
          currency,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,plan_json,plan_sha256,
          idempotency_key,status,committed_at
        FROM commission_referral_v3_tahawy_only_settlements WHERE idempotency_key=? LIMIT 2
      `).bind(settlementId).all<Record<string,unknown>>();
      if (headers.results?.length !== 1) return null;
      const actual = headers.results[0];
      if (!actual || actual.status !== "committed" || typeof actual.committed_at !== "string") return null;
      const {status:_status,committed_at:_committed,...facts}=actual;
      if (JSON.stringify(facts) !== JSON.stringify(header)) return null;
      const lineRows = await db.prepare(`
        SELECT id,settlement_id,source_mechanism,effective_mechanism,subpath,recipient_id,
          disposition,disposition_reason,amount_tahawy,depth_from_root,idempotency_key
        FROM commission_referral_v3_tahawy_only_settlement_lines
        WHERE settlement_id=? ORDER BY id
      `).bind(settlementId).all<PersistedLine>();
      const expectedLines=[...lines].sort((a,b)=>a.id.localeCompare(b.id));
      if(JSON.stringify(lineRows.results??[])!==JSON.stringify(expectedLines)) return null;
      const transferRows=await db.prepare(`
        SELECT id,settlement_id,source_mechanism,destination_mechanism,amount_tahawy,idempotency_key
        FROM commission_referral_v3_tahawy_only_pool_transfers WHERE settlement_id=? ORDER BY id
      `).bind(settlementId).all<PersistedTransfer>();
      const expectedTransfers=[...transfers].sort((a,b)=>a.id.localeCompare(b.id));
      if(JSON.stringify(transferRows.results??[])!==JSON.stringify(expectedTransfers)) return null;
      return {lines:lineRows.results??[],transfers:transferRows.results??[]};
    };

    const existing=await readBack();
    if(existing) return {ok:true,repeated:true,settlementId,lineCount:existing.lines.length,transferCount:existing.transfers.length};
    const occupied=await db.prepare("SELECT id FROM commission_referral_v3_tahawy_only_settlements WHERE idempotency_key=? LIMIT 2")
      .bind(settlementId).all<{id:string}>();
    if(occupied.results?.length) return {ok:false,reason:"settlement_unverified"};

    const statements:Statement[]=[db.prepare(`
      INSERT INTO commission_referral_v3_tahawy_only_settlements(
        id,prepared_by_user_id,hold_id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,currency,
        vertical_source_pool_tahawy,horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key,status
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'preparing')
    `).bind(
      header.id,header.prepared_by_user_id,header.hold_id,header.enrollment_id,header.evidence_snapshot_id,header.allocation_id,
      header.order_id,header.policy_version,header.currency,header.vertical_source_pool_tahawy,
      header.horizontal_source_pool_tahawy,header.plan_json,header.plan_sha256,header.idempotency_key,
    )];
    for(const transfer of transfers) statements.push(db.prepare(`
      INSERT INTO commission_referral_v3_tahawy_only_pool_transfers(
        id,settlement_id,source_mechanism,destination_mechanism,amount_tahawy,idempotency_key
      ) VALUES (?,?,?,?,?,?)
    `).bind(transfer.id,transfer.settlementId,transfer.sourceMechanism,transfer.destinationMechanism,
      transfer.amountTahawy,transfer.idempotencyKey));
    for(const line of lines) statements.push(db.prepare(`
      INSERT INTO commission_referral_v3_tahawy_only_settlement_lines(
        id,settlement_id,source_mechanism,effective_mechanism,subpath,recipient_id,disposition,
        disposition_reason,amount_tahawy,depth_from_root,idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    `).bind(line.id,line.settlement_id,line.source_mechanism,line.effective_mechanism,line.subpath,
      line.recipient_id,line.disposition,line.disposition_reason,line.amount_tahawy,line.depth_from_root,line.idempotency_key));
    statements.push(db.prepare(`
      UPDATE commission_referral_v3_tahawy_only_settlements
      SET status='committed',committed_at=datetime('now')
      WHERE id=? AND status='preparing'
    `).bind(settlementId));
    await db.batch(statements);
    const verified=await readBack();
    return verified
      ? {ok:true,repeated:false,settlementId,lineCount:verified.lines.length,transferCount:verified.transfers.length}
      : {ok:false,reason:"settlement_unverified"};
  } catch {
    try {
      // A D1 batch may commit while its acknowledgement is lost. Recover only
      // from the exact immutable header, plan digest, lines, and transfers.
      if (!readBack) return {ok:false,reason:"settlement_unverified"};
      const committed = await readBack();
      return committed
        ? {ok:true,repeated:true,settlementId,lineCount:committed.lines.length,transferCount:committed.transfers.length}
        : {ok:false,reason:"settlement_unverified"};
    } catch {
      return {ok:false,reason:"settlement_unverified"};
    }
  }
}

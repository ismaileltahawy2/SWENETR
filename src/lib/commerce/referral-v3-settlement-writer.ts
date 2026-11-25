import type { ReferralV3SettlementPersistencePayload } from "./referral-v3-settlement-persistence-payload";
import { REFERRAL_MECHANISM_POOL_RULE_V2 } from "./referral-channel-allocation";

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<{ results?: T[] }>;
};
export type ReferralV3SettlementWriterDb = {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown[]>;
};

type HeaderRow = {
  id: string; prepared_by_user_id: string | null; enrollment_id: string; evidence_snapshot_id: string; reserve_id: string;
  tahawy_hold_id: string | null; allocation_id: string; order_id: string; policy_version: string; currency: string;
  vertical_source_pool_minor: number; horizontal_source_pool_minor: number;
  vertical_source_pool_tahawy: string; horizontal_source_pool_tahawy: string;
  plan_json: string; plan_sha256: string; idempotency_key: string; status: string; committed_at: string | null;
};
type TransferRow = {
  id: string; settlement_id: string; source_mechanism: string; destination_mechanism: string;
  amount_minor: number; amount_tahawy: string; idempotency_key: string;
};
type LineRow = {
  id: string; settlement_id: string; source_mechanism_minor: string;
  source_mechanism_tahawy: string; effective_mechanism: string; subpath: string | null;
  recipient_id: string | null; disposition: string; disposition_reason: string; amount_minor: number;
  amount_tahawy: string; depth_from_root: number | null; idempotency_key: string;
};

const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};
const isClean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;
const isCanonicalInteger = (value: unknown): value is string =>
  typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);

function validatePayload(payload: ReferralV3SettlementPersistencePayload): void {
  const header = payload.settlement;
  if (![header.id, header.preparedByUserId, header.enrollmentId, header.evidenceSnapshotId, header.reserveId,
    header.allocationId, header.orderId, header.policyVersion, header.currency,
    header.planJson, header.planSha256, header.idempotencyKey].every(isClean)
    || !/^[A-Z]{3}$/.test(header.currency)
    || header.id !== header.idempotencyKey
    || header.idempotencyKey !== `referral-v3-settlement:${header.allocationId}`
    || !Number.isSafeInteger(header.verticalSourcePoolMinor) || header.verticalSourcePoolMinor < 0
    || !Number.isSafeInteger(header.horizontalSourcePoolMinor) || header.horizontalSourcePoolMinor < 0
    || !Number.isSafeInteger(header.verticalSourcePoolMinor + header.horizontalSourcePoolMinor)
    || !isCanonicalInteger(header.verticalSourcePoolTahawy)
    || !isCanonicalInteger(header.horizontalSourcePoolTahawy)
    || header.tahawyHoldId !== (
      BigInt(header.verticalSourcePoolTahawy) + BigInt(header.horizontalSourcePoolTahawy) > 0n
        ? `referral-v3-tahawy-hold:${header.allocationId}` : null
    )
    || !/^[0-9a-f]{64}$/.test(header.planSha256)) {
    throw new TypeError("V3 settlement header payload is malformed");
  }
  let plan: Record<string, unknown>;
  try { plan = JSON.parse(header.planJson) as Record<string, unknown>; }
  catch { throw new TypeError("V3 settlement plan JSON is invalid"); }
  if (JSON.stringify(plan) !== header.planJson
    || plan.preparedByUserId !== header.preparedByUserId
    || plan.ruleVersion !== header.policyVersion
    || plan.poolAllocationRuleVersion !== REFERRAL_MECHANISM_POOL_RULE_V2
    || plan.orderId !== header.orderId
    || plan.allocationId !== header.allocationId || plan.enrollmentId !== header.enrollmentId
    || plan.evidenceSnapshotId !== header.evidenceSnapshotId || plan.reserveId !== header.reserveId
    || plan.tahawyHoldId !== header.tahawyHoldId
    || !/^[0-9a-f]{64}$/.test(String(plan.evidenceSnapshotSha256 ?? ""))
    ) {
    throw new TypeError("V3 settlement plan identity or canonical JSON does not match its header");
  }
  const sourcePools = plan.sourcePools as Record<string, unknown> | undefined;
  if (!sourcePools || sourcePools.verticalMinor !== header.verticalSourcePoolMinor
    || sourcePools.horizontalMinor !== header.horizontalSourcePoolMinor
    || sourcePools.verticalTahawy !== header.verticalSourcePoolTahawy
    || sourcePools.horizontalTahawy !== header.horizontalSourcePoolTahawy) {
    throw new TypeError("V3 settlement plan source pools do not match the immutable header");
  }
  if (!Array.isArray(plan.transfers) || plan.transfers.length !== 0 || payload.transfers.length !== 0
    || JSON.stringify(plan.transfers) !== JSON.stringify(payload.transfers)) {
    throw new TypeError("V3 settlement plan JSON transfers do not match persistence rows");
  }
  if (!Array.isArray(plan.lines) || plan.lines.length !== payload.lines.length) {
    throw new TypeError("V3 settlement plan JSON lines do not match persistence rows");
  }
  const expectedLines = payload.lines.map(({ id, settlementId, ...line }) => line);
  if (JSON.stringify(plan.lines) !== JSON.stringify(expectedLines)) {
    throw new TypeError("V3 settlement plan JSON does not exactly match its immutable line rows");
  }
  if (payload.lines.some((line) => line.settlementId !== header.id || line.id !== line.idempotencyKey
    || !isClean(line.id) || !isClean(line.idempotencyKey)
    || !["vertical", "horizontal"].includes(line.sourceMechanismMinor)
    || !["vertical", "horizontal"].includes(line.sourceMechanismTahawy)
    || !["vertical", "horizontal"].includes(line.effectiveMechanism)
    || !Number.isSafeInteger(line.amountMinor) || line.amountMinor < 0
    || !isCanonicalInteger(line.amountTahawy)
    || (line.amountMinor === 0 && line.amountTahawy === "0")
    || !["reward", "budget_surplus", "held"].includes(line.disposition)
    || !["eligible_beneficiary", "verified_absent", "fractional_remainder", "evidence_unverified"].includes(line.dispositionReason)
    || (line.disposition === "reward" && line.dispositionReason !== "eligible_beneficiary")
    || (line.disposition === "held" && line.dispositionReason !== "evidence_unverified")
    || (line.disposition === "budget_surplus" && !["verified_absent", "fractional_remainder"].includes(line.dispositionReason)))) {
    throw new TypeError("V3 settlement line payload is malformed");
  }
  if (new Set(payload.lines.map((line) => line.idempotencyKey)).size !== payload.lines.length) {
    throw new TypeError("V3 settlement line idempotency keys must be unique");
  }
  const semanticSegmentCounts = new Map<string, number>();
  const semanticSourceIdentities = new Set<string>();
  for (const line of payload.lines) {
    const semanticKey = JSON.stringify([
      line.effectiveMechanism, line.subpath, line.recipientId, line.disposition,
      line.dispositionReason, line.depthFromRoot,
    ]);
    const semanticSourceKey = JSON.stringify([
      semanticKey, line.sourceMechanismMinor, line.sourceMechanismTahawy,
    ]);
    if (semanticSourceIdentities.has(semanticSourceKey)) {
      throw new TypeError("V3 settlement contains duplicate semantic source segments");
    }
    semanticSourceIdentities.add(semanticSourceKey);
    const segmentIndex = semanticSegmentCounts.get(semanticKey) ?? 0;
    semanticSegmentCounts.set(semanticKey, segmentIndex + 1);
    const expectedIdempotencyKey = `referral-v3-line:${JSON.stringify([
      header.orderId, semanticKey, line.sourceMechanismMinor,
      line.sourceMechanismTahawy, segmentIndex,
    ])}`;
    if (line.idempotencyKey !== expectedIdempotencyKey) {
      throw new TypeError("V3 settlement line idempotency key does not match its deterministic semantic identity");
    }
  }
  const minorTotals = {
    vertical: payload.lines.filter((line) => line.sourceMechanismMinor === "vertical").reduce((sum, line) => sum + BigInt(line.amountMinor), 0n),
    horizontal: payload.lines.filter((line) => line.sourceMechanismMinor === "horizontal").reduce((sum, line) => sum + BigInt(line.amountMinor), 0n),
  };
  const tahawyTotals = {
    vertical: payload.lines.filter((line) => line.sourceMechanismTahawy === "vertical").reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n),
    horizontal: payload.lines.filter((line) => line.sourceMechanismTahawy === "horizontal").reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n),
  };
  if (minorTotals.vertical !== BigInt(header.verticalSourcePoolMinor)
    || minorTotals.horizontal !== BigInt(header.horizontalSourcePoolMinor)
    || tahawyTotals.vertical !== BigInt(header.verticalSourcePoolTahawy)
    || tahawyTotals.horizontal !== BigInt(header.horizontalSourcePoolTahawy)) {
    throw new Error("V3 settlement lines do not conserve all original minor and TAHAWY source pools");
  }
  if (payload.transfers.length !== 0) throw new TypeError("Independent referral pools cannot contain cross-mechanism transfers");
  if (payload.transfers.some((transfer) => transfer.settlementId !== header.id
    || transfer.id !== transfer.idempotencyKey || !isClean(transfer.id)
    || !["vertical", "horizontal"].includes(transfer.sourceMechanism)
    || !["vertical", "horizontal"].includes(transfer.destinationMechanism)
    || transfer.sourceMechanism === transfer.destinationMechanism
    || !Number.isSafeInteger(transfer.amountMinor) || transfer.amountMinor < 0
    || !isCanonicalInteger(transfer.amountTahawy)
    || (transfer.amountMinor === 0 && transfer.amountTahawy === "0"))) {
    throw new TypeError("V3 pool transfer payload is malformed");
  }
  const transfer = payload.transfers[0];
  for (const line of payload.lines) {
    if (line.sourceMechanismMinor !== line.effectiveMechanism
      && (!transfer || transfer.sourceMechanism !== line.sourceMechanismMinor
        || transfer.destinationMechanism !== line.effectiveMechanism)) {
      throw new TypeError("V3 minor-unit source origin is not backed by the recorded pool transfer");
    }
    if (line.sourceMechanismTahawy !== line.effectiveMechanism
      && (!transfer || transfer.sourceMechanism !== line.sourceMechanismTahawy
        || transfer.destinationMechanism !== line.effectiveMechanism)) {
      throw new TypeError("V3 TAHAWY source origin is not backed by the recorded pool transfer");
    }
  }
  if (transfer) {
    const sourceMinor = transfer.sourceMechanism === "vertical"
      ? header.verticalSourcePoolMinor : header.horizontalSourcePoolMinor;
    const sourceTahawy = transfer.sourceMechanism === "vertical"
      ? header.verticalSourcePoolTahawy : header.horizontalSourcePoolTahawy;
    if (transfer.amountMinor !== sourceMinor || transfer.amountTahawy !== sourceTahawy) {
      throw new TypeError("V3 transfer must move the complete original source pool in both accounting units");
    }
    const transferredMinor = payload.lines
      .filter((line) => line.sourceMechanismMinor === transfer.sourceMechanism
        && line.effectiveMechanism === transfer.destinationMechanism)
      .reduce((sum, line) => sum + BigInt(line.amountMinor), 0n);
    const transferredTahawy = payload.lines
      .filter((line) => line.sourceMechanismTahawy === transfer.sourceMechanism
        && line.effectiveMechanism === transfer.destinationMechanism)
      .reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n);
    if (transferredMinor !== BigInt(transfer.amountMinor) || transferredTahawy !== BigInt(transfer.amountTahawy)) {
      throw new TypeError("V3 transferred source amounts must be fully represented by destination plan lines in both units");
    }
  }
}

async function readBack(db: ReferralV3SettlementWriterDb, payload: ReferralV3SettlementPersistencePayload) {
  const header = payload.settlement;
  const headers = await db.prepare(
    "SELECT id,prepared_by_user_id,enrollment_id,evidence_snapshot_id,reserve_id,tahawy_hold_id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key,status,committed_at FROM commission_referral_v3_settlements WHERE idempotency_key=? LIMIT 2",
  ).bind(header.idempotencyKey).all<HeaderRow>();
  if (!Array.isArray(headers.results) || headers.results.length !== 1) return null;
  const actualHeader = headers.results[0];
  const expectedHeader = {
    id: header.id, prepared_by_user_id: header.preparedByUserId, enrollment_id: header.enrollmentId, evidence_snapshot_id: header.evidenceSnapshotId,
    reserve_id: header.reserveId, tahawy_hold_id: header.tahawyHoldId,
    allocation_id: header.allocationId, order_id: header.orderId,
    policy_version: header.policyVersion, currency: header.currency,
    vertical_source_pool_minor: header.verticalSourcePoolMinor,
    horizontal_source_pool_minor: header.horizontalSourcePoolMinor,
    vertical_source_pool_tahawy: header.verticalSourcePoolTahawy,
    horizontal_source_pool_tahawy: header.horizontalSourcePoolTahawy,
    plan_json: header.planJson, plan_sha256: header.planSha256,
    idempotency_key: header.idempotencyKey, status: "committed",
  };
  if (!actualHeader || typeof actualHeader.committed_at !== "string" || !actualHeader.committed_at.trim()) return null;
  const { committed_at: _committedAt, ...actualHeaderFacts } = actualHeader;
  if (JSON.stringify(actualHeaderFacts) !== JSON.stringify(expectedHeader)) return null;

  if (header.tahawyHoldId) {
    const holds = await db.prepare(`
      SELECT id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
        vertical_source_pool_tahawy,horizontal_source_pool_tahawy,evidence_snapshot_sha256,
        idempotency_key,status
      FROM commission_referral_v3_tahawy_holds WHERE id=? LIMIT 2
    `).bind(header.tahawyHoldId).all<{
      id: string; enrollment_id: string; evidence_snapshot_id: string; allocation_id: string;
      order_id: string; policy_version: string; vertical_source_pool_tahawy: string;
      horizontal_source_pool_tahawy: string; evidence_snapshot_sha256: string;
      idempotency_key: string; status: string;
    }>();
    const expectedHold = {
      id: header.tahawyHoldId, enrollment_id: header.enrollmentId,
      evidence_snapshot_id: header.evidenceSnapshotId, allocation_id: header.allocationId,
      order_id: header.orderId, policy_version: header.policyVersion,
      vertical_source_pool_tahawy: header.verticalSourcePoolTahawy,
      horizontal_source_pool_tahawy: header.horizontalSourcePoolTahawy,
      evidence_snapshot_sha256: JSON.parse(header.planJson).evidenceSnapshotSha256 as string,
      idempotency_key: header.tahawyHoldId, status: "held",
    };
    if (!Array.isArray(holds.results) || holds.results.length !== 1
      || JSON.stringify(holds.results[0]) !== JSON.stringify(expectedHold)) return null;
    const holdLines = await db.prepare(`
      SELECT id,hold_id,source_mechanism,amount_tahawy,idempotency_key
      FROM commission_referral_v3_tahawy_hold_lines WHERE hold_id=? ORDER BY source_mechanism
    `).bind(header.tahawyHoldId).all<{
      id: string; hold_id: string; source_mechanism: string; amount_tahawy: string; idempotency_key: string;
    }>();
    const expectedHoldLines = ([
      ["vertical", header.verticalSourcePoolTahawy],
      ["horizontal", header.horizontalSourcePoolTahawy],
    ] as const).filter(([, amount]) => amount !== "0").map(([source, amount]) => {
      const key = `referral-v3-tahawy-hold-line:${header.tahawyHoldId}:${source}`;
      return { id: key, hold_id: header.tahawyHoldId, source_mechanism: source, amount_tahawy: amount, idempotency_key: key };
    }).sort((a, b) => a.source_mechanism.localeCompare(b.source_mechanism));
    if (JSON.stringify(holdLines.results ?? []) !== JSON.stringify(expectedHoldLines)) return null;
  } else if (header.verticalSourcePoolTahawy !== "0" || header.horizontalSourcePoolTahawy !== "0") {
    return null;
  }

  const reserves = await db.prepare(
    "SELECT id,allocation_id,bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id=? LIMIT 2",
  ).bind(header.reserveId).all<{
    id: string; allocation_id: string; bucket_key: string; amount_minor: number; reason: string; status: string;
  }>();
  if (!Array.isArray(reserves.results) || reserves.results.length !== 1
    || JSON.stringify(reserves.results[0]) !== JSON.stringify({
      id: header.reserveId, allocation_id: header.allocationId, bucket_key: "referral",
      amount_minor: header.verticalSourcePoolMinor + header.horizontalSourcePoolMinor,
      reason: "held_for_review", status: "reserved",
    })) return null;

  const transferRows = await db.prepare(
    "SELECT id,settlement_id,source_mechanism,destination_mechanism,amount_minor,amount_tahawy,idempotency_key FROM commission_referral_v3_pool_transfers WHERE settlement_id=? ORDER BY id",
  ).bind(header.id).all<TransferRow>();
  const expectedTransfers = [...payload.transfers].sort((a, b) => a.id.localeCompare(b.id)).map((row) => ({
    id: row.id, settlement_id: row.settlementId, source_mechanism: row.sourceMechanism,
    destination_mechanism: row.destinationMechanism, amount_minor: row.amountMinor,
    amount_tahawy: row.amountTahawy, idempotency_key: row.idempotencyKey,
  }));
  if (JSON.stringify(transferRows.results ?? []) !== JSON.stringify(expectedTransfers)) return null;

  const lineRows = await db.prepare(
    "SELECT id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,depth_from_root,idempotency_key FROM commission_referral_v3_settlement_lines WHERE settlement_id=? ORDER BY id",
  ).bind(header.id).all<LineRow>();
  const expectedLines = [...payload.lines].sort((a, b) => a.id.localeCompare(b.id)).map((row) => ({
    id: row.id, settlement_id: row.settlementId,
    source_mechanism_minor: row.sourceMechanismMinor,
    source_mechanism_tahawy: row.sourceMechanismTahawy,
    effective_mechanism: row.effectiveMechanism, subpath: row.subpath,
    recipient_id: row.recipientId, disposition: row.disposition,
    disposition_reason: row.dispositionReason,
    amount_minor: row.amountMinor, amount_tahawy: row.amountTahawy,
    depth_from_root: row.depthFromRoot, idempotency_key: row.idempotencyKey,
  }));
  if (JSON.stringify(lineRows.results ?? []) !== JSON.stringify(expectedLines)) return null;
  return { header: actualHeader, transfers: transferRows.results ?? [], lines: lineRows.results ?? [] };
}

export async function persistReferralV3SettlementPlan(
  db: ReferralV3SettlementWriterDb,
  payload: ReferralV3SettlementPersistencePayload,
): Promise<{ ok: true; repeated: boolean; lineCount: number; transferCount: number } | { ok: false; reason: "settlement_unverified" }> {
  try {
    validatePayload(payload);
    if (await sha256Hex(payload.settlement.planJson) !== payload.settlement.planSha256) {
      return { ok: false, reason: "settlement_unverified" };
    }
    const existing = await readBack(db, payload);
    if (existing) return { ok: true, repeated: true, lineCount: existing.lines.length, transferCount: existing.transfers.length };
    const existingHeader = await db.prepare(
      "SELECT id,status FROM commission_referral_v3_settlements WHERE idempotency_key=? LIMIT 2",
    ).bind(payload.settlement.idempotencyKey).all<{ id: string; status: string }>();
    if (existingHeader.results?.length) return { ok: false, reason: "settlement_unverified" };

    const statements: D1Statement[] = [];
    const header = payload.settlement;
    if (header.tahawyHoldId) {
      statements.push(db.prepare(`
        INSERT INTO commission_referral_v3_tahawy_holds(
          id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
          vertical_source_pool_tahawy,horizontal_source_pool_tahawy,evidence_snapshot_sha256,
          idempotency_key,status
        ) VALUES (?,?,?,?,?,?,?,?,?,?,'preparing')
      `).bind(
        header.tahawyHoldId, header.enrollmentId, header.evidenceSnapshotId,
        header.allocationId, header.orderId, header.policyVersion,
        header.verticalSourcePoolTahawy, header.horizontalSourcePoolTahawy,
        JSON.parse(header.planJson).evidenceSnapshotSha256,
        header.tahawyHoldId,
      ));
      for (const [source, amount] of [
        ["vertical", header.verticalSourcePoolTahawy],
        ["horizontal", header.horizontalSourcePoolTahawy],
      ] as const) {
        if (amount === "0") continue;
        const key = `referral-v3-tahawy-hold-line:${header.tahawyHoldId}:${source}`;
        statements.push(db.prepare(`
          INSERT INTO commission_referral_v3_tahawy_hold_lines(
            id,hold_id,source_mechanism,amount_tahawy,idempotency_key
          ) VALUES (?,?,?,?,?)
        `).bind(key, header.tahawyHoldId, source, amount, key));
      }
      statements.push(db.prepare(`
        UPDATE commission_referral_v3_tahawy_holds
        SET status='held',held_at=datetime('now')
        WHERE id=? AND status='preparing'
      `).bind(header.tahawyHoldId));
    }
    statements.push(db.prepare(`
      INSERT INTO commission_referral_v3_settlements(
        id,prepared_by_user_id,enrollment_id,evidence_snapshot_id,reserve_id,tahawy_hold_id,allocation_id,order_id,policy_version,currency,
        vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,
        horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key,status
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'preparing')
    `).bind(
      header.id, header.preparedByUserId, header.enrollmentId, header.evidenceSnapshotId, header.reserveId, header.tahawyHoldId,
      header.allocationId, header.orderId, header.policyVersion, header.currency,
      header.verticalSourcePoolMinor, header.horizontalSourcePoolMinor,
      header.verticalSourcePoolTahawy, header.horizontalSourcePoolTahawy,
      header.planJson, header.planSha256, header.idempotencyKey,
    ));
    for (const transfer of payload.transfers) {
      statements.push(db.prepare(`
        INSERT INTO commission_referral_v3_pool_transfers(
          id,settlement_id,source_mechanism,destination_mechanism,amount_minor,amount_tahawy,idempotency_key
        ) VALUES (?,?,?,?,?,?,?)
      `).bind(
        transfer.id, transfer.settlementId, transfer.sourceMechanism, transfer.destinationMechanism,
        transfer.amountMinor, transfer.amountTahawy, transfer.idempotencyKey,
      ));
    }
    for (const line of payload.lines) {
      statements.push(db.prepare(`
        INSERT INTO commission_referral_v3_settlement_lines(
          id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
          subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,depth_from_root,idempotency_key
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).bind(
        line.id, line.settlementId, line.sourceMechanismMinor, line.sourceMechanismTahawy,
        line.effectiveMechanism, line.subpath, line.recipientId, line.disposition,
        line.dispositionReason, line.amountMinor, line.amountTahawy, line.depthFromRoot, line.idempotencyKey,
      ));
    }
    statements.push(db.prepare(
      "UPDATE commission_referral_v3_settlements SET status='committed',committed_at=datetime('now') WHERE id=? AND status='preparing'",
    ).bind(header.id));
    await db.batch(statements);
    const committed = await readBack(db, payload);
    return committed
      ? { ok: true, repeated: false, lineCount: committed.lines.length, transferCount: committed.transfers.length }
      : { ok: false, reason: "settlement_unverified" };
  } catch {
    try {
      const committed = await readBack(db, payload);
      return committed
        ? { ok: true, repeated: true, lineCount: committed.lines.length, transferCount: committed.transfers.length }
        : { ok: false, reason: "settlement_unverified" };
    } catch {
      return { ok: false, reason: "settlement_unverified" };
    }
  }
}

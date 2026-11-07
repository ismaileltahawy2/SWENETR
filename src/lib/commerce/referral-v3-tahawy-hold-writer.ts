type HoldStatement = {
  bind(...values: unknown[]): HoldStatement;
  all<T>(): Promise<{ results?: T[] }>;
};
export type ReferralV3TahawyHoldWriterDb = {
  prepare(sql: string): HoldStatement;
  batch(statements: HoldStatement[]): Promise<unknown[]>;
};

type HoldSource = "vertical" | "horizontal";
type HoldHeaderRow = HoldHeader & { held_at: string | null };
type HoldHeader = {
  id: string;
  enrollment_id: string;
  evidence_snapshot_id: string;
  allocation_id: string;
  order_id: string;
  policy_version: string;
  vertical_source_pool_tahawy: string;
  horizontal_source_pool_tahawy: string;
  evidence_snapshot_sha256: string;
  idempotency_key: string;
  status: string;
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;
const canonicalTahawy = (value: unknown): value is string =>
  typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);

const HOLD_POLICY = "referral-channel-v3-sole-available-mechanism-transfer";

async function readBack(
  db: ReferralV3TahawyHoldWriterDb,
  expected: HoldHeader,
): Promise<boolean> {
  const headers = await db.prepare(`
    SELECT id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
      vertical_source_pool_tahawy,horizontal_source_pool_tahawy,evidence_snapshot_sha256,
      idempotency_key,status,held_at
    FROM commission_referral_v3_tahawy_holds
    WHERE idempotency_key=? LIMIT 2
  `).bind(expected.idempotency_key).all<HoldHeaderRow>();
  if (!Array.isArray(headers.results) || headers.results.length !== 1) return false;
  const actualHeader = headers.results[0];
  if (!actualHeader || actualHeader.status !== "held"
    || typeof actualHeader.held_at !== "string"
    || !/^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$/.test(actualHeader.held_at)) return false;
  const { held_at: _heldAt, ...actualHeaderFacts } = actualHeader;
  if (JSON.stringify(actualHeaderFacts) !== JSON.stringify({ ...expected, status: "held" })) return false;

  const lines = await db.prepare(`
    SELECT id,hold_id,source_mechanism,amount_tahawy,idempotency_key
    FROM commission_referral_v3_tahawy_hold_lines
    WHERE hold_id=? ORDER BY source_mechanism
  `).bind(expected.id).all<{
    id: string; hold_id: string; source_mechanism: HoldSource;
    amount_tahawy: string; idempotency_key: string;
  }>();
  const expectedLines = ([
    ["vertical", expected.vertical_source_pool_tahawy],
    ["horizontal", expected.horizontal_source_pool_tahawy],
  ] as const)
    .filter(([, amount]) => amount !== "0")
    .map(([source, amount]) => {
      const key = `referral-v3-tahawy-hold-line:${expected.id}:${source}`;
      return {
        id: key, hold_id: expected.id, source_mechanism: source,
        amount_tahawy: amount, idempotency_key: key,
      };
    }).sort((a, b) => a.source_mechanism.localeCompare(b.source_mechanism));
  return JSON.stringify(lines.results ?? []) === JSON.stringify(expectedLines);
}

/**
 * Reserves TAHAWY-only referral source pools in their own append-only ledger.
 * This operation does not post rewards, claim TAHAWY, release a cash reserve,
 * convert units, or authorize payout.
 */
export async function persistReferralV3TahawyOnlyHold(
  db: ReferralV3TahawyHoldWriterDb,
  allocationId: string,
): Promise<{ ok: true; repeated: boolean; holdId: string; lineCount: number }
  | { ok: false; reason: "hold_unverified" }> {
  let expected: HoldHeader | null = null;
  try {
    if (!clean(allocationId)) return { ok: false, reason: "hold_unverified" };

    const candidates = await db.prepare(`
      SELECT e.id AS enrollment_id,e.allocation_id,e.order_id,e.policy_version,
        e.vertical_source_pool_minor,e.horizontal_source_pool_minor,
        e.vertical_source_pool_tahawy,e.horizontal_source_pool_tahawy,
        s.id AS evidence_snapshot_id,s.snapshot_sha256 AS evidence_snapshot_sha256,
        a.referral_share_minor,a.referral_tree_share_minor,a.transaction_referral_share_minor,
        a.referral_tree_share_tahawy AS allocation_vertical_tahawy,
        a.transaction_referral_share_tahawy AS allocation_horizontal_tahawy,
        o.status AS order_status
      FROM commission_referral_v3_policy_enrollments e
      JOIN commission_referral_v3_evidence_snapshots s ON s.enrollment_id=e.id
      JOIN commission_allocations a ON a.id=e.allocation_id
      JOIN orders o ON o.id=e.order_id
      WHERE e.allocation_id=? LIMIT 2
    `).bind(allocationId).all<{
      enrollment_id: string; allocation_id: string; order_id: string; policy_version: string;
      vertical_source_pool_minor: number; horizontal_source_pool_minor: number;
      vertical_source_pool_tahawy: string; horizontal_source_pool_tahawy: string;
      evidence_snapshot_id: string; evidence_snapshot_sha256: string;
      referral_share_minor: number; referral_tree_share_minor: number; transaction_referral_share_minor: number;
      allocation_vertical_tahawy: string; allocation_horizontal_tahawy: string; order_status: string;
    }>();
    if (!Array.isArray(candidates.results) || candidates.results.length !== 1) {
      return { ok: false, reason: "hold_unverified" };
    }
    const row = candidates.results[0];
    if (!row || row.allocation_id !== allocationId
      || !clean(row.enrollment_id) || !clean(row.order_id)
      || !clean(row.evidence_snapshot_id)
      || row.policy_version !== HOLD_POLICY
      || row.order_status !== "fulfilled"
      || row.vertical_source_pool_minor !== 0 || row.horizontal_source_pool_minor !== 0
      || row.referral_share_minor !== 0 || row.referral_tree_share_minor !== 0
      || row.transaction_referral_share_minor !== 0
      || !canonicalTahawy(row.vertical_source_pool_tahawy)
      || !canonicalTahawy(row.horizontal_source_pool_tahawy)
      || (BigInt(row.vertical_source_pool_tahawy) + BigInt(row.horizontal_source_pool_tahawy) <= 0n)
      || row.allocation_vertical_tahawy !== row.vertical_source_pool_tahawy
      || row.allocation_horizontal_tahawy !== row.horizontal_source_pool_tahawy
      || !/^[0-9a-f]{64}$/.test(row.evidence_snapshot_sha256)) {
      return { ok: false, reason: "hold_unverified" };
    }

    expected = {
      id: `referral-v3-tahawy-hold:${allocationId}`,
      enrollment_id: row.enrollment_id,
      evidence_snapshot_id: row.evidence_snapshot_id,
      allocation_id: allocationId,
      order_id: row.order_id,
      policy_version: HOLD_POLICY,
      vertical_source_pool_tahawy: row.vertical_source_pool_tahawy,
      horizontal_source_pool_tahawy: row.horizontal_source_pool_tahawy,
      evidence_snapshot_sha256: row.evidence_snapshot_sha256,
      idempotency_key: `referral-v3-tahawy-hold:${allocationId}`,
      status: "preparing",
    };

    if (await readBack(db, expected)) {
      return {
        ok: true, repeated: true, holdId: expected.id,
        lineCount: Number(expected.vertical_source_pool_tahawy !== "0")
          + Number(expected.horizontal_source_pool_tahawy !== "0"),
      };
    }
    const existing = await db.prepare(
      "SELECT id FROM commission_referral_v3_tahawy_holds WHERE idempotency_key=? LIMIT 2",
    ).bind(expected.idempotency_key).all<{ id: string }>();
    if (existing.results?.length) return { ok: false, reason: "hold_unverified" };

    const statements: HoldStatement[] = [db.prepare(`
      INSERT INTO commission_referral_v3_tahawy_holds(
        id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
        vertical_source_pool_tahawy,horizontal_source_pool_tahawy,evidence_snapshot_sha256,
        idempotency_key,status
      ) VALUES (?,?,?,?,?,?,?,?,?,?,'preparing')
    `).bind(
      expected.id, expected.enrollment_id, expected.evidence_snapshot_id,
      expected.allocation_id, expected.order_id, expected.policy_version,
      expected.vertical_source_pool_tahawy, expected.horizontal_source_pool_tahawy,
      expected.evidence_snapshot_sha256, expected.idempotency_key,
    )];

    for (const [source, amount] of [
      ["vertical", expected.vertical_source_pool_tahawy],
      ["horizontal", expected.horizontal_source_pool_tahawy],
    ] as const) {
      if (amount === "0") continue;
      const key = `referral-v3-tahawy-hold-line:${expected.id}:${source}`;
      statements.push(db.prepare(`
        INSERT INTO commission_referral_v3_tahawy_hold_lines(
          id,hold_id,source_mechanism,amount_tahawy,idempotency_key
        ) VALUES (?,?,?,?,?)
      `).bind(key, expected.id, source, amount, key));
    }
    statements.push(db.prepare(`
      UPDATE commission_referral_v3_tahawy_holds
      SET status='held',held_at=datetime('now')
      WHERE id=? AND status='preparing'
    `).bind(expected.id));

    await db.batch(statements);
    const verified = await readBack(db, expected);
    return verified
      ? {
          ok: true, repeated: false, holdId: expected.id,
          lineCount: statements.length - 2,
        }
      : { ok: false, reason: "hold_unverified" };
  } catch {
    if (expected) {
      try {
        if (await readBack(db, expected)) {
          return {
            ok: true, repeated: true, holdId: expected.id,
            lineCount: Number(expected.vertical_source_pool_tahawy !== "0")
              + Number(expected.horizontal_source_pool_tahawy !== "0"),
          };
        }
      } catch { /* fail closed when immutable hold readback is unavailable */ }
    }
    return { ok: false, reason: "hold_unverified" };
  }
}

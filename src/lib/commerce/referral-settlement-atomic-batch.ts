/**
 * Atomic execution boundary for a fully materialized referral settlement.
 *
 * Attribution, the immutable snapshot, reward amounts, path rows, route-role
 * rows, reserve reclassifications, and audit event must be prepared by trusted
 * server-side code before this function is called. This module only guarantees
 * their ordered, first-primary D1 batch execution and safe idempotent readback.
 *
 * It deliberately has no payout, reserve-release, or eligibility transition.
 */

export type ReferralSettlementBatchPhase =
  | "header"
  | "reclassification"
  | "destination"
  | "tree_path_evidence"
  | "route_role_evidence"
  | "audit"
  | "commit";

export type ReferralSettlementBatchCommand = {
  phase: ReferralSettlementBatchPhase;
  statement: D1PreparedStatementLike;
};

export type ReferralSettlementIdentity = {
  allocationId: string;
  orderId: string;
  settlementId: string;
  idempotencyKey: string;
};

export type D1ResultLike = {
  success: boolean;
  error?: string;
};

export type D1PreparedStatementLike = {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = unknown>(): Promise<T | null>;
};

export type D1SessionLike = {
  prepare(sql: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1ResultLike[]>;
};

export type FirstPrimaryD1Like = {
  prepare(sql: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1ResultLike[]>;
  withSession(consistency: "first-primary"): D1SessionLike;
};

export type ReferralSettlementReadback = (
  session: D1SessionLike,
  identity: ReferralSettlementIdentity,
) => Promise<boolean>;

export type ReferralSettlementAtomicResult =
  | { status: "committed"; replayed: false }
  | { status: "committed"; replayed: true };

export class ReferralSettlementRetryableError extends Error {
  readonly code = "REFERRAL_SETTLEMENT_PENDING";

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ReferralSettlementRetryableError";
  }
}

export class ReferralSettlementConflictError extends Error {
  readonly code = "REFERRAL_SETTLEMENT_IDEMPOTENCY_CONFLICT";

  constructor(message: string) {
    super(message);
    this.name = "ReferralSettlementConflictError";
  }
}

const PHASE_ORDER: Record<ReferralSettlementBatchPhase, number> = {
  header: 0,
  reclassification: 1,
  destination: 2,
  tree_path_evidence: 3,
  route_role_evidence: 4,
  audit: 5,
  commit: 6,
};

/** Allocation identity, not a request ID, is the stable settlement idempotency scope. */
export function referralSettlementIdempotencyKey(allocationId: string): string {
  assertIdentity(allocationId, "allocationId");
  return `referral-settlement:v1:${allocationId}`;
}

/**
 * Validate the only permitted write order. D1 batch is atomic, but SQLite
 * triggers require each reserve reclassification to exist before its held
 * destination and each child evidence row to exist before the commit guard.
 */
export function assertReferralSettlementBatchOrder(
  commands: readonly ReferralSettlementBatchCommand[],
): void {
  if (!Array.isArray(commands) || commands.length < 3) {
    throw new RangeError("referral settlement batch requires header, audit, and commit commands");
  }
  if (commands[0]?.phase !== "header" || commands.at(-1)?.phase !== "commit") {
    throw new RangeError("referral settlement batch must start with its header and end with commit");
  }
  const counts = new Map<ReferralSettlementBatchPhase, number>();
  let previousOrder = -1;
  for (const command of commands) {
    if (!command || !(command.phase in PHASE_ORDER) || !command.statement) {
      throw new TypeError("referral settlement batch contains an invalid command");
    }
    const order = PHASE_ORDER[command.phase];
    if (order < previousOrder) {
      throw new RangeError("referral settlement batch phases are out of order");
    }
    previousOrder = order;
    counts.set(command.phase, (counts.get(command.phase) ?? 0) + 1);
  }
  if (counts.get("header") !== 1 || counts.get("audit") !== 1 || counts.get("commit") !== 1) {
    throw new RangeError("referral settlement batch requires exactly one header, audit event, and commit");
  }
}

/**
 * Execute one complete, prebuilt settlement in a single primary D1 batch.
 * A first-primary session checks idempotency; a fresh first-primary session reads back after the batch so its bookmark cannot predate the write.
 *
 * readback must verify the exact committed header and immutable snapshot,
 * reserve reclassification conservation, all held reward/surplus destinations,
 * exact tree-path and transaction route-role evidence, and the aggregate
 * referral-pool total. A header-only check is not sufficient.
 *
 * If D1 acknowledges ambiguously, the same readback decides whether the batch
 * committed. If it cannot prove the complete committed state, the caller gets
 * a retryable pending error; it must retry with the same allocation key.
 */
export async function executeReferralSettlementAtomicBatch(
  db: FirstPrimaryD1Like,
  identity: ReferralSettlementIdentity,
  commands: readonly ReferralSettlementBatchCommand[],
  readback: ReferralSettlementReadback,
): Promise<ReferralSettlementAtomicResult> {
  validateIdentity(identity);
  if (identity.idempotencyKey !== referralSettlementIdempotencyKey(identity.allocationId)) {
    throw new ReferralSettlementConflictError("settlement idempotency key is not the canonical allocation-scoped key");
  }
  assertReferralSettlementBatchOrder(commands);
  if (typeof readback !== "function") throw new TypeError("complete settlement readback verifier is required");

  const session = db.withSession("first-primary");
  const existing = await session.prepare(
    `SELECT id, allocation_id, order_id, idempotency_key, status
       FROM commission_referral_settlements
      WHERE allocation_id = ?
      LIMIT 2`,
  ).bind(identity.allocationId).first<{
    id: string;
    allocation_id: string;
    order_id: string;
    idempotency_key: string;
    status: string;
  }>();

  if (existing) {
    if (
      existing.id !== identity.settlementId
      || existing.allocation_id !== identity.allocationId
      || existing.order_id !== identity.orderId
      || existing.idempotency_key !== identity.idempotencyKey
    ) {
      throw new ReferralSettlementConflictError("allocation already has a different settlement identity");
    }
    if (existing.status !== "committed") {
      throw new ReferralSettlementRetryableError(
        "an existing non-committed settlement header requires reconciliation; no second batch was attempted",
      );
    }
    if (!(await safelyVerify(readback, db.withSession("first-primary"), identity))) {
      throw new ReferralSettlementRetryableError(
        "existing committed header could not be proven complete by first-primary readback",
      );
    }
    return { status: "committed", replayed: true };
  }

  let batchError: unknown;
  try {
    const results = await db.batch(commands.map((command) => command.statement));
    if (results.length !== commands.length || results.some((result) => result.success !== true)) {
      batchError = new Error("D1 batch returned an incomplete or unsuccessful statement result set");
    }
  } catch (error) {
    batchError = error;
  }

  // Always resolve the result from the primary, including after a reported
  // batch error: the acknowledgement may have been lost after the commit.
  if (await safelyVerify(readback, db.withSession("first-primary"), identity)) {
    return { status: "committed", replayed: false };
  }

  throw new ReferralSettlementRetryableError(
    batchError
      ? "referral settlement batch did not produce a provably complete commit; reserve and rewards must remain held"
      : "referral settlement batch completed without a provably complete committed readback",
    { cause: batchError },
  );
}

async function safelyVerify(
  readback: ReferralSettlementReadback,
  session: D1SessionLike,
  identity: ReferralSettlementIdentity,
): Promise<boolean> {
  try {
    return (await readback(session, identity)) === true;
  } catch {
    return false;
  }
}

function validateIdentity(identity: ReferralSettlementIdentity): void {
  if (!identity || typeof identity !== "object") {
    throw new TypeError("settlement identity is required");
  }
  assertIdentity(identity.allocationId, "allocationId");
  assertIdentity(identity.orderId, "orderId");
  assertIdentity(identity.settlementId, "settlementId");
  assertIdentity(identity.idempotencyKey, "idempotencyKey");
}

function assertIdentity(value: unknown, name: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new TypeError(`${name} must be a non-empty trimmed string`);
  }
}

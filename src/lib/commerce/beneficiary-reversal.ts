import type { D1Database, D1PreparedStatement, D1Result } from "@cloudflare/workers-types";
import {
  validateBeneficiaryLedgerReversals,
  type BeneficiaryLedgerValidationEntry,
} from "./beneficiary-ledger-validation";

type LedgerRow = {
  id: string;
  allocation_id: string;
  beneficiary_id: string;
  mechanism: BeneficiaryLedgerValidationEntry["mechanism"];
  entry_kind: BeneficiaryLedgerValidationEntry["entryKind"];
  amount_units: string;
  currency: string;
  currency_minor_exponent: number;
  units_per_minor_unit: string;
  scale_version: string;
  idempotency_key: string;
  reverses_entry_id: string | null;
};
type GuardRow = {
  reversed_units: string;
  version: number;
  pending_operation_id: string | null;
};
type OperationRow = {
  operation_id: string;
  amount_units: string;
  proposed_reversed_units: string;
  status: "pending" | "committed";
  original_entry_id: string;
  idempotency_key: string;
  reversal_entry_id: string;
};

export type ReverseBeneficiaryEarningInput = {
  originalEntryId: string;
  amountUnits: string;
  idempotencyKey: string;
  reversalEntryId: string;
  ruleVersion: string;
};

export type ReverseBeneficiaryEarningResult = {
  ok: true;
  alreadyProcessed: boolean;
  reversalEntryId: string;
  cumulativeReversedUnits: string;
};

/**
 * Atomically append a partial reversal for one immutable earning.
 *
 * The caller must pass a stable idempotency key for retries. This function is
 * intentionally not connected to any payout/settlement path. It fails closed
 * when historical reversals cannot be reconciled to a guard row.
 */
export async function reverseBeneficiaryEarning(
  db: D1Database,
  input: ReverseBeneficiaryEarningInput,
): Promise<ReverseBeneficiaryEarningResult> {
  if (!input.originalEntryId.trim() || !input.reversalEntryId.trim() ||
      !input.idempotencyKey.trim() || !input.ruleVersion.trim()) {
    throw new TypeError("reversal identifiers and rule version must not be empty");
  }
  if (!/^[1-9][0-9]*$/.test(input.amountUnits)) {
    throw new TypeError("amountUnits must be a canonical positive decimal integer string");
  }

  const priorOperation = await db.prepare(
    "SELECT operation_id,amount_units,proposed_reversed_units,status,original_entry_id,idempotency_key,reversal_entry_id FROM beneficiary_reversal_operations WHERE idempotency_key=?",
  ).bind(input.idempotencyKey).first<OperationRow>();
  if (priorOperation) {
    if (priorOperation.original_entry_id !== input.originalEntryId ||
        priorOperation.amount_units !== input.amountUnits) {
      throw new Error("idempotency key was already used with a different reversal payload");
    }
    if (priorOperation.status !== "committed") {
      throw new Error("matching reversal operation is not committed; refusing ambiguous retry");
    }
    const priorLedger = await db.prepare(
      "SELECT id,rule_version FROM beneficiary_ledger_entries WHERE id=? AND entry_kind='reversal' AND idempotency_key=? AND reverses_entry_id=? AND amount_units=?",
    ).bind(priorOperation.reversal_entry_id, input.idempotencyKey, input.originalEntryId, input.amountUnits).first<{id:string;rule_version:string}>();
    if (!priorLedger || priorLedger.rule_version !== input.ruleVersion) {
      throw new Error("committed operation does not match the immutable reversal payload or rule version");
    }
    return { ok: true, alreadyProcessed: true, reversalEntryId: priorLedger.id, cumulativeReversedUnits: priorOperation.proposed_reversed_units };
  }

  const original = await db.prepare(
    "SELECT id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id FROM beneficiary_ledger_entries WHERE id=?",
  ).bind(input.originalEntryId).first<LedgerRow & { rule_version: string }>();
  if (!original || original.entry_kind !== "earning") {
    throw new Error("reversal target must be an existing original earning");
  }

  const historyResult = await db.prepare(
    "SELECT id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,idempotency_key,reverses_entry_id FROM beneficiary_ledger_entries WHERE id=? OR reverses_entry_id=? ORDER BY created_at,id",
  ).bind(input.originalEntryId, input.originalEntryId).all<LedgerRow>();
  const history = historyResult.results ?? [];
  const mapped: BeneficiaryLedgerValidationEntry[] = history.map((row) => ({
    id: row.id,
    allocationId: row.allocation_id,
    mechanism: row.mechanism,
    beneficiaryId: row.beneficiary_id,
    currency: row.currency,
    currencyMinorExponent: row.currency_minor_exponent,
    unitsPerMinorUnit: row.units_per_minor_unit,
    scaleVersion: row.scale_version,
    entryKind: row.entry_kind,
    amountUnits: row.amount_units,
    idempotencyKey: row.idempotency_key,
    reversesEntryId: row.reverses_entry_id,
  }));
  validateBeneficiaryLedgerReversals(mapped);
  const cumulativeBefore = mapped
    .filter((entry) => entry.entryKind === "reversal" && entry.reversesEntryId === input.originalEntryId)
    .reduce((sum, entry) => sum + BigInt(entry.amountUnits), 0n);
  const originalUnits = BigInt(original.amount_units);
  const amount = BigInt(input.amountUnits);
  const cumulativeAfter = cumulativeBefore + amount;
  if (cumulativeAfter > originalUnits) {
    throw new RangeError("cumulative reversal amount must not exceed original earning");
  }

  // Initialize only when absent. Re-inserting an existing guard would run the
  // clean-history initialization trigger even when INSERT OR IGNORE later ignores
  // the unique-key conflict, so first check and only then attempt initialization.
  let guard = await db.prepare(
    "SELECT reversed_units,version,pending_operation_id FROM beneficiary_reversal_guards WHERE original_entry_id=?",
  ).bind(input.originalEntryId).first<GuardRow>();
  if (!guard) {
    await db.prepare(
      "INSERT OR IGNORE INTO beneficiary_reversal_guards (original_entry_id,reversed_units,version,pending_operation_id) VALUES (?,'0',0,NULL)",
    ).bind(input.originalEntryId).run();
    guard = await db.prepare(
      "SELECT reversed_units,version,pending_operation_id FROM beneficiary_reversal_guards WHERE original_entry_id=?",
    ).bind(input.originalEntryId).first<GuardRow>();
  }
  if (!guard || guard.pending_operation_id !== null ||
      guard.reversed_units !== cumulativeBefore.toString()) {
    throw new Error("reversal guard does not match the complete immutable ledger history");
  }
  const committedOperations = await db.prepare(
    "SELECT COUNT(*) AS count FROM beneficiary_reversal_operations WHERE original_entry_id=? AND status='committed'",
  ).bind(input.originalEntryId).first<{count:number}>();
  const reversalCount = mapped.filter((entry) => entry.entryKind === "reversal").length;
  if (guard.version !== reversalCount || (committedOperations?.count ?? 0) !== reversalCount) {
    throw new Error("reversal guard version/history mismatch; explicit reconciliation is required");
  }

  const operationId = `reversal-op:${input.idempotencyKey}`;
  const statements: D1PreparedStatement[] = [
    db.prepare(
      "INSERT INTO beneficiary_reversal_operations (operation_id,original_entry_id,idempotency_key,reversal_entry_id,amount_units,proposed_reversed_units,expected_version,beneficiary_id,allocation_id,mechanism,currency,currency_minor_exponent,units_per_minor_unit,scale_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')",
    ).bind(operationId, input.originalEntryId, input.idempotencyKey, input.reversalEntryId, input.amountUnits,
      cumulativeAfter.toString(), guard.version, original.beneficiary_id, original.allocation_id,
      original.mechanism, original.currency, original.currency_minor_exponent,
      original.units_per_minor_unit, original.scale_version),
    db.prepare(
      "UPDATE beneficiary_reversal_guards SET reversed_units=?,version=version+1,pending_operation_id=?,updated_at=datetime('now') WHERE original_entry_id=? AND version=? AND reversed_units=? AND pending_operation_id IS NULL",
    ).bind(cumulativeAfter.toString(), operationId, input.originalEntryId, guard.version, guard.reversed_units),
    db.prepare(
      "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,?,'reversal',?,?,?,?,?,?,?,?)",
    ).bind(input.reversalEntryId, original.allocation_id, original.beneficiary_id, original.mechanism,
      input.amountUnits, original.currency, original.currency_minor_exponent,
      original.units_per_minor_unit, original.scale_version, input.ruleVersion,
      input.idempotencyKey, input.originalEntryId),
    db.prepare(
      "UPDATE beneficiary_reversal_operations SET status='committed',committed_at=datetime('now') WHERE operation_id=? AND status='pending'",
    ).bind(operationId),
    db.prepare(
      "UPDATE beneficiary_reversal_guards SET pending_operation_id=NULL,updated_at=datetime('now') WHERE original_entry_id=? AND pending_operation_id=? AND version=? AND reversed_units=?",
    ).bind(input.originalEntryId, operationId, guard.version + 1, cumulativeAfter.toString()),
  ];
  let results: D1Result[];
  try {
    results = await db.batch(statements);
  } catch (error) {
    // A simultaneous same-key request may lose the unique-key race. Resolve it
    // only if the winning transaction committed the exact same payload. A
    // diagnostic read must never replace the original batch failure.
    try {
      const winner = await db.prepare(
        "SELECT operation_id,amount_units,proposed_reversed_units,status,original_entry_id,idempotency_key,reversal_entry_id FROM beneficiary_reversal_operations WHERE idempotency_key=?",
      ).bind(input.idempotencyKey).first<OperationRow>();
      if (winner?.status === "committed" &&
          winner.original_entry_id === input.originalEntryId &&
          winner.amount_units === input.amountUnits) {
        const winnerLedger = await db.prepare(
          "SELECT id,rule_version FROM beneficiary_ledger_entries WHERE id=? AND entry_kind='reversal' AND idempotency_key=? AND reverses_entry_id=? AND amount_units=?",
        ).bind(winner.reversal_entry_id, input.idempotencyKey, input.originalEntryId, input.amountUnits).first<{id:string;rule_version:string}>();
        if (winnerLedger && winnerLedger.rule_version === input.ruleVersion) {
          return { ok: true, alreadyProcessed: true, reversalEntryId: winnerLedger.id, cumulativeReversedUnits: winner.proposed_reversed_units };
        }
      }
    } catch {
      // Preserve the transaction error; this read was best-effort diagnosis.
    }
    throw error;
  }
  const expectedChanges = [1, 1, 1, 1, 1];
  for (let index = 0; index < expectedChanges.length; index += 1) {
    const changes = results[index]?.meta?.changes;
    if (changes !== expectedChanges[index]) {
      throw new Error(`reversal batch statement ${index + 1} affected ${String(changes)} rows; expected exactly 1`);
    }
  }
  return {
    ok: true,
    alreadyProcessed: false,
    reversalEntryId: input.reversalEntryId,
    cumulativeReversedUnits: cumulativeAfter.toString(),
  };
}

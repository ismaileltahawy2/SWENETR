import type { CommissionDestinationPlan } from "./commission-destination-allocation-v2";

export type PendingDestinationLedgerDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

/**
 * Persists the normalized pending destination subledger and its pending Budget
 * Surplus subset. These are unfunded entitlement records, not cash postings.
 * The final commit row is the atomic completeness proof consumed by the vault guard.
 */
export function buildPendingDestinationLedgerStatements(input: {
  db: PendingDestinationLedgerDb;
  vaultId: string;
  orderId: string;
  currency: string;
  plan: CommissionDestinationPlan;
  planSha256: string;
  evidenceSha256: string;
}): unknown[] {
  if (!input.vaultId.trim() || !input.orderId.trim() || !/^[A-Z]{3}$/.test(input.currency)
    || !/^[0-9a-f]{64}$/.test(input.planSha256)
    || !/^[0-9a-f]{64}$/.test(input.evidenceSha256)
    || input.plan.totalAccountedMinor !== input.plan.commissionMinor) {
    throw new TypeError("pending destination ledger envelope is malformed or not conserved");
  }
  const statements: unknown[] = [];
  let surplusLineCount = 0;
  let surplusTotalMinor = 0;
  for (const [index, line] of input.plan.lines.entries()) {
    if (!Number.isSafeInteger(line.amountMinor) || line.amountMinor <= 0) {
      throw new TypeError("pending destination ledger lines must contain positive safe minor units");
    }
    const lineId = `${input.vaultId}:destination:${index}`;
    const idempotencyKey = `commission-destination-line:${input.vaultId}:${index}`;
    statements.push(input.db.prepare(`INSERT INTO commission_pending_destination_lines (
      id,vault_id,order_id,policy_version,line_index,currency,source_component,destination,recipient_id,
      disposition,reason,amount_minor,depth_from_root,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      lineId,input.vaultId,input.orderId,input.plan.policyVersion,index,input.currency,
      line.sourceComponent,line.destination,line.recipientId,line.disposition,line.reason,
      line.amountMinor,line.depthFromRoot,idempotencyKey,
    ));
    if (line.destination === "budget_surplus" && line.disposition === "budget_surplus") {
      surplusLineCount += 1;
      surplusTotalMinor += line.amountMinor;
      statements.push(input.db.prepare(`INSERT INTO commission_pending_budget_surplus_entries (
        id,vault_id,order_id,destination_line_id,source_component,currency,amount_minor,reason,idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?)`).bind(
        `${input.vaultId}:budget-surplus:${index}`,input.vaultId,input.orderId,lineId,
        line.sourceComponent,input.currency,line.amountMinor,line.reason,
        `commission-pending-budget-surplus:${input.vaultId}:${index}`,
      ));
    }
  }
  if (!Number.isSafeInteger(surplusTotalMinor)) throw new RangeError("pending Budget Surplus total exceeds safe integer range");
  statements.push(input.db.prepare(`INSERT INTO commission_pending_destination_plan_commits (
    id,vault_id,order_id,policy_version,plan_sha256,evidence_sha256,line_count,total_minor,
    surplus_line_count,surplus_total_minor,idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(
    `${input.vaultId}:destination-plan-commit`,input.vaultId,input.orderId,input.plan.policyVersion,
    input.planSha256,input.evidenceSha256,input.plan.lines.length,input.plan.totalAccountedMinor,
    surplusLineCount,surplusTotalMinor,`commission-destination-plan-commit:${input.vaultId}`,
  ));
  return statements;
}

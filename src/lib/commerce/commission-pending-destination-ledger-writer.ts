import {
  COMMISSION_DESTINATION_POLICY_V2,
  type CommissionDestinationPlan,
  type CommissionDestinationLine,
} from "./commission-destination-allocation-v2";

export type PendingDestinationLedgerDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

function validateDestinationLine(line: CommissionDestinationLine): void {
  const recipient = line.recipientId;
  const hasRecipient = typeof recipient === "string" && recipient.length > 0 && recipient.trim() === recipient;
  const surplus = line.destination === "budget_surplus" && line.disposition === "budget_surplus";
  const validSourceDestination =
    (line.sourceComponent === "project" && line.destination === "project")
    || (line.sourceComponent === "association" && (line.destination === "association" || line.destination === "budget_surplus"))
    || (line.sourceComponent === "vertical" && ["vertical_merchant", "vertical_customer", "budget_surplus"].includes(line.destination))
    || (line.sourceComponent === "horizontal" && ["horizontal_merchant", "budget_surplus"].includes(line.destination));
  if (!validSourceDestination) throw new TypeError("pending destination source and destination are inconsistent");

  if (line.sourceComponent === "project") {
    if (line.disposition !== "retained" || line.reason !== "project_share" || recipient !== "swenetr_project" || line.depthFromRoot !== null) {
      throw new TypeError("project destination line is malformed");
    }
    return;
  }
  if (surplus) {
    if (recipient !== null || line.depthFromRoot !== null
      || !["verified_absent", "fractional_remainder"].includes(line.reason)) {
      throw new TypeError("Budget Surplus destination line is malformed");
    }
    return;
  }
  if (line.destination === "budget_surplus") {
    throw new TypeError("Budget Surplus destination requires the budget_surplus disposition");
  }
  if (line.disposition === "reward") {
    if (!hasRecipient || line.reason !== "eligible_beneficiary") {
      throw new TypeError("reward destination line requires an eligible recipient");
    }
    if (line.sourceComponent === "vertical") {
      if (!Number.isSafeInteger(line.depthFromRoot) || (line.depthFromRoot as number) < 0) {
        throw new TypeError("vertical reward requires a valid ancestry depth");
      }
    } else if (line.depthFromRoot !== null) {
      throw new TypeError("non-vertical reward cannot carry ancestry depth");
    }
    return;
  }
  if (line.disposition === "held") {
    if (recipient !== null || line.depthFromRoot !== null || line.reason !== "evidence_unverified") {
      throw new TypeError("held destination line must preserve unverified evidence without a recipient");
    }
    return;
  }
  throw new TypeError("pending destination disposition is invalid");
}

/**
 * Persists normalized pending destination entitlements and their pending Budget
 * Surplus subset. These are unfunded entitlement records, not cash postings.
 * The final commit row is the atomic completeness proof consumed by the vault guard.
 */
export function buildPendingDestinationLedgerStatements(input: {
  db: PendingDestinationLedgerDb;
  vaultId: string;
  orderId: string;
  currency: string;
  currencyMinorUnitPrecision: number;
  currencyDefinitionVersionId: string;
  plan: CommissionDestinationPlan;
  planSha256: string;
  evidenceSha256: string;
}): unknown[] {
  const plan = input.plan;
  if (!input.vaultId.trim() || !input.orderId.trim() || !/^[A-Z]{3}$/.test(input.currency)
    || !Number.isInteger(input.currencyMinorUnitPrecision) || input.currencyMinorUnitPrecision < 0 || input.currencyMinorUnitPrecision > 4
    || !input.currencyDefinitionVersionId.trim()
    || !/^[0-9a-f]{64}$/.test(input.planSha256)
    || !/^[0-9a-f]{64}$/.test(input.evidenceSha256)
    || plan.policyVersion !== COMMISSION_DESTINATION_POLICY_V2
    || !Number.isSafeInteger(plan.commissionMinor) || plan.commissionMinor < 0
    || !Number.isSafeInteger(plan.totalAccountedMinor) || plan.totalAccountedMinor !== plan.commissionMinor
    || !Number.isSafeInteger(plan.projectShareMinor) || plan.projectShareMinor < 0
    || !Number.isSafeInteger(plan.associationPoolMinor) || plan.associationPoolMinor < 0
    || !Number.isSafeInteger(plan.verticalPoolMinor) || plan.verticalPoolMinor < 0
    || !Number.isSafeInteger(plan.horizontalPoolMinor) || plan.horizontalPoolMinor < 0
    || plan.projectShareMinor + plan.associationPoolMinor + plan.verticalPoolMinor + plan.horizontalPoolMinor !== plan.commissionMinor
    || !["verified_present", "verified_absent", "unverified"].includes(plan.associationState)
    || !Array.isArray(plan.lines)) {
    throw new TypeError("pending destination ledger envelope is malformed or not conserved");
  }
  // Validate the entire plan before touching the database adapter.
  const statementSpecs: Array<{ sql: string; values: unknown[] }> = [];
  let accountedTotalMinor = 0;
  let surplusLineCount = 0;
  let surplusTotalMinor = 0;
  const uniqueLines = new Set<string>();
  const sourceTotals = { project: 0, association: 0, vertical: 0, horizontal: 0 };
  for (const [index, line] of plan.lines.entries()) {
    if (!Number.isSafeInteger(line.amountMinor) || line.amountMinor <= 0) {
      throw new TypeError("pending destination ledger lines must contain positive safe minor units");
    }
    validateDestinationLine(line);
    const uniqueKey = [line.sourceComponent, line.destination, line.recipientId ?? "∅", line.disposition, line.reason].join("|");
    if (uniqueLines.has(uniqueKey)) throw new TypeError("pending destination ledger contains a duplicate entitlement line");
    uniqueLines.add(uniqueKey);
    accountedTotalMinor += line.amountMinor;
    sourceTotals[line.sourceComponent] += line.amountMinor;
    if (!Number.isSafeInteger(accountedTotalMinor) || !Number.isSafeInteger(sourceTotals[line.sourceComponent])) {
      throw new RangeError("pending destination total exceeds safe integer range");
    }
    const lineId = `${input.vaultId}:destination:${index}`;
    const idempotencyKey = `commission-destination-line:${input.vaultId}:${index}`;
    statementSpecs.push({
      sql: `INSERT INTO commission_pending_destination_lines (
        id,vault_id,order_id,policy_version,line_index,currency,currency_minor_unit_precision,currency_definition_version_id,source_component,destination,recipient_id,
        disposition,reason,amount_minor,depth_from_root,idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      values: [
        lineId,input.vaultId,input.orderId,plan.policyVersion,index,input.currency,input.currencyMinorUnitPrecision,input.currencyDefinitionVersionId,
        line.sourceComponent,line.destination,line.recipientId,line.disposition,line.reason,
        line.amountMinor,line.depthFromRoot,idempotencyKey,
      ],
    });
    if (line.destination === "budget_surplus" && line.disposition === "budget_surplus") {
      surplusLineCount += 1;
      surplusTotalMinor += line.amountMinor;
      if (!Number.isSafeInteger(surplusTotalMinor)) {
        throw new RangeError("pending Budget Surplus total exceeds safe integer range");
      }
      statementSpecs.push({
        sql: `INSERT INTO commission_pending_budget_surplus_entries (
          id,vault_id,order_id,destination_line_id,source_component,currency,currency_minor_unit_precision,currency_definition_version_id,amount_minor,reason,idempotency_key
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        values: [
          `${input.vaultId}:budget-surplus:${index}`,input.vaultId,input.orderId,lineId,
          line.sourceComponent,input.currency,input.currencyMinorUnitPrecision,input.currencyDefinitionVersionId,line.amountMinor,line.reason,
          `commission-pending-budget-surplus:${input.vaultId}:${index}`,
        ],
      });
    }
  }
  if (accountedTotalMinor !== plan.commissionMinor
    || sourceTotals.project !== plan.projectShareMinor
    || sourceTotals.association !== plan.associationPoolMinor
    || sourceTotals.vertical !== plan.verticalPoolMinor
    || sourceTotals.horizontal !== plan.horizontalPoolMinor) {
    throw new TypeError("pending destination lines do not reconcile to the immutable commission component totals");
  }
  statementSpecs.push({
    sql: `INSERT INTO commission_pending_destination_plan_commits (
      id,vault_id,order_id,policy_version,plan_sha256,evidence_sha256,line_count,total_minor,
      surplus_line_count,surplus_total_minor,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    values: [
      `${input.vaultId}:destination-plan-commit`,input.vaultId,input.orderId,plan.policyVersion,
      input.planSha256,input.evidenceSha256,plan.lines.length,accountedTotalMinor,
      surplusLineCount,surplusTotalMinor,`commission-destination-plan-commit:${input.vaultId}`,
    ],
  });
  return statementSpecs.map((statement) => input.db.prepare(statement.sql).bind(...statement.values));
}

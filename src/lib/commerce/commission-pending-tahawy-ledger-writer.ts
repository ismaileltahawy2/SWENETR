import { REGISTRATION_TREE_RULE_V1, REGISTRATION_TREE_RULE_V2 } from "./registration-referral-weighting";
import { calculateCommissionTahawy, splitCommissionTahawy } from "./commission-tahawy";
import type { TahawyCommissionPlan, TahawyCommissionLine } from "./commission-tahawy-allocation";

export type PendingTahawyLedgerDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

const canonicalTahawy = (value: unknown): value is string =>
  typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

function validateLine(line: TahawyCommissionLine): void {
  if (!canonicalTahawy(line.amountTahawy) || BigInt(line.amountTahawy) <= 0n) {
    throw new TypeError("TAHAWY pending lines require positive canonical integer strings");
  }
  if (line.component === "project") {
    if (line.destination !== "project" || line.recipientId !== "swenetr_project"
      || line.disposition !== "retained" || line.reason !== "project_share" || line.depthFromRoot !== null) {
      throw new TypeError("TAHAWY project line is malformed");
    }
    return;
  }
  const componentDestinationValid = line.component === "association"
    ? line.destination === "association"
    : line.component === "vertical"
      ? ["vertical_merchant", "vertical_customer"].includes(line.destination)
      : line.component === "horizontal"
        ? line.destination === "horizontal_merchant"
        : false;
  if (line.destination === "budget_surplus") {
    if (line.recipientId !== null || line.disposition !== "budget_surplus"
      || !["verified_absent","fractional_remainder"].includes(line.reason) || line.depthFromRoot !== null) {
      throw new TypeError("TAHAWY Budget Surplus line is malformed");
    }
    return;
  }
  if (!componentDestinationValid) {
    throw new TypeError("TAHAWY component and beneficiary destination are inconsistent");
  }
  if (line.disposition === "held") {
    if (line.recipientId !== null || line.reason !== "evidence_unverified" || line.depthFromRoot !== null) {
      throw new TypeError("TAHAWY held line is malformed");
    }
    return;
  }
  if (line.disposition !== "reward" || line.reason !== "eligible_beneficiary"
    || !clean(line.recipientId)) {
    throw new TypeError("TAHAWY reward line requires a verified recipient");
  }
  if (line.component === "vertical") {
    if (!Number.isSafeInteger(line.depthFromRoot) || (line.depthFromRoot as number) < 0
      || !["vertical_merchant","vertical_customer"].includes(line.destination)) {
      throw new TypeError("TAHAWY vertical reward line requires a valid path and ancestry depth");
    }
  } else if (line.depthFromRoot !== null) {
    throw new TypeError("TAHAWY non-vertical reward line cannot carry ancestry depth");
  }
}

export function buildPendingTahawyLedgerStatements(input: {
  db: PendingTahawyLedgerDb;
  vaultId: string;
  orderId: string;
  sellerMerchantId: string;
  customerId: string;
  grossMinor: number;
  plan: TahawyCommissionPlan;
  planSha256: string;
  evidenceSha256: string;
}): unknown[] {
  if (!clean(input.vaultId) || !clean(input.orderId)
    || !clean(input.sellerMerchantId) || !clean(input.customerId)
    || !Number.isSafeInteger(input.grossMinor) || input.grossMinor <= 0
    || input.sellerMerchantId === input.customerId
    || !/^[0-9a-f]{64}$/.test(input.planSha256)
    || !/^[0-9a-f]{64}$/.test(input.evidenceSha256)
    || input.plan.rateRuleVersion !== "commission-tahawy-v2-250bp"
    || input.plan.splitRuleVersion !== "commission-tahawy-v1-50-20-20-10"
    || ![REGISTRATION_TREE_RULE_V1,REGISTRATION_TREE_RULE_V2].includes(input.plan.treeWeightingRuleVersion)
    || !canonicalTahawy(input.plan.commissionTahawy)
    || !canonicalTahawy(input.plan.projectTahawy)
    || !canonicalTahawy(input.plan.referralTreeTahawy)
    || !canonicalTahawy(input.plan.transactionReferralTahawy)
    || input.plan.associationTahawy !== "0"
    || input.plan.lines.length === 0) {
    throw new TypeError("pending TAHAWY commission envelope is malformed");
  }
  const expected = splitCommissionTahawy(calculateCommissionTahawy(BigInt(input.grossMinor)));
  if (input.plan.commissionTahawy !== expected.commissionTahawy.toString()
    || input.plan.projectTahawy !== expected.projectTahawy.toString()
    || input.plan.referralTreeTahawy !== expected.referralTreeTahawy.toString()
    || input.plan.transactionReferralTahawy !== expected.transactionReferralTahawy.toString()) {
    throw new TypeError("TAHAWY projections do not match the exact gross-sale policy pools");
  }
  const componentTotals = {project:0n,vertical:0n,horizontal:0n};
  let total = 0n;
  const unique = new Set<string>();
  const statements: unknown[] = [];
  const transactionPrincipals = new Set([input.sellerMerchantId,input.customerId]);
  for (const [index,line] of input.plan.lines.entries()) {
    validateLine(line);
    if (line.disposition === "reward" && line.recipientId !== null && transactionPrincipals.has(line.recipientId)) {
      throw new TypeError("pending TAHAWY reward cannot target either transaction principal");
    }
    const key = [line.component,line.destination,line.recipientId ?? "∅",line.disposition,line.reason,line.depthFromRoot ?? "∅"].join("|");
    if (unique.has(key)) throw new TypeError("pending TAHAWY plan contains duplicate entitlement lines");
    unique.add(key);
    const amount = BigInt(line.amountTahawy);
    componentTotals[line.component] += amount;
    total += amount;
    const id = input.vaultId + ":tahawy:" + index;
    statements.push(input.db.prepare(`INSERT INTO commission_pending_tahawy_lines(
      id,vault_id,order_id,line_index,component,destination,recipient_id,disposition,reason,
      amount_tahawy,depth_from_root,rate_rule_version,split_rule_version,tree_weighting_rule_version,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      id,input.vaultId,input.orderId,index,line.component,line.destination,line.recipientId,
      line.disposition,line.reason,line.amountTahawy,line.depthFromRoot,input.plan.rateRuleVersion,
      input.plan.splitRuleVersion,input.plan.treeWeightingRuleVersion,
      "commission-pending-tahawy:" + input.vaultId + ":" + index,
    ));
  }
  const expectedComponents = {
    project:BigInt(input.plan.projectTahawy),
    vertical:BigInt(input.plan.referralTreeTahawy),
    horizontal:BigInt(input.plan.transactionReferralTahawy),
  };
  const expectedNonAssociationTotal = expectedComponents.project + expectedComponents.vertical + expectedComponents.horizontal;
  if (total !== expectedNonAssociationTotal
    || total !== BigInt(input.plan.totalAccountedTahawy)
    || componentTotals.project !== expectedComponents.project
    || componentTotals.vertical !== expectedComponents.vertical
    || componentTotals.horizontal !== expectedComponents.horizontal
    || total + expected.associationTahawy !== expected.commissionTahawy) {
    throw new TypeError("pending TAHAWY lines do not conserve the immutable commission component pools");
  }
  statements.push(input.db.prepare(`INSERT INTO commission_pending_tahawy_plan_commits(
    id,vault_id,order_id,rate_rule_version,split_rule_version,tree_weighting_rule_version,
    plan_sha256,evidence_sha256,line_count,total_input_tahawy,total_accounted_tahawy,
    project_total_tahawy,association_total_tahawy,vertical_total_tahawy,horizontal_total_tahawy,idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    input.vaultId + ":tahawy-plan-commit",input.vaultId,input.orderId,
    input.plan.rateRuleVersion,input.plan.splitRuleVersion,input.plan.treeWeightingRuleVersion,
    input.planSha256,input.evidenceSha256,input.plan.lines.length,total.toString(),total.toString(),
    componentTotals.project.toString(),"0",
    componentTotals.vertical.toString(),componentTotals.horizontal.toString(),
    "commission-pending-tahawy-commit:" + input.vaultId,
  ));
  return statements;
}

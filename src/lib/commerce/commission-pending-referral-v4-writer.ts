import {
  digestReferralV3OrderEvidenceSnapshot,
  validateReferralV3OrderEvidence,
  type ReferralV3OrderEvidence,
} from "./referral-v3-order-evidence";
import {
  buildReferralV4SettlementPlan,
  buildReferralV4SettlementPlanTahawy,
  REFERRAL_SETTLEMENT_POLICY_V4,
  type ReferralV4Recipient,
} from "./referral-v4-settlement-plan";
import { REGISTRATION_TREE_RULE_V1 } from "./registration-referral-weighting";

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
};
export type PendingReferralV4WriterDb = {
  prepare(sql: string): D1Statement;
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

export type PendingReferralV4CurrencyPersistenceInput = {
  vaultId: string;
  orderId: string;
  sourceDestinationCommitId: string;
  /** SHA-256 from the immutable V2 destination-policy evidence snapshot. */
  sourceFulfillmentEvidenceSha256: string;
  currency: string;
  currencyMinorUnitPrecision: number;
  currencyDefinitionVersionId: string;
  verticalPoolMinor: number;
  horizontalPoolMinor: number;
  orderEvidence: ReferralV3OrderEvidence;
  treeWeightingRuleVersion: typeof REGISTRATION_TREE_RULE_V1;
  verticalMerchantRecipients: readonly ReferralV4Recipient[];
  verticalCustomerRecipients: readonly ReferralV4Recipient[];
  horizontalMerchantRecipients: readonly ReferralV4Recipient[];
};

export type PendingReferralV4CurrencyPersistencePlan = {
  planId: string;
  planJson: string;
  planSha256: string;
  evidenceJson: string;
  evidenceSha256: string;
  lineCount: number;
  totalInputMinor: number;
  totalAccountedMinor: number;
  verticalPoolMinor: number;
  horizontalPoolMinor: number;
  statements: D1Statement[];
};

/**
 * Build, but do not execute, the complete V4 currency-minor persistence batch.
 * The caller must source every input from the immutable pending-vault snapshot
 * and append the returned statements to the same atomic batch that owns the
 * pending-vault lifecycle. This function performs no database reads or writes.
 */
export async function buildPendingReferralV4CurrencyPersistencePlan(
  db: PendingReferralV4WriterDb,
  input: PendingReferralV4CurrencyPersistenceInput,
): Promise<PendingReferralV4CurrencyPersistencePlan> {
  if (![input.vaultId, input.orderId, input.sourceDestinationCommitId,
    input.currencyDefinitionVersionId].every(clean)
    || !/^[A-Z]{3}$/.test(input.currency)
    || !/^[0-9a-f]{64}$/.test(input.sourceFulfillmentEvidenceSha256)
    || !Number.isInteger(input.currencyMinorUnitPrecision)
    || input.currencyMinorUnitPrecision < 0 || input.currencyMinorUnitPrecision > 4
    || !Number.isSafeInteger(input.verticalPoolMinor) || input.verticalPoolMinor < 0
    || !Number.isSafeInteger(input.horizontalPoolMinor) || input.horizontalPoolMinor < 0
    || !Number.isSafeInteger(input.verticalPoolMinor + input.horizontalPoolMinor)
    || input.orderEvidence.orderId !== input.orderId
    || input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1) {
    throw new TypeError("V4 pending currency persistence input is malformed or not bound to the immutable order snapshot");
  }

  const verifiedSnapshot = validateReferralV3OrderEvidence(input.orderEvidence);
  const evidenceJson = verifiedSnapshot.snapshotCanonicalMaterial;
  const evidenceSha256 = await digestReferralV3OrderEvidenceSnapshot(verifiedSnapshot);
  const plan = buildReferralV4SettlementPlan({
    orderEvidence: input.orderEvidence,
    treeWeightingRuleVersion: input.treeWeightingRuleVersion,
    verticalMerchantRecipients: input.verticalMerchantRecipients,
    verticalCustomerRecipients: input.verticalCustomerRecipients,
    horizontalMerchantRecipients: input.horizontalMerchantRecipients,
    verticalPoolMinor: input.verticalPoolMinor,
    horizontalPoolMinor: input.horizontalPoolMinor,
  });
  if (plan.policyVersion !== REFERRAL_SETTLEMENT_POLICY_V4
    || plan.evidenceRuleVersion !== verifiedSnapshot.ruleVersion
    || plan.snapshotCanonicalMaterial !== evidenceJson
    || plan.totalInputMinor !== input.verticalPoolMinor + input.horizontalPoolMinor
    || plan.totalAccountedMinor !== plan.totalInputMinor) {
    throw new Error("V4 pending currency plan failed evidence binding or independent pool conservation");
  }

  const planJson = JSON.stringify(plan);
  const planSha256 = await sha256Hex(planJson);
  const planId = input.vaultId + ":referral-v4:currency_minor";
  const idempotencyKey = "commission-pending-referral-v4:" + input.vaultId + ":currency_minor";
  const statements: D1Statement[] = [
    db.prepare(`INSERT INTO commission_pending_referral_v4_plans(
      id,vault_id,order_id,source_destination_commit_id,policy_version,evidence_rule_version,
      tree_weighting_rule_version,unit_domain,currency,currency_minor_unit_precision,
      currency_definition_version_id,vertical_pool_minor,horizontal_pool_minor,total_input_minor,
      total_accounted_minor,evidence_json,evidence_sha256,source_fulfillment_evidence_sha256,
      plan_json,plan_sha256,line_count,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      planId,input.vaultId,input.orderId,input.sourceDestinationCommitId,
      plan.policyVersion,plan.evidenceRuleVersion,plan.treeWeightingRuleVersion,"currency_minor",
      input.currency,input.currencyMinorUnitPrecision,input.currencyDefinitionVersionId,
      input.verticalPoolMinor,input.horizontalPoolMinor,plan.totalInputMinor,plan.totalAccountedMinor,
      evidenceJson,evidenceSha256,input.sourceFulfillmentEvidenceSha256,
      planJson,planSha256,plan.lines.length,idempotencyKey,
    ),
  ];

  plan.lines.forEach((line,index) => {
    const lineId = input.vaultId + ":referral-v4:currency_minor:line:" + index;
    statements.push(db.prepare(`INSERT INTO commission_pending_referral_v4_lines(
      id,plan_id,vault_id,order_id,line_index,mechanism,subpath,recipient_id,disposition,
      disposition_reason,amount_minor,depth_from_root,currency,currency_minor_unit_precision,
      currency_definition_version_id,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      lineId,planId,input.vaultId,input.orderId,index,line.mechanism,line.subpath,
      line.recipientId,line.disposition,line.dispositionReason,line.amountMinor,line.depthFromRoot,
      input.currency,input.currencyMinorUnitPrecision,input.currencyDefinitionVersionId,
      "commission-pending-referral-v4-line:"+input.vaultId+":"+index,
    ));
    if (line.disposition === "budget_surplus") {
      statements.push(db.prepare(`INSERT INTO commission_pending_referral_v4_budget_surplus_entries(
        id,plan_id,line_id,vault_id,order_id,mechanism,currency,currency_minor_unit_precision,
        currency_definition_version_id,amount_minor,reason,status,idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
        lineId+":budget-surplus",planId,lineId,input.vaultId,input.orderId,line.mechanism,
        input.currency,input.currencyMinorUnitPrecision,input.currencyDefinitionVersionId,
        line.amountMinor,line.dispositionReason,"pending_collection",
        "commission-pending-referral-v4-budget-surplus:"+lineId,
      ));
    }
  });

  const surplusLines = plan.lines.filter(line => line.disposition === "budget_surplus");
  const surplusTotalMinor = surplusLines.reduce((sum,line) => sum + line.amountMinor,0);
  statements.push(db.prepare(`INSERT INTO commission_pending_referral_v4_plan_commits(
    id,plan_id,vault_id,order_id,plan_sha256,evidence_sha256,line_count,total_input_minor,
    vertical_pool_minor,horizontal_pool_minor,surplus_line_count,surplus_total_minor,idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    planId+":commit",planId,input.vaultId,input.orderId,planSha256,evidenceSha256,
    plan.lines.length,plan.totalInputMinor,input.verticalPoolMinor,input.horizontalPoolMinor,
    surplusLines.length,surplusTotalMinor,
    "commission-pending-referral-v4-commit:"+planId,
  ));

  return {
    planId,planJson,planSha256,evidenceJson,evidenceSha256,
    lineCount:plan.lines.length,totalInputMinor:plan.totalInputMinor,
    totalAccountedMinor:plan.totalAccountedMinor,
    verticalPoolMinor:input.verticalPoolMinor,horizontalPoolMinor:input.horizontalPoolMinor,
    statements,
  };
}


export type PendingReferralV4TahawyPersistenceInput = {
  vaultId: string;
  orderId: string;
  sourceDestinationCommitId: string;
  /** SHA-256 of the immutable V2 destination-policy evidence snapshot. */
  sourceFulfillmentEvidenceSha256: string;
  sourceCurrency: string;
  sourceCurrencyMinorUnitPrecision: number;
  sourceCurrencyDefinitionVersionId: string;
  /** Exact, unrounded TAHAWY source pools from the pending-vault snapshot. */
  verticalPoolTahawy: bigint;
  horizontalPoolTahawy: bigint;
  orderEvidence: ReferralV3OrderEvidence;
  treeWeightingRuleVersion: typeof REGISTRATION_TREE_RULE_V1;
  verticalMerchantRecipients: readonly ReferralV4Recipient[];
  verticalCustomerRecipients: readonly ReferralV4Recipient[];
  horizontalMerchantRecipients: readonly ReferralV4Recipient[];
};

export type PendingReferralV4TahawyPersistencePlan = {
  planId: string;
  planJson: string;
  planSha256: string;
  evidenceJson: string;
  evidenceSha256: string;
  lineCount: number;
  totalInputTahawy: string;
  totalAccountedTahawy: string;
  verticalPoolTahawy: string;
  horizontalPoolTahawy: string;
  statements: D1Statement[];
};

/**
 * Build exact V4 TAHAWY pending projections. Amounts remain canonical decimal
 * strings backed by BigInt; this writer never casts TAHAWY through Number or
 * SQLite numeric arithmetic. The lines must be exact projections of the
 * already-committed canonical pending TAHAWY commission ledger.
 */
export async function buildPendingReferralV4TahawyPersistencePlan(
  db: PendingReferralV4WriterDb,
  input: PendingReferralV4TahawyPersistenceInput,
): Promise<PendingReferralV4TahawyPersistencePlan> {
  if (![input.vaultId,input.orderId,input.sourceDestinationCommitId,
    input.sourceCurrencyDefinitionVersionId].every(clean)
    || !/^[A-Z]{3}$/.test(input.sourceCurrency)
    || !/^[0-9a-f]{64}$/.test(input.sourceFulfillmentEvidenceSha256)
    || !Number.isInteger(input.sourceCurrencyMinorUnitPrecision)
    || input.sourceCurrencyMinorUnitPrecision < 0 || input.sourceCurrencyMinorUnitPrecision > 4
    || typeof input.verticalPoolTahawy !== "bigint" || input.verticalPoolTahawy < 0n
    || typeof input.horizontalPoolTahawy !== "bigint" || input.horizontalPoolTahawy < 0n
    || input.orderEvidence.orderId !== input.orderId
    || input.treeWeightingRuleVersion !== REGISTRATION_TREE_RULE_V1) {
    throw new TypeError("V4 pending TAHAWY persistence input is malformed or not bound to the immutable order snapshot");
  }

  const verifiedSnapshot = validateReferralV3OrderEvidence(input.orderEvidence);
  const evidenceJson = verifiedSnapshot.snapshotCanonicalMaterial;
  const evidenceSha256 = await digestReferralV3OrderEvidenceSnapshot(verifiedSnapshot);
  const plan = buildReferralV4SettlementPlanTahawy({
    orderEvidence: input.orderEvidence,
    treeWeightingRuleVersion: input.treeWeightingRuleVersion,
    verticalMerchantRecipients: input.verticalMerchantRecipients,
    verticalCustomerRecipients: input.verticalCustomerRecipients,
    horizontalMerchantRecipients: input.horizontalMerchantRecipients,
    verticalPoolTahawy: input.verticalPoolTahawy,
    horizontalPoolTahawy: input.horizontalPoolTahawy,
  });
  const totalInput = input.verticalPoolTahawy + input.horizontalPoolTahawy;
  let accountedTotal=0n,verticalTotal=0n,horizontalTotal=0n;
  const uniqueLines=new Set<string>();
  for(const line of plan.lines){
    if(typeof line.amountTahawy!=="string" || !/^[1-9][0-9]*$/.test(line.amountTahawy)){
      throw new TypeError("V4 TAHAWY lines require positive canonical unsigned decimal TEXT amounts");
    }
    const amount=BigInt(line.amountTahawy);
    const key=[line.mechanism,line.subpath ?? "∅",line.recipientId ?? "∅",line.disposition,line.dispositionReason,line.depthFromRoot ?? "∅"].join("|");
    if(uniqueLines.has(key)) throw new TypeError("V4 TAHAWY plan contains duplicate entitlement lines");
    uniqueLines.add(key);
    accountedTotal+=amount;
    if(line.mechanism==="vertical") verticalTotal+=amount;
    else if(line.mechanism==="horizontal") horizontalTotal+=amount;
    else throw new TypeError("V4 TAHAWY line has an unsupported referral mechanism");
  }
  if (plan.policyVersion !== REFERRAL_SETTLEMENT_POLICY_V4
    || plan.evidenceRuleVersion !== verifiedSnapshot.ruleVersion
    || plan.snapshotCanonicalMaterial !== evidenceJson
    || plan.totalInputTahawy !== totalInput.toString()
    || plan.totalAccountedTahawy !== plan.totalInputTahawy
    || accountedTotal!==totalInput
    || verticalTotal!==input.verticalPoolTahawy
    || horizontalTotal!==input.horizontalPoolTahawy) {
    throw new Error("V4 pending TAHAWY plan failed evidence binding or exact pool conservation");
  }

  const planJson = JSON.stringify(plan);
  const planSha256 = await sha256Hex(planJson);
  const planId = input.vaultId + ":referral-v4:tahawy_units";
  const statements: D1Statement[] = [
    db.prepare(`INSERT INTO commission_pending_referral_v4_tahawy_plans(
      id,vault_id,order_id,source_destination_commit_id,policy_version,evidence_rule_version,
      tree_weighting_rule_version,unit_domain,source_currency,source_currency_minor_unit_precision,
      source_currency_definition_version_id,vertical_pool_tahawy,horizontal_pool_tahawy,
      total_input_tahawy,total_accounted_tahawy,evidence_json,evidence_sha256,
      source_fulfillment_evidence_sha256,plan_json,plan_sha256,line_count,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      planId,input.vaultId,input.orderId,input.sourceDestinationCommitId,
      plan.policyVersion,plan.evidenceRuleVersion,plan.treeWeightingRuleVersion,"tahawy_units",
      input.sourceCurrency,input.sourceCurrencyMinorUnitPrecision,input.sourceCurrencyDefinitionVersionId,
      input.verticalPoolTahawy.toString(),input.horizontalPoolTahawy.toString(),
      plan.totalInputTahawy,plan.totalAccountedTahawy,evidenceJson,evidenceSha256,
      input.sourceFulfillmentEvidenceSha256,planJson,planSha256,plan.lines.length,
      "commission-pending-referral-v4:"+input.vaultId+":tahawy_units",
    ),
  ];

  plan.lines.forEach((line,index) => {
    const lineId=input.vaultId+":referral-v4:tahawy_units:line:"+index;
    statements.push(db.prepare(`INSERT INTO commission_pending_referral_v4_tahawy_lines(
      id,plan_id,vault_id,order_id,line_index,mechanism,subpath,recipient_id,disposition,
      disposition_reason,amount_tahawy,depth_from_root,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      lineId,planId,input.vaultId,input.orderId,index,line.mechanism,line.subpath,
      line.recipientId,line.disposition,line.dispositionReason,line.amountTahawy,
      line.depthFromRoot,"commission-pending-referral-v4-tahawy-line:"+input.vaultId+":"+index,
    ));
    if(line.disposition==="budget_surplus"){
      statements.push(db.prepare(`INSERT INTO commission_pending_referral_v4_tahawy_budget_surplus_entries(
        id,plan_id,line_id,vault_id,order_id,mechanism,amount_tahawy,reason,status,idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(
        lineId+":budget-surplus",planId,lineId,input.vaultId,input.orderId,line.mechanism,
        line.amountTahawy,line.dispositionReason,"pending_collection",
        "commission-pending-referral-v4-tahawy-budget-surplus:"+lineId,
      ));
    }
  });

  const surplusLines=plan.lines.filter(line=>line.disposition==="budget_surplus");
  statements.push(db.prepare(`INSERT INTO commission_pending_referral_v4_tahawy_plan_commits(
    id,plan_id,vault_id,order_id,plan_sha256,evidence_sha256,line_count,total_input_tahawy,
    vertical_pool_tahawy,horizontal_pool_tahawy,surplus_line_count,idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    planId+":commit",planId,input.vaultId,input.orderId,planSha256,evidenceSha256,
    plan.lines.length,plan.totalInputTahawy,input.verticalPoolTahawy.toString(),
    input.horizontalPoolTahawy.toString(),surplusLines.length,
    "commission-pending-referral-v4-tahawy-commit:"+planId,
  ));

  return {
    planId,planJson,planSha256,evidenceJson,evidenceSha256,lineCount:plan.lines.length,
    totalInputTahawy:plan.totalInputTahawy,totalAccountedTahawy:plan.totalAccountedTahawy,
    verticalPoolTahawy:input.verticalPoolTahawy.toString(),
    horizontalPoolTahawy:input.horizontalPoolTahawy.toString(),statements,
  };
}

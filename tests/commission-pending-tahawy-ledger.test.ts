import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { buildPendingTahawyLedgerStatements } from "../src/lib/commerce/commission-pending-tahawy-ledger-writer";
import { buildPendingCommissionVaultInsert } from "../src/lib/commerce/commission-pending-vault-writer";
import { snapshotCommissionPayerTahawyOrderLine, COMMISSION_PAYER_TAHAWY_RULE_VERSION } from "../src/lib/commerce/commission-payer-tahawy";
import { planCommissionTahawyEntitlements } from "../src/lib/commerce/commission-tahawy-allocation";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";

const migration = readFileSync(new URL("../migrations/0290_pending_tahawy_commission_ledger.sql", import.meta.url), "utf8");
const precisionGuardMigration = readFileSync(new URL("../migrations/0291_tahawy_source_precision_guard.sql", import.meta.url), "utf8");

test("V5 TAHAWY entitlements are append-only, unit-separated, and required before commission vault hold", () => {
  const db = new Database(":memory:");
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  try {
    db.exec(`
      CREATE TABLE orders (id TEXT PRIMARY KEY,referral_tree_rule_version TEXT NOT NULL,status TEXT NOT NULL);
      CREATE TABLE commission_pending_vault (
        id TEXT PRIMARY KEY, order_id TEXT NOT NULL, commission_policy_version TEXT NOT NULL,
        commission_rate_rule_version TEXT NOT NULL, commission_rate_basis_points INTEGER NOT NULL,
        currency TEXT NOT NULL,currency_minor_unit_precision INTEGER NOT NULL,
        currency_definition_version_id TEXT NOT NULL,gross_minor INTEGER NOT NULL,
        destination_policy_version TEXT, payload_json TEXT NOT NULL, payload_sha256 TEXT NOT NULL,
        state TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT(datetime('now'))
      );
      CREATE TABLE commission_ledger_entries (
        id TEXT PRIMARY KEY, source_table TEXT NOT NULL, source_id TEXT NOT NULL,
        order_id TEXT, line_id TEXT, entry_kind TEXT NOT NULL, account_code TEXT NOT NULL,
        component TEXT NOT NULL, recipient_id TEXT, disposition TEXT NOT NULL, reason TEXT,
        unit_domain TEXT NOT NULL, currency TEXT, currency_minor_unit_precision INTEGER,
        currency_definition_version_id TEXT, amount_minor INTEGER, amount_tahawy TEXT,
        direction TEXT NOT NULL, commission_policy_version TEXT, destination_policy_version TEXT,
        source_sha256 TEXT, idempotency_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL,
        UNIQUE(source_table,source_id)
      );
      CREATE TABLE commission_pending_destination_plan_commits (
        vault_id TEXT PRIMARY KEY, order_id TEXT NOT NULL, evidence_sha256 TEXT NOT NULL
      );
      CREATE TABLE order_events (id TEXT PRIMARY KEY,order_id TEXT NOT NULL,event_type TEXT NOT NULL);
    `);
    db.exec(migration);
    db.exec(precisionGuardMigration);

    const vaultId = "tahawy-vault-1";
    const orderId = "tahawy-order-1";
    const planSha = "a".repeat(64);
    const evidenceSha = "b".repeat(64);
    const lines = [
      {component:"project",destination:"project",recipientId:"swenetr_project",disposition:"retained",reason:"project_share",amountTahawy:"10000000000",depthFromRoot:null},
      {component:"association",destination:"association",recipientId:"recipient-a",disposition:"reward",reason:"eligible_beneficiary",amountTahawy:"2000000000",depthFromRoot:null},
      {component:"vertical",destination:"vertical_merchant",recipientId:null,disposition:"held",reason:"evidence_unverified",amountTahawy:"4000000000",depthFromRoot:null},
      {component:"horizontal",destination:"horizontal_merchant",recipientId:null,disposition:"held",reason:"evidence_unverified",amountTahawy:"4000000000",depthFromRoot:null},
    ];
    const plan = {
      rateRuleVersion:"commission-tahawy-v2-250bp",
      splitRuleVersion:"commission-tahawy-v1-50-20-20-10",
      treeWeightingRuleVersion:"registration-tree-v1-child-double-parent",
      commissionTahawy:"20000000000",projectTahawy:"10000000000",
      associationTahawy:"2000000000",referralTreeTahawy:"4000000000",
      transactionReferralTahawy:"4000000000",totalAccountedTahawy:"20000000000",lines,
    };
    const payload = JSON.stringify({
      schemaVersion:1,
      snapshot:{
        commissionTahawy:plan.commissionTahawy,
        tahawyRateRuleVersion:plan.rateRuleVersion,
        tahawySplitRuleVersion:plan.splitRuleVersion,
        tahawyTreeWeightingRuleVersion:plan.treeWeightingRuleVersion,
        tahawyComponents:{
          project:plan.projectTahawy,association:plan.associationTahawy,
          referralTree:plan.referralTreeTahawy,transactionReferral:plan.transactionReferralTahawy,
        },
      },
      tahawyPolicy:{plan,planSha256:planSha,evidenceSha256:evidenceSha},
    });
    db.query("INSERT INTO orders(id,referral_tree_rule_version,status) VALUES (?,?,?)").run(orderId,"registration-tree-v1-child-double-parent","fulfilled");
    db.query("INSERT INTO commission_pending_destination_plan_commits(vault_id,order_id,evidence_sha256) VALUES (?,?,?)")
      .run(vaultId,orderId,evidenceSha);

    // A V1 TAHAWY payload must not attach to an order whose immutable snapshot
    // records historical V2. The database guard must reject the vault itself.
    const mismatchedOrderId = "tahawy-order-tree-version-mismatch";
    const mismatchedVaultId = "tahawy-vault-tree-version-mismatch";
    db.query("INSERT INTO orders(id,referral_tree_rule_version,status) VALUES (?,?,?)")
      .run(mismatchedOrderId,"registration-tree-v2-parent-double-child","fulfilled");
    expect(() => db.query(`INSERT INTO commission_pending_vault(
      id,order_id,commission_policy_version,commission_rate_rule_version,commission_rate_basis_points,
      currency,currency_minor_unit_precision,currency_definition_version_id,gross_minor,
      destination_policy_version,payload_json,payload_sha256,state,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,
      association_share_tahawy,tahawy_rate_rule_version,tahawy_split_rule_version,tahawy_tree_weighting_rule_version
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'policy_review',?,?,?,?,?,?,?,?)`).run(
      mismatchedVaultId,mismatchedOrderId,"commission-policy-v5-ordinary-250bp-shared-payers",
      "commission-rate-v2-250bp",250,"EGP",2,"egp-version-1",8000,
      "commission-destination-v2-project50-association10-horizontal20-vertical20",
      payload,hash(payload),plan.commissionTahawy,plan.projectTahawy,plan.referralTreeTahawy,
      plan.transactionReferralTahawy,plan.associationTahawy,plan.rateRuleVersion,plan.splitRuleVersion,
      plan.treeWeightingRuleVersion,
    )).toThrow(/new shared-payer commission vault requires an exact immutable TAHAWY snapshot/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_vault WHERE id=?").get(mismatchedVaultId))
      .toEqual({count:0});

    // A valid TAHAWY snapshot is not enough: its cash-currency destination
    // plan must already be committed in the same vault before TAHAWY lines.
    const unlinkedVaultId = "tahawy-vault-without-cash-destination";
    const unlinkedOrderId = "tahawy-order-without-cash-destination";
    db.query("INSERT INTO orders(id,referral_tree_rule_version,status) VALUES (?,?,?)").run(unlinkedOrderId,plan.treeWeightingRuleVersion,"fulfilled");
    db.query(`INSERT INTO commission_pending_vault(
      id,order_id,commission_policy_version,commission_rate_rule_version,commission_rate_basis_points,
      currency,currency_minor_unit_precision,currency_definition_version_id,gross_minor,
      destination_policy_version,payload_json,payload_sha256,state,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,
      association_share_tahawy,tahawy_rate_rule_version,tahawy_split_rule_version,tahawy_tree_weighting_rule_version
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'policy_review',?,?,?,?,?,?,?,?)`).run(
      unlinkedVaultId,unlinkedOrderId,"commission-policy-v5-ordinary-250bp-shared-payers",
      "commission-rate-v2-250bp",250,"EGP",2,"egp-version-1",8000,
      "commission-destination-v2-project50-association10-horizontal20-vertical20",
      payload,hash(payload),plan.commissionTahawy,plan.projectTahawy,plan.referralTreeTahawy,
      plan.transactionReferralTahawy,plan.associationTahawy,plan.rateRuleVersion,plan.splitRuleVersion,
      plan.treeWeightingRuleVersion,
    );
    expect(() => db.query(`INSERT INTO commission_pending_tahawy_lines(
      id,vault_id,order_id,line_index,component,destination,recipient_id,disposition,reason,
      amount_tahawy,depth_from_root,rate_rule_version,split_rule_version,tree_weighting_rule_version,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      unlinkedVaultId+":line:0",unlinkedVaultId,unlinkedOrderId,0,lines[0].component,lines[0].destination,
      lines[0].recipientId,lines[0].disposition,lines[0].reason,lines[0].amountTahawy,
      lines[0].depthFromRoot,plan.rateRuleVersion,plan.splitRuleVersion,plan.treeWeightingRuleVersion,
      "tahawy-line:"+unlinkedVaultId+":0",
    )).toThrow(/uncommitted canonical commission vault snapshot/);

    db.query(`INSERT INTO commission_pending_vault(
      id,order_id,commission_policy_version,commission_rate_rule_version,commission_rate_basis_points,
      currency,currency_minor_unit_precision,currency_definition_version_id,gross_minor,
      destination_policy_version,payload_json,payload_sha256,state,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,
      association_share_tahawy,tahawy_rate_rule_version,tahawy_split_rule_version,tahawy_tree_weighting_rule_version
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'policy_review',?,?,?,?,?,?,?,?)`).run(
      vaultId,orderId,"commission-policy-v5-ordinary-250bp-shared-payers",
      "commission-rate-v2-250bp",250,"EGP",2,"egp-version-1",8000,
      "commission-destination-v2-project50-association10-horizontal20-vertical20",
      payload,hash(payload),plan.commissionTahawy,plan.projectTahawy,plan.referralTreeTahawy,
      plan.transactionReferralTahawy,plan.associationTahawy,plan.rateRuleVersion,plan.splitRuleVersion,
      plan.treeWeightingRuleVersion,
    );

    lines.forEach((line,index) => db.query(`INSERT INTO commission_pending_tahawy_lines(
      id,vault_id,order_id,line_index,component,destination,recipient_id,disposition,reason,
      amount_tahawy,depth_from_root,rate_rule_version,split_rule_version,tree_weighting_rule_version,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      vaultId+":line:"+index,vaultId,orderId,index,line.component,line.destination,line.recipientId,
      line.disposition,line.reason,line.amountTahawy,line.depthFromRoot,plan.rateRuleVersion,
      plan.splitRuleVersion,plan.treeWeightingRuleVersion,"tahawy-line:"+vaultId+":"+index,
    ));

    expect(() => db.query("INSERT INTO order_events(id,order_id,event_type) VALUES ('held-before-commit',?,'commission_vault_held')").run(orderId))
      .toThrow(/complete TAHAWY entitlement plan is committed/);

    db.query(`INSERT INTO commission_pending_tahawy_plan_commits(
      id,vault_id,order_id,rate_rule_version,split_rule_version,tree_weighting_rule_version,
      plan_sha256,evidence_sha256,line_count,total_input_tahawy,total_accounted_tahawy,
      project_total_tahawy,association_total_tahawy,vertical_total_tahawy,horizontal_total_tahawy,idempotency_key
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      vaultId+":commit",vaultId,orderId,plan.rateRuleVersion,plan.splitRuleVersion,
      plan.treeWeightingRuleVersion,planSha,evidenceSha,lines.length,plan.commissionTahawy,
      plan.totalAccountedTahawy,plan.projectTahawy,plan.associationTahawy,
      plan.referralTreeTahawy,plan.transactionReferralTahawy,"tahawy-commit:"+vaultId,
    );
    db.query("INSERT INTO order_events(id,order_id,event_type) VALUES ('held-after-commit',?,'commission_vault_held')").run(orderId);

    const entries = db.query(`SELECT account_code,component,disposition,unit_domain,currency,amount_minor,amount_tahawy,
      source_currency,source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor
      FROM commission_ledger_entries WHERE order_id=? ORDER BY id`).all(orderId) as Array<Record<string,unknown>>;
    expect(entries).toHaveLength(5);
    expect(() => db.query(`INSERT INTO commission_ledger_entries(
      id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
      unit_domain,amount_tahawy,source_currency,source_currency_minor_unit_precision,
      source_currency_definition_version_id,source_amount_minor,direction,idempotency_key,created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "invalid-tahawy-precision","commission_pending_vault","invalid:precision",orderId,
      "entitlement","vertical_merchant","vertical","reward","tahawy_units","1",
      "EGP",99,"egp-version-1","8000","memo","invalid-tahawy-precision-key","2026-11-26T00:00:00Z",
    )).toThrow(/canonical source currency precision/);
    expect(entries.every((entry)=>entry.unit_domain==="tahawy_units" && entry.currency===null && entry.amount_minor===null
      && entry.source_currency==="EGP" && entry.source_currency_minor_unit_precision===2
      && entry.source_currency_definition_version_id==="egp-version-1" && entry.source_amount_minor==="8000")).toBe(true);
    const pendingForRecipient = db.query(`
      SELECT e.amount_tahawy,e.source_currency,e.source_currency_minor_unit_precision,
        e.source_currency_definition_version_id,e.source_amount_minor,e.disposition
      FROM commission_ledger_entries e
      JOIN commission_pending_tahawy_lines l ON l.id=e.line_id
      JOIN commission_pending_tahawy_plan_commits c ON c.vault_id=l.vault_id AND c.order_id=l.order_id
      JOIN commission_pending_vault v ON v.id=l.vault_id
      JOIN orders o ON o.id=e.order_id
      WHERE e.unit_domain='tahawy_units' AND e.recipient_id=? AND e.disposition='reward'
        AND v.state='policy_review' AND o.status='fulfilled'
    `).all("recipient-a");
    expect(pendingForRecipient).toEqual([{
      amount_tahawy:"2000000000",source_currency:"EGP",source_currency_minor_unit_precision:2,
      source_currency_definition_version_id:"egp-version-1",source_amount_minor:"8000",disposition:"reward",
    }]);
    expect(entries.reduce((sum,entry)=>sum+BigInt(String(entry.amount_tahawy)),0n)).toBe(40_000_000_000n);
    expect(() => db.query("UPDATE commission_pending_tahawy_lines SET amount_tahawy='1' WHERE vault_id=?").run(vaultId))
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM commission_pending_tahawy_plan_commits WHERE vault_id=?").run(vaultId))
      .toThrow(/append-only/);
  } finally {
    db.close();
  }
});

test("TAHAWY pending writer emits immutable lines and one conserving commit", () => {
  const statements: Array<{sql:string;values:unknown[]}> = [];
  const db = {
    prepare(sql:string) {
      return {
        bind(...values:unknown[]) {
          const statement = {sql,values};
          statements.push(statement);
          return statement;
        },
      };
    },
  };
  const plan = planCommissionTahawyEntitlements({
    grossMinor:20,
    evidence:{
      sellerMerchantId:"seller-1",customerId:"customer-1",
      associationMerchantIds:[],associationState:"verified_absent",
      verticalMerchant:{state:"verified_absent",recipients:[]},
      verticalCustomer:{state:"verified_absent",recipients:[]},
      horizontalMerchant:{state:"verified_absent",recipients:[]},
      treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
    },
  });
  const output = buildPendingTahawyLedgerStatements({
    db,
    vaultId:"vault-writer-test",
    orderId:"order-writer-test",
    sellerMerchantId:"seller-1",
    customerId:"customer-1",
    plan,
    planSha256:"a".repeat(64),
    evidenceSha256:"b".repeat(64),
  });
  expect(output).toHaveLength(plan.lines.length+1);
  expect(statements.at(-1)?.sql).toContain("INSERT INTO commission_pending_tahawy_plan_commits");
  expect(statements.at(-1)?.values).toContain(plan.commissionTahawy);
  expect(statements.at(-1)?.values).toContain(plan.totalAccountedTahawy);
  expect(statements.slice(0,-1).every((statement)=>statement.sql.includes("INSERT INTO commission_pending_tahawy_lines"))).toBe(true);
  expect(() => buildPendingTahawyLedgerStatements({
    db,vaultId:"vault-bad",orderId:"order-writer-test",
    sellerMerchantId:"seller-1",customerId:"customer-1",
    plan:{...plan,projectTahawy:"1"},planSha256:"a".repeat(64),evidenceSha256:"b".repeat(64),
  })).toThrow(/do not conserve/);
  const mismatchedDestinationPlan = {
    ...plan,
    lines: plan.lines.map((line,index) => index === 1
      ? {...line,destination:"horizontal_merchant" as const,recipientId:"merchant-x",disposition:"reward" as const,reason:"eligible_beneficiary" as const}
      : line),
  };
  expect(() => buildPendingTahawyLedgerStatements({
    db,vaultId:"vault-mismatched-destination",orderId:"order-writer-test",
    sellerMerchantId:"seller-1",customerId:"customer-1",
    plan:mismatchedDestinationPlan,planSha256:"a".repeat(64),evidenceSha256:"b".repeat(64),
  })).toThrow(/component and beneficiary destination are inconsistent/);

  const associationPlan = planCommissionTahawyEntitlements({
    grossMinor:20,
    evidence:{
      sellerMerchantId:"seller-1",customerId:"customer-1",
      associationMerchantIds:["association-a"],associationState:"verified_present",
      verticalMerchant:{state:"verified_absent",recipients:[]},
      verticalCustomer:{state:"verified_absent",recipients:[]},
      horizontalMerchant:{state:"verified_absent",recipients:[]},
      treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
    },
  });
  const forgedPrincipalPlan = {
    ...associationPlan,
    lines:associationPlan.lines.map(line=>line.component==="association" && line.disposition==="reward"
      ? {...line,recipientId:"seller-1"} : line),
  };
  expect(() => buildPendingTahawyLedgerStatements({
    db,vaultId:"vault-principal-reward",orderId:"order-writer-test",
    sellerMerchantId:"seller-1",customerId:"customer-1",
    plan:forgedPrincipalPlan,planSha256:"a".repeat(64),evidenceSha256:"b".repeat(64),
  })).toThrow("pending TAHAWY reward cannot target either transaction principal");

});

test("pending vault writer verifies TAHAWY totals against gross-sale 250bp before SQL staging", () => {
  const statements: Array<{sql:string;values:unknown[]}> = [];
  const db = {
    prepare(sql:string) {
      return {
        bind(...values:unknown[]) {
          const statement = {sql,values};
          statements.push(statement);
          return statement;
        },
      };
    },
  };
  const payerSnapshot = snapshotCommissionPayerTahawyOrderLine({
    lineId:"order-ta-hold",merchantId:"seller-1",unitPriceMinor:20,quantity:1,
    currency:"EGP",currencyMinorUnitPrecision:2,currencyDefinitionVersionId:"egp-version-1",
  });
  const payerSnapshotJson = JSON.stringify(payerSnapshot);
  const payerSnapshotSha256 = createHash("sha256").update(payerSnapshotJson).digest("hex");
  const valid = {
    db,id:"vault-ta-hold",orderId:"order-ta-hold",merchantId:"seller-1",currency:"EGP",
    currencyMinorUnitPrecision:2,currencyDefinitionVersionId:"egp-version-1",
    grossMinor:20,commissionTotalMinor:1,buyerCommissionMinor:1,sellerCommissionMinor:0,
    buyerPayableTotalMinor:21,sellerNetMinor:20,
    commissionPolicyVersion:"commission-policy-v5-ordinary-250bp-shared-payers",
    commissionRateRuleVersion:"commission-rate-v2-250bp",commissionRateBasisPoints:250,
    commissionPayerRuleVersion:"commission-payer-v2-shared-125bp",commissionPayer:"shared",
    commissionSplitRuleVersion:"commission-split-v2-50-20-20-10",
    commissionTahawy:"50000000",projectShareTahawy:"25000000",referralTreeShareTahawy:"10000000",
    transactionReferralShareTahawy:"10000000",associationShareTahawy:"5000000",
    tahawyRateRuleVersion:"commission-tahawy-v2-250bp",tahawySplitRuleVersion:"commission-tahawy-v1-50-20-20-10",
    tahawyTreeWeightingRuleVersion:"registration-tree-v1-child-double-parent",
    commissionDestinationPolicyVersion:"commission-destination-v2-project50-association10-horizontal20-vertical20",
    snapshotSha256:"a".repeat(64),payloadJson:"{}",payloadSha256:"b".repeat(64),
    destinationPlanSha256:"c".repeat(64),destinationPlanStatus:"snapshot_approved_pending" as const,
    fulfillmentGuardEventId:"guard-1",
    payerCommissionTahawyRuleVersion:COMMISSION_PAYER_TAHAWY_RULE_VERSION,
    payerCommissionTotalTahawy:"50000000",payerBuyerCommissionTahawy:"25000000",
    payerSellerCommissionTahawy:"25000000",payerBudgetSurplusRemainderTahawy:"0",
    payerSnapshotJson,payerSnapshotSha256,
    effectivePayerCommissionTotalTahawy:"50000000",effectivePayerBuyerCommissionTahawy:"25000000",
    effectivePayerSellerCommissionTahawy:"25000000",effectivePayerBudgetSurplusRemainderTahawy:"0",
    effectivePayerSnapshotJson:payerSnapshotJson,effectivePayerSnapshotSha256:payerSnapshotSha256,
  };
  const statement = buildPendingCommissionVaultInsert(valid) as {sql:string;values:unknown[]};
  expect(statement.sql).toContain("commission_tahawy");
  expect(statement.values).toContain("50000000");
  expect(() => buildPendingCommissionVaultInsert({...valid,commissionTahawy:"1"}))
    .toThrow(/do not match the gross-sale 250bp policy snapshot/);
});

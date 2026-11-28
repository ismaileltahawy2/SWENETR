import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration=readFileSync(new URL("../migrations/0304_referral_v4_pending_tahawy_plans.sql",import.meta.url),"utf8");
const policy="referral-settlement-v4-independent-vertical-horizontal-pools";
const evidenceRule="referral-channel-v3-sole-available-mechanism-transfer";
const treeRule="registration-tree-v1-child-double-parent";
const sourceSha="a".repeat(64);
const evidenceSha="b".repeat(64);
const evidenceJson=JSON.stringify({orderId:"order-1",evidence:"verified"});
const planLine={mechanism:"vertical",subpath:"vertical_merchant",recipientId:"referrer-1",
  disposition:"reward",dispositionReason:"eligible_beneficiary",amountTahawy:"100",depthFromRoot:0};

function makeDb(){
  const db=new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE orders(id TEXT PRIMARY KEY,status TEXT NOT NULL,merchant_id TEXT NOT NULL,customer_user_id TEXT,currency TEXT NOT NULL,currency_minor_unit_precision INTEGER NOT NULL,currency_definition_version_id TEXT NOT NULL,commission_destination_policy_version TEXT);
    CREATE TABLE order_events(id TEXT PRIMARY KEY,order_id TEXT,event_type TEXT NOT NULL);
    CREATE TABLE currency_definition_versions(id TEXT PRIMARY KEY,currency_code TEXT NOT NULL,minor_unit_precision INTEGER NOT NULL,approval_status TEXT NOT NULL);
    CREATE TABLE commission_pending_vault(
      id TEXT PRIMARY KEY,order_id TEXT NOT NULL,currency TEXT NOT NULL,currency_minor_unit_precision INTEGER NOT NULL,
      currency_definition_version_id TEXT NOT NULL,referral_tree_share_tahawy TEXT NOT NULL,
      transaction_referral_share_tahawy TEXT NOT NULL,destination_policy_version TEXT NOT NULL,payload_json TEXT NOT NULL
    );
    CREATE TABLE commission_pending_destination_plan_commits(
      id TEXT PRIMARY KEY,vault_id TEXT NOT NULL,order_id TEXT NOT NULL,evidence_sha256 TEXT NOT NULL
    );
    CREATE TABLE commission_pending_tahawy_plan_commits(
      vault_id TEXT NOT NULL,order_id TEXT NOT NULL,tree_weighting_rule_version TEXT NOT NULL,
      vertical_total_tahawy TEXT NOT NULL,horizontal_total_tahawy TEXT NOT NULL
    );
    CREATE TABLE commission_pending_tahawy_lines(
      id TEXT PRIMARY KEY,vault_id TEXT NOT NULL,order_id TEXT NOT NULL,component TEXT NOT NULL,
      destination TEXT NOT NULL,recipient_id TEXT,disposition TEXT NOT NULL,reason TEXT NOT NULL,
      amount_tahawy TEXT NOT NULL,depth_from_root INTEGER
    );
    CREATE TABLE commission_pending_referral_v4_plans(
      id TEXT PRIMARY KEY,vault_id TEXT NOT NULL,order_id TEXT NOT NULL,evidence_json TEXT NOT NULL,evidence_sha256 TEXT NOT NULL
    );
    CREATE TABLE commission_pending_referral_v4_plan_commits(
      plan_id TEXT NOT NULL,vault_id TEXT NOT NULL,order_id TEXT NOT NULL,evidence_sha256 TEXT NOT NULL
    );
  `);
  db.exec(migration);
  return db;
}

function seed(db:Database,suffix:string,verticalAmount="100"){
  const vaultId="vault-"+suffix,orderId="order-"+suffix;
  const destinationCommitId=vaultId+":destination-plan-commit";
  const currencyPlanId=vaultId+":referral-v4:currency_minor";
  const payload=JSON.stringify({snapshot:{tahawyComponents:{referralTree:verticalAmount,transactionReferral:"0"}}});
  db.query("INSERT INTO orders(id,status,merchant_id,customer_user_id,currency,currency_minor_unit_precision,currency_definition_version_id,commission_destination_policy_version) VALUES (?, 'fulfilled','seller-1','customer-1','EGP',2,'egp-v1','commission-destination-v2-project50-association10-horizontal20-vertical20')").run(orderId);
  db.query("INSERT INTO currency_definition_versions(id,currency_code,minor_unit_precision,approval_status) VALUES ('egp-v1','EGP',2,'approved')").run();
  db.query(`INSERT INTO commission_pending_vault(
    id,order_id,currency,currency_minor_unit_precision,currency_definition_version_id,
    referral_tree_share_tahawy,transaction_referral_share_tahawy,destination_policy_version,payload_json
  ) VALUES (?,?, 'EGP',2,'egp-v1',?,'0',
    'commission-destination-v2-project50-association10-horizontal20-vertical20',?)`).run(vaultId,orderId,verticalAmount,payload);
  db.query("INSERT INTO commission_pending_destination_plan_commits(id,vault_id,order_id,evidence_sha256) VALUES (?,?,?,?)")
    .run(destinationCommitId,vaultId,orderId,sourceSha);
  db.query("INSERT INTO commission_pending_tahawy_plan_commits(vault_id,order_id,tree_weighting_rule_version,vertical_total_tahawy,horizontal_total_tahawy) VALUES (?,?,?,?,?)")
    .run(vaultId,orderId,treeRule,verticalAmount,"0");
  db.query("INSERT INTO commission_pending_referral_v4_plans(id,vault_id,order_id,evidence_json,evidence_sha256) VALUES (?,?,?,?,?)")
    .run(currencyPlanId,vaultId,orderId,evidenceJson,evidenceSha);
  db.query("INSERT INTO commission_pending_referral_v4_plan_commits(plan_id,vault_id,order_id,evidence_sha256) VALUES (?,?,?,?)")
    .run(currencyPlanId,vaultId,orderId,evidenceSha);
  db.query(`INSERT INTO commission_pending_tahawy_lines(
    id,vault_id,order_id,component,destination,recipient_id,disposition,reason,amount_tahawy,depth_from_root
  ) VALUES (?,?,?,'vertical','vertical_merchant','referrer-1','reward','eligible_beneficiary',?,0)`)
    .run(vaultId+":canonical-tahawy-line",vaultId,orderId,verticalAmount);
  return {vaultId,orderId,destinationCommitId};
}

function planFor(ids:{vaultId:string;orderId:string;destinationCommitId:string},amount="100"){
  const line={...planLine,amountTahawy:amount};
  const plan={
    policyVersion:policy,evidenceRuleVersion:evidenceRule,treeWeightingRuleVersion:treeRule,
    orderId:ids.orderId,snapshotCanonicalMaterial:evidenceJson,poolTransfers:[],
    lines:[line],totalInputTahawy:amount,totalAccountedTahawy:amount,
  };
  return {line,plan,planJson:JSON.stringify(plan),planId:ids.vaultId+":referral-v4:tahawy_units"};
}

function insertPlan(db:Database,ids:ReturnType<typeof seed>,amount="100"){
  const value=planFor(ids,amount);
  db.query(`INSERT INTO commission_pending_referral_v4_tahawy_plans(
    id,vault_id,order_id,source_destination_commit_id,policy_version,evidence_rule_version,
    tree_weighting_rule_version,unit_domain,source_currency,source_currency_minor_unit_precision,
    source_currency_definition_version_id,vertical_pool_tahawy,horizontal_pool_tahawy,
    total_input_tahawy,total_accounted_tahawy,evidence_json,evidence_sha256,
    source_fulfillment_evidence_sha256,plan_json,plan_sha256,line_count,idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    value.planId,ids.vaultId,ids.orderId,ids.destinationCommitId,policy,evidenceRule,treeRule,"tahawy_units",
    "EGP",2,"egp-v1",amount,"0",amount,amount,evidenceJson,evidenceSha,sourceSha,
    value.planJson,"c".repeat(64),1,"commission-pending-referral-v4:"+ids.vaultId+":tahawy_units",
  );
  return value;
}

function insertLine(db:Database,ids:ReturnType<typeof seed>,value:ReturnType<typeof planFor>,amount=value.line.amountTahawy){
  db.query(`INSERT INTO commission_pending_referral_v4_tahawy_lines(
    id,plan_id,vault_id,order_id,line_index,mechanism,subpath,recipient_id,disposition,
    disposition_reason,amount_tahawy,depth_from_root,idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    ids.vaultId+":referral-v4:tahawy_units:line:0",value.planId,ids.vaultId,ids.orderId,0,
    value.line.mechanism,value.line.subpath,value.line.recipientId,value.line.disposition,
    value.line.dispositionReason,amount,value.line.depthFromRoot,
    "commission-pending-referral-v4-tahawy-line:"+ids.vaultId+":0",
  );
}

function insertCommit(db:Database,ids:ReturnType<typeof seed>,value:ReturnType<typeof planFor>){
  db.query(`INSERT INTO commission_pending_referral_v4_tahawy_plan_commits(
    id,plan_id,vault_id,order_id,plan_sha256,evidence_sha256,line_count,total_input_tahawy,
    vertical_pool_tahawy,horizontal_pool_tahawy,surplus_line_count,idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    value.planId+":commit",value.planId,ids.vaultId,ids.orderId,"c".repeat(64),evidenceSha,
    1,value.plan.totalInputTahawy,value.line.amountTahawy,"0",0,
    "commission-pending-referral-v4-tahawy-commit:"+value.planId,
  );
}

test("V2 order cannot emit commission-vault-held before V4 currency and TAHAWY projections commit",()=>{
  const db=makeDb();
  try{
    db.query("INSERT INTO orders(id,status,merchant_id,customer_user_id,currency,currency_minor_unit_precision,currency_definition_version_id,commission_destination_policy_version) VALUES ('order-before-v4','fulfilled','seller-1','customer-1','EGP',2,'egp-v1','commission-destination-v2-project50-association10-horizontal20-vertical20')").run();
    expect(()=>db.query("INSERT INTO order_events(id,order_id,event_type) VALUES ('held-before-v4','order-before-v4','commission_vault_held')").run())
      .toThrow(/V4 TAHAWY referral projection is committed/);
  }finally{db.close();}
});

test("V4 TAHAWY populated SQLite plan commits only exact canonical pending entitlement projections",()=>{
  const db=makeDb();
  try{
    const huge="900719925474099312345678901234567890";
    const ids=seed(db,"valid",huge);
    const value=insertPlan(db,ids,huge);
    insertLine(db,ids,value);
    expect(()=>db.query("INSERT INTO order_events(id,order_id,event_type) VALUES ('held-too-early',?,'commission_vault_held')").run(ids.orderId))
      .toThrow(/V4 TAHAWY referral projection is committed/);
    insertCommit(db,ids,value);
    db.query("INSERT INTO order_events(id,order_id,event_type) VALUES ('held-after-v4-commit',?,'commission_vault_held')").run(ids.orderId);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_referral_v4_tahawy_plan_commits WHERE vault_id=?").get(ids.vaultId))
      .toEqual({count:1});
    expect(()=>db.query("UPDATE commission_pending_referral_v4_tahawy_lines SET amount_tahawy='101' WHERE vault_id=?").run(ids.vaultId))
      .toThrow(/immutable/);
    expect(()=>db.query("DELETE FROM commission_pending_referral_v4_tahawy_plan_commits WHERE vault_id=?").run(ids.vaultId))
      .toThrow(/append-only/);
    expect(()=>insertLine(db,ids,value)).toThrow();
  }finally{db.close();}
});

test("V4 TAHAWY SQLite batch rolls back plan and line when a canonical projection mismatches",()=>{
  const db=makeDb();
  try{
    const ids=seed(db,"rollback");
    const tx=db.transaction(()=>{
      const value=insertPlan(db,ids,"99");
      insertLine(db,ids,value,"99");
      insertCommit(db,ids,value);
    });
    expect(()=>tx()).toThrow(/uniquely project an exact canonical pending TAHAWY entitlement/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_referral_v4_tahawy_plans WHERE vault_id=?").get(ids.vaultId))
      .toEqual({count:0});
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_referral_v4_tahawy_lines WHERE vault_id=?").get(ids.vaultId))
      .toEqual({count:0});
  }finally{db.close();}
});


test("V4 TAHAWY plan rejects source pools that disagree with the committed canonical TAHAWY plan",()=>{
  const db=makeDb();
  try{
    const ids=seed(db,"source-pool-mismatch","100");
    db.query("UPDATE commission_pending_tahawy_plan_commits SET vertical_total_tahawy='99' WHERE vault_id=?").run(ids.vaultId);
    expect(()=>insertPlan(db,ids,"100")).toThrow(/V4 TAHAWY plan must bind to its canonical pending vault and TAHAWY plan commits/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_referral_v4_tahawy_plans WHERE vault_id=?").get(ids.vaultId))
      .toEqual({count:0});
  }finally{db.close();}
});

test("V4 TAHAWY SQLite idempotency key prevents a second plan for the same vault",()=>{
  const db=makeDb();
  try{
    const ids=seed(db,"idempotent");
    const value=insertPlan(db,ids);
    insertLine(db,ids,value);
    insertCommit(db,ids,value);
    expect(()=>insertPlan(db,ids)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_referral_v4_tahawy_plans WHERE vault_id=?").get(ids.vaultId))
      .toEqual({count:1});
  }finally{db.close();}
});

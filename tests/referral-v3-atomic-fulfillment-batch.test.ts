import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { buildReferralV3AtomicFulfillmentBatch, type ReferralV3AtomicFulfillmentPlanDb } from "../src/lib/commerce/referral-v3-atomic-fulfillment-batch";
import { REFERRAL_V3_ENROLLMENT_INSERT_SQL, type ReferralV3EnrollmentInsertPlan } from "../src/lib/commerce/referral-v3-enrollment-writer";
import { REFERRAL_V3_EVIDENCE_SNAPSHOT_INSERT_SQL, type ReferralV3EvidenceSnapshotInsertPlan } from "../src/lib/commerce/referral-v3-evidence-snapshot-writer";
import type { ReferralV3TerminalInvariantGuardStatement } from "../src/lib/commerce/referral-v3-terminal-invariant-batch-guard";
import type { ReferralV3AncestryGuardStatement } from "../src/lib/commerce/referral-v3-ancestry-batch-guard";
import type { ReferralV3HorizontalRouteGuardStatement } from "../src/lib/commerce/referral-v3-horizontal-route-batch-guard";
import type { ReferralV3HorizontalEligibilityGuardStatement } from "../src/lib/commerce/referral-v3-horizontal-eligibility-batch-guard";
import { buildReferralV3RoleAncestryBatchGuard } from "../src/lib/commerce/referral-v3-ancestry-batch-guard";
import { buildReferralV3HorizontalRouteBatchGuard } from "../src/lib/commerce/referral-v3-horizontal-route-batch-guard";
import { buildReferralV3HorizontalEligibilityBatchGuard } from "../src/lib/commerce/referral-v3-horizontal-eligibility-batch-guard";

function setup(){
  const sqlite=new Database(":memory:");
  sqlite.exec("CREATE TABLE allocations(id TEXT PRIMARY KEY,order_id TEXT); CREATE TABLE commission_referral_v3_policy_enrollments(id TEXT PRIMARY KEY,allocation_id TEXT,order_id TEXT,policy_version TEXT,currency TEXT,vertical_source_pool_minor INTEGER,horizontal_source_pool_minor INTEGER,vertical_source_pool_tahawy TEXT,horizontal_source_pool_tahawy TEXT,tree_weighting_rule_version TEXT,horizontal_referral_rule_version TEXT,horizontal_eligibility_snapshot_sha256 TEXT,idempotency_key TEXT); CREATE TABLE pre_writes(id TEXT); CREATE TABLE orders(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE post_writes(id TEXT); CREATE TABLE commission_referral_v3_evidence_snapshots(id TEXT PRIMARY KEY,enrollment_id TEXT,allocation_id TEXT,order_id TEXT,merchant_id TEXT,customer_user_id TEXT,policy_version TEXT,snapshot_json TEXT,snapshot_sha256 TEXT,idempotency_key TEXT); CREATE TABLE guards(id TEXT NOT NULL); CREATE TRIGGER batch_guard_order_guard BEFORE INSERT ON guards WHEN (SELECT status FROM orders WHERE id='order-1')<>'fulfilled' OR NOT EXISTS(SELECT 1 FROM commission_referral_v3_evidence_snapshots WHERE id='referral-v3-evidence:allocation-1') BEGIN SELECT RAISE(ABORT,'batch guards must run after fulfilled evidence snapshot'); END; CREATE TRIGGER enrollment_order_guard BEFORE INSERT ON commission_referral_v3_policy_enrollments WHEN (SELECT status FROM orders WHERE id='order-1')<>'accepted' OR NOT EXISTS(SELECT 1 FROM allocations WHERE id='allocation-1') BEGIN SELECT RAISE(ABORT,'enrollment must precede fulfillment'); END; CREATE TRIGGER evidence_order_guard BEFORE INSERT ON commission_referral_v3_evidence_snapshots WHEN (SELECT status FROM orders WHERE id='order-1')<>'fulfilled' OR NOT EXISTS(SELECT 1 FROM commission_referral_v3_policy_enrollments WHERE id='referral-v3-enrollment:allocation-1') BEGIN SELECT RAISE(ABORT,'evidence snapshot must follow enrollment and fulfillment'); END; INSERT INTO orders VALUES ('order-1','accepted');");
  const db={prepare(sql:string){const bind=(...values:unknown[])=>({sql,values,bind});return{bind};}};
  return {sqlite,db};
}
function plans(){
  const enrollmentExpected = {
    id:"referral-v3-enrollment:allocation-1",allocation_id:"allocation-1",order_id:"order-1",
    policy_version:"referral-channel-v3-sole-available-mechanism-transfer",
    currency:"EGP",vertical_source_pool_minor:10,horizontal_source_pool_minor:5,
    vertical_source_pool_tahawy:"100",horizontal_source_pool_tahawy:"50",
    tree_weighting_rule_version:"registration-tree-v2-parent-double-child",
    horizontal_referral_rule_version:"horizontal-referral-eligibility-v1",
    horizontal_eligibility_snapshot_sha256:"a".repeat(64),idempotency_key:"referral-v3-enrollment:allocation-1",
  };
  const enrollment = {
    sql:REFERRAL_V3_ENROLLMENT_INSERT_SQL,
    values:[
      enrollmentExpected.id,enrollmentExpected.allocation_id,enrollmentExpected.order_id,
      enrollmentExpected.policy_version,enrollmentExpected.currency,
      enrollmentExpected.vertical_source_pool_minor,enrollmentExpected.horizontal_source_pool_minor,
      enrollmentExpected.vertical_source_pool_tahawy,enrollmentExpected.horizontal_source_pool_tahawy,
      enrollmentExpected.tree_weighting_rule_version,enrollmentExpected.horizontal_referral_rule_version,
      enrollmentExpected.horizontal_eligibility_snapshot_sha256,enrollmentExpected.idempotency_key,
    ],
    expected:enrollmentExpected,
  } as ReferralV3EnrollmentInsertPlan;
  const snapshotJson=JSON.stringify({
    ruleVersion:"referral-channel-v3-sole-available-mechanism-transfer",
    orderId:"order-1",merchantId:"merchant-1",customerId:"customer-1",evidence:{},
  });
  const evidenceExpected = {
    id:"referral-v3-evidence:allocation-1",enrollment_id:"referral-v3-enrollment:allocation-1",
    allocation_id:"allocation-1",order_id:"order-1",merchant_id:"merchant-1",customer_user_id:"customer-1",
    policy_version:"referral-channel-v3-sole-available-mechanism-transfer",
    snapshot_json:snapshotJson,snapshot_sha256:"b".repeat(64),
    idempotency_key:"referral-v3-evidence:allocation-1",
  };
  const evidenceSnapshot = {
    sql:REFERRAL_V3_EVIDENCE_SNAPSHOT_INSERT_SQL,
    values:[
      evidenceExpected.id,evidenceExpected.enrollment_id,evidenceExpected.allocation_id,
      evidenceExpected.order_id,evidenceExpected.merchant_id,evidenceExpected.customer_user_id,
      evidenceExpected.policy_version,evidenceExpected.snapshot_json,evidenceExpected.snapshot_sha256,
      evidenceExpected.idempotency_key,
    ],
    expected:evidenceExpected,
  } as ReferralV3EvidenceSnapshotInsertPlan;
  return {enrollment,evidenceSnapshot};
}
function statement(db:ReturnType<typeof setup>["db"],sql:string,values:unknown[]=[]):ReturnType<ReferralV3AtomicFulfillmentPlanDb["prepare"]>{return db.prepare(sql).bind(...values);}
function ancestryGuard(db:ReturnType<typeof setup>["db"]):ReferralV3AncestryGuardStatement{return statement(db,"SELECT 1") as unknown as ReferralV3AncestryGuardStatement;}
function horizontalRouteGuard(db:ReturnType<typeof setup>["db"]):ReferralV3HorizontalRouteGuardStatement{return statement(db,"SELECT 1") as unknown as ReferralV3HorizontalRouteGuardStatement;}
function horizontalEligibilityGuard(db:ReturnType<typeof setup>["db"]):ReferralV3HorizontalEligibilityGuardStatement{return statement(db,"SELECT 1") as unknown as ReferralV3HorizontalEligibilityGuardStatement;}
function terminalGuard(db:ReturnType<typeof setup>["db"],fail=false):ReferralV3TerminalInvariantGuardStatement{return (fail?statement(db,"INSERT INTO guards VALUES (NULL)"):statement(db,"INSERT INTO guards VALUES (?)",["terminal"])) as unknown as ReferralV3TerminalInvariantGuardStatement;}
function runBatch(sqlite:Database,statements:Array<{sql:string;values:unknown[]}>){
  sqlite.transaction(()=>{
    for(const item of statements) sqlite.query(item.sql).run(...item.values as never[]);
  })();
}
function build(db:ReturnType<typeof setup>["db"],failLast=false){
  const {enrollment,evidenceSnapshot}=plans();
  return buildReferralV3AtomicFulfillmentBatch(db,{
    allocationInsert:{sql:"INSERT INTO allocations VALUES (?, ?)",values:["allocation-1","order-1"],expected:{id:"allocation-1",order_id:"order-1"}},
    enrollment,
    preTransitionStatements:[statement(db,"INSERT INTO pre_writes VALUES (?)",["decision-1"])],
    fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id=? AND status='accepted'",["order-1"]),
    postTransitionStatements:[statement(db,"INSERT INTO post_writes VALUES (?)",["route-evidence-1"])],
    evidenceSnapshot,
    batchGuards:{
      verticalAncestry:statement(db,"INSERT INTO guards VALUES (?)",["vertical"]),
      horizontalRoute:statement(db,"INSERT INTO guards VALUES (?)",["route"]),
      horizontalEligibility:statement(db,"INSERT INTO guards VALUES (?)",["eligibility"]),
      terminalInvariant:terminalGuard(db,failLast),
    },
  }) as unknown as Array<{sql:string;values:unknown[]}>;
}

test("V3 atomic composer orders enrollment before fulfillment and evidence after fulfillment",()=>{
  const {sqlite,db}=setup();
  try{
    const batch=build(db);
    runBatch(sqlite,batch);
    expect(sqlite.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"fulfilled"});
    expect(sqlite.query("SELECT id FROM commission_referral_v3_policy_enrollments").get()).toEqual({id:"referral-v3-enrollment:allocation-1"});
    expect(sqlite.query("SELECT id FROM commission_referral_v3_evidence_snapshots").get()).toEqual({id:"referral-v3-evidence:allocation-1"});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM guards").get()).toEqual({count:4});
  }finally{sqlite.close();}
});
test("V3 atomic composer rolls back all writes when the final invariant guard fails",()=>{
  const {sqlite,db}=setup();
  try{
    expect(()=>runBatch(sqlite,build(db,true))).toThrow();
    expect(sqlite.query("SELECT status FROM orders WHERE id='order-1'").get()).toEqual({status:"accepted"});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM allocations").get()).toEqual({count:0});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_policy_enrollments").get()).toEqual({count:0});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM commission_referral_v3_evidence_snapshots").get()).toEqual({count:0});
    expect(sqlite.query("SELECT COUNT(*) AS count FROM guards").get()).toEqual({count:0});
  }finally{sqlite.close();}
});
test("V3 atomic composer rejects mismatched enrollment and evidence identities",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const invalid={...evidenceSnapshot,expected:{...evidenceSnapshot.expected,enrollment_id:"other-enrollment"}};
    const result=buildReferralV3AtomicFulfillmentBatch(db,{
      allocationInsert:{sql:"INSERT INTO allocations VALUES (?, ?)",values:["allocation-1","order-1"],expected:{id:"allocation-1",order_id:"order-1"}},
      enrollment,preTransitionStatements:[],
      fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),
      postTransitionStatements:[],evidenceSnapshot:invalid,
      batchGuards:{
        verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),
        horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db),
      },
    });
    expect(result).toBeNull();
  }finally{sqlite.close();}
});

test("V3 atomic composer rejects an allocation identity that differs from enrollment",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const result=buildReferralV3AtomicFulfillmentBatch(db,{
      allocationInsert:{
        sql:"INSERT INTO allocations VALUES (?, ?)",
        values:["another-allocation","order-1"],
        expected:{id:"another-allocation",order_id:"order-1"},
      },
      enrollment,preTransitionStatements:[],
      fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),
      postTransitionStatements:[],evidenceSnapshot,
      batchGuards:{
        verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),
        horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db),
      },
    });
    expect(result).toBeNull();
  }finally{sqlite.close();}
});

test("V3 atomic composer rejects allocation metadata that differs from bound SQL values",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const result=buildReferralV3AtomicFulfillmentBatch(db,{
      allocationInsert:{
        sql:"INSERT INTO allocations VALUES (?, ?)",
        values:["different-allocation","order-1"],
        expected:{id:"allocation-1",order_id:"order-1"},
      },
      enrollment,preTransitionStatements:[],
      fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),
      postTransitionStatements:[],evidenceSnapshot,
      batchGuards:{
        verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),
        horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db),
      },
    });
    expect(result).toBeNull();
  }finally{sqlite.close();}
});

test("V3 atomic composer fails closed on malformed plans and non-statement guard entries",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const common={
      allocationInsert:{
        sql:"INSERT INTO allocations VALUES (?, ?)",
        values:["allocation-1","order-1"],
        expected:{id:"allocation-1",order_id:"order-1"},
      },
      enrollment,preTransitionStatements:[],
      fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),
      postTransitionStatements:[],evidenceSnapshot,
      batchGuards:{
        verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),
        horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db),
      },
    };
    expect(buildReferralV3AtomicFulfillmentBatch(db,{
      ...common,enrollment:{} as unknown as ReferralV3EnrollmentInsertPlan,
    })).toBeNull();
    expect(buildReferralV3AtomicFulfillmentBatch(db,{
      ...common,preTransitionStatements:[null as never],
    })).toBeNull();
  }finally{sqlite.close();}
});


test("V3 atomic composer rejects enrollment or evidence bind values that differ from expected rows",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const common={
      allocationInsert:{
        sql:"INSERT INTO allocations VALUES (?, ?)",
        values:["allocation-1","order-1"],
        expected:{id:"allocation-1",order_id:"order-1"},
      },
      preTransitionStatements:[],
      fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),
      postTransitionStatements:[],
      batchGuards:{
        verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),
        horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db),
      },
    };
    expect(buildReferralV3AtomicFulfillmentBatch(db,{
      ...common,
      enrollment:{...enrollment,values:["referral-v3-enrollment:allocation-1","allocation-1","other-order",...enrollment.values.slice(3)]},
      evidenceSnapshot,
    })).toBeNull();
    expect(buildReferralV3AtomicFulfillmentBatch(db,{
      ...common,
      enrollment,
      evidenceSnapshot:{...evidenceSnapshot,values:[...evidenceSnapshot.values.slice(0,3),"other-order",...evidenceSnapshot.values.slice(4)]},
    })).toBeNull();
  }finally{sqlite.close();}
});


test("V3 atomic composer rejects non-canonical enrollment and evidence INSERT SQL",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const common={
      allocationInsert:{sql:"INSERT INTO allocations VALUES (?, ?)",values:["allocation-1","order-1"],expected:{id:"allocation-1",order_id:"order-1"}},
      preTransitionStatements:[],fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),
      postTransitionStatements:[],batchGuards:{verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db)},
    };
    expect(buildReferralV3AtomicFulfillmentBatch(db,{...common,enrollment:{...enrollment,sql:enrollment.sql+" -- altered"},evidenceSnapshot})).toBeNull();
    expect(buildReferralV3AtomicFulfillmentBatch(db,{...common,enrollment,evidenceSnapshot:{...evidenceSnapshot,sql:evidenceSnapshot.sql.replace("INSERT INTO","INSERT OR IGNORE INTO")}})).toBeNull();
  }finally{sqlite.close();}
});


test("V3 atomic composer returns null for a null runtime input",()=>{
  const {sqlite,db}=setup();
  try{
    expect(buildReferralV3AtomicFulfillmentBatch(db,null as never)).toBeNull();
  }finally{sqlite.close();}
});


test("V3 atomic composer rejects mutated negative source pools even when bind values agree",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const common={allocationInsert:{sql:"INSERT INTO allocations VALUES (?, ?)",values:["allocation-1","order-1"],expected:{id:"allocation-1",order_id:"order-1"}},preTransitionStatements:[],fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),postTransitionStatements:[],evidenceSnapshot,batchGuards:{verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db)}};
    const changedExpected={...enrollment.expected,vertical_source_pool_minor:-1};
    const changedValues=[...enrollment.values]; changedValues[5]=-1;
    expect(buildReferralV3AtomicFulfillmentBatch(db,{...common,enrollment:{...enrollment,expected:changedExpected,values:changedValues}})).toBeNull();
  }finally{sqlite.close();}
});


test("V3 atomic composer rejects evidence JSON that is canonical but bound to another order",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const payload=JSON.parse(evidenceSnapshot.expected.snapshot_json) as Record<string,unknown>;
    payload.orderId="other-order";
    const snapshotJson=JSON.stringify(payload);
    const changedExpected={...evidenceSnapshot.expected,order_id:"other-order",snapshot_json:snapshotJson};
    const changedValues=[...evidenceSnapshot.values]; changedValues[3]="other-order"; changedValues[7]=snapshotJson;
    const common={allocationInsert:{sql:"INSERT INTO allocations VALUES (?, ?)",values:["allocation-1","order-1"],expected:{id:"allocation-1",order_id:"order-1"}},preTransitionStatements:[],fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),postTransitionStatements:[],batchGuards:{verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db)}};
    expect(buildReferralV3AtomicFulfillmentBatch(db,{...common,enrollment,evidenceSnapshot:{...evidenceSnapshot,expected:changedExpected,values:changedValues}})).toBeNull();
  }finally{sqlite.close();}
});


test("V3 atomic composer rejects an allocation with zero cash and zero TAHAWY source pools",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const expected={...enrollment.expected,vertical_source_pool_minor:0,horizontal_source_pool_minor:0,vertical_source_pool_tahawy:"0",horizontal_source_pool_tahawy:"0"};
    const values=[...enrollment.values]; values[5]=0; values[6]=0; values[7]="0"; values[8]="0";
    const input={allocationInsert:{sql:"INSERT INTO allocations VALUES (?, ?)",values:["allocation-1","order-1"],expected:{id:"allocation-1",order_id:"order-1"}},enrollment:{...enrollment,expected,values},preTransitionStatements:[],fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),postTransitionStatements:[],evidenceSnapshot,batchGuards:{verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db)}};
    expect(buildReferralV3AtomicFulfillmentBatch(db,input)).toBeNull();
  }finally{sqlite.close();}
});



test("V3 atomic composer accepts a TAHAWY-only source pool without inventing a cash reserve",()=>{
  const {sqlite,db}=setup();
  try{
    const {enrollment,evidenceSnapshot}=plans();
    const expected={...enrollment.expected,vertical_source_pool_minor:0,horizontal_source_pool_minor:0,
      vertical_source_pool_tahawy:"100",horizontal_source_pool_tahawy:"0"};
    const values=[...enrollment.values]; values[5]=0; values[6]=0; values[7]="100"; values[8]="0";
    const input={
      allocationInsert:{sql:"INSERT INTO allocations VALUES (?, ?)",values:["allocation-1","order-1"],expected:{id:"allocation-1",order_id:"order-1"}},
      enrollment:{...enrollment,expected,values},
      preTransitionStatements:[],
      fulfillmentTransition:statement(db,"UPDATE orders SET status='fulfilled' WHERE id='order-1'"),
      postTransitionStatements:[],
      evidenceSnapshot,
      batchGuards:{verticalAncestry:ancestryGuard(db),horizontalRoute:horizontalRouteGuard(db),
        horizontalEligibility:horizontalEligibilityGuard(db),terminalInvariant:terminalGuard(db)},
    };
    expect(buildReferralV3AtomicFulfillmentBatch(db,input)).not.toBeNull();
  }finally{sqlite.close();}
});

test("terminal invariant guard capability is not assignable from an arbitrary statement",()=>{
  const {sqlite,db}=setup();
  try{
    const arbitrary=statement(db,"SELECT 1");
    // @ts-expect-error An arbitrary D1 statement must not satisfy the terminal guard capability.
    const required:ReferralV3TerminalInvariantGuardStatement=arbitrary;
    expect(required).toBeDefined();
  }finally{sqlite.close();}
});


test("atomic composer requires typed ancestry and horizontal guard capabilities",()=>{
  const {sqlite,db}=setup();
  try{
    const arbitrary=statement(db,"SELECT 1");
    // @ts-expect-error An arbitrary statement cannot replace the verified ancestry guard.
    const ancestry:ReferralV3AncestryGuardStatement=arbitrary;
    // @ts-expect-error An arbitrary statement cannot replace the horizontal route guard.
    const route:ReferralV3HorizontalRouteGuardStatement=arbitrary;
    // @ts-expect-error An arbitrary statement cannot replace the horizontal eligibility guard.
    const eligibility:ReferralV3HorizontalEligibilityGuardStatement=arbitrary;
    expect([ancestry,route,eligibility]).toHaveLength(3);
  }finally{sqlite.close();}
});


test("each mandatory guard builder exposes its branded statement capability",()=>{
  const ancestryOutput={} as NonNullable<ReturnType<typeof buildReferralV3RoleAncestryBatchGuard>>;
  const routeOutput={} as NonNullable<ReturnType<typeof buildReferralV3HorizontalRouteBatchGuard>>;
  const eligibilityOutput={} as NonNullable<ReturnType<typeof buildReferralV3HorizontalEligibilityBatchGuard>>;
  const ancestry:ReferralV3AncestryGuardStatement=ancestryOutput;
  const route:ReferralV3HorizontalRouteGuardStatement=routeOutput;
  const eligibility:ReferralV3HorizontalEligibilityGuardStatement=eligibilityOutput;
  expect([ancestry,route,eligibility]).toHaveLength(3);
});

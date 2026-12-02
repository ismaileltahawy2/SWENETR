import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { buildReferralV3HorizontalEligibilityBatchGuard } from "../src/lib/commerce/referral-v3-horizontal-eligibility-batch-guard";
import type { ReferralV3HorizontalMerchantPreflightResult } from "../src/lib/commerce/referral-v3-horizontal-merchant-preflight";

const policyVersion="horizontal-referral-eligibility-v1";
const hash="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
function preflight(): ReferralV3HorizontalMerchantPreflightResult {
  const hop={
    hopId:"hop-1",journeyId:"journey-1",hopIndex:1,routeId:"route-1",
    predecessorHopId:null,originalProductId:"origin-product",originalMerchantId:"origin",
    receivingProductId:"receiver-product",receivingMerchantId:"receiver",
    canonicalProductId:"canonical",manufacturingYear:"2024",routeStatus:"restock_notified" as const,
  };
  return {
    evidence:{
      state:"verified_present",orderId:"order-1",subjectId:"receiver",
      source:"stockout_route_chain_sessions.order_bound_fulfillment_evidence",
      evidenceIds:["stockout-route-preflight:order-1","journey-1","intent-1","resolved-1","pending-1","hop-1","route-1"],
      beneficiaryIds:["origin"],snapshotDigest:hash,authoritativeComplete:true,
    },
    journeyId:"journey-1",pathSnapshotJson:"{}",pathSnapshotSha256:hash,
    recipientIdsInJourneyOrder:["origin"],hops:[hop],
  };
}
const decisionSnapshot={
  policyVersion,merchantId:"origin",hopIndex:1,routeHopId:"hop-1",canonicalProductId:"canonical",
  priorFulfilledSales:3,stockAtDecision:10,stockoutEpisodeId:null,
  entitlementCountBefore:0,entitlementSequence:null,eligible:true,reason:"eligible_in_stock",
};
const decision={
  id:"decision-1",merchantId:"origin",hopIndex:1,routeHopId:"hop-1",
  canonicalProductId:"canonical",priorFulfilledSales:3,stockAtDecision:10,
  stockoutEpisodeId:null,entitlementCountBefore:0,entitlementSequence:null,
  eligible:true,reason:"eligible_in_stock",snapshotJson:JSON.stringify(decisionSnapshot),
  idempotencyKey:"horizontal-referral-eligibility:order-1:origin",
};
const snapshotJson=JSON.stringify({
  policyVersion,canonicalProductId:"canonical",executingMerchantId:"receiver",
  decisions:[decisionSnapshot],
});
function setup(){
  const sqlite=new Database(":memory:");
  sqlite.exec("CREATE TABLE commission_allocations(id TEXT,order_id TEXT,horizontal_referral_rule_version TEXT,horizontal_referral_eligibility_snapshot TEXT,horizontal_referral_eligibility_snapshot_sha256 TEXT); CREATE TABLE horizontal_referral_eligibility_decisions(id TEXT,order_id TEXT,allocation_id TEXT,merchant_id TEXT,route_hop_id TEXT,canonical_product_id TEXT,policy_version TEXT,prior_fulfilled_sales INTEGER,stock_at_decision INTEGER,stockout_episode_id TEXT,entitlement_count_before INTEGER,entitlement_sequence INTEGER,eligible INTEGER,reason TEXT,snapshot_json TEXT,idempotency_key TEXT); CREATE TABLE order_events(id TEXT,order_id TEXT NOT NULL,event_type TEXT,note TEXT,actor_user_id TEXT);");
  sqlite.query("INSERT INTO commission_allocations VALUES (?,?,?,?,?)").run(
    "allocation-1","order-1",policyVersion,snapshotJson,hash,
  );
  sqlite.query("INSERT INTO horizontal_referral_eligibility_decisions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(
    "decision-1","order-1","allocation-1","origin","hop-1","canonical",
    policyVersion,3,10,null,0,null,1,"eligible_in_stock",decision.snapshotJson,
    decision.idempotencyKey,
  );
  const adapter={prepare(sql:string){return{bind(...values:unknown[]){return{sql,values};}};}};
  return {sqlite,adapter};
}
function build(adapter:ReturnType<typeof setup>["adapter"]){
  return buildReferralV3HorizontalEligibilityBatchGuard(adapter,{
    orderId:"order-1",allocationId:"allocation-1",executingMerchantId:"receiver",
    canonicalProductId:"canonical",actorId:"actor",guardId:"guard-1",
    snapshotJson,snapshotSha256:hash,policyVersion,preflight:preflight(),
    decisions:[{...decision,idempotencyKey:decision.idempotencyKey}],
  }) as unknown as {sql:string;values:unknown[]};
}
function run(sqlite:Database,bound:{sql:string;values:unknown[]}){sqlite.query(bound.sql).run(...bound.values as never[]);}

test("horizontal eligibility guard accepts the exact allocation snapshot and route decision row",()=>{
  const {sqlite,adapter}=setup();
  try{
    run(sqlite,build(adapter));
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({count:0});
  }finally{sqlite.close();}
});
test("horizontal eligibility guard aborts when a decision source fact changes after preflight",()=>{
  const {sqlite,adapter}=setup();
  try{
    sqlite.query("UPDATE horizontal_referral_eligibility_decisions SET stock_at_decision=9").run();
    expect(()=>run(sqlite,build(adapter))).toThrow();
  }finally{sqlite.close();}
});
test("horizontal eligibility guard aborts when the allocation snapshot differs from the accepted decision plan",()=>{
  const {sqlite,adapter}=setup();
  try{
    sqlite.query("UPDATE commission_allocations SET horizontal_referral_eligibility_snapshot='{}'").run();
    expect(()=>run(sqlite,build(adapter))).toThrow();
  }finally{sqlite.close();}
});
test("horizontal eligibility guard rejects embedded facts that do not match the decision row",()=>{
  const {sqlite,adapter}=setup();
  try{
    const malformed=JSON.stringify({...decisionSnapshot,priorFulfilledSales:2});
    expect(buildReferralV3HorizontalEligibilityBatchGuard(adapter,{
      orderId:"order-1",allocationId:"allocation-1",executingMerchantId:"receiver",
      canonicalProductId:"canonical",actorId:"actor",guardId:"guard-1",
      snapshotJson:JSON.stringify({policyVersion,canonicalProductId:"canonical",executingMerchantId:"receiver",decisions:[JSON.parse(malformed)]}),
      snapshotSha256:hash,policyVersion,preflight:preflight(),
      decisions:[{...decision,snapshotJson:malformed,idempotencyKey:decision.idempotencyKey}],
    })).toBeNull();
  }finally{sqlite.close();}
});

test("horizontal eligibility guard accepts an authoritative no-route snapshot without canonical identity",()=>{
  const {sqlite,adapter}=setup();
  try{
    sqlite.query("DELETE FROM horizontal_referral_eligibility_decisions").run();
    const emptySnapshot=JSON.stringify({
      policyVersion,canonicalProductId:null,executingMerchantId:"receiver",decisions:[],
    });
    sqlite.query("UPDATE commission_allocations SET horizontal_referral_eligibility_snapshot=?,horizontal_referral_eligibility_snapshot_sha256=?")
      .run(emptySnapshot,hash);
    const absent:ReferralV3HorizontalMerchantPreflightResult={
      evidence:{
        state:"verified_absent",orderId:"order-1",subjectId:"receiver",
        source:"stockout_route_order_intents.accepted_order_preflight",
        evidenceIds:["stockout-route-preflight:order-1"],beneficiaryIds:[],
        snapshotDigest:hash,authoritativeComplete:true,
      },
      journeyId:null,pathSnapshotJson:null,pathSnapshotSha256:null,
      recipientIdsInJourneyOrder:[],hops:[],
    };
    const bound=buildReferralV3HorizontalEligibilityBatchGuard(adapter,{
      orderId:"order-1",allocationId:"allocation-1",executingMerchantId:"receiver",
      canonicalProductId:null,actorId:"actor",guardId:"guard-no-route",
      snapshotJson:emptySnapshot,snapshotSha256:hash,policyVersion,
      preflight:absent,decisions:[],
    }) as unknown as {sql:string;values:unknown[]};
    run(sqlite,bound);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({count:0});
  }finally{sqlite.close();}
});

import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { buildReferralV3HorizontalRouteBatchGuard } from "../src/lib/commerce/referral-v3-horizontal-route-batch-guard";
import type { ReferralV3HorizontalMerchantPreflightResult } from "../src/lib/commerce/referral-v3-horizontal-merchant-preflight";

type Bound = { sql: string; values: unknown[] };
function setup() {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE orders(id TEXT PRIMARY KEY,status TEXT,merchant_id TEXT,product_id TEXT,canonical_product_id TEXT);
    CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT);
    CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,canonical_product_id TEXT);
    CREATE TABLE canonical_product_identities(id TEXT PRIMARY KEY,verification_status TEXT);
    CREATE TABLE stockout_referral_routes(
      id TEXT PRIMARY KEY,original_product_id TEXT,original_merchant_id TEXT,
      receiving_product_id TEXT,receiving_merchant_id TEXT,canonical_product_id TEXT,
      manufacturing_year TEXT,route_status TEXT
    );
    CREATE TABLE stockout_route_chain_sessions(
      id TEXT PRIMARY KEY,order_id TEXT,status TEXT,starting_route_id TEXT,
      terminal_hop_id TEXT,path_snapshot_json TEXT,path_snapshot_sha256 TEXT
    );
    CREATE TABLE stockout_route_order_intents(
      id TEXT PRIMARY KEY,order_id TEXT,route_id TEXT,journey_id TEXT,
      terminal_hop_id TEXT,path_snapshot_sha256 TEXT,original_product_id TEXT,
      original_merchant_id TEXT,receiving_product_id TEXT,receiving_merchant_id TEXT,
      canonical_product_id TEXT,manufacturing_year TEXT
    );
    CREATE TABLE stockout_route_fulfilled_evidence(
      id TEXT PRIMARY KEY,order_id TEXT,allocation_id TEXT,route_intent_id TEXT,
      route_id TEXT,journey_id TEXT,terminal_hop_id TEXT,path_snapshot_sha256 TEXT
    );
    CREATE TABLE stockout_route_chain_events(
      id TEXT PRIMARY KEY,journey_id TEXT,order_id TEXT,from_status TEXT,to_status TEXT
    );
    CREATE TABLE stockout_route_chain_hops(
      id TEXT PRIMARY KEY,journey_id TEXT,hop_index INTEGER,route_id TEXT,
      predecessor_hop_id TEXT,original_product_id TEXT,original_merchant_id TEXT,
      receiving_product_id TEXT,receiving_merchant_id TEXT,canonical_product_id TEXT,
      manufacturing_year TEXT,route_status_snapshot TEXT
    );
    CREATE TABLE order_events(id TEXT,order_id TEXT NOT NULL,event_type TEXT,note TEXT,actor_user_id TEXT);
    INSERT INTO users VALUES ('origin','merchant'),('receiver','merchant'),('actor','admin');
    INSERT INTO canonical_product_identities VALUES ('canonical','verified');
    INSERT INTO products VALUES ('origin-product','origin','canonical'),('receiver-product','receiver','canonical');
    INSERT INTO orders VALUES ('order-1','fulfilled','receiver','receiver-product','canonical');
    INSERT INTO stockout_referral_routes VALUES
      ('route-1','origin-product','origin','receiver-product','receiver','canonical','2024','restock_notified');
    INSERT INTO stockout_route_chain_sessions VALUES
      ('journey-1','order-1','fulfilled','route-1','hop-1','{"policyVersion":"v1"}','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    INSERT INTO stockout_route_order_intents VALUES
      ('intent-1','order-1','route-1','journey-1','hop-1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
       'origin-product','origin','receiver-product','receiver','canonical','2024');
    INSERT INTO stockout_route_fulfilled_evidence VALUES
      ('fulfilled-evidence-1','order-1','allocation-1','intent-1','route-1','journey-1','hop-1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    INSERT INTO stockout_route_chain_events VALUES
      ('resolved-1','journey-1',NULL,NULL,'resolved'),
      ('pending-1','journey-1','order-1','resolved','order_pending'),
      ('fulfilled-1','journey-1','order-1','order_pending','fulfilled');
    INSERT INTO stockout_route_chain_hops VALUES
      ('hop-1','journey-1',1,'route-1',NULL,'origin-product','origin','receiver-product','receiver','canonical','2024','restock_notified');
  `);
  const adapter = { prepare(sql: string) { return { bind(...values: unknown[]) { return { sql, values }; } }; } };
  return { sqlite, adapter };
}
function preflight(): ReferralV3HorizontalMerchantPreflightResult {
  const hop = {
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
      beneficiaryIds:["origin"],snapshotDigest:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      authoritativeComplete:true,
    },
    journeyId:"journey-1",pathSnapshotJson:'{"policyVersion":"v1"}',
    pathSnapshotSha256:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    recipientIdsInJourneyOrder:["origin"],hops:[hop],
  };
}
function statement(adapter: ReturnType<typeof setup>["adapter"]): Bound {
  return buildReferralV3HorizontalRouteBatchGuard(adapter,{
    orderId:"order-1",executingMerchantId:"receiver",productId:"receiver-product",
    canonicalProductId:"canonical",actorId:"actor",guardId:"guard-1",
    fulfilledEventId:"fulfilled-1",fulfilledEvidenceId:"fulfilled-evidence-1",
    allocationId:"allocation-1",preflight:preflight(),
  }) as unknown as Bound;
}
function run(sqlite: Database, bound: Bound) { sqlite.query(bound.sql).run(...bound.values as never[]); }

test("horizontal route batch guard accepts exact persisted route and fulfillment evidence",()=>{
  const {sqlite,adapter}=setup();
  try {
    run(sqlite,statement(adapter));
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({count:0});
  } finally { sqlite.close(); }
});
test("horizontal route batch guard aborts when a persisted hop changes after preflight",()=>{
  const {sqlite,adapter}=setup();
  try {
    sqlite.query("UPDATE stockout_route_chain_hops SET receiving_merchant_id='origin' WHERE id='hop-1'").run();
    expect(()=>run(sqlite,statement(adapter))).toThrow();
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({count:0});
  } finally { sqlite.close(); }
});
test("horizontal route batch guard aborts when the fulfilled evidence is not the exact row",()=>{
  const {sqlite,adapter}=setup();
  try {
    sqlite.query("UPDATE stockout_route_fulfilled_evidence SET id='different-evidence'").run();
    expect(()=>run(sqlite,statement(adapter))).toThrow();
  } finally { sqlite.close(); }
});
test("horizontal route batch guard rejects incomplete preflight before SQL is built",()=>{
  const {sqlite,adapter}=setup();
  try {
    const invalid={...preflight(),evidence:{...preflight().evidence,state:"unverified" as const,authoritativeComplete:false}};
    expect(buildReferralV3HorizontalRouteBatchGuard(adapter,{
      orderId:"order-1",executingMerchantId:"receiver",productId:"receiver-product",
      canonicalProductId:"canonical",actorId:"actor",guardId:"guard-1",
      fulfilledEventId:"fulfilled-1",fulfilledEvidenceId:"fulfilled-evidence-1",
      allocationId:"allocation-1",preflight:invalid,
    })).toBeNull();
  } finally { sqlite.close(); }
});

test("horizontal route batch guard accepts authoritative absence only when no route evidence exists",()=>{
  const {sqlite,adapter}=setup();
  try{
    sqlite.exec("DELETE FROM stockout_route_chain_events; DELETE FROM stockout_route_fulfilled_evidence; DELETE FROM stockout_route_order_intents; DELETE FROM stockout_route_chain_hops; DELETE FROM stockout_route_chain_sessions;");
    const absent:ReferralV3HorizontalMerchantPreflightResult={
      evidence:{
        state:"verified_absent",orderId:"order-1",subjectId:"receiver",
        source:"stockout_route_order_intents.accepted_order_preflight",
        evidenceIds:["stockout-route-preflight:order-1"],beneficiaryIds:[],
        snapshotDigest:"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        authoritativeComplete:true,
      },
      journeyId:null,pathSnapshotJson:null,pathSnapshotSha256:null,
      recipientIdsInJourneyOrder:[],hops:[],
    };
    const bound=buildReferralV3HorizontalRouteBatchGuard(adapter,{
      orderId:"order-1",executingMerchantId:"receiver",productId:"receiver-product",
      canonicalProductId:"canonical",actorId:"actor",guardId:"guard-absent",
      fulfilledEventId:"unused-event",fulfilledEvidenceId:"unused-evidence",
      allocationId:"allocation-1",preflight:absent,
    }) as unknown as Bound;
    run(sqlite,bound);
    expect(sqlite.query("SELECT COUNT(*) AS count FROM order_events").get()).toEqual({count:0});
  }finally{sqlite.close();}
});

test("horizontal route batch guard rejects evidence from a different source or malformed digest",()=>{
  const {sqlite,adapter}=setup();
  try{
    for(const evidence of [
      {...preflight().evidence,source:"unrelated-source"},
      {...preflight().evidence,snapshotDigest:"not-a-sha256"},
    ]){
      expect(buildReferralV3HorizontalRouteBatchGuard(adapter,{
        orderId:"order-1",executingMerchantId:"receiver",productId:"receiver-product",
        canonicalProductId:"canonical",actorId:"actor",guardId:"guard-invalid-source",
        fulfilledEventId:"fulfilled-1",fulfilledEvidenceId:"fulfilled-evidence-1",
        allocationId:"allocation-1",preflight:{...preflight(),evidence},
      })).toBeNull();
    }
  }finally{sqlite.close();}
});

test("horizontal route batch guard rejects verified absence with fabricated beneficiaries",()=>{
  const {sqlite,adapter}=setup();
  try{
    const base:ReferralV3HorizontalMerchantPreflightResult={
      evidence:{
        state:"verified_absent",orderId:"order-1",subjectId:"receiver",
        source:"stockout_route_order_intents.accepted_order_preflight",
        evidenceIds:["stockout-route-preflight:order-1"],beneficiaryIds:["origin"],
        snapshotDigest:"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        authoritativeComplete:true,
      },
      journeyId:null,pathSnapshotJson:null,pathSnapshotSha256:null,
      recipientIdsInJourneyOrder:[],hops:[],
    };
    expect(buildReferralV3HorizontalRouteBatchGuard(adapter,{
      orderId:"order-1",executingMerchantId:"receiver",productId:"receiver-product",
      canonicalProductId:"canonical",actorId:"actor",guardId:"guard-fabricated-absence",
      fulfilledEventId:"unused-event",fulfilledEvidenceId:"unused-evidence",
      allocationId:"allocation-1",preflight:base,
    })).toBeNull();
  }finally{sqlite.close();}
});

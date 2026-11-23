import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");

function cashlessDb(beforeCashlessMigration?: (db: Database) => void) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY);
    CREATE TABLE exchange_rate_snapshots(id TEXT PRIMARY KEY,source_currency TEXT,rate_source TEXT,effective_at TEXT);
    CREATE TABLE orders(id TEXT PRIMARY KEY,status TEXT NOT NULL);
    CREATE TABLE commission_allocations(
      id TEXT PRIMARY KEY,order_id TEXT,currency TEXT,referral_share_minor INTEGER,
      referral_tree_share_minor INTEGER,transaction_referral_share_minor INTEGER,
      referral_tree_share_tahawy TEXT,transaction_referral_share_tahawy TEXT
    );
    CREATE TABLE commission_referral_v3_policy_enrollments(
      id TEXT PRIMARY KEY,allocation_id TEXT,order_id TEXT,policy_version TEXT,currency TEXT,
      vertical_source_pool_minor INTEGER,horizontal_source_pool_minor INTEGER,
      vertical_source_pool_tahawy TEXT,horizontal_source_pool_tahawy TEXT,
      tree_weighting_rule_version TEXT,horizontal_referral_rule_version TEXT,
      horizontal_eligibility_snapshot_sha256 TEXT
    );
    CREATE TABLE commission_referral_v3_evidence_snapshots(
      id TEXT PRIMARY KEY,enrollment_id TEXT,allocation_id TEXT,order_id TEXT,
      snapshot_sha256 TEXT,snapshot_json TEXT
    );
    CREATE TABLE commission_reserves(
      id TEXT PRIMARY KEY,allocation_id TEXT,bucket_key TEXT,reason TEXT,status TEXT,amount_minor INTEGER
    );
    CREATE TABLE commission_referral_settlements(id TEXT PRIMARY KEY,allocation_id TEXT);
    CREATE TABLE commission_reserve_reclassifications(id TEXT PRIMARY KEY,allocation_id TEXT);
    CREATE TABLE referral_tree_rewards(
      id TEXT PRIMARY KEY,beneficiary_user_id TEXT,amount_tahawy TEXT,currency TEXT,
      amount_minor INTEGER,status TEXT,order_id TEXT,allocation_id TEXT
    );
    CREATE TABLE transaction_referral_rewards(id TEXT PRIMARY KEY,allocation_id TEXT);
    CREATE TABLE association_reward_tahawy(
      id TEXT PRIMARY KEY,merchant_id TEXT,amount_tahawy TEXT,currency TEXT,status TEXT,order_id TEXT,allocation_id TEXT
    );
    CREATE TABLE association_pool_rewards(id TEXT PRIMARY KEY,allocation_id TEXT,order_id TEXT,merchant_id TEXT,currency TEXT,amount_minor INTEGER);
    CREATE TABLE budget_surplus_entries(id TEXT PRIMARY KEY,allocation_id TEXT,bucket_key TEXT,amount_minor INTEGER);
    CREATE TABLE budget_surplus_tahawy_entries(id TEXT PRIMARY KEY,allocation_id TEXT,component_key TEXT,amount_tahawy TEXT);
    CREATE TABLE commission_referral_v3_settlements(
      id TEXT PRIMARY KEY,allocation_id TEXT,order_id TEXT,currency TEXT,
      reserve_id TEXT, status TEXT, vertical_source_pool_minor INTEGER,
      horizontal_source_pool_minor INTEGER,enrollment_id TEXT,evidence_snapshot_id TEXT,
      policy_version TEXT,vertical_source_pool_tahawy TEXT,horizontal_source_pool_tahawy TEXT,tahawy_hold_id TEXT
    );
    CREATE TABLE commission_referral_v3_settlement_lines(
      id TEXT PRIMARY KEY,settlement_id TEXT,recipient_id TEXT,disposition TEXT,
      subpath TEXT,amount_tahawy TEXT,amount_minor INTEGER,source_mechanism_minor TEXT,source_mechanism_tahawy TEXT
    );
  `);
  db.exec(migration("0072_tahawy_aggregation_book.sql"));
  // Seed legacy rows at the schema version where these claims were originally valid.
  // Then carry them through every subsequent table rebuild/guard migration.
  beforeCashlessMigration?.(db);
  db.exec(migration("0171_tahawy_aggregation_v3_settlement_line_sources.sql"));
  db.exec(migration("0175_tahawy_reversal_choice_timestamp_match.sql"));
  db.exec(migration("0177_referral_v3_tahawy_only_hold_ledger.sql"));
  db.exec(migration("0179_tahawy_claim_requires_independent_hold.sql"));
  db.exec(migration("0180_tahawy_only_referral_settlement_and_claims.sql"));
  db.exec(migration("0184_tahawy_aggregation_compensation_return_ledger.sql"));
  db.exec(migration("0263_tahawy_only_settlement_preparer_audit.sql"));

  db.query("INSERT INTO users(id) VALUES ('recipient-a'),('recipient-b'),('owner-user')").run();
  db.query("INSERT INTO orders(id,status) VALUES ('order-a','fulfilled')").run();
  db.query(`
    INSERT INTO commission_allocations(
      id,order_id,currency,referral_share_minor,referral_tree_share_minor,
      transaction_referral_share_minor,referral_tree_share_tahawy,transaction_referral_share_tahawy
    ) VALUES ('allocation-a','order-a','EGP',0,0,0,'1000','0')
  `).run();
  db.query(`
    INSERT INTO commission_referral_v3_policy_enrollments(
      id,allocation_id,order_id,policy_version,currency,vertical_source_pool_minor,
      horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,
      tree_weighting_rule_version,horizontal_referral_rule_version,horizontal_eligibility_snapshot_sha256
    ) VALUES ('enrollment-a','allocation-a','order-a',
      'referral-channel-v3-sole-available-mechanism-transfer','EGP',0,0,'1000','0',
      'registration-tree-v2-parent-double-child','horizontal-referral-eligibility-v1','b'||printf('%064d',0))
  `).run();
  const snapshot = JSON.stringify({
    ruleVersion:"referral-channel-v3-sole-available-mechanism-transfer",
    orderId:"order-a",allocationId:"allocation-a",enrollmentId:"enrollment-a",
    evidence:{
      verticalMerchant:{state:"verified_absent",subjectId:"merchant-a",beneficiaryIds:[]},
      verticalCustomer:{state:"verified_present",subjectId:"customer-a",beneficiaryIds:["recipient-a"]},
      horizontalMerchant:{state:"verified_absent",subjectId:"merchant-a",beneficiaryIds:[]},
    },
  });
  const evidenceSha = "a".repeat(64);
  db.query(`
    INSERT INTO commission_referral_v3_evidence_snapshots(
      id,enrollment_id,allocation_id,order_id,snapshot_sha256,snapshot_json
    ) VALUES ('evidence-a','enrollment-a','allocation-a','order-a',?,?)
  `).run(evidenceSha,snapshot);

  const holdId="referral-v3-tahawy-hold:allocation-a";
  db.query(`
    INSERT INTO commission_referral_v3_tahawy_holds(
      id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
      vertical_source_pool_tahawy,horizontal_source_pool_tahawy,evidence_snapshot_sha256,
      idempotency_key,status
    ) VALUES (?,'enrollment-a','evidence-a','allocation-a','order-a',
      'referral-channel-v3-sole-available-mechanism-transfer','1000','0',?,?,'preparing')
  `).run(holdId,evidenceSha,holdId);
  db.query(`
    INSERT INTO commission_referral_v3_tahawy_hold_lines(id,hold_id,source_mechanism,amount_tahawy,idempotency_key)
    VALUES ('referral-v3-tahawy-hold-line:${holdId}:vertical',?, 'vertical','1000',
      'referral-v3-tahawy-hold-line:${holdId}:vertical')
  `).run(holdId);
  db.query("UPDATE commission_referral_v3_tahawy_holds SET status='held',held_at=datetime('now') WHERE id=?").run(holdId);

  const settlementId="referral-v3-tahawy-only-settlement:allocation-a";
  const plan={
    preparedByUserId:"owner-user",
    policyVersion:"referral-channel-v3-sole-available-mechanism-transfer",
    orderId:"order-a",allocationId:"allocation-a",enrollmentId:"enrollment-a",
    evidenceSnapshotId:"evidence-a",evidenceSnapshotSha256:evidenceSha,holdId,currency:"EGP",
    sourcePools:{verticalTahawy:"1000",horizontalTahawy:"0"},transfers:[],
    lines:[{
      source_mechanism:"vertical",effective_mechanism:"vertical",subpath:"vertical_customer",
      recipient_id:"recipient-a",disposition:"reward",disposition_reason:"eligible_beneficiary",
      amount_tahawy:"1000",depth_from_root:0,idempotency_key:"cashless-line-a"
    }]
  };
  db.query(`
    INSERT INTO commission_referral_v3_tahawy_only_settlements(
      id,prepared_by_user_id,hold_id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,currency,
      vertical_source_pool_tahawy,horizontal_source_pool_tahawy,plan_json,plan_sha256,idempotency_key,status
    ) VALUES (? ,? ,? ,'enrollment-a','evidence-a','allocation-a','order-a',
      'referral-channel-v3-sole-available-mechanism-transfer','EGP','1000','0',?,? ,?,'preparing')
  `).run(settlementId,"owner-user",holdId,JSON.stringify(plan),"c".repeat(64),settlementId);
  db.query(`
    INSERT INTO commission_referral_v3_tahawy_only_settlement_lines(
      id,settlement_id,source_mechanism,effective_mechanism,subpath,recipient_id,
      disposition,disposition_reason,amount_tahawy,depth_from_root,idempotency_key
    ) VALUES ('cashless-line-a',?,'vertical','vertical','vertical_customer','recipient-a',
      'reward','eligible_beneficiary','1000',0,'cashless-line-a')
  `).run(settlementId);
  db.query("UPDATE commission_referral_v3_tahawy_only_settlements SET status='committed',committed_at=datetime('now') WHERE id=?")
    .run(settlementId);
  return db;
}

function claim(db: Database, overrides: Record<string,string> = {}) {
  const row={
    id:"claim-cashless-a",account:"recipient-a",source:"cashless-line-a",
    amount:"1000",minor:"0",currency:"EGP",digits:"2",key:"claim:cashless:a",...overrides,
  };
  db.query(`
    INSERT INTO tahawy_aggregation_book_entries(
      id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
      amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
      source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
      source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
    ) VALUES (?,?,'claim','swenetr_threshold','referral_v3_tahawy_only_settlement_line',?,?,?,?,?,
      NULL,NULL,NULL,NULL,NULL,'2026-11-08T00:00:00Z','tahawy-aggregation-choice-v1',?,NULL)
  `).run(row.id,row.account,row.source,row.amount,row.minor,row.currency,Number(row.digits),row.key);
}


test("migration 0180 preserves populated historical aggregation claims and exact reversals", () => {
  let before = "";
  const db=cashlessDb((sqlite) => {
    sqlite.query("INSERT INTO users(id) VALUES ('historic-user')").run();
    sqlite.query("INSERT INTO orders(id,status) VALUES ('historic-order','fulfilled')").run();
    sqlite.query(`
      INSERT INTO referral_tree_rewards(
        id,beneficiary_user_id,amount_tahawy,currency,amount_minor,status,order_id,allocation_id
      ) VALUES ('historical-reward','historic-user','125','USD',12345,'held','historic-order','historic-allocation')
    `).run();
    sqlite.query("INSERT INTO exchange_rate_snapshots(id,source_currency,rate_source,effective_at) VALUES ('historical-fx-snapshot','USD','legacy-approved-provider','2026-10-31T12:00:00Z')").run();
    const insertHistorical=(id:string,kind:"claim"|"reversal",compensates:string|null,key:string)=>sqlite.query(`
      INSERT INTO tahawy_aggregation_book_entries(
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
        source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
      ) VALUES (?,? ,?,'swenetr_threshold','referral_tree_reward','historical-reward',
        '125','12345','USD',2,'historical-fx-snapshot','legacy-fx-v1',
        'legacy-approved-provider','2026-10-31T12:00:00Z','historical-display-context',
        '2026-11-08T00:00:00Z','tahawy-aggregation-choice-v1',?,?)
    `).run(id,"historic-user",kind,key,compensates);
    insertHistorical("historical-claim","claim",null,"historical-claim-key");
    insertHistorical("historical-reversal","reversal","historical-claim","historical-reversal-key");

    before=JSON.stringify(sqlite.query(
      "SELECT * FROM tahawy_aggregation_book_entries ORDER BY id",
    ).all());
  });
  try {
    const after=JSON.stringify(db.query(
      "SELECT * FROM tahawy_aggregation_book_entries ORDER BY id",
    ).all());
    expect(after).toBe(before);
    expect(db.query(
      "SELECT id,compensates_entry_id,choice_confirmed_at FROM tahawy_aggregation_book_entries ORDER BY id",
    ).all()).toEqual([
      {id:"historical-claim",compensates_entry_id:null,choice_confirmed_at:"2026-11-08T00:00:00Z"},
      {id:"historical-reversal",compensates_entry_id:"historical-claim",choice_confirmed_at:"2026-11-08T00:00:00Z"},
    ]);
    expect(db.query(
      "SELECT source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context FROM tahawy_aggregation_book_entries WHERE id='historical-claim'",
    ).get()).toEqual({
      source_fx_snapshot_id:"historical-fx-snapshot",
      source_fx_rule_version:"legacy-fx-v1",
      source_fx_rate_source:"legacy-approved-provider",
      source_fx_effective_at:"2026-10-31T12:00:00Z",
      source_fx_context:"historical-display-context",
    });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally { db.close(); }
});

test("cashless V3 held source facts, hold lines, settlement lines, and committed header are immutable", () => {
  const db=cashlessDb();
  try {
    expect(db.query(
      "SELECT prepared_by_user_id,json_extract(plan_json,'$.preparedByUserId') AS plan_preparer FROM commission_referral_v3_tahawy_only_settlements WHERE id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).get()).toEqual({ prepared_by_user_id: "owner-user", plan_preparer: "owner-user" });
    expect(() => db.query(
      "UPDATE commission_referral_v3_tahawy_only_settlements SET prepared_by_user_id='recipient-a' WHERE id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).run()).toThrow(/preparer identity is immutable/);
    expect(() => db.query(
      "UPDATE commission_referral_v3_tahawy_holds SET vertical_source_pool_tahawy='999' WHERE id='referral-v3-tahawy-hold:allocation-a'",
    ).run()).toThrow(/identity and source facts are immutable/);
    expect(() => db.query(
      "DELETE FROM commission_referral_v3_tahawy_holds WHERE id='referral-v3-tahawy-hold:allocation-a'",
    ).run()).toThrow(/TAHAWY holds are append-only/);
    expect(() => db.query(
      "UPDATE commission_referral_v3_tahawy_hold_lines SET amount_tahawy='999' WHERE hold_id='referral-v3-tahawy-hold:allocation-a'",
    ).run()).toThrow(/TAHAWY hold lines are immutable/);
    expect(() => db.query(
      "DELETE FROM commission_referral_v3_tahawy_hold_lines WHERE hold_id='referral-v3-tahawy-hold:allocation-a'",
    ).run()).toThrow(/TAHAWY hold lines are append-only/);
    expect(() => db.query(
      "UPDATE commission_referral_v3_tahawy_only_settlement_lines SET amount_tahawy='999' WHERE id='cashless-line-a'",
    ).run()).toThrow(/TAHAWY-only settlement lines are immutable/);
    expect(() => db.query(
      "DELETE FROM commission_referral_v3_tahawy_only_settlement_lines WHERE id='cashless-line-a'",
    ).run()).toThrow(/TAHAWY-only settlement lines are append-only/);
    expect(() => db.query(
      "UPDATE commission_referral_v3_tahawy_only_settlements SET vertical_source_pool_tahawy='999' WHERE id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).run()).toThrow(/TAHAWY-only settlement header facts are immutable/);
    expect(() => db.query(
      "DELETE FROM commission_referral_v3_tahawy_only_settlements WHERE id='referral-v3-tahawy-only-settlement:allocation-a'",
    ).run()).toThrow(/TAHAWY-only settlements are append-only/);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally { db.close(); }
});

test("cashless V3 TAHAWY line is claimable in the existing account aggregation book", () => {
  const db=cashlessDb();
  try {
    claim(db);
    expect(db.query(`
      SELECT source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency
      FROM tahawy_aggregation_book_entries WHERE id='claim-cashless-a'
    `).get()).toEqual({
      source_entitlement_type:"referral_v3_tahawy_only_settlement_line",
      source_entitlement_id:"cashless-line-a",amount_tahawy:"1000",source_amount_minor:"0",source_currency:"EGP"
    });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_reserves").get()).toEqual({count:0});
  } finally { db.close(); }
});

test("cashless V3 TAHAWY claim rejects cross-account and altered amount attempts", () => {
  for(const overrides of [{account:"recipient-b"},{amount:"1001"},{minor:"1"}]) {
    const db=cashlessDb();
    try {
      expect(()=>claim(db,overrides)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_tahawy_only_settlement_line' AND entry_kind='claim'").get())
        .toEqual({count:0});
    } finally { db.close(); }
  }
});



test("migration 0180 restores V3 reserve locks after rebuilding the aggregation book", () => {
  const db=cashlessDb();
  try {
    // Isolate the cross-table lock trigger: source validation is covered by the
    // neighboring claim tests, while this fixture proves the rebuild reattaches
    // both reserve mutation guards to the final aggregation-book table.
    for (const trigger of [
      "trg_tahawy_aggregation_claim_source_owner_amount",
      "trg_tahawy_aggregation_source_not_terminal",
      "trg_tahawy_aggregation_claim_requires_held_source",
      "trg_tahawy_aggregation_claim_requires_fulfilled_order",
      "trg_tahawy_aggregation_claim_requires_source_amount",
      "trg_tahawy_v3_aggregation_reserve_conservation",
      "trg_tahawy_v3_tahawy_only_claim_hold_guard",
    ]) db.query(`DROP TRIGGER IF EXISTS ${trigger}`).run();

    db.query(`
      INSERT INTO commission_reserves(id,allocation_id,bucket_key,reason,status,amount_minor)
      VALUES ('locked-reserve','locked-allocation','referral','held_for_review','reserved',500)
    `).run();
    db.query(`
      INSERT INTO commission_referral_v3_settlements(
        id,allocation_id,order_id,currency,reserve_id,status,
        vertical_source_pool_minor,horizontal_source_pool_minor,enrollment_id,
        evidence_snapshot_id,policy_version,vertical_source_pool_tahawy,
        horizontal_source_pool_tahawy,tahawy_hold_id
      ) VALUES (
        'locked-settlement','locked-allocation','order-a','EGP','locked-reserve',
        'committed',0,500,'enrollment-a','evidence-a','policy-v1','0','1250',NULL
      )
    `).run();
    db.query(`
      INSERT INTO commission_referral_v3_settlement_lines(
        id,settlement_id,recipient_id,disposition,subpath,amount_tahawy,
        amount_minor,source_mechanism_tahawy
      ) VALUES (
        'locked-line','locked-settlement','recipient-a','reward',
        'horizontal_merchant','1250',500,'horizontal'
      )
    `).run();
    db.query(`
      INSERT INTO tahawy_aggregation_book_entries(
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
        source_minor_digits,choice_confirmed_at,choice_policy_version,idempotency_key
      ) VALUES (
        'locked-claim','recipient-a','claim','swenetr_threshold',
        'referral_v3_settlement_line','locked-line','1250','500','EGP',2,
        '2026-11-09T00:00:00Z','tahawy-aggregation-choice-v1','locked-claim-key'
      )
    `).run();

    expect(() => db.query(
      "UPDATE commission_reserves SET status='released' WHERE id='locked-reserve'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(() => db.query(
      "DELETE FROM commission_reserves WHERE id='locked-reserve'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(db.query(
      "SELECT status,bucket_key,reason,amount_minor FROM commission_reserves WHERE id='locked-reserve'",
    ).get()).toEqual({
      status:"reserved",bucket_key:"referral",reason:"held_for_review",amount_minor:500
    });
  } finally { db.close(); }
});

test("cashless V3 claim can be reversed only with exact compensating facts and timestamp", () => {
  const db=cashlessDb();
  try {
    claim(db);
    expect(()=>db.query(`
      INSERT INTO tahawy_aggregation_book_entries(
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
      ) SELECT 'cashless-reversal-wrong',account_user_id,'reversal',route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        '2026-11-09T00:00:00Z',choice_policy_version,'cashless-reversal-wrong-key',id
        FROM tahawy_aggregation_book_entries WHERE id='claim-cashless-a'
    `).run()).toThrow(/must exactly compensate its original claim/);
    db.query(`
      INSERT INTO tahawy_aggregation_book_entries(
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
      ) SELECT 'cashless-reversal',account_user_id,'reversal',route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,'cashless-reversal-key',id
        FROM tahawy_aggregation_book_entries WHERE id='claim-cashless-a'
    `).run();
    expect(db.query("SELECT compensates_entry_id FROM tahawy_aggregation_book_entries WHERE id='cashless-reversal'").get())
      .toEqual({compensates_entry_id:"claim-cashless-a"});

    // The reversal does not reopen the immutable TAHAWY-only source or release
    // its independent hold; doing so requires a separately reviewed workflow.
    expect(()=>claim(db,{id:"claim-cashless-after-reversal",key:"claim:cashless:after-reversal"})).toThrow();
    expect(db.query(
      "SELECT status FROM commission_referral_v3_tahawy_holds WHERE id='referral-v3-tahawy-hold:allocation-a'",
    ).get()).toEqual({status:"held"});
    expect(db.query(
      "SELECT entry_kind,COUNT(*) AS count FROM tahawy_aggregation_book_entries GROUP BY entry_kind ORDER BY entry_kind",
    ).all()).toEqual([
      {entry_kind:"claim",count:1},
      {entry_kind:"reversal",count:1},
    ]);
    expect(()=>db.query(`
      INSERT INTO tahawy_aggregation_book_entries(
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
      ) SELECT 'cashless-reversal-duplicate',account_user_id,'reversal',route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,'cashless-reversal-duplicate-key',id
        FROM tahawy_aggregation_book_entries WHERE id='claim-cashless-a'
    `).run()).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id='claim-cashless-a'").get())
      .toEqual({count:1});
  } finally { db.close(); }
});


test("owner-approved cashless V3 compensation returns only the exact TAHAWY line to its original pool", () => {
  const db = cashlessDb();
  try {
    claim(db);
    const snapshot = JSON.stringify({
      claimId:"claim-cashless-a",sourceLineId:"cashless-line-a",beneficiary:"recipient-a",
      amountMinor:0,amountTahawy:"1000",enrollmentId:"enrollment-a",
      holdId:"referral-v3-tahawy-hold:allocation-a",
      holdLineId:"referral-v3-tahawy-hold-line:referral-v3-tahawy-hold:allocation-a:vertical",
      tahawySourceMechanism:"vertical",
    });
    const snapshotSha = "e".repeat(64);
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_cases(
        id,claim_entry_id,source_entitlement_type,source_entitlement_id,
        beneficiary_user_id,requester_user_id,source_settlement_id,enrollment_id,
        reserve_id,hold_id,hold_line_id,source_mechanism_minor,source_mechanism_tahawy,
        amount_minor,amount_tahawy,source_currency,source_minor_digits,reason_code,
        evidence_snapshot_json,evidence_snapshot_sha256,idempotency_key
      ) VALUES (
        'case-cashless-a','claim-cashless-a','referral_v3_tahawy_only_settlement_line','cashless-line-a',
        'recipient-a','recipient-a','referral-v3-tahawy-only-settlement:allocation-a','enrollment-a',
        NULL,'referral-v3-tahawy-hold:allocation-a',
        'referral-v3-tahawy-hold-line:referral-v3-tahawy-hold:allocation-a:vertical',
        NULL,'vertical',0,'1000','EGP',2,'user_requested',?,?,'case-cashless-a-key'
      )
    `).run(snapshot,snapshotSha);
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_case_events(
        id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
      ) VALUES ('case-cashless-opened','case-cashless-a',1,'opened','recipient-a','{}','case-cashless-opened-key')
    `).run();
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_approvals(
        id,case_id,approver_user_id,evidence_snapshot_sha256,policy_version,idempotency_key,approved_at
      ) VALUES ('approval-cashless-a','case-cashless-a','owner-user',?,
        'tahawy-v3-compensation-owner-approval-v1','approval-cashless-a-key','2026-11-09T00:00:00Z')
    `).run(snapshotSha);
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_case_events(
        id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
      ) VALUES ('case-cashless-approved','case-cashless-a',2,'approved','owner-user','{}','case-cashless-approved-key')
    `).run();
    db.query(`
      INSERT INTO tahawy_aggregation_book_entries(
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
        source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
      )
      SELECT 'cashless-reversal-compensation',account_user_id,'reversal',route_choice,
        source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,
        source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,
        source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,
        choice_policy_version,'cashless-reversal-compensation-key',id
      FROM tahawy_aggregation_book_entries WHERE id='claim-cashless-a'
    `).run();
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_return_entries(
        id,case_id,approval_id,claim_entry_id,reversal_entry_id,source_entitlement_type,
        source_entitlement_id,beneficiary_user_id,source_settlement_id,enrollment_id,
        reserve_id,hold_id,hold_line_id,instrument_kind,source_mechanism,
        amount_minor,amount_tahawy,source_currency,source_minor_digits,destination_key,idempotency_key
      ) VALUES (
        'cashless-tahawy-return','case-cashless-a','approval-cashless-a','claim-cashless-a',
        'cashless-reversal-compensation','referral_v3_tahawy_only_settlement_line','cashless-line-a',
        'recipient-a','referral-v3-tahawy-only-settlement:allocation-a','enrollment-a',
        NULL,'referral-v3-tahawy-hold:allocation-a',
        'referral-v3-tahawy-hold-line:referral-v3-tahawy-hold:allocation-a:vertical',
        'tahawy_source_pool','vertical',NULL,'1000','EGP',2,
        'tahawy-source-pool:enrollment-a:vertical','cashless-tahawy-return-key'
      )
    `).run();
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_case_events(
        id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
      ) VALUES ('case-cashless-completed','case-cashless-a',3,'completed','owner-user','{}','case-cashless-completed-key')
    `).run();

    expect(db.query(
      "SELECT instrument_kind,source_mechanism,amount_minor,amount_tahawy FROM tahawy_aggregation_compensation_return_entries",
    ).all()).toEqual([
      {instrument_kind:"tahawy_source_pool",source_mechanism:"vertical",amount_minor:null,amount_tahawy:"1000"},
    ]);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_v3_compensation_cash_entitlements",
    ).get()).toEqual({count:0});
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_reserves",
    ).get()).toEqual({count:0});
    expect(db.query(
      "SELECT status FROM commission_referral_v3_tahawy_holds WHERE id='referral-v3-tahawy-hold:allocation-a'",
    ).get()).toEqual({status:"held"});
    expect(db.query(
      "SELECT amount_tahawy,destination_key FROM commission_referral_v3_compensation_tahawy_pool_return_entries",
    ).get()).toEqual({
      amount_tahawy:"1000",
      destination_key:"tahawy-source-pool:enrollment-a:vertical",
    });
    expect(() => claim(db,{
      id:"claim-cashless-after-compensation",
      key:"claim:cashless:after-compensation",
    })).toThrow();
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});


test("TAHAWY-only settlement preparer guard binds the canonical plan and existing user", () => {
  const db = new Database(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON");
    db.exec("CREATE TABLE users(id TEXT PRIMARY KEY)");
    db.exec("CREATE TABLE commission_referral_v3_tahawy_only_settlements(id TEXT PRIMARY KEY,plan_json TEXT NOT NULL)");
    db.query("INSERT INTO users(id) VALUES ('owner-a')").run();
    db.exec(migration("0263_tahawy_only_settlement_preparer_audit.sql"));

    db.query(
      "INSERT INTO commission_referral_v3_tahawy_only_settlements(id,plan_json,prepared_by_user_id) VALUES ('valid','{\"preparedByUserId\":\"owner-a\"}','owner-a')",
    ).run();
    expect(() => db.query(
      "INSERT INTO commission_referral_v3_tahawy_only_settlements(id,plan_json,prepared_by_user_id) VALUES ('missing','{}',NULL)",
    ).run()).toThrow(/authenticated preparer/);
    expect(() => db.query(
      "INSERT INTO commission_referral_v3_tahawy_only_settlements(id,plan_json,prepared_by_user_id) VALUES ('mismatch','{\"preparedByUserId\":\"other\"}','owner-a')",
    ).run()).toThrow(/authenticated preparer/);
    expect(() => db.query(
      "INSERT INTO commission_referral_v3_tahawy_only_settlements(id,plan_json,prepared_by_user_id) VALUES ('unknown','{\"preparedByUserId\":\"ghost\"}','ghost')",
    ).run()).toThrow();
    expect(() => db.query(
      "UPDATE commission_referral_v3_tahawy_only_settlements SET prepared_by_user_id='other' WHERE id='valid'",
    ).run()).toThrow(/preparer identity is immutable/);
  } finally {
    db.close();
  }
});


test("TAHAWY V3 holds and settlement evidence reject INSERT OR REPLACE collisions", () => {
  const db = cashlessDb();
  try {
    db.exec(migration("0273_referral_v3_tahawy_evidence_no_replace_guards.sql"));

    expect(() => db.query(`
      INSERT OR REPLACE INTO commission_referral_v3_tahawy_holds
      SELECT * FROM commission_referral_v3_tahawy_holds WHERE id='referral-v3-tahawy-hold:allocation-a'
    `).run()).toThrow(/cannot be replaced/);

    expect(() => db.query(`
      INSERT OR REPLACE INTO commission_referral_v3_tahawy_hold_lines
      SELECT * FROM commission_referral_v3_tahawy_hold_lines
      WHERE id='referral-v3-tahawy-hold-line:referral-v3-tahawy-hold:allocation-a:vertical'
    `).run()).toThrow(/cannot be replaced/);

    expect(() => db.query(`
      INSERT OR REPLACE INTO commission_referral_v3_tahawy_only_settlements
      SELECT * FROM commission_referral_v3_tahawy_only_settlements
      WHERE id='referral-v3-tahawy-only-settlement:allocation-a'
    `).run()).toThrow(/cannot be replaced/);

    expect(() => db.query(`
      INSERT OR REPLACE INTO commission_referral_v3_tahawy_only_settlement_lines
      SELECT * FROM commission_referral_v3_tahawy_only_settlement_lines WHERE id='cashless-line-a'
    `).run()).toThrow(/cannot be replaced/);

    expect(db.query("SELECT status FROM commission_referral_v3_tahawy_holds WHERE id='referral-v3-tahawy-hold:allocation-a'")
      .get()).toEqual({ status: "held" });
    expect(db.query("SELECT status FROM commission_referral_v3_tahawy_only_settlements WHERE id='referral-v3-tahawy-only-settlement:allocation-a'")
      .get()).toEqual({ status: "committed" });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_referral_v3_tahawy_only_settlement_lines")
      .get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

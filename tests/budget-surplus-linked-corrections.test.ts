import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY, referral_share_minor INTEGER, association_pool_minor INTEGER,
      project_share_minor INTEGER, association_share_tahawy TEXT
    );
    CREATE TABLE budget_surplus_entries (
      id TEXT PRIMARY KEY, allocation_id TEXT, bucket_key TEXT,
      amount_minor INTEGER, currency TEXT, reason TEXT,
      idempotency_key TEXT UNIQUE, created_at TEXT,
      UNIQUE (allocation_id, bucket_key, reason)
    );
    CREATE TABLE budget_surplus_tahawy_entries (
      id TEXT PRIMARY KEY, allocation_id TEXT, component_key TEXT,
      amount_tahawy TEXT, currency TEXT, reason TEXT,
      idempotency_key TEXT UNIQUE, created_at TEXT
    );
    CREATE TABLE referral_tree_rewards (id TEXT PRIMARY KEY, allocation_id TEXT, amount_minor INTEGER);
    CREATE TABLE transaction_referral_rewards (id TEXT PRIMARY KEY, allocation_id TEXT, amount_minor INTEGER);
    CREATE TABLE commission_reserves (id TEXT PRIMARY KEY, allocation_id TEXT, bucket_key TEXT, amount_minor INTEGER, reason TEXT);
    CREATE TABLE association_pool_rewards (id TEXT PRIMARY KEY, allocation_id TEXT, amount_minor INTEGER);
    CREATE TABLE association_reward_tahawy (id TEXT PRIMARY KEY, allocation_id TEXT, amount_tahawy TEXT);
  `);
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0256_budget_surplus_linked_corrections.sql"), "utf8"));
  db.query("INSERT INTO commission_allocations (id,referral_share_minor,association_pool_minor,project_share_minor,association_share_tahawy) VALUES ('allocation-1',500,250,1250,'100000000000000000000000000000000000000')").run();
  db.query(`
    INSERT INTO budget_surplus_entries
      (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
    VALUES ('cash-source','allocation-1','referral',500,'EGP','no_referral_attribution','cash-source-key')
  `).run();
  db.query(`
    INSERT INTO budget_surplus_tahawy_entries
      (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key)
    VALUES ('tahawy-source','allocation-1','association',
      '100000000000000000000000000000000000000','EGP',
      'fractional_settlement_remainder','tahawy-source-key')
  `).run();
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0257_budget_surplus_reversal_pool_conservation.sql"), "utf8"));
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0258_budget_surplus_correction_no_replace_guards.sql"), "utf8"));
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0259_budget_surplus_only_completed_reversals.sql"), "utf8"));
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0260_budget_surplus_source_no_replace_guards.sql"), "utf8"));
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0261_tahawy_surplus_canonical_pool_amounts.sql"), "utf8"));
});

afterEach(() => db.close());

function request(id: string, kind: "cash_minor" | "tahawy", sourceId: string,
  sourceAmount: string, correctionAmount: string, requester = "reviewer") {
  db.query(`
    INSERT INTO budget_surplus_correction_cases
      (id,source_kind,source_entry_id,allocation_id,component_key,currency,
       source_amount_text,correction_amount_text,requester_user_id,request_reason,idempotency_key)
    VALUES (?,?,?,'allocation-1',?,?,?, ?,?,'documented source classification or amount error','request-'||?)
  `).run(id,kind,sourceId,kind==="cash_minor"?"referral":"association","EGP",
    sourceAmount,correctionAmount,requester,id);
  db.query(`
    INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id)
    VALUES (? ,?,'requested',?)
  `).run("requested-"+id,id,requester);
}

function approveAndReverse(id: string, kind: "cash_minor" | "tahawy",
  sourceId: string, amount: string, approver = "owner") {
  db.query(`
    INSERT INTO budget_surplus_correction_approvals
      (id,case_id,approver_user_id,approval_reason,idempotency_key)
    VALUES (? ,?,?,'independent owner review confirms the source correction','approval-'||?)
  `).run("approval-"+id,id,approver,id);
  db.query(`
    INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id)
    VALUES (? ,?,'approved',?)
  `).run("approved-"+id,id,approver);
  db.query(`
    INSERT INTO budget_surplus_correction_reversal_entries
      (id,case_id,source_kind,source_entry_id,allocation_id,component_key,
       currency,amount_text,idempotency_key)
    VALUES (? ,?,?,?,'allocation-1',?,'EGP',?,'reversal-'||?)
  `).run("reversal-"+id,id,kind,sourceId,kind==="cash_minor"?"referral":"association",amount,id);
  db.query(`
    INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id)
    VALUES (? ,?,'reversed',?)
  `).run("reversed-"+id,id,approver);
}

describe("Budget Surplus linked correction ledger", () => {
  test("requires an independent approver and preserves the original cash entry", () => {
    request("cash-correction-1","cash_minor","cash-source","500","200");
    expect(() => db.query(`
      INSERT INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('same-actor','cash-correction-1','reviewer',
        'requester cannot approve own correction','same-actor-key')
    `).run()).toThrow(/independent from the requester/);
    approveAndReverse("cash-correction-1","cash_minor","cash-source","200");
    expect(db.query("SELECT amount_minor FROM budget_surplus_entries WHERE id='cash-source'").get())
      .toEqual({ amount_minor: 500 });
    expect(db.query("SELECT amount_text FROM budget_surplus_correction_reversal_entries").get())
      .toEqual({ amount_text: "200" });
  });

  test("caps cumulative partial cash reversals at the original amount", () => {
    request("cash-correction-2a","cash_minor","cash-source","500","300");
    approveAndReverse("cash-correction-2a","cash_minor","cash-source","300");
    request("cash-correction-2b","cash_minor","cash-source","500","200");
    approveAndReverse("cash-correction-2b","cash_minor","cash-source","200");
    request("cash-correction-2c","cash_minor","cash-source","500","1");
    expect(() => approveAndReverse("cash-correction-2c","cash_minor","cash-source","1"))
      .toThrow(/exceed the exact remaining amount/);
  });

  test("supports arbitrary-precision TAHAWY reversals without mixing cash", () => {
    const full="100000000000000000000000000000000000000";
    request("tahawy-correction-1","tahawy","tahawy-source",full,full);
    approveAndReverse("tahawy-correction-1","tahawy","tahawy-source",full);
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_reversal_entries WHERE source_kind='tahawy'").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_reversal_entries WHERE source_kind='cash_minor'").get())
      .toEqual({ count: 0 });
  });

  test("caps arbitrary-precision TAHAWY reversals at the exact original source amount", () => {
    const full="100000000000000000000000000000000000000";
    request("tahawy-cap-1","tahawy","tahawy-source",full,full);
    approveAndReverse("tahawy-cap-1","tahawy","tahawy-source",full);
    request("tahawy-cap-2","tahawy","tahawy-source",full,"1");
    expect(() => approveAndReverse("tahawy-cap-2","tahawy","tahawy-source","1"))
      .toThrow(/exceed the exact remaining amount/);
  });

  test("rejects reversal insertion before the approved lifecycle event", () => {
    request("reversal-order","cash_minor","cash-source","500","10");
    db.query(`
      INSERT INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('approval-order','reversal-order','owner',
        'independent approval recorded before reversal','approval-order-key')
    `).run();
    expect(() => db.query(`
      INSERT INTO budget_surplus_correction_reversal_entries
        (id,case_id,source_kind,source_entry_id,allocation_id,component_key,
         currency,amount_text,idempotency_key)
      VALUES ('reversal-order-row','reversal-order','cash_minor','cash-source',
        'allocation-1','referral','EGP','10','reversal-order-key')
    `).run()).toThrow(/exceed the exact remaining amount|lack independent approval/);
  });

  test("requires a request event before approval and keeps correction evidence append-only", () => {
    db.query(`
      INSERT INTO budget_surplus_correction_cases
        (id,source_kind,source_entry_id,allocation_id,component_key,currency,
         source_amount_text,correction_amount_text,requester_user_id,request_reason,idempotency_key)
      VALUES ('unrequested','cash_minor','cash-source','allocation-1','referral','EGP',
        '500','10','reviewer','request created without its lifecycle event','unrequested-key')
    `).run();
    expect(() => db.query(`
      INSERT INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('premature-approval','unrequested','owner',
        'approval cannot precede the request event','premature-approval-key')
    `).run()).toThrow(/requires a recorded request event/);

    request("immutable-case","cash_minor","cash-source","500","10");
    expect(() => db.query("UPDATE budget_surplus_correction_cases SET request_reason='changed' WHERE id='immutable-case'").run())
      .toThrow(/request facts are immutable/);
    expect(() => db.query("DELETE FROM budget_surplus_correction_cases WHERE id='immutable-case'").run())
      .toThrow(/cannot be deleted/);
    approveAndReverse("immutable-case","cash_minor","cash-source","10");
    expect(() => db.query("UPDATE budget_surplus_correction_approvals SET approval_reason='changed' WHERE case_id='immutable-case'").run())
      .toThrow(/approvals are immutable/);
    expect(() => db.query("UPDATE budget_surplus_correction_reversal_entries SET amount_text='9' WHERE case_id='immutable-case'").run())
      .toThrow(/reversals are immutable/);
    expect(() => db.query("DELETE FROM budget_surplus_correction_events WHERE case_id='immutable-case'").run())
      .toThrow(/events cannot be deleted/);
  });

  test("approved cash reversal releases only its exact amount back to the source allocation pool", () => {
    request("cash-pool-reversal","cash_minor","cash-source","500","200");
    approveAndReverse("cash-pool-reversal","cash_minor","cash-source","200");
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES ('cash-reuse-200','allocation-1','referral',200,'no_verified_referral')").run();
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES ('cash-reuse-over','allocation-1','referral',1,'no_verified_referral')").run())
      .toThrow(/aggregate referral share|allocation bucket share/);
    expect(db.query("SELECT amount_minor FROM budget_surplus_cash_net_by_allocation_bucket WHERE allocation_id='allocation-1' AND bucket_key='referral'").get())
      .toEqual({ amount_minor: 300 });
  });

  test("approved TAHAWY reversal releases exact arbitrary-precision capacity without numeric casts", () => {
    const full="100000000000000000000000000000000000000";
    request("tahawy-pool-reversal","tahawy","tahawy-source",full,"1");
    approveAndReverse("tahawy-pool-reversal","tahawy","tahawy-source","1");
    db.query("INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy) VALUES ('tahawy-reuse-1','allocation-1','1')").run();
    expect(() => db.query("INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy) VALUES ('tahawy-reuse-over','allocation-1','1')").run())
      .toThrow(/net surplus exceed the remaining allocation pool/);
  });

  test("rejects non-canonical leading-zero TAHAWY source and reward amounts", () => {
    db.query("INSERT INTO commission_allocations (id,referral_share_minor,association_pool_minor,project_share_minor,association_share_tahawy) VALUES ('allocation-2',0,0,0,'1000')").run();
    expect(() => db.query(`
      INSERT INTO budget_surplus_tahawy_entries
        (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key)
      VALUES ('noncanonical-source','allocation-2','association','0500','EGP',
        'fractional_settlement_remainder','noncanonical-source-key')
    `).run()).toThrow(/canonical positive decimal/);
    expect(() => db.query(`
      INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy)
      VALUES ('noncanonical-reward','allocation-2','0001')
    `).run()).toThrow(/canonical positive decimal/);
  });

  test("fails closed when malformed legacy TAHAWY rows already exist in the Association pool", () => {
    db.query("INSERT INTO commission_allocations (id,referral_share_minor,association_pool_minor,project_share_minor,association_share_tahawy) VALUES ('allocation-legacy',0,0,0,'1000')").run();
    db.query("DROP TRIGGER trg_budget_surplus_tahawy_canonical_pool_guard").run();
    db.query(`
      INSERT INTO budget_surplus_tahawy_entries
        (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key)
      VALUES ('legacy-malformed','allocation-legacy','association','0500','EGP',
        'fractional_settlement_remainder','legacy-malformed-key')
    `).run();
    expect(() => db.query(`
      INSERT INTO budget_surplus_correction_cases
        (id,source_kind,source_entry_id,allocation_id,component_key,currency,
         source_amount_text,correction_amount_text,requester_user_id,request_reason,idempotency_key)
      VALUES ('legacy-noncanonical-case','tahawy','legacy-malformed','allocation-legacy','association','EGP',
        '0500','1','reviewer','legacy source snapshot must remain canonical','legacy-noncanonical-case-key')
    `).run()).toThrow(/CHECK constraint failed/);
    db.exec(readFileSync(join(import.meta.dir,
      "../migrations/0261_tahawy_surplus_canonical_pool_amounts.sql"), "utf8"));
    expect(() => db.query(`
      INSERT INTO budget_surplus_tahawy_entries
        (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key)
      VALUES ('new-valid-source','allocation-legacy','association','1','EGP',
        'confirmed_unearned','new-valid-source-key')
    `).run()).toThrow(/canonical positive decimal/);
    expect(() => db.query("INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy) VALUES ('new-valid-reward','allocation-legacy','1')").run())
      .toThrow(/canonical positive decimal/);
  });

  test("cash net view ignores an approved reversal until its terminal event is persisted", () => {
    request("cash-incomplete","cash_minor","cash-source","500","200");
    db.query(`
      INSERT INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('cash-incomplete-approval','cash-incomplete','owner',
        'independent approval awaiting final terminal event','cash-incomplete-approval-key')
    `).run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-incomplete-approved','cash-incomplete','approved','owner')").run();
    db.query(`
      INSERT INTO budget_surplus_correction_reversal_entries
        (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key)
      VALUES ('cash-incomplete-reversal','cash-incomplete','cash_minor','cash-source',
        'allocation-1','referral','EGP','200','cash-incomplete-reversal-key')
    `).run();
    expect(db.query("SELECT amount_minor FROM budget_surplus_cash_net_by_allocation_bucket WHERE allocation_id='allocation-1' AND bucket_key='referral'").get())
      .toEqual({ amount_minor: 500 });
    expect(() => db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES ('cash-incomplete-reserve','allocation-1','referral',1,'no_verified_referral')").run())
      .toThrow(/aggregate referral share|allocation bucket share/);
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-incomplete-reversed','cash-incomplete','reversed','owner')").run();
    expect(db.query("SELECT amount_minor FROM budget_surplus_cash_net_by_allocation_bucket WHERE allocation_id='allocation-1' AND bucket_key='referral'").get())
      .toEqual({ amount_minor: 300 });
    db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES ('cash-terminal-reserve','allocation-1','referral',200,'no_verified_referral')").run();
  });

  test("TAHAWY cap ignores a reversal row until the terminal event completes", () => {
    request("tahawy-incomplete","tahawy","tahawy-source","100000000000000000000000000000000000000","1");
    db.query(`
      INSERT INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('tahawy-incomplete-approval','tahawy-incomplete','owner',
        'independent approval awaiting final terminal event','tahawy-incomplete-approval-key')
    `).run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('tahawy-incomplete-approved','tahawy-incomplete','approved','owner')").run();
    db.query(`
      INSERT INTO budget_surplus_correction_reversal_entries
        (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key)
      VALUES ('tahawy-incomplete-reversal','tahawy-incomplete','tahawy','tahawy-source',
        'allocation-1','association','EGP','1','tahawy-incomplete-reversal-key')
    `).run();
    expect(() => db.query("INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy) VALUES ('tahawy-incomplete-reward','allocation-1','1')").run())
      .toThrow(/net surplus exceed the remaining allocation pool/);
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('tahawy-incomplete-reversed','tahawy-incomplete','reversed','owner')").run();
    db.query("INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy) VALUES ('tahawy-completed-reward','allocation-1','1')").run();
  });

  test("blocks INSERT OR REPLACE against every append-only correction evidence table", () => {
    request("replace-protected","cash_minor","cash-source","500","10");
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_correction_cases
        (id,source_kind,source_entry_id,allocation_id,component_key,currency,
         source_amount_text,correction_amount_text,requester_user_id,request_reason,idempotency_key)
      VALUES ('replace-protected','cash_minor','cash-source','allocation-1','referral','EGP',
        '500','9','reviewer','replacement must not alter the original request','replace-case-key')
    `).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_correction_cases
        (id,source_kind,source_entry_id,allocation_id,component_key,currency,
         source_amount_text,correction_amount_text,requester_user_id,request_reason,idempotency_key)
      VALUES ('replacement-case-id','cash_minor','cash-source','allocation-1','referral','EGP',
        '500','9','reviewer','idempotency collision must not replace the original request','request-replace-protected')
    `).run()).toThrow(/cannot be replaced/);
    approveAndReverse("replace-protected","cash_minor","cash-source","10");
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('new-approval','replace-protected','owner',
        'replacement approval is prohibited','new-approval-key')
    `).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_correction_reversal_entries
        (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key)
      VALUES ('new-reversal','replace-protected','cash_minor','cash-source',
        'allocation-1','referral','EGP','9','new-reversal-key')
    `).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_correction_events
        (id,case_id,event_type,actor_user_id)
      VALUES ('new-request-event','replace-protected','requested','reviewer')
    `).run()).toThrow(/cannot be replaced/);
  });

  test("blocks INSERT OR REPLACE against immutable original cash and TAHAWY surplus sources", () => {
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      VALUES ('cash-source','allocation-1','referral',499,'EGP',
        'no_referral_attribution','replacement-cash-key')
    `).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      VALUES ('replacement-cash-allocation-bucket','allocation-1','referral',499,'EGP',
        'no_referral_attribution','replacement-cash-allocation-key')
    `).run()).toThrow(/cannot be replaced/);

    // Migration 0121 deliberately permits multiple cash surplus reasons within
    // one allocation/bucket. The no-replace guard must not block that valid row.
    db.query("INSERT INTO commission_allocations (id,referral_share_minor,association_pool_minor,project_share_minor,association_share_tahawy) VALUES ('allocation-distinct-reason',100,0,0,'0')").run();
    db.query(`
      INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      VALUES ('cash-distinct-reason-base','allocation-distinct-reason','referral',1,'EGP',
        'no_referral_attribution','cash-distinct-reason-base-key')
    `).run();
    db.query(`
      INSERT INTO budget_surplus_entries
        (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      VALUES ('cash-distinct-reason','allocation-distinct-reason','referral',1,'EGP',
        'referral_minor_unit_remainder','cash-distinct-reason-key')
    `).run();
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries WHERE allocation_id='allocation-distinct-reason' AND bucket_key='referral'").get())
      .toEqual({ count: 2 });
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_tahawy_entries
        (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key)
      VALUES ('tahawy-source','allocation-1','association','999','EGP',
        'fractional_settlement_remainder','replacement-tahawy-key')
    `).run()).toThrow(/cannot be replaced/);
    expect(() => db.query(`
      INSERT OR REPLACE INTO budget_surplus_tahawy_entries
        (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key)
      VALUES ('replacement-tahawy-component-reason','allocation-1','association','999','EGP',
        'fractional_settlement_remainder','replacement-tahawy-component-key')
    `).run()).toThrow(/cannot be replaced/);
    expect(db.query("SELECT amount_minor FROM budget_surplus_entries WHERE id='cash-source'").get())
      .toEqual({ amount_minor: 500 });
    expect(db.query("SELECT amount_tahawy FROM budget_surplus_tahawy_entries WHERE id='tahawy-source'").get())
      .toEqual({ amount_tahawy:"100000000000000000000000000000000000000" });
  });

  test("rejects source snapshot substitution and completion without reversal", () => {
    expect(() => request("bad-source","cash_minor","cash-source","501","10"))
      .toThrow(/exact immutable source entry/);
    request("cash-correction-3","cash_minor","cash-source","500","10");
    db.query(`
      INSERT INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('approval-no-reversal','cash-correction-3','owner',
        'independent approval without the reversal row','approval-no-reversal-key')
    `).run();
    expect(() => db.query(`
      INSERT INTO budget_surplus_correction_events
        (id,case_id,event_type,actor_user_id)
      VALUES ('premature','cash-correction-3','reversed','owner')
    `).run()).toThrow(/without its independently approved exact linked reversal/);
  });

  test("cash net view ignores a terminal event attributed to someone other than the approver", () => {
    request("cash-wrong-terminal-actor","cash_minor","cash-source","500","200");
    db.query(`
      INSERT INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('cash-wrong-terminal-approval','cash-wrong-terminal-actor','owner',
        'independent approval before terminal actor mismatch test','cash-wrong-terminal-approval-key')
    `).run();
    expect(() => db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-wrong-approved-event','cash-wrong-terminal-actor','approved','unrelated-actor')").run())
      .toThrow(/approval event actor must match the independent approver/);
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-wrong-terminal-approved','cash-wrong-terminal-actor','approved','owner')").run();
    db.query(`
      INSERT INTO budget_surplus_correction_reversal_entries
        (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key)
      VALUES ('cash-wrong-terminal-reversal','cash-wrong-terminal-actor','cash_minor','cash-source',
        'allocation-1','referral','EGP','200','cash-wrong-terminal-reversal-key')
    `).run();
    expect(() => db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-wrong-terminal-event-guarded','cash-wrong-terminal-actor','reversed','unrelated-actor')").run())
      .toThrow(/cannot complete without its independently approved exact linked reversal/);
    db.query("DROP TRIGGER trg_budget_surplus_correction_reversed_event_guard").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-wrong-terminal-event','cash-wrong-terminal-actor','reversed','unrelated-actor')").run();
    expect(db.query("SELECT amount_minor FROM budget_surplus_cash_net_by_allocation_bucket WHERE allocation_id='allocation-1' AND bucket_key='referral'").get())
      .toEqual({ amount_minor: 500 });
  });

  test("cash net view ignores a terminal reversal whose amount no longer matches its approved case", () => {
    request("cash-mismatched-reversal","cash_minor","cash-source","500","200");
    db.query("INSERT INTO budget_surplus_correction_approvals (id,case_id,approver_user_id,approval_reason,idempotency_key) VALUES ('cash-mismatch-approval','cash-mismatched-reversal','owner','independent approval for mismatched reversal regression','cash-mismatch-approval-key')").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-mismatch-approved','cash-mismatched-reversal','approved','owner')").run();
    db.query("INSERT INTO budget_surplus_correction_reversal_entries (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key) VALUES ('cash-mismatch-reversal','cash-mismatched-reversal','cash_minor','cash-source','allocation-1','referral','EGP','200','cash-mismatch-reversal-key')").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-mismatch-terminal','cash-mismatched-reversal','reversed','owner')").run();
    db.query("DROP TRIGGER trg_budget_surplus_correction_reversals_immutable").run();
    db.query("UPDATE budget_surplus_correction_reversal_entries SET amount_text='201' WHERE case_id='cash-mismatched-reversal'").run();
    expect(db.query("SELECT amount_minor FROM budget_surplus_cash_net_by_allocation_bucket WHERE allocation_id='allocation-1' AND bucket_key='referral'").get())
      .toEqual({ amount_minor: 500 });
  });

  test("cash net view ignores a terminal reversal linked to a different source entry", () => {
    request("cash-wrong-source-link","cash_minor","cash-source","500","200");
    db.query("INSERT INTO budget_surplus_correction_approvals (id,case_id,approver_user_id,approval_reason,idempotency_key) VALUES ('cash-source-link-approval','cash-wrong-source-link','owner','independent approval for wrong source link regression','cash-source-link-approval-key')").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-source-link-approved','cash-wrong-source-link','approved','owner')").run();
    db.query("INSERT INTO budget_surplus_correction_reversal_entries (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key) VALUES ('cash-source-link-reversal','cash-wrong-source-link','cash_minor','cash-source','allocation-1','referral','EGP','200','cash-source-link-reversal-key')").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('cash-source-link-terminal','cash-wrong-source-link','reversed','owner')").run();
    db.query("DROP TRIGGER trg_budget_surplus_correction_reversals_immutable").run();
    db.query("UPDATE budget_surplus_correction_reversal_entries SET source_entry_id='different-source' WHERE case_id='cash-wrong-source-link'").run();
    expect(db.query("SELECT amount_minor FROM budget_surplus_cash_net_by_allocation_bucket WHERE allocation_id='allocation-1' AND bucket_key='referral'").get())
      .toEqual({ amount_minor: 500 });
  });

  test("TAHAWY pool cap ignores a terminal event attributed to someone other than the approver", () => {
    const full="100000000000000000000000000000000000000";
    request("tahawy-wrong-terminal-actor","tahawy","tahawy-source",full,"1");
    db.query(`
      INSERT INTO budget_surplus_correction_approvals
        (id,case_id,approver_user_id,approval_reason,idempotency_key)
      VALUES ('tahawy-wrong-terminal-approval','tahawy-wrong-terminal-actor','owner',
        'independent approval before terminal actor mismatch test','tahawy-wrong-terminal-approval-key')
    `).run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('tahawy-wrong-terminal-approved','tahawy-wrong-terminal-actor','approved','owner')").run();
    db.query(`
      INSERT INTO budget_surplus_correction_reversal_entries
        (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key)
      VALUES ('tahawy-wrong-terminal-reversal','tahawy-wrong-terminal-actor','tahawy','tahawy-source',
        'allocation-1','association','EGP','1','tahawy-wrong-terminal-reversal-key')
    `).run();
    db.query("DROP TRIGGER trg_budget_surplus_correction_reversed_event_guard").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('tahawy-wrong-terminal-event','tahawy-wrong-terminal-actor','reversed','unrelated-actor')").run();
    expect(() => db.query("INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy) VALUES ('tahawy-wrong-terminal-reward','allocation-1','1')").run())
      .toThrow(/net surplus exceed the remaining allocation pool/);
  });

  test("TAHAWY pool cap ignores a terminal reversal linked to a different source entry", () => {
    const full="100000000000000000000000000000000000000";
    request("tahawy-wrong-source-link","tahawy","tahawy-source",full,"1");
    db.query("INSERT INTO budget_surplus_correction_approvals (id,case_id,approver_user_id,approval_reason,idempotency_key) VALUES ('tahawy-source-link-approval','tahawy-wrong-source-link','owner','independent approval for wrong source link regression','tahawy-source-link-approval-key')").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('tahawy-source-link-approved','tahawy-wrong-source-link','approved','owner')").run();
    db.query("INSERT INTO budget_surplus_correction_reversal_entries (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key) VALUES ('tahawy-source-link-reversal','tahawy-wrong-source-link','tahawy','tahawy-source','allocation-1','association','EGP','1','tahawy-source-link-reversal-key')").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('tahawy-source-link-terminal','tahawy-wrong-source-link','reversed','owner')").run();
    db.query("DROP TRIGGER trg_budget_surplus_correction_reversals_immutable").run();
    db.query("UPDATE budget_surplus_correction_reversal_entries SET source_entry_id='different-source' WHERE case_id='tahawy-wrong-source-link'").run();
    expect(() => db.query("INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy) VALUES ('tahawy-wrong-source-link-reward','allocation-1','1')").run())
      .toThrow(/net surplus exceed the remaining allocation pool/);
  });

  test("TAHAWY pool cap ignores a terminal reversal whose amount no longer matches its approved case", () => {
    const full="100000000000000000000000000000000000000";
    request("tahawy-mismatched-reversal","tahawy","tahawy-source",full,"1");
    db.query("INSERT INTO budget_surplus_correction_approvals (id,case_id,approver_user_id,approval_reason,idempotency_key) VALUES ('tahawy-mismatch-approval','tahawy-mismatched-reversal','owner','independent approval for mismatched reversal regression','tahawy-mismatch-approval-key')").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('tahawy-mismatch-approved','tahawy-mismatched-reversal','approved','owner')").run();
    db.query("INSERT INTO budget_surplus_correction_reversal_entries (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key) VALUES ('tahawy-mismatch-reversal','tahawy-mismatched-reversal','tahawy','tahawy-source','allocation-1','association','EGP','1','tahawy-mismatch-reversal-key')").run();
    db.query("INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES ('tahawy-mismatch-terminal','tahawy-mismatched-reversal','reversed','owner')").run();
    db.query("DROP TRIGGER trg_budget_surplus_correction_reversals_immutable").run();
    db.query("UPDATE budget_surplus_correction_reversal_entries SET amount_text='2' WHERE case_id='tahawy-mismatched-reversal'").run();
    expect(() => db.query("INSERT INTO association_reward_tahawy (id,allocation_id,amount_tahawy) VALUES ('tahawy-mismatched-reward','allocation-1','1')").run())
      .toThrow(/net surplus exceed the remaining allocation pool/);
  });
});

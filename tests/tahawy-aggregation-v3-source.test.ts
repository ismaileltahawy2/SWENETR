import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const aggregationMigration = new URL("../migrations/0072_tahawy_aggregation_book.sql", import.meta.url).pathname;
const v3SourceMigration = new URL("../migrations/0171_tahawy_aggregation_v3_settlement_line_sources.sql", import.meta.url).pathname;
const reserveConservationMigration = new URL("../migrations/0172_tahawy_v3_aggregation_reserve_conservation.sql", import.meta.url).pathname;
const reserveLockMigration = new URL("../migrations/0173_tahawy_v3_aggregation_reserve_lock.sql", import.meta.url).pathname;
const reversalTimestampMigration = new URL("../migrations/0175_tahawy_reversal_choice_timestamp_match.sql", import.meta.url).pathname;

function database(applyReserveGuards = true) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE exchange_rate_snapshots (
      id TEXT PRIMARY KEY, source_currency TEXT, rate_source TEXT, effective_at TEXT
    );
    CREATE TABLE orders (id TEXT PRIMARY KEY, status TEXT NOT NULL);
    CREATE TABLE referral_tree_rewards (
      id TEXT PRIMARY KEY, beneficiary_user_id TEXT, amount_tahawy TEXT, currency TEXT,
      amount_minor INTEGER, status TEXT, order_id TEXT
    );
    CREATE TABLE association_reward_tahawy (
      id TEXT PRIMARY KEY, merchant_id TEXT, amount_tahawy TEXT, currency TEXT,
      status TEXT, order_id TEXT, allocation_id TEXT
    );
    CREATE TABLE association_pool_rewards (
      id TEXT PRIMARY KEY, allocation_id TEXT, order_id TEXT, merchant_id TEXT,
      currency TEXT, amount_minor INTEGER
    );
    CREATE TABLE commission_reserves (
      id TEXT PRIMARY KEY, allocation_id TEXT, bucket_key TEXT, reason TEXT,
      status TEXT, amount_minor INTEGER
    );
    CREATE TABLE commission_referral_v3_tahawy_holds (
      id TEXT PRIMARY KEY, enrollment_id TEXT, evidence_snapshot_id TEXT,
      allocation_id TEXT, order_id TEXT, policy_version TEXT,
      vertical_source_pool_tahawy TEXT, horizontal_source_pool_tahawy TEXT,
      evidence_snapshot_sha256 TEXT, status TEXT
    );
    CREATE TABLE commission_referral_v3_tahawy_hold_lines (
      id TEXT PRIMARY KEY, hold_id TEXT, source_mechanism TEXT,
      amount_tahawy TEXT, idempotency_key TEXT
    );
    CREATE TABLE commission_referral_v3_settlements (
      id TEXT PRIMARY KEY, allocation_id TEXT, order_id TEXT, currency TEXT,
      reserve_id TEXT NOT NULL REFERENCES commission_reserves(id), status TEXT, vertical_source_pool_minor INTEGER,
      horizontal_source_pool_minor INTEGER, enrollment_id TEXT, evidence_snapshot_id TEXT,
      policy_version TEXT, vertical_source_pool_tahawy TEXT, horizontal_source_pool_tahawy TEXT,
      tahawy_hold_id TEXT REFERENCES commission_referral_v3_tahawy_holds(id)
    );
    CREATE TABLE commission_referral_v3_settlement_lines (
      id TEXT PRIMARY KEY, settlement_id TEXT, recipient_id TEXT,
      disposition TEXT, subpath TEXT, amount_tahawy TEXT, amount_minor INTEGER,
      source_mechanism_minor TEXT, source_mechanism_tahawy TEXT
    );
    CREATE TABLE commission_referral_v3_tahawy_only_settlements (
      id TEXT PRIMARY KEY, hold_id TEXT, enrollment_id TEXT, evidence_snapshot_id TEXT,
      allocation_id TEXT, order_id TEXT, policy_version TEXT, currency TEXT, status TEXT
    );
    CREATE TABLE commission_referral_v3_tahawy_only_settlement_lines (
      id TEXT PRIMARY KEY, settlement_id TEXT, source_mechanism TEXT, recipient_id TEXT,
      disposition TEXT, amount_tahawy TEXT
    );
  `);
  db.exec(readFileSync(aggregationMigration, "utf8"));
  db.query("INSERT INTO users(id) VALUES ('recipient-a'),('recipient-b'),('owner-user')").run();
  // Historical claims must survive the table rebuild unchanged.
  db.query(`
    INSERT INTO tahawy_aggregation_book_entries (
      id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
      amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
      choice_confirmed_at,choice_policy_version,idempotency_key
    ) VALUES ('historical-claim','recipient-a','claim','swenetr_threshold',
      'referral_tree_reward','legacy-reward','900','90','EGP',2,
      '2026-10-01T00:00:00Z','tahawy-aggregation-choice-v1','historical-key')
  `).run();
  db.query(`
    INSERT INTO tahawy_aggregation_book_entries (
      id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
      amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
      source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
      source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
    )
    SELECT 'historical-reversal',account_user_id,'reversal',route_choice,source_entitlement_type,
      source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
      source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
      source_fx_context,choice_confirmed_at,choice_policy_version,'historical-reversal-key',id
    FROM tahawy_aggregation_book_entries WHERE id='historical-claim'
  `).run();
  const historicalBookBeforeMigration = db.query("SELECT * FROM tahawy_aggregation_book_entries ORDER BY id").all();
  db.exec(readFileSync(v3SourceMigration, "utf8"));
  expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE id IN ('historical-claim','historical-reversal')").get())
    .toEqual({ count: 2 });
  expect(db.query("SELECT compensates_entry_id FROM tahawy_aggregation_book_entries WHERE id='historical-reversal'").get())
    .toEqual({ compensates_entry_id: 'historical-claim' });
  expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  expect(db.query("SELECT * FROM tahawy_aggregation_book_entries ORDER BY id").all()).toEqual(historicalBookBeforeMigration);
  if (applyReserveGuards) {
    db.exec(readFileSync(reserveConservationMigration, "utf8"));
    db.exec(readFileSync(reserveLockMigration, "utf8"));
    db.exec(readFileSync(reversalTimestampMigration, "utf8"));
    db.exec(readFileSync(new URL("../migrations/0179_tahawy_claim_requires_independent_hold.sql", import.meta.url).pathname, "utf8"));
    db.exec(readFileSync(new URL("../migrations/0184_tahawy_aggregation_compensation_return_ledger.sql", import.meta.url).pathname, "utf8"));
    db.exec(readFileSync(new URL("../migrations/0264_tahawy_compensation_reason_bound_approval_events.sql", import.meta.url).pathname, "utf8"));
    db.exec(readFileSync(new URL("../migrations/0265_tahawy_only_claim_requires_cashless_allocation.sql", import.meta.url).pathname, "utf8"));
  }
  return db;
}

function seedV3Source(db: Database, overrides: {
  recipientId?: string;
  amountTahawy?: string;
  amountMinor?: number;
  currency?: string;
  orderStatus?: string;
  settlementStatus?: string;
  reserveStatus?: string;
  disposition?: string;
  subpath?: string;
  reserveAmountMinor?: number;
  holdStatus?: string;
  holdAllocationId?: string;
  holdOrderId?: string;
  holdLineAmountTahawy?: string;
  holdLineSourceMechanism?: string;
  omitHoldLine?: boolean;
} = {}) {
  const values = {
    recipientId: "recipient-a",
    amountTahawy: "1250",
    amountMinor: 250,
    currency: "EGP",
    orderStatus: "fulfilled",
    settlementStatus: "committed",
    reserveStatus: "reserved",
    disposition: "reward",
    subpath: "horizontal_merchant",
    reserveAmountMinor: 500,
    holdStatus: "held",
    holdAllocationId: "allocation-v3",
    holdOrderId: "order-v3",
    holdLineAmountTahawy: undefined as string | undefined,
    holdLineSourceMechanism: undefined as string | undefined,
    omitHoldLine: false,
    ...overrides,
  };
  db.query("INSERT INTO orders(id,status) VALUES ('order-v3',?)").run(values.orderStatus);
  db.query(`
    INSERT INTO commission_reserves(id,allocation_id,bucket_key,reason,status,amount_minor)
    VALUES ('reserve-v3','allocation-v3','referral','held_for_review',?,?)
  `).run(values.reserveStatus, values.reserveAmountMinor);
  const tahawySourceMechanism = values.subpath.startsWith("vertical_") ? "vertical" : "horizontal";
  const verticalTahawy = tahawySourceMechanism === "vertical" ? values.amountTahawy : "0";
  const horizontalTahawy = tahawySourceMechanism === "horizontal" ? values.amountTahawy : "0";
  const holdId = "hold-v3";
  db.query(`
    INSERT INTO commission_referral_v3_tahawy_holds(
      id,enrollment_id,evidence_snapshot_id,allocation_id,order_id,policy_version,
      vertical_source_pool_tahawy,horizontal_source_pool_tahawy,evidence_snapshot_sha256,status
    ) VALUES (?, 'enrollment-v3','evidence-v3',?,?,?,?,?,?,?)
  `).run(
    holdId, values.holdAllocationId, values.holdOrderId, "referral-channel-v3-sole-available-mechanism-transfer",
    verticalTahawy, horizontalTahawy, "a".repeat(64), values.holdStatus,
  );
  if (!values.omitHoldLine) {
    const holdLineSource = values.holdLineSourceMechanism ?? tahawySourceMechanism;
    const holdLineAmount = values.holdLineAmountTahawy ?? values.amountTahawy;
    db.query(`
      INSERT INTO commission_referral_v3_tahawy_hold_lines(
        id,hold_id,source_mechanism,amount_tahawy,idempotency_key
      ) VALUES ('hold-line-v3',?,?,?,'hold-line-v3-key')
    `).run(holdId, holdLineSource, holdLineAmount);
  }
  db.query(`
    INSERT INTO commission_referral_v3_settlements(
      id,allocation_id,order_id,currency,reserve_id,status,
      vertical_source_pool_minor,horizontal_source_pool_minor,enrollment_id,evidence_snapshot_id,
      policy_version,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,tahawy_hold_id
    ) VALUES ('settlement-v3','allocation-v3','order-v3',?,'reserve-v3',?,0,500,
      'enrollment-v3','evidence-v3','referral-channel-v3-sole-available-mechanism-transfer',?,?,?)
  `).run(values.currency, values.settlementStatus, verticalTahawy, horizontalTahawy, holdId);
  db.query(`
    INSERT INTO commission_referral_v3_settlement_lines(
      id,settlement_id,recipient_id,disposition,subpath,amount_tahawy,amount_minor,source_mechanism_minor,source_mechanism_tahawy
    ) VALUES ('v3-line-horizontal-a','settlement-v3',?,?,?,?,?,?,?)
  `).run(
    values.recipientId, values.disposition, values.subpath, values.amountTahawy,
    values.amountMinor, tahawySourceMechanism, tahawySourceMechanism,
  );
}

function insertClaim(db: Database, overrides: Record<string, string> = {}) {
  const row = {
    id: "claim-v3",
    accountUserId: "recipient-a",
    sourceId: "v3-line-horizontal-a",
    amountTahawy: "1250",
    sourceAmountMinor: "250",
    currency: "EGP",
    minorDigits: "2",
    idempotencyKey: "aggregate:v3-line-horizontal-a",
    ...overrides,
  };
  db.query(`
    INSERT INTO tahawy_aggregation_book_entries (
      id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
      amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
      source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
      source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
    ) VALUES (?,?,'claim','swenetr_threshold','referral_v3_settlement_line',?,?,?,?,?,
      NULL,NULL,NULL,NULL,NULL,'2026-11-08T00:00:00Z','tahawy-aggregation-choice-v1',?,NULL)
  `).run(
    row.id, row.accountUserId, row.sourceId, row.amountTahawy,
    row.sourceAmountMinor, row.currency, Number(row.minorDigits), row.idempotencyKey,
  );
}

test("V3 vertical and horizontal reward lines can be claimed into the existing TAHAWY aggregation book", () => {
  const db = database();
  try {
    seedV3Source(db);
    insertClaim(db);
    expect(db.query(`
      SELECT account_user_id,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits
      FROM tahawy_aggregation_book_entries WHERE id='claim-v3'
    `).get()).toEqual({
      account_user_id: "recipient-a",
      source_entitlement_type: "referral_v3_settlement_line",
      source_entitlement_id: "v3-line-horizontal-a",
      amount_tahawy: "1250",
      source_amount_minor: "250",
      source_currency: "EGP",
      source_minor_digits: 2,
    });
    expect(db.query("SELECT amount_tahawy,source_entitlement_type FROM tahawy_aggregation_book_entries WHERE id='historical-claim'").get())
      .toEqual({ amount_tahawy: "900", source_entitlement_type: "referral_tree_reward" });
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind='claim'").get())
      .toEqual({ count: 2 });
  } finally {
    db.close();
  }
});

test("V3 vertical merchant, vertical customer, and horizontal merchant reward subpaths are all claimable", () => {
  for (const subpath of ["vertical_merchant", "vertical_customer", "horizontal_merchant"]) {
    const db = database();
    try {
      seedV3Source(db, { subpath });
      insertClaim(db);
      expect(db.query(
        "SELECT l.subpath,b.source_entitlement_type,b.amount_tahawy FROM commission_referral_v3_settlement_lines l JOIN tahawy_aggregation_book_entries b ON b.source_entitlement_id=l.id WHERE l.id='v3-line-horizontal-a'",
      ).get()).toEqual({
        subpath,
        source_entitlement_type: "referral_v3_settlement_line",
        amount_tahawy: "1250",
      });
    } finally {
      db.close();
    }
  }
});

test("V3 aggregation claim rejects another account and altered source amounts", () => {
  for (const overrides of [
    { accountUserId: "recipient-b" },
    { amountTahawy: "1251" },
    { sourceAmountMinor: "251" },
  ]) {
    const db = database();
    try {
      seedV3Source(db);
      expect(() => insertClaim(db, overrides)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_settlement_line'").get())
        .toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});

test("V3 aggregation claim requires a fulfilled committed reward and an unreleased referral reserve", () => {
  for (const overrides of [
    { orderStatus: "accepted" },
    { settlementStatus: "preparing" },
    { reserveStatus: "released" },
    { disposition: "budget_surplus" },
  ]) {
    const db = database();
    try {
      seedV3Source(db, overrides);
      expect(() => insertClaim(db)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_settlement_line'").get())
        .toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});


test("V3 aggregation claim requires the exact independent TAHAWY hold", () => {
  for (const overrides of [
    { holdStatus: "preparing" },
    { holdLineAmountTahawy: "1249" },
    { holdLineSourceMechanism: "vertical" },
    { holdAllocationId: "other-allocation" },
    { holdOrderId: "other-order" },
    { omitHoldLine: true },
  ]) {
    const db = database();
    try {
      seedV3Source(db, overrides);
      expect(() => insertClaim(db)).toThrow(/exact held TAHAWY source pool and its conserved referral cash reserve/);
      expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_settlement_line'").get())
        .toEqual({ count: 0 });
    } finally {
      db.close();
    }
  }
});

test("V3 aggregation rejects a held reserve that does not conserve both original source pools", () => {
  const db = database();
  try {
    seedV3Source(db, { reserveAmountMinor: 499 });
    expect(() => insertClaim(db)).toThrow(/exact held TAHAWY source pool and its conserved referral cash reserve/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_settlement_line'").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("a claimed V3 TAHAWY source locks its exact referral reserve against release, reclassification, or deletion", () => {
  const db = database();
  try {
    seedV3Source(db);
    insertClaim(db);

    expect(() => db.query(
      "UPDATE commission_reserves SET status='released' WHERE id='reserve-v3'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(() => db.query(
      "UPDATE commission_reserves SET amount_minor=499 WHERE id='reserve-v3'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(() => db.query(
      "UPDATE commission_reserves SET bucket_key='project' WHERE id='reserve-v3'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(() => db.query(
      "UPDATE commission_reserves SET reason='manual_release' WHERE id='reserve-v3'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(() => db.query(
      "UPDATE commission_reserves SET allocation_id='allocation-other' WHERE id='reserve-v3'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(() => db.query(
      "UPDATE commission_reserves SET id='reserve-other' WHERE id='reserve-v3'",
    ).run()).toThrow(/FOREIGN KEY constraint failed/);
    expect(() => db.query(
      "DELETE FROM commission_reserves WHERE id='reserve-v3'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);

    expect(db.query(
      "SELECT status,bucket_key,reason,amount_minor FROM commission_reserves WHERE id='reserve-v3'",
    ).get()).toEqual({
      status: "reserved",
      bucket_key: "referral",
      reason: "held_for_review",
      amount_minor: 500,
    });
  } finally {
    db.close();
  }
});

test("V3 aggregation source line is claimable only once and reversal must exactly compensate", () => {
  const db = database();
  try {
    seedV3Source(db);
    insertClaim(db);
    expect(() => insertClaim(db, {
      id: "claim-v3-duplicate",
      idempotencyKey: "aggregate:v3-line-horizontal-duplicate",
    })).toThrow();

    expect(() => db.query(`
      INSERT INTO tahawy_aggregation_book_entries (
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
      )
      SELECT 'reversal-v3-wrong-choice-time',account_user_id,'reversal',route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        '2026-11-09T00:00:00Z',choice_policy_version,'reverse:v3-line-horizontal-wrong-time',id
      FROM tahawy_aggregation_book_entries WHERE id='claim-v3'
    `).run()).toThrow(/must exactly compensate its original claim/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id='claim-v3'").get())
      .toEqual({ count: 0 });

    db.query(`
      INSERT INTO tahawy_aggregation_book_entries (
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
      )
      SELECT 'reversal-v3',account_user_id,'reversal',route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,'reverse:v3-line-horizontal-a',id
      FROM tahawy_aggregation_book_entries WHERE id='claim-v3'
    `).run();
    expect(db.query("SELECT entry_kind,compensates_entry_id FROM tahawy_aggregation_book_entries WHERE id='reversal-v3'").get())
      .toEqual({ entry_kind: "reversal", compensates_entry_id: "claim-v3" });

    // Reversal compensates the aggregation choice; it does not silently reopen
    // the immutable source claim or release the linked cash reserve. A separate,
    // reviewed compensation workflow is required for those economic transitions.
    expect(() => insertClaim(db, {
      id: "claim-v3-after-reversal",
      idempotencyKey: "aggregate:v3-line-horizontal-after-reversal",
    })).toThrow();
    expect(() => db.query(
      "UPDATE commission_reserves SET status='released' WHERE id='reserve-v3'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(db.query(
      "SELECT entry_kind,COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE id IN ('claim-v3','reversal-v3') GROUP BY entry_kind ORDER BY entry_kind",
    ).all()).toEqual([
      { entry_kind: "claim", count: 1 },
      { entry_kind: "reversal", count: 1 },
    ]);
    expect(db.query(
      "SELECT status FROM commission_reserves WHERE id='reserve-v3'",
    ).get()).toEqual({ status: "reserved" });

    expect(() => db.query(`
      INSERT INTO tahawy_aggregation_book_entries (
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
        amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
      )
      SELECT 'reversal-v3-duplicate',account_user_id,'reversal',route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
        choice_confirmed_at,choice_policy_version,'reverse:v3-line-horizontal-a:duplicate',id
      FROM tahawy_aggregation_book_entries WHERE id='claim-v3'
    `).run()).toThrow(/UNIQUE constraint failed: tahawy_aggregation_book_entries.compensates_entry_id/);
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id='claim-v3'").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});


test("V3 reserve guard migrations preserve populated settlements, reward lines, held reserves, and TAHAWY claims", () => {
  const db = database(false);
  try {
    seedV3Source(db);
    insertClaim(db);
    const before = {
      reserves: db.query("SELECT * FROM commission_reserves ORDER BY id").all(),
      settlements: db.query("SELECT * FROM commission_referral_v3_settlements ORDER BY id").all(),
      lines: db.query("SELECT * FROM commission_referral_v3_settlement_lines ORDER BY id").all(),
      book: db.query("SELECT * FROM tahawy_aggregation_book_entries ORDER BY id").all(),
    };

    db.exec(readFileSync(reserveConservationMigration, "utf8"));
    db.exec(readFileSync(reserveLockMigration, "utf8"));

    expect({
      reserves: db.query("SELECT * FROM commission_reserves ORDER BY id").all(),
      settlements: db.query("SELECT * FROM commission_referral_v3_settlements ORDER BY id").all(),
      lines: db.query("SELECT * FROM commission_referral_v3_settlement_lines ORDER BY id").all(),
      book: db.query("SELECT * FROM tahawy_aggregation_book_entries ORDER BY id").all(),
    }).toEqual(before);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});


function completeCashBackedCompensation(db: Database, amountMinor: number) {
  const snapshot = JSON.stringify({
    claimId: "claim-v3", sourceLineId: "v3-line-horizontal-a",
    beneficiary: "recipient-a", amountMinor, amountTahawy: "1250",
    reserveId: "reserve-v3", holdId: "hold-v3", holdLineId: "hold-line-v3",
    cashSourceMechanism: "horizontal", tahawySourceMechanism: "horizontal",
  });
  const snapshotSha = "d".repeat(64);
  const approvalReason = "Reviewed source evidence and original order context.";
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_cases(
      id,claim_entry_id,source_entitlement_type,source_entitlement_id,
      beneficiary_user_id,requester_user_id,source_settlement_id,enrollment_id,
      reserve_id,hold_id,hold_line_id,source_mechanism_minor,source_mechanism_tahawy,
      amount_minor,amount_tahawy,source_currency,source_minor_digits,reason_code,
      evidence_snapshot_json,evidence_snapshot_sha256,idempotency_key
    ) VALUES (
      'case-v3','claim-v3','referral_v3_settlement_line','v3-line-horizontal-a',
      'recipient-a','recipient-a','settlement-v3','enrollment-v3',
      'reserve-v3','hold-v3','hold-line-v3','horizontal','horizontal',
      ?,'1250','EGP',2,'user_requested',?,?,'case-v3-key'
    )
  `).run(amountMinor, snapshot, snapshotSha);
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_case_events(
      id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
    ) VALUES ('case-v3-opened','case-v3',1,'opened','recipient-a','{}','case-v3-opened-key')
  `).run();
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_approvals(
      id,case_id,approver_user_id,evidence_snapshot_sha256,policy_version,idempotency_key,approved_at
    ) VALUES ('approval-v3','case-v3','owner-user',?,
      'tahawy-v3-compensation-owner-approval-v1','approval-v3-key','2026-11-09T00:00:00Z')
  `).run(snapshotSha);
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_case_events(
      id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
    ) VALUES ('case-v3-approved','case-v3',2,'approved','owner-user',?,'case-v3-approved-key')
  `).run(JSON.stringify({ evidenceSnapshotSha256: snapshotSha, approvalReason }));
  db.query(`
    INSERT INTO tahawy_aggregation_book_entries(
      id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
      amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
      source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
      source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id
    )
    SELECT 'reversal-v3-compensation',account_user_id,'reversal',route_choice,
      source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,
      source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,
      source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,
      choice_policy_version,'reversal-v3-compensation-key',id
    FROM tahawy_aggregation_book_entries WHERE id='claim-v3'
  `).run();
  if (amountMinor > 0) {
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_return_entries(
        id,case_id,approval_id,claim_entry_id,reversal_entry_id,source_entitlement_type,
        source_entitlement_id,beneficiary_user_id,source_settlement_id,enrollment_id,
        reserve_id,hold_id,hold_line_id,instrument_kind,source_mechanism,
        amount_minor,amount_tahawy,source_currency,source_minor_digits,destination_key,idempotency_key
      ) VALUES (
        'cash-return-v3','case-v3','approval-v3','claim-v3','reversal-v3-compensation',
        'referral_v3_settlement_line','v3-line-horizontal-a','recipient-a','settlement-v3','enrollment-v3',
        'reserve-v3','hold-v3','hold-line-v3','cash_entitlement','horizontal',
        ?,NULL,'EGP',2,'cash-entitlement:recipient-a:v3-line-horizontal-a','cash-return-v3-key'
      )
    `).run(amountMinor);
  }
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_return_entries(
      id,case_id,approval_id,claim_entry_id,reversal_entry_id,source_entitlement_type,
      source_entitlement_id,beneficiary_user_id,source_settlement_id,enrollment_id,
      reserve_id,hold_id,hold_line_id,instrument_kind,source_mechanism,
      amount_minor,amount_tahawy,source_currency,source_minor_digits,destination_key,idempotency_key
    ) VALUES (
      'tahawy-return-v3','case-v3','approval-v3','claim-v3','reversal-v3-compensation',
      'referral_v3_settlement_line','v3-line-horizontal-a','recipient-a','settlement-v3','enrollment-v3',
      'reserve-v3','hold-v3','hold-line-v3','tahawy_source_pool','horizontal',
      NULL,'1250','EGP',2,'tahawy-source-pool:enrollment-v3:horizontal','tahawy-return-v3-key'
    )
  `).run();
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_case_events(
      id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
    ) VALUES ('case-v3-completed','case-v3',3,'completed','owner-user',?,'case-v3-completed-key')
  `).run(JSON.stringify({
    reversalEntryId: "reversal-v3-compensation",
    returnEntryIds: amountMinor > 0
      ? ["cash-return-v3", "tahawy-return-v3"]
      : ["tahawy-return-v3"],
    evidenceSnapshotSha256: snapshotSha,
    approvalReason,
  }));
}

test("owner-approved cash-backed compensation atomically records exact reversal and line-level return legs", () => {
  const db = database();
  try {
    seedV3Source(db);
    insertClaim(db);
    completeCashBackedCompensation(db, 250);

    expect(db.query(
      "SELECT instrument_kind,source_mechanism,amount_minor,amount_tahawy FROM tahawy_aggregation_compensation_return_entries ORDER BY instrument_kind",
    ).all()).toEqual([
      { instrument_kind: "cash_entitlement", source_mechanism: "horizontal", amount_minor: 250, amount_tahawy: null },
      { instrument_kind: "tahawy_source_pool", source_mechanism: "horizontal", amount_minor: null, amount_tahawy: "1250" },
    ]);
    expect(db.query(
      "SELECT original_reserved_minor,horizontal_returned_minor,horizontal_remaining_minor,remaining_reserved_minor FROM commission_referral_v3_compensation_reserve_balances WHERE reserve_id='reserve-v3'",
    ).get()).toEqual({
      original_reserved_minor: 500,
      horizontal_returned_minor: 250,
      horizontal_remaining_minor: 250,
      remaining_reserved_minor: 250,
    });
    expect(db.query(
      "SELECT status FROM commission_reserves WHERE id='reserve-v3'",
    ).get()).toEqual({ status: "reserved" });
    expect(db.query(
      "SELECT status FROM commission_referral_v3_tahawy_holds WHERE id='hold-v3'",
    ).get()).toEqual({ status: "held" });
    expect(db.query(
      "SELECT event_type,sequence FROM tahawy_aggregation_compensation_case_events WHERE case_id='case-v3' ORDER BY sequence",
    ).all()).toEqual([
      { event_type: "opened", sequence: 1 },
      { event_type: "approved", sequence: 2 },
      { event_type: "completed", sequence: 3 },
    ]);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id='claim-v3'",
    ).get()).toEqual({ count: 1 });
    expect(() => insertClaim(db, {
      id: "claim-v3-after-compensation",
      idempotencyKey: "aggregate:v3-line-horizontal-after-compensation",
    })).toThrow();
    expect(() => db.query(
      "UPDATE tahawy_aggregation_compensation_return_entries SET amount_minor=1 WHERE id='cash-return-v3'",
    ).run()).toThrow(/append-only/);
    expect(() => db.query(
      "DELETE FROM tahawy_aggregation_compensation_return_entries WHERE id='cash-return-v3'",
    ).run()).toThrow(/append-only/);
    expect(() => db.query(
      "UPDATE commission_reserves SET status='released' WHERE id='reserve-v3'",
    ).run()).toThrow(/locked by a TAHAWY aggregation claim/);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

test("cash-backed source segment with zero cash amount records no zero-value cash return", () => {
  const db = database();
  try {
    seedV3Source(db, { amountMinor: 0 });
    insertClaim(db, { sourceAmountMinor: "0" });
    completeCashBackedCompensation(db, 0);
    expect(db.query(
      "SELECT instrument_kind,amount_minor,amount_tahawy FROM tahawy_aggregation_compensation_return_entries",
    ).all()).toEqual([
      { instrument_kind: "tahawy_source_pool", amount_minor: null, amount_tahawy: "1250" },
    ]);
    expect(db.query(
      "SELECT COUNT(*) AS count FROM commission_referral_v3_compensation_cash_entitlements",
    ).get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("compensation approval rejects the claimant as approver and rejects a mismatched evidence digest", () => {
  const db = database();
  try {
    seedV3Source(db);
    insertClaim(db);
    const snapshot = JSON.stringify({ claimId: "claim-v3", sourceLineId: "v3-line-horizontal-a" });
    const snapshotSha = "d".repeat(64);
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_cases(
        id,claim_entry_id,source_entitlement_type,source_entitlement_id,
        beneficiary_user_id,requester_user_id,source_settlement_id,enrollment_id,
        reserve_id,hold_id,hold_line_id,source_mechanism_minor,source_mechanism_tahawy,
        amount_minor,amount_tahawy,source_currency,source_minor_digits,reason_code,
        evidence_snapshot_json,evidence_snapshot_sha256,idempotency_key
      ) VALUES (
        'case-independent','claim-v3','referral_v3_settlement_line','v3-line-horizontal-a',
        'recipient-a','recipient-a','settlement-v3','enrollment-v3',
        'reserve-v3','hold-v3','hold-line-v3','horizontal','horizontal',
        250,'1250','EGP',2,'user_requested',?,?,'case-independent-key'
      )
    `).run(snapshot, snapshotSha);
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_case_events(
        id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
      ) VALUES ('case-independent-opened','case-independent',1,'opened','recipient-a','{}','case-independent-opened-key')
    `).run();

    expect(() => db.query(`
      INSERT INTO tahawy_aggregation_compensation_approvals(
        id,case_id,approver_user_id,evidence_snapshot_sha256,policy_version,idempotency_key,approved_at
      ) VALUES ('self-approval','case-independent','recipient-a',?,
        'tahawy-v3-compensation-owner-approval-v1','self-approval-key','2026-11-20T00:00:00Z')
    `).run(snapshotSha)).toThrow(/must be independent/);

    expect(() => db.query(`
      INSERT INTO tahawy_aggregation_compensation_approvals(
        id,case_id,approver_user_id,evidence_snapshot_sha256,policy_version,idempotency_key,approved_at
      ) VALUES ('wrong-digest','case-independent','owner-user',?,
        'tahawy-v3-compensation-owner-approval-v1','wrong-digest-key','2026-11-20T00:00:00Z')
    `).run("e".repeat(64))).toThrow(/must be independent/);

    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_compensation_approvals WHERE case_id='case-independent'",
    ).get()).toEqual({ count: 0 });
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_approvals(
        id,case_id,approver_user_id,evidence_snapshot_sha256,policy_version,idempotency_key,approved_at
      ) VALUES ('owner-approval','case-independent','owner-user',?,
        'tahawy-v3-compensation-owner-approval-v1','owner-approval-key','2026-11-20T00:00:00Z')
    `).run(snapshotSha);
    expect(() => db.query(`
      INSERT INTO tahawy_aggregation_compensation_case_events(
        id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
      ) VALUES ('short-reason','case-independent',2,'approved','owner-user',?,'short-reason-key')
    `).run(JSON.stringify({ evidenceSnapshotSha256: snapshotSha, approvalReason: "short" })))
      .toThrow(/reason-bound evidence/);
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_case_events(
        id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key
      ) VALUES ('owner-approved','case-independent',2,'approved','owner-user',?,'owner-approved-key')
    `).run(JSON.stringify({
      evidenceSnapshotSha256: snapshotSha,
      approvalReason: "Independent owner review confirms the source evidence.",
    }));

  } finally {
    db.close();
  }
});


test("migration 0264 enforces independent reason-bound approval and completion evidence", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE tahawy_aggregation_compensation_cases (
        id TEXT PRIMARY KEY, requester_user_id TEXT NOT NULL, claim_entry_id TEXT NOT NULL
      );
      CREATE TABLE tahawy_aggregation_book_entries (
        id TEXT PRIMARY KEY, entry_kind TEXT NOT NULL, compensates_entry_id TEXT
      );
      CREATE TABLE tahawy_aggregation_compensation_approvals (
        case_id TEXT NOT NULL, approver_user_id TEXT NOT NULL, evidence_snapshot_sha256 TEXT NOT NULL
      );
      CREATE TABLE tahawy_aggregation_compensation_return_entries (
        id TEXT PRIMARY KEY, case_id TEXT NOT NULL
      );
      CREATE TABLE tahawy_aggregation_compensation_case_events (
        id TEXT PRIMARY KEY, case_id TEXT NOT NULL, sequence INTEGER NOT NULL,
        event_type TEXT NOT NULL, actor_user_id TEXT NOT NULL, details_json TEXT NOT NULL,
        idempotency_key TEXT NOT NULL
      );
    `);
    db.exec(readFileSync(new URL("../migrations/0264_tahawy_compensation_reason_bound_approval_events.sql", import.meta.url).pathname, "utf8"));
    const digest = "a".repeat(64);
    db.query("INSERT INTO tahawy_aggregation_compensation_cases VALUES ('case-reason','requester','claim-reason')").run();
    db.query("INSERT INTO tahawy_aggregation_compensation_case_events VALUES ('opened','case-reason',1,'opened','requester','{}','opened-key')").run();
    db.query("INSERT INTO tahawy_aggregation_compensation_approvals VALUES ('case-reason','owner',?)").run(digest);

    const insertEvent = (id: string, sequence: number, type: string, actor: string, details: unknown) =>
      db.query("INSERT INTO tahawy_aggregation_compensation_case_events VALUES (?,?,?,?,?,?,?)")
        .run(id, "case-reason", sequence, type, actor, JSON.stringify(details), id + "-key");

    expect(() => insertEvent("missing-reason", 2, "approved", "owner", {
      evidenceSnapshotSha256: digest,
    })).toThrow(/reason-bound evidence/);
    expect(() => insertEvent("short-reason", 2, "approved", "owner", {
      evidenceSnapshotSha256: digest, approvalReason: "short",
    })).toThrow(/reason-bound evidence/);
    expect(() => insertEvent("wrong-actor", 2, "approved", "requester", {
      evidenceSnapshotSha256: digest, approvalReason: "Independent owner review confirms evidence.",
    })).toThrow(/reason-bound evidence/);
    expect(() => insertEvent("wrong-digest", 2, "approved", "owner", {
      evidenceSnapshotSha256: "b".repeat(64), approvalReason: "Independent owner review confirms evidence.",
    })).toThrow(/reason-bound evidence/);

    const reason = "Independent owner review confirms evidence.";
    insertEvent("approved", 2, "approved", "owner", {
      evidenceSnapshotSha256: digest, approvalReason: reason,
    });
    db.query("INSERT INTO tahawy_aggregation_book_entries VALUES ('reversal-reason','reversal','claim-reason')").run();
    db.query("INSERT INTO tahawy_aggregation_compensation_return_entries VALUES ('return-reason','case-reason')").run();
    expect(() => insertEvent("wrong-completion-reason", 3, "completed", "owner", {
      evidenceSnapshotSha256: digest, approvalReason: "A different reason with enough characters.",
      reversalEntryId: "reversal-reason", returnEntryIds: ["return-reason"],
    })).toThrow(/reason-bound evidence/);
    expect(() => insertEvent("wrong-completion-digest", 3, "completed", "owner", {
      evidenceSnapshotSha256: "b".repeat(64), approvalReason: reason,
      reversalEntryId: "reversal-reason", returnEntryIds: ["return-reason"],
    })).toThrow(/reason-bound evidence/);
    expect(() => insertEvent("wrong-reversal-id", 3, "completed", "owner", {
      evidenceSnapshotSha256: digest, approvalReason: reason,
      reversalEntryId: "another-reversal", returnEntryIds: ["return-reason"],
    })).toThrow(/reason-bound evidence/);
    expect(() => insertEvent("missing-return-id", 3, "completed", "owner", {
      evidenceSnapshotSha256: digest, approvalReason: reason,
      reversalEntryId: "reversal-reason", returnEntryIds: [],
    })).toThrow(/reason-bound evidence/);
    insertEvent("completed", 3, "completed", "owner", {
      evidenceSnapshotSha256: digest, approvalReason: reason,
      reversalEntryId: "reversal-reason", returnEntryIds: ["return-reason"],
    });
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_compensation_case_events WHERE case_id='case-reason'").get())
      .toEqual({ count: 3 });
  } finally {
    db.close();
  }
});


test("migration 0265 blocks cashless TAHAWY claims when the allocation has a referral reserve", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE tahawy_aggregation_book_entries (
        id TEXT PRIMARY KEY, entry_kind TEXT NOT NULL,
        source_entitlement_type TEXT NOT NULL, source_entitlement_id TEXT NOT NULL,
        compensates_entry_id TEXT
      );
      CREATE TABLE commission_referral_v3_tahawy_only_settlement_lines (
        id TEXT PRIMARY KEY, settlement_id TEXT NOT NULL
      );
      CREATE TABLE commission_referral_v3_tahawy_only_settlements (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL
      );
      CREATE TABLE commission_reserves (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL
      );
    `);
    db.exec(readFileSync(new URL("../migrations/0265_tahawy_only_claim_requires_cashless_allocation.sql", import.meta.url).pathname, "utf8"));
    db.query("INSERT INTO commission_referral_v3_tahawy_only_settlements VALUES ('settlement-cashless','allocation-cashless')").run();
    db.query("INSERT INTO commission_referral_v3_tahawy_only_settlement_lines VALUES ('line-cashless','settlement-cashless')").run();
    db.query("INSERT INTO commission_reserves VALUES ('reserve-referral','allocation-cashless','referral')").run();
    const insertClaim = () => db.query(
      "INSERT INTO tahawy_aggregation_book_entries (id,entry_kind,source_entitlement_type,source_entitlement_id) VALUES ('claim-cashless','claim','referral_v3_tahawy_only_settlement_line','line-cashless')"
    ).run();
    expect(() => insertClaim()).toThrow(/requires an allocation with no referral cash reserve/);
    db.query("DELETE FROM commission_reserves WHERE id='reserve-referral'").run();
    expect(() => insertClaim()).not.toThrow();
    expect(() => db.query("INSERT INTO commission_reserves VALUES ('reserve-late','allocation-cashless','referral')").run())
      .toThrow(/cannot be added to an allocation with a TAHAWY-only aggregation claim/);
    db.query("INSERT INTO commission_reserves VALUES ('reserve-other','allocation-cashless','other_bucket')").run();
    expect(() => db.query("UPDATE commission_reserves SET bucket_key='referral' WHERE id='reserve-other'").run())
      .toThrow(/cannot be assigned to an allocation with a TAHAWY-only aggregation claim/);
  } finally {
    db.close();
  }
});


test("migration 0265 exposes pre-existing TAHAWY-only claims that conflict with referral reserves", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE tahawy_aggregation_book_entries (
        id TEXT PRIMARY KEY, account_user_id TEXT NOT NULL, entry_kind TEXT NOT NULL,
        source_entitlement_type TEXT NOT NULL, source_entitlement_id TEXT NOT NULL,
        compensates_entry_id TEXT
      );
      CREATE TABLE commission_referral_v3_tahawy_only_settlement_lines (
        id TEXT PRIMARY KEY, settlement_id TEXT NOT NULL
      );
      CREATE TABLE commission_referral_v3_tahawy_only_settlements (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL
      );
      CREATE TABLE commission_reserves (
        id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, bucket_key TEXT NOT NULL,
        status TEXT NOT NULL, amount_minor INTEGER NOT NULL
      );
      INSERT INTO commission_referral_v3_tahawy_only_settlements VALUES ('legacy-settlement','legacy-allocation');
      INSERT INTO commission_referral_v3_tahawy_only_settlement_lines VALUES ('legacy-line','legacy-settlement');
      INSERT INTO commission_reserves VALUES ('legacy-referral-reserve','legacy-allocation','referral','reserved',700);
      INSERT INTO tahawy_aggregation_book_entries (
        id,account_user_id,entry_kind,source_entitlement_type,source_entitlement_id
      ) VALUES (
        'legacy-cashless-claim','beneficiary','claim',
        'referral_v3_tahawy_only_settlement_line','legacy-line'
      );
      INSERT INTO commission_referral_v3_tahawy_only_settlements VALUES ('reversed-settlement','reversed-allocation');
      INSERT INTO commission_referral_v3_tahawy_only_settlement_lines VALUES ('reversed-line','reversed-settlement');
      INSERT INTO commission_reserves VALUES ('reversed-referral-reserve','reversed-allocation','referral','reserved',300);
      INSERT INTO tahawy_aggregation_book_entries (id,account_user_id,entry_kind,source_entitlement_type,source_entitlement_id) VALUES ('reversed-claim','beneficiary','claim','referral_v3_tahawy_only_settlement_line','reversed-line');
    `);
    db.exec(readFileSync(new URL("../migrations/0265_tahawy_only_claim_requires_cashless_allocation.sql", import.meta.url).pathname, "utf8"));
    expect(db.query("SELECT claim_entry_id,allocation_id,reserve_id,reserve_status,reserve_amount_minor FROM tahawy_only_claim_referral_reserve_conflicts").all())
      .toEqual([
        {
          claim_entry_id: "legacy-cashless-claim", allocation_id: "legacy-allocation",
          reserve_id: "legacy-referral-reserve", reserve_status: "reserved", reserve_amount_minor: 700,
        },
        {
          claim_entry_id: "reversed-claim", allocation_id: "reversed-allocation",
          reserve_id: "reversed-referral-reserve", reserve_status: "reserved", reserve_amount_minor: 300,
        },
      ]);
    expect(() => db.query(
      "UPDATE commission_reserves SET bucket_key='other_bucket' WHERE id='legacy-referral-reserve'",
    ).run()).toThrow(/cannot be reclassified while a TAHAWY-only claim exists/);
    expect(() => db.query(
      "UPDATE commission_reserves SET allocation_id='different-allocation' WHERE id='legacy-referral-reserve'",
    ).run()).toThrow(/cannot be reclassified while a TAHAWY-only claim exists/);
    expect(() => db.query(
      "DELETE FROM commission_reserves WHERE id='legacy-referral-reserve'",
    ).run()).toThrow(/cannot be deleted while a TAHAWY-only claim exists/);
    expect(db.query("SELECT claim_entry_id,reserve_id FROM tahawy_only_claim_referral_reserve_conflicts ORDER BY claim_entry_id").all())
      .toEqual([
        { claim_entry_id: "legacy-cashless-claim", reserve_id: "legacy-referral-reserve" },
        { claim_entry_id: "reversed-claim", reserve_id: "reversed-referral-reserve" },
      ]);
    db.query(
      "INSERT INTO tahawy_aggregation_book_entries (id,account_user_id,entry_kind,source_entitlement_type,source_entitlement_id,compensates_entry_id) VALUES ('reversed-entry','beneficiary','reversal','referral_v3_tahawy_only_settlement_line','reversed-line','reversed-claim')",
    ).run();
    expect(db.query("SELECT claim_entry_id FROM tahawy_only_claim_referral_reserve_conflicts WHERE allocation_id='reversed-allocation'").all())
      .toEqual([]);
    expect(() => db.query(
      "DELETE FROM commission_reserves WHERE id='reversed-referral-reserve'",
    ).run()).not.toThrow();
    expect(() => db.query(
      "INSERT INTO commission_reserves VALUES ('reversed-new-reserve','reversed-allocation','referral','reserved',300)",
    ).run()).not.toThrow();
  } finally {
    db.close();
  }
});

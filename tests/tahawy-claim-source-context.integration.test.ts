import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let db: Database;

const migrationDirectory = join(import.meta.dir, "../migrations");
const migration0072 = readFileSync(
  join(migrationDirectory, "0072_tahawy_aggregation_book.sql"),
  "utf8",
);
const migration0079 = readFileSync(
  join(migrationDirectory, "0079_tahawy_source_reversal_requires_compensation.sql"),
  "utf8",
);
const migration0116 = readFileSync(
  join(migrationDirectory, "0116_tahawy_aggregation_source_reservation.sql"),
  "utf8",
);
const migration0117 = readFileSync(
  join(migrationDirectory, "0117_tahawy_claim_requires_fulfilled_order.sql"),
  "utf8",
);
const migration0119 = readFileSync(
  join(migrationDirectory, "0119_tahawy_aggregation_source_amount_required.sql"),
  "utf8",
);
const migration0152 = readFileSync(
  join(migrationDirectory, "0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql"),
  "utf8",
);
const migration0156 = readFileSync(
  join(migrationDirectory, "0156_fail_closed_terminal_source_transitions.sql"),
  "utf8",
);
const migration0160 = readFileSync(
  join(migrationDirectory, "0160_fail_closed_referral_tree_terminal_transitions.sql"),
  "utf8",
);
const migration0053 = readFileSync(
  join(migrationDirectory, "0053_payout_status_fail_closed.sql"),
  "utf8",
);
const migration0058 = readFileSync(
  join(migrationDirectory, "0058_legacy_payout_status_transition_guard.sql"),
  "utf8",
);

/**
 * Focused source-context integration harness.
 *
 * This applies the real claim/reversal guard migrations (0072, 0079, 0116,
 * 0117, 0119) against source tables carrying the financial/identity columns
 * consumed by those guards. It intentionally does not claim to be a clean
 * full-repository migration replay: unrelated application tables and triggers
 * are represented only by the minimum parent/source schema required here.
 */
function createSourceFixtureSchema() {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE users (
      id TEXT PRIMARY KEY
    );

    CREATE TABLE exchange_rate_snapshots (
      id TEXT PRIMARY KEY
    );

    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL
    );

    CREATE TABLE commission_allocations (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      currency TEXT NOT NULL,
      rule_version TEXT NOT NULL,
      association_share_tahawy TEXT
    );

    CREATE TABLE referral_tree_rewards (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      beneficiary_user_id TEXT NOT NULL REFERENCES users(id),
      child_user_id TEXT NOT NULL REFERENCES users(id),
      depth_from_root INTEGER NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      rule_version TEXT NOT NULL,
      ancestry_snapshot TEXT NOT NULL,
      attribution_evidence TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      amount_tahawy TEXT NOT NULL DEFAULT '0'
    );

    CREATE TABLE association_pool_rewards (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      merchant_id TEXT NOT NULL REFERENCES users(id),
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'held'
    );

    CREATE TABLE association_reward_tahawy (
      id TEXT PRIMARY KEY,
      allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      merchant_id TEXT NOT NULL REFERENCES users(id),
      matched_product_id TEXT NOT NULL,
      amount_tahawy TEXT NOT NULL,
      currency TEXT NOT NULL,
      rule_version TEXT NOT NULL,
      eligibility_snapshot TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Focused status-only source tables for the 0156 fail-closed guard tests.
    CREATE TABLE transaction_referral_rewards (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL
    );
    CREATE TABLE commission_component_accruals (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL
    );

    INSERT INTO users (id) VALUES
      ('beneficiary-1'),
      ('beneficiary-other'),
      ('association-beneficiary');

    INSERT INTO orders (id, status) VALUES
      ('order-fulfilled', 'fulfilled'),
      ('order-pending', 'processing');

    INSERT INTO commission_allocations
      (id, order_id, currency, rule_version, association_share_tahawy)
    VALUES
      ('allocation-referral', 'order-fulfilled', 'EGP',
       'commission-split-v2-50-20-20-10', '0'),
      ('allocation-association', 'order-fulfilled', 'EGP',
       'commission-split-v2-50-20-20-10', '2500'),
      ('allocation-pending', 'order-pending', 'EGP',
       'commission-split-v2-50-20-20-10', '0'),
      ('allocation-association-pending', 'order-pending', 'EGP',
       'commission-split-v2-50-20-20-10', '2500');

    INSERT INTO referral_tree_rewards (
      id, allocation_id, order_id, beneficiary_user_id, child_user_id,
      depth_from_root, amount_minor, currency, rule_version,
      ancestry_snapshot, attribution_evidence, status, amount_tahawy
    ) VALUES
      ('referral-held', 'allocation-referral', 'order-fulfilled',
       'beneficiary-1', 'beneficiary-other', 0, 100, 'EGP',
       'referral-tree-v1', '{}', '{}', 'held', '100000'),
      ('referral-pending-order', 'allocation-pending', 'order-pending',
       'beneficiary-1', 'beneficiary-other', 0, 100, 'EGP',
       'referral-tree-v1', '{}', '{}', 'held', '100000'),
      ('referral-already-reversed', 'allocation-referral', 'order-fulfilled',
       'beneficiary-1', 'beneficiary-other', 0, 100, 'EGP',
       'referral-tree-v1', '{}', '{}', 'reversed', '100000'),
      ('referral-cancelled', 'allocation-referral', 'order-fulfilled',
       'beneficiary-1', 'beneficiary-other', 0, 100, 'EGP',
       'referral-tree-v1', '{}', '{}', 'cancelled', '100000'),
      ('referral-pending-state', 'allocation-referral', 'order-fulfilled',
       'beneficiary-1', 'beneficiary-other', 0, 100, 'EGP',
       'referral-tree-v1', '{}', '{}', 'pending', '100000');

    INSERT INTO association_pool_rewards (
      id, allocation_id, order_id, merchant_id, amount_minor, currency
    ) VALUES (
      'association-minor-reward', 'allocation-association',
      'order-fulfilled', 'association-beneficiary', 200, 'EGP'
    );
    INSERT INTO association_pool_rewards (
      id, allocation_id, order_id, merchant_id, amount_minor, currency
    ) VALUES (
      'association-minor-pending', 'allocation-association-pending',
      'order-pending', 'association-beneficiary', 200, 'EGP'
    );

    INSERT INTO association_reward_tahawy (
      id, allocation_id, order_id, merchant_id, matched_product_id,
      amount_tahawy, currency, rule_version, eligibility_snapshot, status
    ) VALUES
      ('association-held', 'allocation-association', 'order-fulfilled',
       'association-beneficiary', 'product-1', '2500', 'EGP',
       'commission-split-v2-50-20-20-10', '{}', 'held'),
      ('association-pending-order', 'allocation-association-pending', 'order-pending',
       'association-beneficiary', 'product-1', '2500', 'EGP',
       'commission-split-v2-50-20-20-10', '{}', 'held'),
      ('association-reversed', 'allocation-association', 'order-fulfilled',
       'association-beneficiary', 'product-1', '2500', 'EGP',
       'commission-split-v2-50-20-20-10', '{}', 'reversed'),
      ('association-eligible', 'allocation-association', 'order-fulfilled',
       'association-beneficiary', 'product-1', '2500', 'EGP',
       'commission-split-v2-50-20-20-10', '{}', 'eligible');
    INSERT INTO transaction_referral_rewards (id,status)
      VALUES ('transaction-historical-reversed','reversed');
    INSERT INTO commission_component_accruals (id,status)
      VALUES ('component-historical-reversed','reversed');
  `);
}

function insertClaim({
  id = "claim-referral",
  sourceType = "referral_tree_reward",
  sourceId = "referral-held",
  amountTahawy = "100000",
  account = "beneficiary-1",
  sourceAmountMinor = "100",
  sourceCurrency = "EGP",
  sourceMinorDigits = 2,
}: {
  id?: string;
  sourceType?: "referral_tree_reward" | "association_reward_tahawy";
  sourceId?: string;
  amountTahawy?: string;
  account?: string;
  sourceAmountMinor?: string | null;
  sourceCurrency?: string;
  sourceMinorDigits?: number;
} = {}) {
  db.query(`
    INSERT INTO tahawy_aggregation_book_entries (
      id, account_user_id, entry_kind, route_choice, source_entitlement_type,
      source_entitlement_id, amount_tahawy, source_amount_minor, source_currency,
      source_minor_digits, source_fx_snapshot_id, source_fx_rule_version,
      source_fx_rate_source, source_fx_effective_at, source_fx_context,
      choice_confirmed_at, choice_policy_version, idempotency_key,
      compensates_entry_id
    ) VALUES (
      ?, ?, 'claim', 'swenetr_threshold', ?, ?, ?, ?, ?, ?,
      NULL, NULL, NULL, NULL, NULL, '2026-11-05T00:00:00Z',
      'tahawy-aggregation-choice-v1', ?, NULL
    )
  `).run(
    id,
    account,
    sourceType,
    sourceId,
    amountTahawy,
    sourceAmountMinor,
    sourceCurrency,
    sourceMinorDigits,
    `claim:${id}`,
  );
}

beforeEach(() => {
  db = new Database(":memory:");
  createSourceFixtureSchema();

  // These are the actual migration files, not copied trigger approximations.
  db.exec(migration0072);
  db.exec(migration0079);
  db.exec(migration0116);
  db.exec(migration0117);
  db.exec(migration0119);
  db.exec(migration0152);
  db.exec(migration0156);
  db.exec(migration0160);
  db.exec(migration0053);
  db.exec(migration0058);
});

afterEach(() => db.close());

describe("TAHAWY claim source-context guards against realistic source fixtures", () => {
  test("0156 rejects direct terminal inserts and first unreviewed terminal updates", () => {
    expect(db.query(
      "SELECT status FROM transaction_referral_rewards WHERE id='transaction-historical-reversed'",
    ).get()).toEqual({ status: "reversed" });
    expect(db.query(
      "SELECT status FROM commission_component_accruals WHERE id='component-historical-reversed'",
    ).get()).toEqual({ status: "reversed" });

    expect(() => db.query(`
      INSERT INTO referral_tree_rewards (
        id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
        amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status,amount_tahawy
      ) VALUES (
        'referral-terminal-insert','allocation-referral','order-fulfilled',
        'beneficiary-1','beneficiary-other',0,100,'EGP','referral-tree-v1',
        '{}','{}','reversed','100000'
      )
    `).run()).toThrow(/must be created held; terminal insertion requires reviewed reconciliation/);

    expect(() => db.query(`
      INSERT INTO association_reward_tahawy (
        id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,
        currency,rule_version,eligibility_snapshot,status
      ) VALUES (
        'association-terminal-insert','allocation-association','order-fulfilled',
        'association-beneficiary','product-1','2500','EGP',
        'commission-split-v2-50-20-20-10','{}','reversed'
      )
    `).run()).toThrow(/must be created held; terminal insertion requires paired reconciliation/);

    expect(() => db.query(
      "INSERT INTO transaction_referral_rewards (id,status) VALUES ('transaction-terminal-insert','cancelled')",
    ).run()).toThrow(/must be created held; terminal insertion requires reviewed reconciliation/);

    expect(() => db.query(
      "INSERT INTO commission_component_accruals (id,status) VALUES ('component-terminal-insert','reversed')",
    ).run()).toThrow(/must be created held; terminal insertion requires reviewed reconciliation/);

    db.query("INSERT INTO transaction_referral_rewards (id,status) VALUES ('transaction-held','held')").run();
    for (const status of ["cancelled", "reversed"]) {
      expect(() => db.query(
        "UPDATE transaction_referral_rewards SET status=? WHERE id='transaction-held'",
      ).run(status)).toThrow(/cannot be cancelled or reversed before reviewed compensation controls exist/);
      expect(db.query(
        "SELECT status FROM transaction_referral_rewards WHERE id='transaction-held'",
      ).get()).toEqual({ status: "held" });
    }

    db.query("INSERT INTO commission_component_accruals (id,status) VALUES ('component-held','held')").run();
    expect(() => db.query(
      "UPDATE commission_component_accruals SET status='reversed' WHERE id='component-held'",
    ).run()).toThrow(/cannot be reversed before reviewed compensation controls exist/);
    expect(db.query(
      "SELECT status FROM commission_component_accruals WHERE id='component-held'",
    ).get()).toEqual({ status: "held" });
  });

  test("accepts a referral claim when beneficiary, held source, fulfilled order, amount and currency match", () => {
    insertClaim();

    expect(
      db.query(
        "SELECT account_user_id, source_amount_minor, source_currency FROM tahawy_aggregation_book_entries WHERE id = 'claim-referral'",
      ).get(),
    ).toEqual({
      account_user_id: "beneficiary-1",
      source_amount_minor: "100",
      source_currency: "EGP",
    });
  });

  test("rejects a referral claim whose account does not match the source beneficiary", () => {
    expect(() => insertClaim({ account: "beneficiary-other" })).toThrow(
      /exact held source beneficiary/,
    );
  });

  test("rejects a null source minor amount for both Referral and Association claims", () => {
    expect(() => insertClaim({ sourceAmountMinor: null })).toThrow(
      /TAHAWY aggregation claim must preserve its exact source minor amount and currency/,
    );

    expect(() => insertClaim({
      id: "claim-association-null-source-amount",
      sourceType: "association_reward_tahawy",
      sourceId: "association-held",
      amountTahawy: "2500",
      account: "association-beneficiary",
      sourceAmountMinor: null,
    })).toThrow(/TAHAWY aggregation claim must preserve its exact source minor amount and currency/);
  });

  test("rejects a claim whose source minor amount differs from the referral reward", () => {
    expect(() => insertClaim({ sourceAmountMinor: "101" })).toThrow(
      /TAHAWY aggregation claim must preserve its exact source minor amount and currency/,
    );
  });

  test("rejects a claim whose source currency differs from the referral reward", () => {
    expect(() => insertClaim({ sourceCurrency: "USD" })).toThrow(
      /TAHAWY aggregation claim must preserve its exact source minor amount and currency/,
    );
  });

  test("rejects a claim whose source order is not fulfilled", () => {
    expect(() =>
      insertClaim({
        id: "claim-pending-order",
        sourceId: "referral-pending-order",
      }),
    ).toThrow(/fulfilled source order/);
  });

  test("rejects a claim that points to an absent source row", () => {
    expect(() =>
      insertClaim({
        id: "claim-missing-source",
        sourceId: "missing-source",
      }),
    ).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
  });

  test("rejects a claim whose declared source family does not match the source row", () => {
    expect(() =>
      insertClaim({
        id: "claim-wrong-family",
        sourceType: "referral_tree_reward",
        sourceId: "association-held",
        account: "association-beneficiary",
        amountTahawy: "2500",
        sourceAmountMinor: "200",
      }),
    ).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
  });

  test("accepts an Association claim only when merchant beneficiary, amount and currency match", () => {
    insertClaim({
      id: "claim-association",
      sourceType: "association_reward_tahawy",
      sourceId: "association-held",
      amountTahawy: "2500",
      account: "association-beneficiary",
      sourceAmountMinor: "200",
    });

    expect(
      db.query(
        "SELECT account_user_id, source_entitlement_type, source_amount_minor FROM tahawy_aggregation_book_entries WHERE id = 'claim-association'",
      ).get(),
    ).toEqual({
      account_user_id: "association-beneficiary",
      source_entitlement_type: "association_reward_tahawy",
      source_amount_minor: "200",
    });
  });

  test("rejects an Association claim whose source minor amount differs from its legacy pool row", () => {
    expect(() =>
      insertClaim({
        id: "claim-association-wrong-amount",
        sourceType: "association_reward_tahawy",
        sourceId: "association-held",
        amountTahawy: "2500",
        account: "association-beneficiary",
        sourceAmountMinor: "201",
      }),
    ).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
  });

  test("rejects an Association claim whose source currency differs from its legacy pool row", () => {
    expect(() =>
      insertClaim({
        id: "claim-association-wrong-currency",
        sourceType: "association_reward_tahawy",
        sourceId: "association-held",
        amountTahawy: "2500",
        account: "association-beneficiary",
        sourceAmountMinor: "200",
        sourceCurrency: "USD",
      }),
    ).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
  });

  test("rejects an Association claim whose source order is not fulfilled", () => {
    expect(() =>
      insertClaim({
        id: "claim-association-pending-order",
        sourceType: "association_reward_tahawy",
        sourceId: "association-pending-order",
        amountTahawy: "2500",
        account: "association-beneficiary",
        sourceAmountMinor: "200",
      }),
    ).toThrow(/fulfilled source order/);
  });

  test("rejects an Association claim whose account does not match the source merchant", () => {
    expect(() =>
      insertClaim({
        id: "claim-association-wrong-account",
        sourceType: "association_reward_tahawy",
        sourceId: "association-held",
        amountTahawy: "2500",
        account: "beneficiary-1",
        sourceAmountMinor: "200",
      }),
    ).toThrow(/exact held source beneficiary/);
  });

  test("rejects a referral source that is neither held nor terminal", () => {
    expect(() =>
      insertClaim({
        id: "claim-pending-source-state",
        sourceId: "referral-pending-state",
      }),
    ).toThrow(/TAHAWY aggregation claim requires exact held source beneficiary/);
  });

  test("rejects a claim against an already-reversed referral source", () => {
    expect(() => insertClaim({ sourceId: "referral-already-reversed" })).toThrow(
      /exact held source beneficiary/,
    );
  });

  test("rejects a claim against an already-cancelled referral source", () => {
    expect(() => insertClaim({ sourceId: "referral-cancelled" })).toThrow(
      /exact held source beneficiary/,
    );
  });

  test("rejects an Association claim whose source has already entered an eligible state", () => {
    expect(() =>
      insertClaim({
        id: "claim-association-eligible",
        sourceType: "association_reward_tahawy",
        sourceId: "association-eligible",
        amountTahawy: "2500",
        account: "association-beneficiary",
        sourceAmountMinor: "200",
      }),
    ).toThrow(/exact held source beneficiary/);
  });

  test("rejects a claim against an already-reversed Association source", () => {
    expect(() =>
      insertClaim({
        id: "claim-association-reversed",
        sourceType: "association_reward_tahawy",
        sourceId: "association-reversed",
        amountTahawy: "2500",
        account: "association-beneficiary",
        sourceAmountMinor: "200",
      }),
    ).toThrow(/exact held source beneficiary/);
  });

  test("a claimed referral source cannot transition to eligible, payable, or paid", () => {
    insertClaim();

    for (const status of ["eligible", "payable", "paid"]) {
      expect(() =>
        db.query("UPDATE referral_tree_rewards SET status = ? WHERE id = 'referral-held'").run(status),
      ).toThrow(/reserved in TAHAWY aggregation book/);
    }

    expect(
      db.query("SELECT status FROM referral_tree_rewards WHERE id = 'referral-held'").get(),
    ).toEqual({ status: "held" });
  });


  test("a TAHAWY Association claim does not reserve its paired minor row, while global payout gates still block payable/paid", () => {
    insertClaim({
      id: "claim-association-minor-pair",
      sourceType: "association_reward_tahawy",
      sourceId: "association-held",
      amountTahawy: "2500",
      account: "association-beneficiary",
      sourceAmountMinor: "200",
    });

    // This demonstrates the missing cross-projection reservation: the paired
    // minor-unit row can move to an intermediate eligible state after the
    // TAHAWY claim. It is not evidence of an executable payout path.
    db.query(
      "UPDATE association_pool_rewards SET status='eligible' WHERE id='association-minor-reward'",
    ).run();
    expect(db.query(
      "SELECT status FROM association_pool_rewards WHERE id='association-minor-reward'",
    ).get()).toEqual({ status: "eligible" });

    // The independent global payout guards remain active and fail closed.
    expect(() => db.query(
      "UPDATE association_pool_rewards SET status='payable' WHERE id='association-minor-reward'",
    ).run()).toThrow(/Association rewards cannot become payable or paid before reviewed payout controls exist/);
    expect(() => db.query(
      "UPDATE association_pool_rewards SET status='paid' WHERE id='association-minor-reward'",
    ).run()).toThrow(/Association rewards cannot become payable or paid before reviewed payout controls exist/);
    expect(db.query(
      "SELECT status FROM association_pool_rewards WHERE id='association-minor-reward'",
    ).get()).toEqual({ status: "eligible" });
  });

  test("a claimed Association source cannot transition to eligible, payable, or paid", () => {
    insertClaim({
      id: "claim-association-reserved",
      sourceType: "association_reward_tahawy",
      sourceId: "association-held",
      amountTahawy: "2500",
      account: "association-beneficiary",
      sourceAmountMinor: "200",
    });

    for (const status of ["eligible", "payable", "paid"]) {
      expect(() =>
        db.query("UPDATE association_reward_tahawy SET status = ? WHERE id = 'association-held'").run(status),
      ).toThrow(/Association reward is reserved in TAHAWY aggregation book/);
    }

    expect(
      db.query("SELECT status FROM association_reward_tahawy WHERE id = 'association-held'").get(),
    ).toEqual({ status: "held" });
  });

  test("a claimed Association source cannot transition to reversed without its exact compensation", () => {
    insertClaim({
      id: "claim-association-terminal",
      sourceType: "association_reward_tahawy",
      sourceId: "association-held",
      amountTahawy: "2500",
      account: "association-beneficiary",
      sourceAmountMinor: "200",
    });

    expect(() =>
      db.query("UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = 'association-held'").run(),
    ).toThrow(/before reviewed compensation controls exist/);

    expect(
      db.query("SELECT status FROM association_reward_tahawy WHERE id = 'association-held'").get(),
    ).toEqual({ status: "held" });
  });


  test("0072 accepts only an exact one-time reversal for a claim", () => {
    insertClaim({ id: "claim-exact-reversal" });
    const insertReversal = (id: string, key: string, overrides: {
      account?: string; amountTahawy?: string; sourceAmountMinor?: string;
      sourceCurrency?: string; sourceMinorDigits?: number; routeChoice?: string;
      sourceType?: string; sourceId?: string; policyVersion?: string;
    } = {}) => db.query(`
      INSERT INTO tahawy_aggregation_book_entries (
        id, account_user_id, entry_kind, route_choice, source_entitlement_type,
        source_entitlement_id, amount_tahawy, source_amount_minor, source_currency,
        source_minor_digits, choice_confirmed_at, choice_policy_version,
        idempotency_key, compensates_entry_id
      ) VALUES (?, ?, 'reversal', ?, ?, ?, ?, ?, ?, ?, '2026-11-06T00:00:00Z', ?, ?, 'claim-exact-reversal')
    `).run(
      id, overrides.account ?? "beneficiary-1",
      overrides.routeChoice ?? "swenetr_threshold",
      overrides.sourceType ?? "referral_tree_reward",
      overrides.sourceId ?? "referral-held",
      overrides.amountTahawy ?? "100000",
      overrides.sourceAmountMinor ?? "100",
      overrides.sourceCurrency ?? "EGP",
      overrides.sourceMinorDigits ?? 2,
      overrides.policyVersion ?? "tahawy-aggregation-choice-v1",
      key,
    );

    for (const [suffix, changes] of [
      ["account", { account: "beneficiary-other" }],
      ["amount", { amountTahawy: "99999" }],
      ["minor-amount", { sourceAmountMinor: "99" }],
      ["currency", { sourceCurrency: "USD" }],
      ["precision", { sourceMinorDigits: 3 }],
      ["route", { routeChoice: "direct_live_currency" }],
      ["source-family", { sourceType: "association_reward_tahawy" }],
      ["source-id", { sourceId: "other-source" }],
      ["policy", { policyVersion: "different-policy" }],
    ] as const) {
      expect(() => insertReversal(`reversal-mismatch-${suffix}`, `reversal-key-${suffix}`, changes))
        .toThrow(/must exactly compensate its original claim/);
    }

    insertReversal("reversal-exact", "reversal-key-exact");
    expect(() => insertReversal("reversal-duplicate", "reversal-key-duplicate"))
      .toThrow();
    expect(db.query(
      "SELECT entry_kind,compensates_entry_id,amount_tahawy,source_amount_minor,source_currency FROM tahawy_aggregation_book_entries WHERE id='reversal-exact'",
    ).get()).toEqual({
      entry_kind: "reversal",
      compensates_entry_id: "claim-exact-reversal",
      amount_tahawy: "100000",
      source_amount_minor: "100",
      source_currency: "EGP",
    });
    expect(db.query(
      "SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id='claim-exact-reversal'",
    ).get()).toEqual({ count: 1 });
  });

  test("0160 keeps Referral Tree terminal transition fail-closed even after exact 0079 claim compensation", () => {
    insertClaim({ id: "claim-referral-terminal" });
    db.query(`
      INSERT INTO tahawy_aggregation_book_entries (
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
        source_minor_digits,choice_confirmed_at,choice_policy_version,
        idempotency_key,compensates_entry_id
      ) VALUES (
        'reversal-referral-terminal','beneficiary-1','reversal','swenetr_threshold',
        'referral_tree_reward','referral-held','100000','100','EGP',2,
        '2026-11-06T00:00:00Z','tahawy-aggregation-choice-v1',
        'reversal-referral-terminal-key','claim-referral-terminal'
      )
    `).run();

    // The 0079 claim-compensation prerequisite is satisfied, but later 0160
    // independently blocks terminal transitions until reviewed source-family
    // compensation controls exist. A claim reversal is not sufficient authority.
    expect(() => db.query(
      "UPDATE referral_tree_rewards SET status='reversed' WHERE id='referral-held'",
    ).run()).toThrow(/before reviewed compensation controls exist/);
    expect(db.query(
      "SELECT status FROM referral_tree_rewards WHERE id='referral-held'",
    ).get()).toEqual({ status: "held" });
  });

  test("final 0160 guard blocks Referral Tree terminal transition without reviewed source-family controls", () => {
    insertClaim();

    expect(() =>
      db.query(
        "UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = 'referral-held'",
      ).run(),
    ).toThrow(/before reviewed compensation controls exist/);

    expect(
      db.query("SELECT status FROM referral_tree_rewards WHERE id = 'referral-held'").get(),
    ).toEqual({ status: "held" });
  });


  test("a compensating book reversal is visible to the claim replay retirement predicate", () => {
    insertClaim({
      id: "claim-replay-retired",
      sourceId: "referral-held",
    });
    db.query(`
      INSERT INTO tahawy_aggregation_book_entries (
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
        source_minor_digits,choice_confirmed_at,choice_policy_version,
        idempotency_key,compensates_entry_id
      ) VALUES (
        'reversal-claim-replay-retired','beneficiary-1','reversal','swenetr_threshold',
        'referral_tree_reward','referral-held','100000','100','EGP',2,
        '2026-11-06T00:00:00Z','tahawy-aggregation-choice-v1',
        'reversal-claim-replay-retired-key','claim-replay-retired'
      )
    `).run();

    expect(db.query(`
      SELECT EXISTS(
        SELECT 1 FROM tahawy_aggregation_book_entries reversal
        WHERE reversal.entry_kind='reversal'
          AND reversal.compensates_entry_id=claim.id
      ) AS has_reversal
      FROM tahawy_aggregation_book_entries claim
      WHERE claim.id='claim-replay-retired' AND claim.entry_kind='claim'
    `).get()).toEqual({ has_reversal: 1 });
  });


  test("claim acceptance and later compensation remain separate immutable events", () => {
    insertClaim({
      id: "claim-linearized-first",
      sourceId: "referral-held",
    });

    const activeBeforeCompensation = db.query(`
      SELECT EXISTS(
        SELECT 1 FROM tahawy_aggregation_book_entries claim
        WHERE claim.id='claim-linearized-first'
          AND claim.entry_kind='claim'
          AND NOT EXISTS (
            SELECT 1 FROM tahawy_aggregation_book_entries reversal
            WHERE reversal.entry_kind='reversal'
              AND reversal.compensates_entry_id=claim.id
          )
      ) AS active
    `).get();
    expect(activeBeforeCompensation).toEqual({ active: 1 });

    db.query(`
      INSERT INTO tahawy_aggregation_book_entries (
        id,account_user_id,entry_kind,route_choice,source_entitlement_type,
        source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,
        source_minor_digits,choice_confirmed_at,choice_policy_version,
        idempotency_key,compensates_entry_id
      ) VALUES (
        'reversal-linearized-later','beneficiary-1','reversal','swenetr_threshold',
        'referral_tree_reward','referral-held','100000','100','EGP',2,
        '2026-11-12T00:00:00Z','tahawy-aggregation-choice-v1',
        'reversal-linearized-later-key','claim-linearized-first'
      )
    `).run();

    const activeAfterCompensation = db.query(`
      SELECT EXISTS(
        SELECT 1 FROM tahawy_aggregation_book_entries claim
        WHERE claim.id='claim-linearized-first'
          AND claim.entry_kind='claim'
          AND NOT EXISTS (
            SELECT 1 FROM tahawy_aggregation_book_entries reversal
            WHERE reversal.entry_kind='reversal'
              AND reversal.compensates_entry_id=claim.id
          )
      ) AS active
    `).get();
    expect(activeAfterCompensation).toEqual({ active: 0 });
    expect(db.query(`
      SELECT entry_kind FROM tahawy_aggregation_book_entries
      WHERE id IN ('claim-linearized-first','reversal-linearized-later')
      ORDER BY CASE entry_kind WHEN 'claim' THEN 0 ELSE 1 END
    `).all()).toEqual([{ entry_kind: "claim" }, { entry_kind: "reversal" }]);
    expect(db.query(`
      SELECT COUNT(*) AS count FROM tahawy_aggregation_book_entries
      WHERE id IN ('claim-linearized-first','reversal-linearized-later')
    `).get()).toEqual({ count: 2 });
  });

});

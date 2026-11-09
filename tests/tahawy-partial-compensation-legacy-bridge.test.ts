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
const migration0157 = readFileSync(
  join(migrationDirectory, "0157_association_tahawy_reversal_requires_paired_controls.sql"),
  "utf8",
);

/**
 * Test-only bridge SQL. This deliberately runs after the real 0072/0079
 * migrations in an in-memory database. It is not a production migration.
 */
const bridgePrototype = `
  CREATE TABLE tahawy_claim_partial_compensations (
    id TEXT PRIMARY KEY,
    claim_entry_id TEXT NOT NULL REFERENCES tahawy_aggregation_book_entries(id),
    amount_tahawy TEXT NOT NULL CHECK (
      typeof(amount_tahawy) = 'text'
      AND length(amount_tahawy) > 0
      AND amount_tahawy NOT GLOB '*[^0-9]*'
      AND substr(amount_tahawy, 1, 1) GLOB '[1-9]'
    ),
    idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) > 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(claim_entry_id, idempotency_key)
  );

  CREATE INDEX idx_tahawy_claim_partial_compensations_claim
    ON tahawy_claim_partial_compensations(claim_entry_id, id);

  -- Exact decimal-string accumulation, independently scoped to each claim.
  -- No SQLite SUM/INTEGER/REAL arithmetic is used for TAHAWY quantities.
  CREATE VIEW tahawy_claim_partial_compensation_totals AS
  WITH RECURSIVE
  items AS (
    SELECT
      claim_entry_id,
      row_number() OVER (PARTITION BY claim_entry_id ORDER BY id) AS rn,
      amount_tahawy AS amount
    FROM tahawy_claim_partial_compensations
  ),
  sum_state(claim_entry_id, rn, digit_pos, sum_text, carry, partial_text) AS (
    SELECT claim_entry_id, 1, 1, '0', 0, ''
    FROM items
    GROUP BY claim_entry_id
    UNION ALL
    SELECT
      state.claim_entry_id,
      CASE
        WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
          AND state.carry = 0
        THEN state.rn + 1 ELSE state.rn
      END,
      CASE
        WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
          AND state.carry = 0
        THEN 1 ELSE state.digit_pos + 1
      END,
      CASE
        WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
          AND state.carry = 0
        THEN state.partial_text ELSE state.sum_text
      END,
      CASE
        WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
          AND state.carry = 0
        THEN 0
        ELSE (
          CASE WHEN state.digit_pos > length(state.sum_text) THEN 0 ELSE CAST(substr(state.sum_text, length(state.sum_text) - state.digit_pos + 1, 1) AS INTEGER) END
          + CASE WHEN state.digit_pos > length(item.amount) THEN 0 ELSE CAST(substr(item.amount, length(item.amount) - state.digit_pos + 1, 1) AS INTEGER) END
          + state.carry
        ) / 10
      END,
      CASE
        WHEN state.digit_pos > max(length(state.sum_text), length(item.amount))
          AND state.carry = 0
        THEN ''
        ELSE CAST((
          CASE WHEN state.digit_pos > length(state.sum_text) THEN 0 ELSE CAST(substr(state.sum_text, length(state.sum_text) - state.digit_pos + 1, 1) AS INTEGER) END
          + CASE WHEN state.digit_pos > length(item.amount) THEN 0 ELSE CAST(substr(item.amount, length(item.amount) - state.digit_pos + 1, 1) AS INTEGER) END
          + state.carry
        ) % 10 AS TEXT) || state.partial_text
      END
    FROM sum_state state
    JOIN items item
      ON item.claim_entry_id = state.claim_entry_id
     AND item.rn = state.rn
  )
  SELECT claim_entry_id, sum_text AS amount_tahawy
  FROM sum_state
  WHERE rn = (
      SELECT count(*) + 1
      FROM items
      WHERE items.claim_entry_id = sum_state.claim_entry_id
    )
    AND digit_pos = 1
    AND carry = 0
    AND partial_text = '';

  -- A claim can use either the legacy exact-full reversal OR partial rows,
  -- never both. The legacy 0072 exact-match trigger/index remain untouched.
  CREATE TRIGGER trg_bridge_no_partial_after_legacy_full
  BEFORE INSERT ON tahawy_claim_partial_compensations
  WHEN EXISTS (
    SELECT 1
    FROM tahawy_aggregation_book_entries reversal
    WHERE reversal.entry_kind = 'reversal'
      AND reversal.compensates_entry_id = NEW.claim_entry_id
  )
  BEGIN
    SELECT RAISE(ABORT, 'partial compensation cannot mix with legacy full reversal');
  END;

  CREATE TRIGGER trg_bridge_no_legacy_full_after_partial
  BEFORE INSERT ON tahawy_aggregation_book_entries
  WHEN NEW.entry_kind = 'reversal'
   AND EXISTS (
     SELECT 1
     FROM tahawy_claim_partial_compensations partial
     WHERE partial.claim_entry_id = NEW.compensates_entry_id
   )
  BEGIN
    SELECT RAISE(ABORT, 'legacy full reversal cannot mix with partial compensation');
  END;

  CREATE TRIGGER trg_bridge_partial_claim_source_guard
  BEFORE INSERT ON tahawy_claim_partial_compensations
  WHEN NOT EXISTS (
    -- An exact retry is a read/reconciliation of an already committed fact.
    -- It must remain idempotent even after the source reaches its terminal state.
    SELECT 1
    FROM tahawy_claim_partial_compensations prior
    WHERE prior.claim_entry_id = NEW.claim_entry_id
      AND prior.idempotency_key = NEW.idempotency_key
      AND prior.amount_tahawy = NEW.amount_tahawy
  )
  AND NOT EXISTS (
    SELECT 1
    FROM tahawy_aggregation_book_entries claim
    JOIN referral_tree_rewards source
      ON claim.source_entitlement_type = 'referral_tree_reward'
     AND source.id = claim.source_entitlement_id
    WHERE claim.id = NEW.claim_entry_id
      AND claim.entry_kind = 'claim'
      AND claim.account_user_id = source.beneficiary_user_id
      AND claim.amount_tahawy = source.amount_tahawy
      AND claim.source_amount_minor = CAST(source.amount_minor AS TEXT)
      AND claim.source_currency = source.currency
      AND source.status = 'held'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM tahawy_aggregation_book_entries claim
    JOIN association_reward_tahawy source
      ON claim.source_entitlement_type = 'association_reward_tahawy'
     AND source.id = claim.source_entitlement_id
    JOIN association_pool_rewards pool_source
      ON pool_source.order_id = source.order_id
     AND pool_source.allocation_id = source.allocation_id
     AND pool_source.merchant_id = source.merchant_id
     AND pool_source.currency = source.currency
    WHERE claim.id = NEW.claim_entry_id
      AND claim.entry_kind = 'claim'
      AND claim.account_user_id = source.merchant_id
      AND claim.amount_tahawy = source.amount_tahawy
      AND claim.source_amount_minor = CAST(pool_source.amount_minor AS TEXT)
      AND claim.source_currency = source.currency
      AND source.status = 'held'
  )
  BEGIN
    SELECT RAISE(ABORT, 'partial compensation requires exact held source beneficiary and financial context');
  END;

  -- AFTER INSERT sees NEW in the view. ABORT rolls the inserted row back.
  CREATE TRIGGER trg_bridge_partial_claim_cap
  AFTER INSERT ON tahawy_claim_partial_compensations
  WHEN EXISTS (
    SELECT 1
    FROM tahawy_aggregation_book_entries claim
    JOIN tahawy_claim_partial_compensation_totals total
      ON total.claim_entry_id = claim.id
    WHERE claim.id = NEW.claim_entry_id
      AND (
        length(total.amount_tahawy) > length(claim.amount_tahawy)
        OR (
          length(total.amount_tahawy) = length(claim.amount_tahawy)
          AND total.amount_tahawy > claim.amount_tahawy
        )
      )
  )
  BEGIN
    SELECT RAISE(ABORT, 'partial compensation exceeds original claim amount');
  END;

  CREATE TRIGGER trg_bridge_partial_idempotency_payload_conflict
  BEFORE INSERT ON tahawy_claim_partial_compensations
  WHEN EXISTS (
    SELECT 1
    FROM tahawy_claim_partial_compensations prior
    WHERE prior.claim_entry_id = NEW.claim_entry_id
      AND prior.idempotency_key = NEW.idempotency_key
      AND prior.amount_tahawy <> NEW.amount_tahawy
  )
  BEGIN
    SELECT RAISE(ABORT, 'partial compensation idempotency payload conflict');
  END;

  CREATE TRIGGER trg_bridge_partial_immutable_update
  BEFORE UPDATE ON tahawy_claim_partial_compensations
  BEGIN
    SELECT RAISE(ABORT, 'partial compensation facts are immutable');
  END;

  CREATE TRIGGER trg_bridge_partial_immutable_delete
  BEFORE DELETE ON tahawy_claim_partial_compensations
  BEGIN
    SELECT RAISE(ABORT, 'partial compensation facts cannot be deleted');
  END;

  -- Replace the real 0079 guards under the same names. Leaving the old guards
  -- active would make exact partial completion unable to authorize a transition.
  DROP TRIGGER trg_referral_tahawy_claim_requires_compensation;
  DROP TRIGGER trg_association_tahawy_claim_requires_compensation;

  CREATE TRIGGER trg_referral_tahawy_claim_requires_compensation
  BEFORE UPDATE OF status ON referral_tree_rewards
  WHEN NEW.status IN ('cancelled', 'reversed')
   AND OLD.status IS NOT NEW.status
   AND EXISTS (
     SELECT 1
     FROM tahawy_aggregation_book_entries claim
     WHERE claim.entry_kind = 'claim'
       AND claim.source_entitlement_type = 'referral_tree_reward'
       AND claim.source_entitlement_id = OLD.id
       AND NOT EXISTS (
         SELECT 1
         FROM tahawy_aggregation_book_entries reversal
         WHERE reversal.entry_kind = 'reversal'
           AND reversal.compensates_entry_id = claim.id
       )
       AND NOT EXISTS (
         SELECT 1
         FROM tahawy_claim_partial_compensation_totals total
         WHERE total.claim_entry_id = claim.id
           AND total.amount_tahawy = claim.amount_tahawy
       )
   )
  BEGIN
    SELECT RAISE(ABORT, 'TAHAWY claim requires exact full compensation before source terminal state');
  END;

  CREATE TRIGGER trg_association_tahawy_claim_requires_compensation
  BEFORE UPDATE OF status ON association_reward_tahawy
  WHEN NEW.status = 'reversed'
   AND OLD.status IS NOT NEW.status
   AND EXISTS (
     SELECT 1
     FROM tahawy_aggregation_book_entries claim
     WHERE claim.entry_kind = 'claim'
       AND claim.source_entitlement_type = 'association_reward_tahawy'
       AND claim.source_entitlement_id = OLD.id
       AND NOT EXISTS (
         SELECT 1
         FROM tahawy_aggregation_book_entries reversal
         WHERE reversal.entry_kind = 'reversal'
           AND reversal.compensates_entry_id = claim.id
       )
       AND NOT EXISTS (
         SELECT 1
         FROM tahawy_claim_partial_compensation_totals total
         WHERE total.claim_entry_id = claim.id
           AND total.amount_tahawy = claim.amount_tahawy
       )
   )
  BEGIN
    SELECT RAISE(ABORT, 'TAHAWY Association claim requires exact full compensation before source terminal state');
  END;
`;

function insertClaim({
  id = "claim-1",
  sourceType = "referral_tree_reward",
  sourceId = "reward-1",
  amount = "1000",
  account = "beneficiary-1",
  sourceAmountMinor = "100",
  sourceTahawyAmount = "1000",
  sourceCurrency = "EGP",
  sourceMinorDigits = 2,
}: {
  id?: string;
  sourceType?: "referral_tree_reward" | "association_reward_tahawy";
  sourceId?: string;
  amount?: string;
  account?: string;
  sourceAmountMinor?: string;
  sourceTahawyAmount?: string;
  sourceCurrency?: string;
  sourceMinorDigits?: number;
} = {}) {
  if (sourceType === "referral_tree_reward" && sourceTahawyAmount !== "1000") {
    db.query("UPDATE referral_tree_rewards SET amount_tahawy = ? WHERE id = ?").run(sourceTahawyAmount, sourceId);
  }
  db.query(`
    INSERT INTO tahawy_aggregation_book_entries (
      id, account_user_id, entry_kind, route_choice, source_entitlement_type,
      source_entitlement_id, amount_tahawy, source_amount_minor, source_currency,
      source_minor_digits, source_fx_snapshot_id, source_fx_rule_version,
      source_fx_rate_source, source_fx_effective_at, source_fx_context,
      choice_confirmed_at, choice_policy_version, idempotency_key, compensates_entry_id
    ) VALUES (
      ?, ?, 'claim', 'swenetr_threshold', ?, ?, ?, ?, ?, ?,
      NULL, NULL, NULL, NULL, NULL, '2026-11-05T00:00:00Z',
      'tahawy-aggregation-choice-v1', ?, NULL
    )
  `).run(id, account, sourceType, sourceId, amount, sourceAmountMinor, sourceCurrency, sourceMinorDigits, `claim:${id}`);
}

function insertPartial(id: string, claimId: string, amount: string, key = id) {
  db.query(`
    INSERT INTO tahawy_claim_partial_compensations (
      id, claim_entry_id, amount_tahawy, idempotency_key
    ) VALUES (?, ?, ?, ?)
  `).run(id, claimId, amount, key);
}

function replayPartial(id: string, claimId: string, amount: string, key: string) {
  return db.query(`
    INSERT OR IGNORE INTO tahawy_claim_partial_compensations (
      id, claim_entry_id, amount_tahawy, idempotency_key
    ) VALUES (?, ?, ?, ?)
  `).run(id, claimId, amount, key);
}

function insertLegacyFullReversal(claimId: string, id = "legacy-full-reversal") {
  db.query(`
    INSERT INTO tahawy_aggregation_book_entries (
      id, account_user_id, entry_kind, route_choice, source_entitlement_type,
      source_entitlement_id, amount_tahawy, source_amount_minor, source_currency,
      source_minor_digits, source_fx_snapshot_id, source_fx_rule_version,
      source_fx_rate_source, source_fx_effective_at, source_fx_context,
      choice_confirmed_at, choice_policy_version, idempotency_key, compensates_entry_id
    )
    SELECT
      ?, account_user_id, 'reversal', route_choice, source_entitlement_type,
      source_entitlement_id, amount_tahawy, source_amount_minor, source_currency,
      source_minor_digits, source_fx_snapshot_id, source_fx_rule_version,
      source_fx_rate_source, source_fx_effective_at, source_fx_context,
      choice_confirmed_at, choice_policy_version, ?, id
    FROM tahawy_aggregation_book_entries
    WHERE id = ? AND entry_kind = 'claim'
  `).run(id, `reversal:${id}`, claimId);
}

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE exchange_rate_snapshots (id TEXT PRIMARY KEY);
    CREATE TABLE referral_tree_rewards (
      id TEXT PRIMARY KEY, beneficiary_user_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL, amount_tahawy TEXT NOT NULL,
      currency TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TABLE association_pool_rewards (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL, amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TABLE association_reward_tahawy (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL, amount_tahawy TEXT NOT NULL,
      currency TEXT NOT NULL, status TEXT NOT NULL
    );
    INSERT INTO users (id) VALUES ('beneficiary-1'), ('beneficiary-other'), ('association-beneficiary');
    INSERT INTO referral_tree_rewards
      (id, beneficiary_user_id, amount_minor, amount_tahawy, currency, status)
    VALUES
      ('reward-1', 'beneficiary-1', 100, '1000', 'EGP', 'held'),
      ('reward-2', 'beneficiary-1', 100, '1000', 'EGP', 'held'),
      ('reward-pending', 'beneficiary-1', 100, '1000', 'EGP', 'pending');
    INSERT INTO association_pool_rewards
      (id, allocation_id, order_id, merchant_id, amount_minor, currency, status)
    VALUES
      ('association-pool-1', 'allocation-1', 'order-1', 'association-beneficiary', 100, 'EGP', 'held'),
      ('association-pool-wrong-minor', 'allocation-2', 'order-2', 'association-beneficiary', 100, 'EGP', 'held'),
      ('association-pool-wrong-currency', 'allocation-3', 'order-3', 'association-beneficiary', 100, 'EGP', 'held');
    INSERT INTO association_reward_tahawy
      (id, allocation_id, order_id, merchant_id, amount_tahawy, currency, status)
    VALUES
      ('association-reward-1', 'allocation-1', 'order-1', 'association-beneficiary', '25', 'EGP', 'held'),
      ('association-wrong-minor', 'allocation-2', 'order-2', 'association-beneficiary', '25', 'EGP', 'held'),
      ('association-wrong-currency', 'allocation-3', 'order-3', 'association-beneficiary', '25', 'EGP', 'held');
  `);
  db.exec(migration0072);
  db.exec(migration0079);
  db.exec(bridgePrototype);
  // Keep the production Association paired-projection freeze active while
  // exercising the test-only partial-claim bridge.
  db.exec(migration0157);
});

afterEach(() => db.close());

describe("TAHAWY partial-compensation bridge against real legacy migrations", () => {
  test("source fixtures do not invent persisted minor-digit columns absent from production reward tables", () => {
    const referralColumns = db.query("PRAGMA table_info(referral_tree_rewards)").all() as Array<{name:string}>;
    const associationColumns = db.query("PRAGMA table_info(association_reward_tahawy)").all() as Array<{name:string}>;
    expect(referralColumns.some((column) => column.name === "minor_digits")).toBe(false);
    expect(associationColumns.some((column) => column.name === "minor_digits")).toBe(false);
  });

  test("real 0072 legacy full reversal still authorizes the 0079 source transition", () => {
    insertClaim();
    insertLegacyFullReversal("claim-1");
    db.query("UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = 'reward-1'").run();
    expect(db.query("SELECT status FROM referral_tree_rewards WHERE id = 'reward-1'").get())
      .toEqual({ status: "reversed" });
  });

  test("legacy reversal remains full-only and rejects a partial amount", () => {
    insertClaim();
    expect(() => db.query(`
      INSERT INTO tahawy_aggregation_book_entries (
        id, account_user_id, entry_kind, route_choice, source_entitlement_type,
        source_entitlement_id, amount_tahawy, source_amount_minor, source_currency,
        source_minor_digits, source_fx_snapshot_id, source_fx_rule_version,
        source_fx_rate_source, source_fx_effective_at, source_fx_context,
        choice_confirmed_at, choice_policy_version, idempotency_key, compensates_entry_id
      )
      SELECT
        'legacy-partial', account_user_id, 'reversal', route_choice, source_entitlement_type,
        source_entitlement_id, '999', source_amount_minor, source_currency,
        source_minor_digits, source_fx_snapshot_id, source_fx_rule_version,
        source_fx_rate_source, source_fx_effective_at, source_fx_context,
        choice_confirmed_at, choice_policy_version, 'legacy-partial-key', id
      FROM tahawy_aggregation_book_entries
      WHERE id = 'claim-1'
    `).run()).toThrow(/exactly compensate/);
  });

  test("partial total below claim keeps source terminal transition blocked", () => {
    insertClaim();
    insertPartial("partial-a", "claim-1", "600");
    insertPartial("partial-b", "claim-1", "399");
    expect(() => db.query("UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = 'reward-1'").run())
      .toThrow(/Association TAHAWY reversal requires paired minor-unit and TAHAWY reconciliation controls/);
    expect(db.query("SELECT status FROM referral_tree_rewards WHERE id = 'reward-1'").get())
      .toEqual({ status: "held" });
  });

  test("exact partial total permits one source terminal transition", () => {
    insertClaim();
    insertPartial("partial-a", "claim-1", "600");
    insertPartial("partial-b", "claim-1", "400");
    db.query("UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = 'reward-1'").run();
    expect(db.query("SELECT status FROM referral_tree_rewards WHERE id = 'reward-1'").get())
      .toEqual({ status: "reversed" });
  });

  test("referral cancellation is blocked below exact compensation and allowed at exact completion", () => {
    insertClaim();
    insertPartial("cancel-partial-a", "claim-1", "999");
    expect(() => db.query("UPDATE referral_tree_rewards SET status = 'cancelled' WHERE id = 'reward-1'").run())
      .toThrow(/exact full compensation/);
    expect(db.query("SELECT status FROM referral_tree_rewards WHERE id = 'reward-1'").get())
      .toEqual({ status: "held" });

    insertPartial("cancel-partial-b", "claim-1", "1");
    db.query("UPDATE referral_tree_rewards SET status = 'cancelled' WHERE id = 'reward-1'").run();
    expect(db.query("SELECT status FROM referral_tree_rewards WHERE id = 'reward-1'").get())
      .toEqual({ status: "cancelled" });
  });

  test("database cap rejects one-unit over-compensation through direct SQL", () => {
    insertClaim();
    insertPartial("partial-a", "claim-1", "1000");
    expect(() => insertPartial("partial-b", "claim-1", "1")).toThrow(/exceeds original claim amount/);
    expect(db.query("SELECT count(*) AS count FROM tahawy_claim_partial_compensations").get())
      .toEqual({ count: 1 });
  });

  test("legacy and partial compensation paths are mutually exclusive in both insertion orders", () => {
    insertClaim();
    insertPartial("partial-a", "claim-1", "1");
    expect(() => insertLegacyFullReversal("claim-1", "legacy-after-partial"))
      .toThrow(/cannot mix with partial compensation/);

    insertClaim({ id: "claim-2", sourceId: "reward-2" });
    insertLegacyFullReversal("claim-2", "legacy-before-partial");
    expect(() => insertPartial("partial-b", "claim-2", "1"))
      .toThrow(/cannot mix with legacy full reversal/);
  });

  test("Association TAHAWY exact claim compensation still cannot reverse only one of its paired projections", () => {
    insertClaim({
      id: "association-claim",
      sourceType: "association_reward_tahawy",
      sourceId: "association-reward-1",
      account: "association-beneficiary",
      amount: "25",
    });
    insertPartial("association-partial-a", "association-claim", "10");
    expect(() => db.query("UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = 'association-reward-1'").run())
      .toThrow(/exact full compensation/);
    insertPartial("association-partial-b", "association-claim", "15");
    // Even exact TAHAWY claim compensation is insufficient: production 0157
    // keeps the source held until the minor-unit pool projection has paired
    // reconciliation controls and both projections can transition atomically.
    expect(() => db.query("UPDATE association_reward_tahawy SET status = 'reversed' WHERE id = 'association-reward-1'").run())
      .toThrow(/paired minor-unit and TAHAWY reconciliation controls/);
    expect(db.query("SELECT status FROM association_reward_tahawy WHERE id = 'association-reward-1'").get())
      .toEqual({ status: "held" });
    expect(db.query("SELECT status FROM association_pool_rewards WHERE id = 'association-pool-1'").get())
      .toEqual({ status: "held" });
  });

  test("partial compensation arithmetic remains exact beyond JavaScript safe integer", () => {
    insertClaim({ amount: "900719925474099312345", sourceTahawyAmount: "900719925474099312345" });
    insertPartial("large-a", "claim-1", "900719925474099312344");
    expect(() => insertPartial("large-b", "claim-1", "2"))
      .toThrow(/exceeds original claim amount/);
  });

  test("same-key exact replay remains idempotent before and after cap and terminal transition", () => {
    insertClaim();
    insertPartial("partial-original", "claim-1", "600", "stable-key");
    replayPartial("partial-replay", "claim-1", "600", "stable-key");
    expect(db.query("SELECT count(*) AS count FROM tahawy_claim_partial_compensations").get())
      .toEqual({ count: 1 });

    // A replay must not consume the remaining capacity a second time.
    insertPartial("partial-final", "claim-1", "400", "final-key");
    expect(db.query("SELECT amount_tahawy FROM tahawy_claim_partial_compensation_totals WHERE claim_entry_id = 'claim-1'").get())
      .toEqual({ amount_tahawy: "1000" });

    // Exact retries after the cap is reached must not append or consume twice.
    replayPartial("partial-original-after-cap", "claim-1", "600", "stable-key");
    replayPartial("partial-final-after-cap", "claim-1", "400", "final-key");
    expect(db.query("SELECT count(*) AS count FROM tahawy_claim_partial_compensations").get())
      .toEqual({ count: 2 });

    // The committed terminal transition must not make an exact retry look new.
    db.query("UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = 'reward-1'").run();
    replayPartial("partial-final-after-terminal", "claim-1", "400", "final-key");
    expect(db.query("SELECT count(*) AS count FROM tahawy_claim_partial_compensations").get())
      .toEqual({ count: 2 });

    expect(() => replayPartial("partial-changed", "claim-1", "601", "stable-key"))
      .toThrow(/idempotency payload conflict/);
    expect(db.query("SELECT count(*) AS count FROM tahawy_claim_partial_compensations").get())
      .toEqual({ count: 2 });
  });

  test("idempotency keys are scoped to an exact claim, not globally", () => {
    insertClaim();
    insertClaim({ id: "claim-2", sourceId: "reward-2" });
    insertPartial("claim-one-partial", "claim-1", "10", "shared-client-key");
    insertPartial("claim-two-partial", "claim-2", "10", "shared-client-key");
    expect(db.query("SELECT count(*) AS count FROM tahawy_claim_partial_compensations WHERE idempotency_key = 'shared-client-key'").get())
      .toEqual({ count: 2 });
  });

  test("transaction rollback removes both partial evidence and terminal transition", () => {
    insertClaim();
    const appendTransitionThenFail = db.transaction(() => {
      insertPartial("rollback-partial", "claim-1", "1000");
      db.query("UPDATE referral_tree_rewards SET status = 'reversed' WHERE id = 'reward-1'").run();
      throw new Error("simulated post-transition audit/readback failure");
    });
    expect(() => appendTransitionThenFail()).toThrow(/simulated post-transition/);
    expect(db.query("SELECT count(*) AS count FROM tahawy_claim_partial_compensations").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT status FROM referral_tree_rewards WHERE id = 'reward-1'").get())
      .toEqual({ status: "held" });
  });

  test("direct SQL rejects non-canonical TAHAWY amount representations", () => {
    insertClaim();
    for (const [id, amount] of [
      ["zero", "0"],
      ["leading-zero", "01"],
      ["signed", "+1"],
      ["negative", "-1"],
      ["decimal", "1.0"],
      ["whitespace", " 1"],
      ["trailing-space", "1 "],
      ["empty", ""],
    ] as const) {
      expect(() => insertPartial(`invalid-${id}`, "claim-1", amount))
        .toThrow();
    }
    expect(db.query("SELECT count(*) AS count FROM tahawy_claim_partial_compensations").get())
      .toEqual({ count: 0 });
  });

  test("partial compensation rejects a missing or non-held source entitlement", () => {
    insertClaim({ id: "missing-source-claim", sourceId: "missing-reward" });
    expect(() => insertPartial("missing-source-partial", "missing-source-claim", "1"))
      .toThrow(/partial compensation requires exact held source beneficiary and financial context/);

    insertClaim({ id: "pending-source-claim", sourceId: "reward-pending" });
    expect(() => insertPartial("pending-source-partial", "pending-source-claim", "1"))
      .toThrow(/partial compensation requires exact held source beneficiary and financial context/);
  });

  test("partial compensation cannot cross the claim's source family", () => {
    insertClaim({
      id: "wrong-family-claim",
      sourceType: "referral_tree_reward",
      sourceId: "association-reward-1",
    });
    expect(() => insertPartial("wrong-family-partial", "wrong-family-claim", "1"))
      .toThrow(/partial compensation requires exact held source beneficiary and financial context/);
  });

  test("partial compensation rejects a claim with a mismatched beneficiary", () => {
    insertClaim({ id: "wrong-beneficiary-claim", account: "beneficiary-other" });
    expect(() => insertPartial("wrong-beneficiary-partial", "wrong-beneficiary-claim", "1"))
      .toThrow(/exact held source beneficiary and financial context/);
  });

  test("partial compensation rejects a referral claim with a mismatched source minor amount", () => {
    insertClaim({ id: "wrong-minor-claim", sourceId: "reward-2", sourceAmountMinor: "101" });
    expect(() => insertPartial("wrong-minor-partial", "wrong-minor-claim", "1"))
      .toThrow(/exact held source beneficiary and financial context/);
  });

  test("partial compensation rejects a referral claim with a mismatched source TAHAWY amount", () => {
    insertClaim({ id: "wrong-source-tahawy-claim", sourceTahawyAmount: "999" });
    expect(() => insertPartial("wrong-source-tahawy-partial", "wrong-source-tahawy-claim", "1"))
      .toThrow(/exact held source beneficiary and financial context/);
  });

  test("partial compensation rejects a claim whose source currency differs from the held referral reward", () => {
    insertClaim({ id: "wrong-currency-claim", sourceCurrency: "USD" });
    expect(() => insertPartial("wrong-currency-partial", "wrong-currency-claim", "1"))
      .toThrow(/exact held source beneficiary and financial context/);
  });

  test("Association partial compensation rejects a mismatched TAHAWY source amount", () => {
    insertClaim({
      id: "association-wrong-tahawy-claim",
      sourceType: "association_reward_tahawy",
      sourceId: "association-reward-1",
      account: "association-beneficiary",
      amount: "24",
    });
    expect(() => insertPartial("association-wrong-tahawy-partial", "association-wrong-tahawy-claim", "1"))
      .toThrow(/exact held source beneficiary and financial context/);
  });

  test("Association partial compensation binds merchant and financial context to its source", () => {
    insertClaim({
      id: "association-mismatched-claim",
      sourceType: "association_reward_tahawy",
      sourceId: "association-reward-1",
      account: "beneficiary-1",
      amount: "25",
    });
    expect(() => insertPartial("association-mismatch-partial", "association-mismatched-claim", "1"))
      .toThrow(/exact held source beneficiary and financial context/);
  });

  test("Association partial compensation requires the exact pool projection lineage", () => {
    const cases = [
      {
        id: "association-wrong-allocation-link",
        sourceId: "association-reward-1",
        poolId: "association-pool-1",
        mismatchSql: "UPDATE association_pool_rewards SET allocation_id = 'allocation-other' WHERE id = 'association-pool-1'",
        restoreSql: "UPDATE association_pool_rewards SET allocation_id = 'allocation-1' WHERE id = 'association-pool-1'",
      },
      {
        id: "association-wrong-order-link",
        sourceId: "association-wrong-minor",
        poolId: "association-pool-wrong-minor",
        mismatchSql: "UPDATE association_pool_rewards SET order_id = 'order-other' WHERE id = 'association-pool-wrong-minor'",
        restoreSql: "UPDATE association_pool_rewards SET order_id = 'order-2' WHERE id = 'association-pool-wrong-minor'",
      },
      {
        id: "association-wrong-merchant-link",
        sourceId: "association-wrong-currency",
        poolId: "association-pool-wrong-currency",
        mismatchSql: "UPDATE association_pool_rewards SET merchant_id = 'merchant-other' WHERE id = 'association-pool-wrong-currency'",
        restoreSql: "UPDATE association_pool_rewards SET merchant_id = 'association-beneficiary' WHERE id = 'association-pool-wrong-currency'",
      },
    ] as const;

    for (const mismatch of cases) {
      db.query(mismatch.mismatchSql).run();
      insertClaim({
        id: mismatch.id,
        sourceType: "association_reward_tahawy",
        sourceId: mismatch.sourceId,
        account: "association-beneficiary",
      });
      expect(() => insertPartial(`${mismatch.id}-partial`, mismatch.id, "1"))
        .toThrow(/exact held source beneficiary and financial context/);
      db.query(mismatch.restoreSql).run();
    }
  });

  test("Association partial compensation rejects source minor amount and currency mismatches", () => {
    const mismatches = [
      { id: "association-wrong-minor", sourceAmountMinor: "101" },
      { id: "association-wrong-currency", sourceCurrency: "USD" },
    ] as const;

    for (const mismatch of mismatches) {
      insertClaim({
        id: mismatch.id,
        sourceType: "association_reward_tahawy",
        sourceId: mismatch.id,
        account: "association-beneficiary",
        ...mismatch,
      });
      expect(() => insertPartial(`${mismatch.id}-partial`, mismatch.id, "1"))
        .toThrow(/exact held source beneficiary and financial context/);
    }
  });

  test("partial compensation rows are append-only and claim-scoped", () => {
    insertClaim();
    insertPartial("immutable", "claim-1", "10");
    expect(() => db.query("UPDATE tahawy_claim_partial_compensations SET amount_tahawy = '9' WHERE id = 'immutable'").run())
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM tahawy_claim_partial_compensations WHERE id = 'immutable'").run())
      .toThrow(/cannot be deleted/);
    expect(() => insertPartial("wrong-claim", "missing-claim", "1")).toThrow();
  });
});

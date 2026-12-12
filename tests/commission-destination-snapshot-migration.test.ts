import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCommissionDestinationPlanV2,
  COMMISSION_DESTINATION_POLICY_V2,
} from "../src/lib/commerce/commission-destination-allocation-v2";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";
import { buildPendingDestinationLedgerStatements } from "../src/lib/commerce/commission-pending-destination-ledger-writer";

const migration = readFileSync(join(import.meta.dir, "../migrations/0280_commission_destination_policy_snapshot.sql"), "utf8");
const ledgerMigration = readFileSync(join(import.meta.dir, "../migrations/0281_pending_destination_and_budget_surplus_ledgers.sql"), "utf8");
const currencySnapshotMigration = readFileSync(join(import.meta.dir, "../migrations/0282_currency_definition_precision_snapshots.sql"), "utf8");
const destinationPoolWeightsMigration = readFileSync(join(import.meta.dir, "../migrations/0340_enforce_commission_destination_pool_weights.sql"), "utf8");
const destinationPoolWeightsTieBreakMigration = readFileSync(join(import.meta.dir, "../migrations/0341_fix_horizontal_destination_pool_tie_break.sql"), "utf8");
const destinationPoolWeightsRemainderRankMigration = readFileSync(join(import.meta.dir, "../migrations/0360_correct_destination_pool_remainder_rank.sql"), "utf8");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      customer_user_id TEXT,
      idempotency_key TEXT,
      commission_snapshot_required INTEGER,
      status TEXT NOT NULL DEFAULT 'accepted',
      currency TEXT NOT NULL DEFAULT 'EGP'
    );
    CREATE TABLE order_events (id TEXT PRIMARY KEY, order_id TEXT NOT NULL, event_type TEXT NOT NULL);
    CREATE TABLE budget_surplus_entries (id TEXT PRIMARY KEY);
    CREATE TABLE commission_pending_vault (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      commission_total_minor INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
  `);
  db.exec(migration);
  db.exec(ledgerMigration);
  db.exec(destinationPoolWeightsMigration);
  db.exec(destinationPoolWeightsTieBreakMigration);
  db.exec(destinationPoolWeightsRemainderRankMigration);
  // This focused legacy destination-ledger fixture predates migration 0282;
  // add only the columns needed to exercise the updated writer contract.
  db.exec(`
    ALTER TABLE orders ADD COLUMN currency_minor_unit_precision INTEGER;
    ALTER TABLE orders ADD COLUMN currency_definition_version_id TEXT;
    ALTER TABLE commission_pending_vault ADD COLUMN currency_minor_unit_precision INTEGER;
    ALTER TABLE commission_pending_vault ADD COLUMN currency_definition_version_id TEXT;
    ALTER TABLE commission_pending_destination_lines ADD COLUMN currency_minor_unit_precision INTEGER;
    ALTER TABLE commission_pending_destination_lines ADD COLUMN currency_definition_version_id TEXT;
    ALTER TABLE commission_pending_budget_surplus_entries ADD COLUMN currency_minor_unit_precision INTEGER;
    ALTER TABLE commission_pending_budget_surplus_entries ADD COLUMN currency_definition_version_id TEXT;
  `);
  return db;
}

function makePlan() {
  return buildCommissionDestinationPlanV2({
    commissionMinor: 1000,
    sellerMerchantId: "seller",
    customerId: "customer",
    associationMerchantIds: ["association"],
    associationState: "verified_present",
    verticalMerchant: { state: "verified_present", recipients: [{ id: "merchant-root", depthFromRoot: 0 }] },
    verticalCustomer: { state: "verified_present", recipients: [{ id: "customer-root", depthFromRoot: 0 }] },
    horizontalMerchant: { state: "verified_present", recipients: [{ id: "route-merchant" }] },
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
}

function makeSurplusPlan(commissionMinor = 1000) {
  return buildCommissionDestinationPlanV2({
    commissionMinor, sellerMerchantId: "seller", customerId: "customer",
    associationMerchantIds: [], associationState: "verified_absent",
    verticalMerchant: { state: "verified_absent", recipients: [] },
    verticalCustomer: { state: "verified_absent", recipients: [] },
    horizontalMerchant: { state: "verified_absent", recipients: [] },
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  });
}

function insertApprovedVault(db: Database, orderId: string, vaultId: string, plan: ReturnType<typeof makeSurplusPlan>) {
  const planSha256 = hash(JSON.stringify(plan));
  const evidenceSha256 = "d".repeat(64);
  const payload = JSON.stringify({
    snapshot: { commissionDestinationPolicyVersion: COMMISSION_DESTINATION_POLICY_V2 },
    fulfillmentEvidence: {
      associationCandidates: [],
      verticalAncestryEvidence: {
        merchant: { beneficiaryIdsRootToLeaf: [] },
        customer: { beneficiaryIdsRootToLeaf: [] },
      },
      channelAvailability: { horizontalReferralEligibilityDecisions: [] },
    },
    destinationPolicy: {
      status: "snapshot_approved_pending", policyVersion: COMMISSION_DESTINATION_POLICY_V2,
      plan, planSha256, evidenceSha256,
    },
  });
  db.query("INSERT INTO commission_pending_vault (id,order_id,commission_total_minor,payload_json,destination_policy_version,destination_plan_sha256,destination_plan_status) VALUES (?,?,?,?,?,?,?)")
    .run(vaultId,orderId,plan.commissionMinor,payload,COMMISSION_DESTINATION_POLICY_V2,planSha256,"snapshot_approved_pending");
  return { planSha256, evidenceSha256 };
}


test("migration 0360 matches the planner's deterministic largest-remainder 50/10/20/20 split for every minor-unit remainder class", () => {
  const db = setup();
  try {
    // The four percentage remainders repeat every 100 minor units. Exercising
    // one full cycle covers every largest-remainder ordering and tie-break.
    for (let amount = 1; amount <= 100; amount++) {
      const orderId = "small-commission-order-" + amount;
      const vaultId = "small-commission-vault-" + amount;
      db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,commission_destination_policy_version) VALUES (?,?,?,?,1,?)")
        .run(orderId,"seller","customer",orderId + "-key",COMMISSION_DESTINATION_POLICY_V2);
      const plan = makeSurplusPlan(amount);
      insertApprovedVault(db,orderId,vaultId,plan);
      expect(db.query("SELECT commission_total_minor FROM commission_pending_vault WHERE id=?").get(vaultId))
        .toEqual({ commission_total_minor: amount });
    }
    const eightMinorPlan = makeSurplusPlan(8);
    expect(eightMinorPlan.projectShareMinor).toBe(4);
    expect(eightMinorPlan.associationPoolMinor).toBe(1);
    expect(eightMinorPlan.verticalPoolMinor).toBe(2);
    expect(eightMinorPlan.horizontalPoolMinor).toBe(1);
    const threeMinorPlan = makeSurplusPlan(3);
    expect(threeMinorPlan.projectShareMinor).toBe(1);
    expect(threeMinorPlan.associationPoolMinor).toBe(0);
    expect(threeMinorPlan.verticalPoolMinor).toBe(1);
    expect(threeMinorPlan.horizontalPoolMinor).toBe(1);
  } finally {
    db.close();
  }
});

test("migration 0360 rejects a conserved destination plan with policy-invalid component weights", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,commission_destination_policy_version) VALUES (?,?,?,?,1,?)")
      .run("misweighted-order","seller","customer","misweighted-order-key",COMMISSION_DESTINATION_POLICY_V2);
    const valid = makeSurplusPlan();
    const malformed = {
      ...valid,
      projectShareMinor: valid.projectShareMinor + 1,
      associationPoolMinor: valid.associationPoolMinor - 1,
      lines: valid.lines.map((line) => line.sourceComponent === "project"
        ? { ...line, amountMinor: line.amountMinor + 1 }
        : line.sourceComponent === "association"
          ? { ...line, amountMinor: line.amountMinor - 1 }
          : line),
    };
    expect(malformed.totalAccountedMinor).toBe(malformed.commissionMinor);
    expect(malformed.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(malformed.commissionMinor);
    expect(() => insertApprovedVault(db,"misweighted-order","misweighted-vault",malformed))
      .toThrow(/component pools do not match the approved 50\/10\/20\/20 policy/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_vault").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("migration 0282 binds pending destination currency precision to both the immutable order and vault snapshots", () => {
  const trigger = currencySnapshotMigration.split("CREATE TRIGGER trg_pending_destination_currency_precision_insert_guard")[1]?.split("CREATE TRIGGER")[0] ?? "";
  expect(trigger).toContain("JOIN commission_pending_vault v ON v.id=NEW.vault_id");
  expect(trigger).toContain("o.currency_minor_unit_precision=NEW.currency_minor_unit_precision");
  expect(trigger).toContain("o.currency_definition_version_id=NEW.currency_definition_version_id");
  expect(trigger).toContain("v.currency_minor_unit_precision=NEW.currency_minor_unit_precision");
  expect(trigger).toContain("v.currency_definition_version_id=NEW.currency_definition_version_id");
  const surplusTrigger = currencySnapshotMigration.split("CREATE TRIGGER trg_pending_surplus_currency_precision_insert_guard")[1]?.split("CREATE TRIGGER")[0] ?? "";
  expect(surplusTrigger).toContain("l.currency_minor_unit_precision=NEW.currency_minor_unit_precision");
  expect(surplusTrigger).toContain("l.currency_definition_version_id=NEW.currency_definition_version_id");
  const commitGuard = currencySnapshotMigration.split("CREATE TRIGGER trg_pending_destination_commit_currency_snapshot_guard")[1]?.split("CREATE TRIGGER")[0] ?? "";
  expect(commitGuard).toContain("v.currency_minor_unit_precision=o.currency_minor_unit_precision");
  expect(commitGuard).toContain("v.currency_definition_version_id=o.currency_definition_version_id");
  expect(commitGuard).toContain("l.currency_minor_unit_precision<>v.currency_minor_unit_precision");
  expect(commitGuard).toContain("l.currency_definition_version_id<>v.currency_definition_version_id");
  expect(commitGuard).toContain("b.currency_minor_unit_precision<>l.currency_minor_unit_precision");
  expect(commitGuard).toContain("b.currency_definition_version_id<>l.currency_definition_version_id");
});

test("pending destination writer rejects line totals that do not independently conserve the commission", () => {
  const plan = makePlan();
  const malformed = { ...plan, lines: plan.lines.slice(1) };
  const db = { prepare() { throw new Error("database must not be touched for a malformed plan"); } };
  expect(() => buildPendingDestinationLedgerStatements({
    db: db as never, vaultId: "invalid-vault", orderId: "invalid-order", currency: "EGP", currencyMinorUnitPrecision: 2, currencyDefinitionVersionId: "egp-owner-approved-v1",
    plan: malformed, planSha256: "a".repeat(64), evidenceSha256: "b".repeat(64),
  })).toThrow(/lines do not reconcile to the immutable commission component totals/);
});

test("pending destination writer rejects a plan from a different destination-policy version before preparing SQL", () => {
  const plan = { ...makePlan(), policyVersion: "unapproved-policy-version" } as never;
  const db = { prepare() { throw new Error("database must not be touched for an unapproved policy"); } };
  expect(() => buildPendingDestinationLedgerStatements({
    db: db as never, vaultId: "invalid-policy-vault", orderId: "invalid-policy-order", currency: "EGP", currencyMinorUnitPrecision: 2, currencyDefinitionVersionId: "egp-owner-approved-v1",
    plan, planSha256: "c".repeat(64), evidenceSha256: "d".repeat(64),
  })).toThrow(/envelope is malformed or not conserved/);
});

test("migration 0280 preserves pre-migration vault rows without inventing a destination version", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id) VALUES ('legacy-order','seller','customer')").run();
    db.query("INSERT INTO commission_pending_vault (id,order_id,commission_total_minor,payload_json) VALUES ('legacy-vault','legacy-order',1000,'{}')").run();
    expect(db.query("SELECT destination_policy_version,destination_plan_status,destination_plan_sha256 FROM commission_pending_vault WHERE id='legacy-vault'").get())
      .toEqual({ destination_policy_version: null, destination_plan_status: "not_snapshotted", destination_plan_sha256: null });
  } finally {
    db.close();
  }
});

test("migration 0280 accepts a conserved V2 plan bound to the immutable order destination version", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,commission_destination_policy_version) VALUES (?,?,?,?,?,?)")
      .run("new-order","seller","customer","new-order-key",1,COMMISSION_DESTINATION_POLICY_V2);
    const plan = makePlan();
    const planJson = JSON.stringify(plan);
    const planSha256 = hash(planJson);
    const payload = JSON.stringify({
      snapshot: { commissionDestinationPolicyVersion: COMMISSION_DESTINATION_POLICY_V2 },
      fulfillmentEvidence: {
        associationCandidates: [{ merchant_id: "association" }],
        verticalAncestryEvidence: {
          merchant: { beneficiaryIdsRootToLeaf: ["merchant-root"] },
          customer: { beneficiaryIdsRootToLeaf: ["customer-root"] },
        },
        channelAvailability: {
          horizontalReferralEligibilityDecisions: [{ merchantId: "route-merchant", eligible: true }],
        },
      },
      destinationPolicy: {
        status: "snapshot_approved_pending",
        policyVersion: COMMISSION_DESTINATION_POLICY_V2,
        plan,
        planSha256,
        evidenceSha256: "a".repeat(64),
      },
    });
    db.query(`INSERT INTO commission_pending_vault (
      id,order_id,commission_total_minor,payload_json,destination_policy_version,destination_plan_sha256,destination_plan_status
    ) VALUES (?,?,?,?,?,?,?)`).run(
      "new-vault","new-order",1000,payload,COMMISSION_DESTINATION_POLICY_V2,planSha256,"snapshot_approved_pending",
    );
    expect(db.query("SELECT destination_plan_status,destination_policy_version FROM commission_pending_vault WHERE id='new-vault'").get())
      .toEqual({ destination_plan_status: "snapshot_approved_pending", destination_policy_version: COMMISSION_DESTINATION_POLICY_V2 });
  } finally {
    db.close();
  }
});

test("migration 0281 commits every normalized destination line and separate pending Budget Surplus entries", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,status,commission_destination_policy_version) VALUES (?,?,?,?,1,'fulfilled',?)")
      .run("ledger-order","seller","customer","ledger-order-key",COMMISSION_DESTINATION_POLICY_V2);
    const plan = makeSurplusPlan();
    const { planSha256, evidenceSha256 } = insertApprovedVault(db,"ledger-order","ledger-vault",plan);
    const statements = buildPendingDestinationLedgerStatements({
      db: {
        prepare(sql: string) {
          return { bind(...values: unknown[]) { return { run: () => db.query(sql).run(...values) }; } };
        },
      },
      vaultId: "ledger-vault", orderId: "ledger-order", currency: "EGP", currencyMinorUnitPrecision: 2, currencyDefinitionVersionId: "egp-owner-approved-v1",
      plan, planSha256, evidenceSha256,
    }) as Array<{ run(): unknown }>;
    for (const statement of statements) statement.run();
    db.query("INSERT INTO order_events (id,order_id,event_type) VALUES ('ledger-held-event','ledger-order','commission_vault_held')").run();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_destination_lines WHERE vault_id='ledger-vault'").get())
      .toEqual({ count: plan.lines.length });
    expect(db.query("SELECT COUNT(*) AS count, SUM(amount_minor) AS amount FROM commission_pending_budget_surplus_entries WHERE vault_id='ledger-vault'").get())
      .toEqual({ count: 3, amount: 500 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries").get()).toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("migration 0281 blocks the vault-held event until every destination and pending-surplus line is committed", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,status,commission_destination_policy_version) VALUES (?,?,?,?,1,'fulfilled',?)")
      .run("incomplete-order","seller","customer","incomplete-order-key",COMMISSION_DESTINATION_POLICY_V2);
    insertApprovedVault(db,"incomplete-order","incomplete-vault",makeSurplusPlan());
    expect(() => db.query("INSERT INTO order_events (id,order_id,event_type) VALUES ('incomplete-held-event','incomplete-order','commission_vault_held')").run())
      .toThrow(/complete committed destination plan/);
  } finally {
    db.close();
  }
});

test("migration 0280 rejects a plan whose line totals do not conserve the order commission", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,commission_destination_policy_version) VALUES (?,?,?,?,?,?)")
      .run("bad-order","seller","customer","bad-order-key",1,COMMISSION_DESTINATION_POLICY_V2);
    const plan = { ...makePlan(), totalAccountedMinor: 999 };
    const planJson = JSON.stringify(plan);
    const planSha256 = hash(planJson);
    const payload = JSON.stringify({
      snapshot: { commissionDestinationPolicyVersion: COMMISSION_DESTINATION_POLICY_V2 },
      fulfillmentEvidence: {
        associationCandidates: [{ merchant_id: "association" }],
        verticalAncestryEvidence: {
          merchant: { beneficiaryIdsRootToLeaf: ["merchant-root"] },
          customer: { beneficiaryIdsRootToLeaf: ["customer-root"] },
        },
        channelAvailability: {
          horizontalReferralEligibilityDecisions: [{ merchantId: "route-merchant", eligible: true }],
        },
      },
      destinationPolicy: {
        status: "snapshot_approved_pending",
        policyVersion: COMMISSION_DESTINATION_POLICY_V2,
        plan,
        planSha256,
        evidenceSha256: "b".repeat(64),
      },
    });
    expect(() => db.query(`INSERT INTO commission_pending_vault (
      id,order_id,commission_total_minor,payload_json,destination_policy_version,destination_plan_sha256,destination_plan_status
    ) VALUES (?,?,?,?,?,?,?)`).run(
      "bad-vault","bad-order",1000,payload,COMMISSION_DESTINATION_POLICY_V2,planSha256,"snapshot_approved_pending",
    )).toThrow(/pending vault destination plan totals do not conserve commission/);
  } finally {
    db.close();
  }
});

test("migration 0280 requires V2 for new idempotent commission orders and freezes the version", () => {
  const db = setup();
  try {
    expect(() => db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required) VALUES (?,?,?,?,1)")
      .run("missing-policy-order","seller","customer","missing-policy-key"))
      .toThrow(/require the approved destination policy version/);
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,commission_destination_policy_version) VALUES (?,?,?,?,1,?)")
      .run("immutable-policy-order","seller","customer","immutable-policy-key",COMMISSION_DESTINATION_POLICY_V2);
    expect(() => db.query("UPDATE orders SET commission_destination_policy_version=NULL WHERE id='immutable-policy-order'").run())
      .toThrow(/order destination policy version is immutable/);
  } finally {
    db.close();
  }
});

test("migration 0280 rejects beneficiaries absent from the immutable evidence envelope", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,commission_destination_policy_version) VALUES (?,?,?,?,1,?)")
      .run("evidence-order","seller","customer","evidence-order-key",COMMISSION_DESTINATION_POLICY_V2);
    const original = makePlan();
    const plan = {
      ...original,
      lines: original.lines.map((line) => line.destination === "vertical_merchant" && line.disposition === "reward"
        ? { ...line, recipientId: "not-in-ancestry" }
        : line),
    };
    const planSha256 = hash(JSON.stringify(plan));
    const payload = JSON.stringify({
      snapshot: { commissionDestinationPolicyVersion: COMMISSION_DESTINATION_POLICY_V2 },
      fulfillmentEvidence: {
        associationCandidates: [{ merchant_id: "association" }],
        verticalAncestryEvidence: {
          merchant: { beneficiaryIdsRootToLeaf: ["merchant-root"] },
          customer: { beneficiaryIdsRootToLeaf: ["customer-root"] },
        },
        channelAvailability: {
          horizontalReferralEligibilityDecisions: [{ merchantId: "route-merchant", eligible: true }],
        },
      },
      destinationPolicy: {
        status: "snapshot_approved_pending",
        policyVersion: COMMISSION_DESTINATION_POLICY_V2,
        plan,
        planSha256,
        evidenceSha256: "c".repeat(64),
      },
    });
    expect(() => db.query(`INSERT INTO commission_pending_vault (
      id,order_id,commission_total_minor,payload_json,destination_policy_version,destination_plan_sha256,destination_plan_status
    ) VALUES (?,?,?,?,?,?,?)`).run(
      "evidence-vault","evidence-order",1000,payload,COMMISSION_DESTINATION_POLICY_V2,planSha256,"snapshot_approved_pending",
    )).toThrow(/vertical merchant reward lacks exact ancestry evidence/);
  } finally {
    db.close();
  }
});

test("migration 0281 keeps pending Budget Surplus append-only and separate from collected cash", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,status,commission_destination_policy_version) VALUES (?,?,?,?,1,'fulfilled',?)")
      .run("immutable-surplus-order","seller","customer","immutable-surplus-order-key",COMMISSION_DESTINATION_POLICY_V2);
    const plan = makeSurplusPlan();
    const { planSha256, evidenceSha256 } = insertApprovedVault(db,"immutable-surplus-order","immutable-surplus-vault",plan);
    const statements = buildPendingDestinationLedgerStatements({
      db: {
        prepare(sql: string) {
          return { bind(...values: unknown[]) { return { run: () => db.query(sql).run(...values) }; } };
        },
      },
      vaultId: "immutable-surplus-vault", orderId: "immutable-surplus-order", currency: "EGP", currencyMinorUnitPrecision: 2, currencyDefinitionVersionId: "egp-owner-approved-v1",
      plan, planSha256, evidenceSha256,
    }) as Array<{ run(): unknown }>;
    for (const statement of statements) statement.run();

    const pending = db.query("SELECT id,amount_minor FROM commission_pending_budget_surplus_entries ORDER BY id LIMIT 1")
      .get() as { id: string; amount_minor: number };
    expect(pending.amount_minor).toBeGreaterThan(0);
    expect(() => db.query("UPDATE commission_pending_budget_surplus_entries SET status='collected' WHERE id=?").run(pending.id))
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM commission_pending_budget_surplus_entries WHERE id=?").run(pending.id))
      .toThrow(/append-only/);
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries").get()).toEqual({ count: 0 });
    expect(db.query("SELECT status FROM commission_pending_budget_surplus_entries WHERE id=?").get(pending.id))
      .toEqual({ status: "pending_collection" });
  } finally {
    db.close();
  }
});

test("migration 0281 rejects pending-surplus rows that do not exactly reconcile to their destination line", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,status,commission_destination_policy_version) VALUES (?,?,?,?,1,'fulfilled',?)")
      .run("reconcile-surplus-order","seller","customer","reconcile-surplus-order-key",COMMISSION_DESTINATION_POLICY_V2);
    const plan = makeSurplusPlan();
    const { planSha256, evidenceSha256 } = insertApprovedVault(db,"reconcile-surplus-order","reconcile-surplus-vault",plan);
    const statements = buildPendingDestinationLedgerStatements({
      db: {
        prepare(sql: string) {
          return { bind(...values: unknown[]) { return { run: () => db.query(sql).run(...values) }; } };
        },
      },
      vaultId: "reconcile-surplus-vault", orderId: "reconcile-surplus-order", currency: "EGP", currencyMinorUnitPrecision: 2, currencyDefinitionVersionId: "egp-owner-approved-v1",
      plan, planSha256, evidenceSha256,
    }) as Array<{ run(): unknown }>;
    for (const statement of statements.slice(0, -1)) statement.run();

    const source = db.query("SELECT * FROM commission_pending_budget_surplus_entries ORDER BY id LIMIT 1")
      .get() as Record<string, unknown>;
    expect(source).toBeTruthy();
    expect(() => db.query(`INSERT INTO commission_pending_budget_surplus_entries
      (id,vault_id,order_id,destination_line_id,source_component,currency,amount_minor,reason,idempotency_key)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(
        "forged-surplus-entry","reconcile-surplus-vault","reconcile-surplus-order",
        source.destination_line_id,"association","EGP",Number(source.amount_minor)+1,
        source.reason,"forged-surplus-idempotency",
      )).toThrow(/exactly match a surplus destination line/);

    const lineId = String(source.destination_line_id);
    expect(() => db.query("UPDATE commission_pending_destination_lines SET amount_minor=amount_minor+1 WHERE id=?").run(lineId))
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM commission_pending_destination_lines WHERE id=?").run(lineId))
      .toThrow(/append-only/);
  } finally {
    db.close();
  }
});

test("migration 0281 refuses to commit a plan when any pending Budget Surplus mirror row is missing", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,status,commission_destination_policy_version) VALUES (?,?,?,?,1,'fulfilled',?)")
      .run("missing-surplus-mirror-order","seller","customer","missing-surplus-mirror-order-key",COMMISSION_DESTINATION_POLICY_V2);
    const plan = makeSurplusPlan();
    const { planSha256, evidenceSha256 } = insertApprovedVault(db,"missing-surplus-mirror-order","missing-surplus-mirror-vault",plan);
    const captured: Array<{ sql: string; values: unknown[] }> = [];
    const statements = buildPendingDestinationLedgerStatements({
      db: {
        prepare(sql: string) {
          return { bind(...values: unknown[]) { return { run: () => captured.push({ sql, values }) }; } };
        },
      },
      vaultId: "missing-surplus-mirror-vault", orderId: "missing-surplus-mirror-order", currency: "EGP", currencyMinorUnitPrecision: 2, currencyDefinitionVersionId: "egp-owner-approved-v1",
      plan, planSha256, evidenceSha256,
    }) as Array<{ run(): unknown }>;
    for (const statement of statements) statement.run();

    for (const statement of captured.filter((item) =>
      item.sql.includes("INSERT INTO commission_pending_destination_lines"))) {
      db.query(statement.sql).run(...statement.values);
    }
    const commit = captured.find((item) =>
      item.sql.includes("INSERT INTO commission_pending_destination_plan_commits"));
    expect(commit).toBeTruthy();
    expect(() => db.query(commit!.sql).run(...commit!.values))
      .toThrow(/every immutable plan line and Budget Surplus entry/);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_destination_plan_commits").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_pending_budget_surplus_entries").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("migration 0281 records equal-split minor-unit remainders as separate Budget Surplus lines", () => {
  const db = setup();
  try {
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,idempotency_key,commission_snapshot_required,status,commission_destination_policy_version) VALUES (?,?,?,?,1,'fulfilled',?)")
      .run("fractional-remainder-order","seller","customer","fractional-remainder-order-key",COMMISSION_DESTINATION_POLICY_V2);
    const plan = buildCommissionDestinationPlanV2({
      commissionMinor: 1000, sellerMerchantId: "seller", customerId: "customer",
      associationMerchantIds: ["association-a","association-b","association-c"],
      associationState: "verified_present",
      verticalMerchant: { state: "verified_absent", recipients: [] },
      verticalCustomer: { state: "verified_absent", recipients: [] },
      horizontalMerchant: { state: "verified_present", recipients: [
        { id: "route-a" }, { id: "route-b" }, { id: "route-c" },
      ] },
      treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    });
    const planSha256 = hash(JSON.stringify(plan));
    const evidenceSha256 = "e".repeat(64);
    const payload = JSON.stringify({
      snapshot: { commissionDestinationPolicyVersion: COMMISSION_DESTINATION_POLICY_V2 },
      fulfillmentEvidence: {
        associationCandidates: [
          { merchant_id: "association-a" }, { merchant_id: "association-b" }, { merchant_id: "association-c" },
        ],
        verticalAncestryEvidence: {
          merchant: { beneficiaryIdsRootToLeaf: [] },
          customer: { beneficiaryIdsRootToLeaf: [] },
        },
        channelAvailability: { horizontalReferralEligibilityDecisions: [
          { merchantId: "route-a", eligible: true },
          { merchantId: "route-b", eligible: true },
          { merchantId: "route-c", eligible: true },
        ] },
      },
      destinationPolicy: {
        status: "snapshot_approved_pending", policyVersion: COMMISSION_DESTINATION_POLICY_V2,
        plan, planSha256, evidenceSha256,
      },
    });
    db.query("INSERT INTO commission_pending_vault (id,order_id,commission_total_minor,payload_json,destination_policy_version,destination_plan_sha256,destination_plan_status) VALUES (?,?,?,?,?,?,?)")
      .run("fractional-remainder-vault","fractional-remainder-order",1000,payload,
        COMMISSION_DESTINATION_POLICY_V2,planSha256,"snapshot_approved_pending");

    const statements = buildPendingDestinationLedgerStatements({
      db: {
        prepare(sql: string) {
          return { bind(...values: unknown[]) { return { run: () => db.query(sql).run(...values) }; } };
        },
      },
      vaultId: "fractional-remainder-vault", orderId: "fractional-remainder-order",
      currency: "EGP", currencyMinorUnitPrecision: 2, currencyDefinitionVersionId: "egp-owner-approved-v1", plan, planSha256, evidenceSha256,
    }) as Array<{ run(): unknown }>;
    for (const statement of statements) statement.run();

    expect(db.query(`SELECT source_component,reason,amount_minor FROM commission_pending_budget_surplus_entries
      ORDER BY source_component`).all()).toEqual([
      { source_component: "association", reason: "fractional_remainder", amount_minor: 1 },
      { source_component: "horizontal", reason: "fractional_remainder", amount_minor: 2 },
      { source_component: "vertical", reason: "verified_absent", amount_minor: 200 },
    ]);
    expect(db.query(`SELECT recipient_id,amount_minor FROM commission_pending_destination_lines
      WHERE disposition='reward' AND source_component IN ('association','horizontal')
      ORDER BY source_component,recipient_id`).all()).toEqual([
      { recipient_id: "association-a", amount_minor: 33 },
      { recipient_id: "association-b", amount_minor: 33 },
      { recipient_id: "association-c", amount_minor: 33 },
      { recipient_id: "route-a", amount_minor: 66 },
      { recipient_id: "route-b", amount_minor: 66 },
      { recipient_id: "route-c", amount_minor: 66 },
    ]);
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_entries").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

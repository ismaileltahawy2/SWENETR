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

const migration = readFileSync(join(import.meta.dir, "../migrations/0280_commission_destination_policy_snapshot.sql"), "utf8");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      customer_user_id TEXT,
      idempotency_key TEXT,
      commission_snapshot_required INTEGER
    );
    CREATE TABLE commission_pending_vault (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      commission_total_minor INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
  `);
  db.exec(migration);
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
    )).toThrow(/complete conserved V2 destination plan/);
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
    )).toThrow(/complete conserved V2 destination plan/);
  } finally {
    db.close();
  }
});

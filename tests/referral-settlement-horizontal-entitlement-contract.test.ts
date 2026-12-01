import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const writer = readFileSync(new URL("../src/lib/commerce/referral-settlement-writer.ts", import.meta.url), "utf8");
const entitlementMigration = readFileSync(new URL("../migrations/0174_stockout_horizontal_entitlement_epoch_cap.sql", import.meta.url), "utf8");
const commitGuardMigration = readFileSync(new URL("../migrations/0178_horizontal_entitlement_required_for_settlement_commit.sql", import.meta.url), "utf8");

test("settlement writer derives exactly one durable horizontal entitlement per transaction beneficiary", () => {
  expect(writer).toContain("const horizontalEntitlements:");
  expect(writer).toContain("attribution.routeParticipants.filter(");
  expect(writer).toContain("participant.originalMerchantId === beneficiaryId");
  expect(writer).toContain("if (sourceParticipants.length !== 1) return null;");
  for (const field of [
    "source_product_id: participant.sourceProductId",
    "canonical_product_id: participant.canonicalProductId",
    "restock_epoch: participant.sourceRestockEpoch",
    "route_id: participant.legacyRouteId",
    "chain_id: participant.chainId",
    "hop_id: participant.hopId",
    "order_snapshot_id: participant.orderSnapshotId",
    "fulfillment_evidence_id: participant.fulfillmentEvidenceId",
  ]) {
    expect(writer).toContain(field);
  }
});

test("settlement readback compares the complete durable entitlement identity", () => {
  const queryStart = writer.indexOf("FROM stockout_horizontal_entitlements WHERE allocation_id=?");
  expect(queryStart).toBeGreaterThan(-1);
  const query = writer.slice(Math.max(0, queryStart - 1000), queryStart + 120);
  for (const field of [
    "reward_id", "allocation_id", "order_id", "beneficiary_merchant_id",
    "source_product_id", "canonical_product_id", "restock_epoch", "route_id",
    "chain_id", "hop_id", "order_snapshot_id", "fulfillment_evidence_id",
  ]) {
    expect(query).toContain(field);
  }
  expect(writer).toContain("sameRows(horizontalEntitlements.results ?? [], expected.horizontalEntitlements");
});

test("the reward insert trigger materializes the epoch cap before settlement commit", () => {
  expect(entitlementMigration).toContain("CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_record_horizontal_entitlement");
  expect(entitlementMigration).toContain("AFTER INSERT ON transaction_referral_rewards");
  expect(entitlementMigration).toContain("INSERT INTO stockout_horizontal_entitlements");
  expect(entitlementMigration).toContain("COUNT(*) FROM stockout_horizontal_entitlements existing");
  expect(commitGuardMigration).toContain("CREATE TRIGGER IF NOT EXISTS trg_referral_settlement_requires_horizontal_entitlements");
  expect(commitGuardMigration).toContain("BEFORE UPDATE OF status ON commission_referral_settlements");
  expect(commitGuardMigration).toContain("NEW.status='committed'");
});

test("settlement writer inserts rewards before its final commit statement", () => {
  const rewards = writer.indexOf('addBulk("transaction_referral_rewards"');
  const audit = writer.indexOf("INSERT INTO commission_referral_settlement_audit_events");
  const commit = writer.indexOf("UPDATE commission_referral_settlements");
  expect(rewards).toBeGreaterThan(-1);
  expect(audit).toBeGreaterThan(rewards);
  expect(commit).toBeGreaterThan(audit);
});

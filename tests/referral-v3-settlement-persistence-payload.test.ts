import { expect, test } from "bun:test";
import { buildReferralV3SettlementPersistencePayload } from "../src/lib/commerce/referral-v3-settlement-persistence-payload";

const POLICY = "referral-channel-v3-sole-available-mechanism-transfer" as const;
const TREE_RULE = "registration-tree-v2-parent-double-child";

test("V3 persistence payload preserves independent original source attribution and immutable plan digest", async () => {
  const payload = await buildReferralV3SettlementPersistencePayload({
    settlementId: "referral-v3-settlement:allocation-a",
    preparedByUserId: "actor-a",
    enrollmentId: "enrollment-a",
    evidenceSnapshotId: "evidence-a",
    evidenceSnapshotSha256: "a".repeat(64),
    reserveId: "reserve-a",
    allocationId: "allocation-a",
    orderId: "order-a",
    currency: "EGP",
    policyVersion: POLICY,
    treeWeightingRuleVersion: "registration-tree-v2-parent-double-child",
    minorPools: { vertical: 70, horizontal: 30 },
    tahawyPools: { vertical: 25n, horizontal: 75n },
    minorPlan: {
      ruleVersion: POLICY,
      treeWeightingRuleVersion: TREE_RULE,
      orderId: "order-a",
      totalInputMinor: 100,
      totalAccountedMinor: 100,
      poolTransfers: [{ sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 70 }],
      lines: [
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-b", disposition: "reward", dispositionReason: "eligible_beneficiary", amountMinor: 40, depthFromRoot: null },
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-c", disposition: "reward", dispositionReason: "eligible_beneficiary", amountMinor: 60, depthFromRoot: null },
      ],
    },
    tahawyPlan: {
      ruleVersion: POLICY,
      treeWeightingRuleVersion: TREE_RULE,
      orderId: "order-a",
      totalInputTahawy: "100",
      totalAccountedTahawy: "100",
      poolTransfers: [{ sourceMechanism: "vertical", destinationMechanism: "horizontal", amountTahawy: "25" }],
      lines: [
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-b", disposition: "reward", dispositionReason: "eligible_beneficiary", amountTahawy: "60", depthFromRoot: null },
        { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-c", disposition: "reward", dispositionReason: "eligible_beneficiary", amountTahawy: "40", depthFromRoot: null },
      ],
    },
  });

  expect(payload.settlement.id).toBe("referral-v3-settlement:allocation-a");
  expect(payload.settlement.idempotencyKey).toBe("referral-v3-settlement:allocation-a");
  expect(payload.settlement.preparedByUserId).toBe("actor-a");
  expect(JSON.parse(payload.settlement.planJson).preparedByUserId).toBe("actor-a");
  expect(payload.settlement.planSha256).toMatch(/^[0-9a-f]{64}$/);
  expect(payload.transfers).toEqual([{
    id: "referral-v3-transfer:referral-v3-settlement:allocation-a:vertical",
    settlementId: "referral-v3-settlement:allocation-a",
    sourceMechanism: "vertical",
    destinationMechanism: "horizontal",
    amountMinor: 70,
    amountTahawy: "25",
    idempotencyKey: "referral-v3-transfer:referral-v3-settlement:allocation-a:vertical",
  }]);
  expect(payload.lines).toHaveLength(4);
  expect(payload.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(100);
  expect(payload.lines.reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(100n);
  expect(payload.lines.filter((line) => line.sourceMechanismMinor === "vertical")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(70);
  expect(payload.lines.filter((line) => line.sourceMechanismMinor === "horizontal")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(30);
  expect(payload.lines.filter((line) => line.sourceMechanismTahawy === "vertical")
    .reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(25n);
  expect(payload.lines.filter((line) => line.sourceMechanismTahawy === "horizontal")
    .reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(75n);
});

test("V3 persistence payload rejects mismatched minor and TAHAWY transfer directions", async () => {
  await expect(buildReferralV3SettlementPersistencePayload({
    settlementId: "referral-v3-settlement:allocation-a",
    preparedByUserId: "actor-a",
    enrollmentId: "enrollment-a",
    evidenceSnapshotId: "evidence-a",
    evidenceSnapshotSha256: "a".repeat(64),
    reserveId: "reserve-a",
    allocationId: "allocation-a",
    orderId: "order-a",
    currency: "EGP",
    policyVersion: POLICY,
    treeWeightingRuleVersion: "registration-tree-v2-parent-double-child",
    minorPools: { vertical: 70, horizontal: 30 },
    tahawyPools: { vertical: 25n, horizontal: 75n },
    minorPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", totalInputMinor: 100, totalAccountedMinor: 100,
      poolTransfers: [{ sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 70 }],
      lines: [{ mechanism: "horizontal", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountMinor: 100, depthFromRoot: null }],
    },
    tahawyPlan: {
      ruleVersion: POLICY, treeWeightingRuleVersion: TREE_RULE, orderId: "order-a", totalInputTahawy: "100", totalAccountedTahawy: "100",
      poolTransfers: [{ sourceMechanism: "horizontal", destinationMechanism: "vertical", amountTahawy: "75" }],
      lines: [{ mechanism: "vertical", subpath: null, recipientId: null, disposition: "held", dispositionReason: "evidence_unverified", amountTahawy: "100", depthFromRoot: null }],
    },
  })).rejects.toThrow(/transfer directions must match/);
});

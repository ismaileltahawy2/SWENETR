import { expect, test } from "bun:test";
import { buildReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";
import { buildReferralTreeTahawyPlan } from "../src/lib/commerce/referral-settlement-tahawy";
import { materializeReferralSettlementBatch } from "../src/lib/commerce/referral-settlement-materializer";
import { createReferralSettlementReadbackVerifier } from "../src/lib/commerce/referral-settlement-readback";
import type { D1SessionLike } from "../src/lib/commerce/referral-settlement-atomic-batch";
import type { ReferralSettlementAttributionSnapshot } from "../src/lib/commerce/referral-settlement-snapshot";

function makeMaterialization() {
  const snapshot: ReferralSettlementAttributionSnapshot = {
    schemaVersion: 2,
    allocationId: "allocation-readback",
    orderId: "order-readback",
    reserveId: "reserve-readback",
    currency: "EGP",
    ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    sellerMerchantId: "merchant-readback",
    merchantAncestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    merchantAncestries: [{
      merchantId: "merchant-readback",
      userIds: [],
      edgeIds: [],
      ruleVersions: [],
    }],
    transactionReferral: {
      merchantIds: [],
      beneficiaryMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
    },
  };
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 10,
    referralTreeShareMinor: 5,
    transactionReferralShareMinor: 5,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [{ merchantId: "merchant-readback", rootToLeafUserIds: [] }],
    verifiedEligibleMerchantIds: [],
  });
  const treeTahawyPlan = buildReferralTreeTahawyPlan({
    poolTahawy: 500_000_000n,
    plan,
    snapshot,
  });
  const db = { prepare: () => ({ bind: () => ({}) as never }) };
  return materializeReferralSettlementBatch({
    db,
    snapshot,
    plan,
    treeTahawyPlan,
    referralTreeShareTahawy: "500000000",
    customerUserId: null,
    actorUserId: "merchant-readback",
    committedAt: "2026-11-04 00:30:00",
  });
}

function makeSession(materialization: ReturnType<typeof makeMaterialization>, reserveStatus = "reserved", committedAt = materialization.expected.committedAt) {
  const expected = materialization.expected;
  const reserveId = "reserve-readback";
  const session = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async first<T>() {
              if (sql.includes("FROM commission_referral_settlements WHERE allocation_id")) {
                return {
                  id: materialization.identity.settlementId,
                  allocation_id: materialization.identity.allocationId,
                  order_id: materialization.identity.orderId,
                  reserve_id: reserveId,
                  idempotency_key: materialization.identity.idempotencyKey,
                  currency: "EGP",
                  attribution_snapshot: expected.attributionSnapshotJson,
                  status: "committed",
                  committed_at: committedAt,
                } as T;
              }
              if (sql.includes("FROM commission_reserves WHERE id")) {
                return {
                  id: reserveId,
                  allocation_id: materialization.identity.allocationId,
                  bucket_key: "referral",
                  reason: "held_for_review",
                  status: reserveStatus,
                  amount_minor: expected.referralPoolMinor,
                  currency: "EGP",
                } as T;
              }
              if (sql.includes("FROM commission_referral_reserve_balances WHERE reserve_id")) {
                return {
                  reserve_id: reserveId,
                  gross_minor: expected.referralPoolMinor,
                  consumed_minor: expected.referralPoolMinor,
                  pending_minor: 0,
                } as T;
              }
              if (sql.includes("FROM orders WHERE id")) {
                return {
                  id: materialization.identity.orderId,
                  status: "fulfilled",
                  merchant_id: expected.actorUserId,
                } as T;
              }
              if (sql.startsWith("SELECT id,settlement_id,allocation_id,order_id,actor_user_id")) {
                return {
                  id: expected.auditId,
                  settlement_id: materialization.identity.settlementId,
                  allocation_id: materialization.identity.allocationId,
                  order_id: materialization.identity.orderId,
                  actor_user_id: expected.actorUserId,
                  action: "committed",
                  from_status: "preparing",
                  to_status: "committed",
                  idempotency_key: materialization.identity.idempotencyKey,
                  created_at: committedAt,
                } as T;
              }
              if (sql.includes("AS audit_count")) {
                return {
                  audit_count: 1,
                  reclassification_count: expected.reclassifications.length,
                  reclassification_total: expected.referralPoolMinor,
                  tree_reward_count: expected.treeRewards.length,
                  transaction_reward_count: expected.transactionRewards.length,
                  budget_surplus_count: expected.budgetSurplus.length,
                  budget_surplus_tahawy_count: expected.budgetSurplusTahawy.length,
                  tree_path_count: expected.treePathRows.length,
                  route_role_count: expected.routeRoleRows.length,
                } as T;
              }
              if (sql.includes("FROM commission_reserve_reclassifications WHERE id")) {
                const item = expected.reclassifications.find((row) => row.id === values[0]);
                return item ? {
                  id: item.id,
                  settlement_id: materialization.identity.settlementId,
                  allocation_id: materialization.identity.allocationId,
                  reserve_id: reserveId,
                  component_key: item.componentKey,
                  destination_kind: item.destinationKind,
                  destination_id: item.destinationId,
                  amount_minor: item.amountMinor,
                  currency: item.currency,
                  idempotency_key: item.idempotencyKey,
                } as T : null;
              }
              if (sql.includes("FROM budget_surplus_entries WHERE id")) {
                const item = expected.budgetSurplus.find((row) => row.id === values[0]);
                return item ? {
                  id: item.id,
                  allocation_id: materialization.identity.allocationId,
                  bucket_key: "referral",
                  amount_minor: item.amountMinor,
                  currency: item.currency,
                  reason: item.reason,
                  idempotency_key: item.idempotencyKey,
                } as T : null;
              }
              if (sql.includes("FROM budget_surplus_tahawy_entries WHERE id")) {
                const item = expected.budgetSurplusTahawy.find((row) => row.id === values[0]);
                return item ? {
                  id: item.id,
                  allocation_id: materialization.identity.allocationId,
                  component_key: item.componentKey,
                  amount_tahawy: item.amountTahawy,
                  currency: item.currency,
                  reason: item.reason,
                  idempotency_key: item.idempotencyKey,
                } as T : null;
              }
              return null;
            },
          };
        },
      };
    },
  };
  return session as unknown as D1SessionLike;
}

test("first-primary readback proves the committed header, audit, exact reclassifications, and still-held reserve", async () => {
  const materialization = makeMaterialization();
  const verify = createReferralSettlementReadbackVerifier(materialization);
  expect(await verify(
    makeSession(materialization),
    materialization.identity,
  )).toBe(true);
});

test("committed settlement replay verifies the original header/audit timestamp, not the retry timestamp", async () => {
  const materialization = makeMaterialization();
  const verify = createReferralSettlementReadbackVerifier(materialization);
  expect(await verify(
    makeSession(materialization, "reserved", "2026-11-03 23:59:59"),
    materialization.identity,
  )).toBe(true);
});

test("first-primary readback fails closed if the referral reserve is no longer held", async () => {
  const materialization = makeMaterialization();
  const verify = createReferralSettlementReadbackVerifier(materialization);
  expect(await verify(
    makeSession(materialization, "released"),
    materialization.identity,
  )).toBe(false);
});

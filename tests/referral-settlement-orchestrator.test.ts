import { expect, test } from "bun:test";
import {
  settleFulfilledReferralAllocation,
  type ReferralSettlementDatabase,
} from "../src/lib/commerce/referral-settlement-orchestrator";

function makeDatabase(input: {
  order?: { id: string; merchant_id: string | null; customer_user_id: string | null; status: string } | null;
  existing?: {
    id: string;
    allocation_id: string;
    order_id: string;
    idempotency_key: string;
    status: string;
    committed_at: string | null;
  } | null;
}) {
  const calls: string[] = [];
  const db: ReferralSettlementDatabase = {
    prepare() {
      return {
        bind() { return this; },
        async first<T>() { return null as T | null; },
        async all<T>() { return { results: [] as T[] }; },
      };
    },
    async batch() {
      throw new Error("orchestrator gate test must not execute a settlement batch");
    },
    withSession() {
      return {
        prepare(sql: string) {
          return {
            bind() {
              return {
                async first<T>() {
                  calls.push(sql);
                  if (sql.includes("SELECT id,merchant_id,customer_user_id,status FROM orders")) {
                    return (input.order ?? null) as T | null;
                  }
                  if (sql.includes("SELECT id,allocation_id,order_id,idempotency_key,status,committed_at")) {
                    return (input.existing ?? null) as T | null;
                  }
                  return null;
                },
                async all<T>() {
                  calls.push(sql);
                  return { results: [] as T[] };
                },
              };
            },
          };
        },
        async batch() {
          throw new Error("orchestrator gate test must not execute a settlement batch");
        },
      };
    },
  };
  return { db, calls };
}

const fulfilledOrder = {
  id: "order-orchestrator",
  merchant_id: "merchant-authenticated",
  customer_user_id: "customer-account",
  status: "fulfilled",
};

test("orchestrator refuses an actor that is not the fulfilled order merchant", async () => {
  const { db, calls } = makeDatabase({ order: fulfilledOrder });
  const result = await settleFulfilledReferralAllocation({
    db,
    allocationId: "allocation-orchestrator",
    actorUserId: "different-merchant",
  });
  expect(result).toEqual({
    status: "conflict",
    reason: "allocation_not_fulfilled_by_authenticated_merchant",
  });
  expect(calls).toHaveLength(1);
});

test("orchestrator does not retry or overwrite an existing preparing settlement header", async () => {
  const allocationId = "allocation-orchestrator";
  const { db, calls } = makeDatabase({
    order: fulfilledOrder,
    existing: {
      id: JSON.stringify(["referral-settlement", allocationId]),
      allocation_id: allocationId,
      order_id: fulfilledOrder.id,
      idempotency_key: "referral-settlement:v1:" + allocationId,
      status: "preparing",
      committed_at: null,
    },
  });
  const result = await settleFulfilledReferralAllocation({
    db,
    allocationId,
    actorUserId: "merchant-authenticated",
  });
  expect(result).toEqual({
    status: "pending",
    reason: "existing_preparing_settlement_requires_reconciliation",
  });
  expect(calls).toHaveLength(2);
});

test("orchestrator fails closed when the exact order is not fulfilled", async () => {
  const { db, calls } = makeDatabase({
    order: { ...fulfilledOrder, status: "accepted" },
  });
  const result = await settleFulfilledReferralAllocation({
    db,
    allocationId: "allocation-orchestrator",
    actorUserId: "merchant-authenticated",
  });
  expect(result.status).toBe("conflict");
  expect(calls).toHaveLength(1);
});

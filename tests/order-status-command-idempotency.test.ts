import { expect, test } from "bun:test";
import { acceptMerchantOrderAtomically } from "../src/lib/api/order-acceptance.functions";
import { cancelMerchantOrderAtomically } from "../src/lib/api/order-cancellation.functions";

function replayDatabase(expectedOrderId: string, expectedMerchantId: string) {
  return {
    batch: async () => [{ meta: { changes: 0 } }],
    prepare: (sql: string) => ({
      bind: (...values: unknown[]) => ({
        first: async () => {
          if (!sql.includes("JOIN order_events")
            || !sql.includes("o.status='accepted'") && !sql.includes("o.status='cancelled'")
            || !sql.includes("e.actor_user_id=?")) {
            throw new Error("Replay query must bind the terminal status and original actor event");
          }
          const [orderId, merchantId, actorId] = values;
          return orderId === expectedOrderId
            && merchantId === expectedMerchantId
            && actorId === expectedMerchantId
            ? { matched: 1 }
            : null;
        },
      }),
    }),
  };
}

test("acceptance retry succeeds only when the same merchant has a persisted accepted event", async () => {
  const sameActor = replayDatabase("order-1", "merchant-1");
  const differentOrMissingActor = replayDatabase("order-1", "merchant-2");

  await expect(
    acceptMerchantOrderAtomically(sameActor as never, "order-1", "merchant-1", "retry"),
  ).resolves.toBe(true);
  await expect(
    acceptMerchantOrderAtomically(differentOrMissingActor as never, "order-1", "merchant-1", "retry"),
  ).resolves.toBe(false);
});

test("cancellation retry succeeds only when the same merchant has a persisted cancelled event", async () => {
  const sameActor = replayDatabase("order-1", "merchant-1");
  const differentOrMissingActor = replayDatabase("order-1", "merchant-2");

  await expect(
    cancelMerchantOrderAtomically(sameActor as never, "order-1", "merchant-1", "retry"),
  ).resolves.toBe(true);
  await expect(
    cancelMerchantOrderAtomically(differentOrMissingActor as never, "order-1", "merchant-1", "retry"),
  ).resolves.toBe(false);
});

test("a successful first transition returns without running the replay lookup", async () => {
  const db = {
    batch: async () => [{ meta: { changes: 1 } }],
    prepare: () => {
      throw new Error("Replay lookup must not run after a successful transition");
    },
  };

  await expect(
    acceptMerchantOrderAtomically(db as never, "order-1", "merchant-1", "first attempt"),
  ).resolves.toBe(true);
  await expect(
    cancelMerchantOrderAtomically(db as never, "order-1", "merchant-1", "first attempt"),
  ).resolves.toBe(true);
});

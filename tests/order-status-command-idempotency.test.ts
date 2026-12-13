import { expect, test } from "bun:test";
import { acceptMerchantOrderAtomically } from "../src/lib/api/order-acceptance.functions";
import { cancelMerchantOrderAtomically } from "../src/lib/api/order-cancellation.functions";

function replayDatabase(
  expectedOrderId: string,
  expectedMerchantId: string,
  replayReads: boolean[],
  batchMode: "success" | "no-change" | "throw" = "no-change",
) {
  let readIndex = 0;
  return {
    batch: async (statements: unknown[]) => {
      if (batchMode === "throw") throw new Error("injected competing request");
      const changed = batchMode === "success";
      // Acceptance commits [order,event,guard]; cancellation commits
      // [order,stock,event,journey,journal,guard]. Mirror D1's full result array.
      const changes = statements.length === 3
        ? [changed ? 1 : 0, changed ? 1 : 0, 0]
        : statements.length === 6
          ? [changed ? 1 : 0, changed ? 1 : 0, changed ? 1 : 0, 0, 0, 0]
          : statements.map(() => 0);
      return changes.map((count) => ({success:true,meta:{changes:count}}));
    },
    prepare: (sql: string) => {
      let values: unknown[] = [];
      const statement = {
        bind: (...next: unknown[]) => {
          values = next;
          return statement;
        },
        run: async () => ({ success: true, meta: { changes: 1 } }),
        first: async () => {
          if (sql.includes("FROM rate_limits")) return { attempt_count: 1 };
          if (!sql.includes("JOIN order_events")
            || (!sql.includes("o.status='accepted'") && !sql.includes("o.status='cancelled'"))
            || !sql.includes("e.actor_user_id=?")) {
            throw new Error("Replay query must bind terminal state and original actor event");
          }
          const [orderId, merchantId, actorId] = values;
          const identityMatches = orderId === expectedOrderId
            && merchantId === expectedMerchantId
            && actorId === expectedMerchantId;
          const matched = identityMatches && replayReads[readIndex] === true;
          readIndex += 1;
          return matched ? { matched: 1 } : null;
        },
      };
      return statement;
    },
  };
}

test("acceptance retry succeeds only for the persisted original merchant event", async () => {
  await expect(
    acceptMerchantOrderAtomically(
      replayDatabase("order-1", "merchant-1", [true]) as never,
      "order-1", "merchant-1", "retry",
      "192.0.2.10",
    ),
  ).resolves.toBe(true);
  await expect(
    acceptMerchantOrderAtomically(
      replayDatabase("order-1", "merchant-2", [false, false]) as never,
      "order-1", "merchant-1", "retry",
      "192.0.2.10",
    ),
  ).resolves.toBe(false);
});

test("cancellation retry succeeds only for the persisted original merchant event", async () => {
  await expect(
    cancelMerchantOrderAtomically(
      replayDatabase("order-1", "merchant-1", [true]) as never,
      "order-1", "merchant-1", "retry",
      "192.0.2.10",
    ),
  ).resolves.toBe(true);
  await expect(
    cancelMerchantOrderAtomically(
      replayDatabase("order-1", "merchant-2", [false, false]) as never,
      "order-1", "merchant-1", "retry",
      "192.0.2.10",
    ),
  ).resolves.toBe(false);
});

test("first acceptance and cancellation transitions return without a replay event", async () => {
  await expect(
    acceptMerchantOrderAtomically(
      replayDatabase("order-1", "merchant-1", [false], "success") as never,
      "order-1", "merchant-1", "first attempt",
      "192.0.2.10",
    ),
  ).resolves.toBe(true);
  await expect(
    cancelMerchantOrderAtomically(
      replayDatabase("order-1", "merchant-1", [false], "success") as never,
      "order-1", "merchant-1", "first attempt",
      "192.0.2.10",
    ),
  ).resolves.toBe(true);
});

test("a competing identical request committed during the batch is recognized after rollback", async () => {
  await expect(
    acceptMerchantOrderAtomically(
      replayDatabase("order-1", "merchant-1", [false, true], "throw") as never,
      "order-1", "merchant-1", "concurrent retry",
      "192.0.2.10",
    ),
  ).resolves.toBe(true);
  await expect(
    cancelMerchantOrderAtomically(
      replayDatabase("order-1", "merchant-1", [false, true], "throw") as never,
      "order-1", "merchant-1", "concurrent retry",
      "192.0.2.10",
    ),
  ).resolves.toBe(true);
});

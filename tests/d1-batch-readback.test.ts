import { expect, test } from "bun:test";
import { executeD1BatchWithReadback } from "../src/lib/commerce/d1-batch-readback";

test("reconciles a D1 batch that commits durably and then loses its acknowledgement", async () => {
  const durable = { routeCount: 0, notificationCount: 0, terminalStatus: "created" };
  const outcome = await executeD1BatchWithReadback(
    async () => {
      durable.routeCount = 1;
      durable.notificationCount = 2;
      durable.terminalStatus = "restock_notified";
      throw new Error("simulated D1 batch acknowledgement loss after commit");
    },
    async () => ({ ...durable }),
  );

  expect(outcome).toEqual({
    kind: "readback",
    value: { routeCount: 1, notificationCount: 2, terminalStatus: "restock_notified" },
  });
});

test("returns the batch result when D1 acknowledges normally without an unnecessary readback", async () => {
  let readBackCalls = 0;
  const outcome = await executeD1BatchWithReadback(
    async () => [{ meta: { changes: 1 } }],
    async () => {
      readBackCalls += 1;
      return null;
    },
  );

  expect(outcome).toEqual({ kind: "batch", value: [{ meta: { changes: 1 } }] });
  expect(readBackCalls).toBe(0);
});

test("returns an empty readback after a batch rejection before any durable commit", async () => {
  const durable = { routeCount: 0 };
  const outcome = await executeD1BatchWithReadback(
    async () => { throw new Error("simulated pre-commit failure"); },
    async () => ({ ...durable }),
  );

  expect(outcome).toEqual({ kind: "readback", value: { routeCount: 0 } });
});

test("fails closed when both the D1 batch and its durable readback fail", async () => {
  const outcome = await executeD1BatchWithReadback(
    async () => { throw new Error("batch transport failure"); },
    async () => { throw new Error("primary readback unavailable"); },
  );

  expect(outcome).toEqual({ kind: "unavailable" });
});

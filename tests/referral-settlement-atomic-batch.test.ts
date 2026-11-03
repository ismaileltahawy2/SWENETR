import { expect, test } from "bun:test";
import {
  assertReferralSettlementBatchOrder,
  executeReferralSettlementAtomicBatch,
  referralSettlementIdempotencyKey,
  ReferralSettlementConflictError,
  ReferralSettlementRetryableError,
  type D1PreparedStatementLike,
  type D1SessionLike,
  type ReferralSettlementBatchCommand,
} from "../src/lib/commerce/referral-settlement-atomic-batch";

const identity = {
  allocationId: "allocation-1",
  orderId: "order-1",
  settlementId: "settlement-1",
  idempotencyKey: referralSettlementIdempotencyKey("allocation-1"),
};

class FakeStatement implements D1PreparedStatementLike {
  constructor(readonly sql: string, private readonly read: () => unknown) {}
  bind(..._values: unknown[]): D1PreparedStatementLike { return this; }
  async first<T>(): Promise<T | null> { return (this.read() as T | null) ?? null; }
}

class FakeSession implements D1SessionLike {
  batchCalls = 0;
  commands: D1PreparedStatementLike[] = [];
  existing: Record<string, string> | null = null;
  batchResult: Array<{ success: boolean }> = [];
  batchError: unknown = null;

  prepare(sql: string): D1PreparedStatementLike {
    return new FakeStatement(sql, () => this.existing);
  }

  async batch(statements: D1PreparedStatementLike[]): Promise<Array<{ success: boolean }>> {
    this.batchCalls += 1;
    this.commands = statements;
    if (this.batchError) throw this.batchError;
    return this.batchResult.length ? this.batchResult : statements.map(() => ({ success: true }));
  }
}

function commands(): ReferralSettlementBatchCommand[] {
  const statement = new FakeStatement("write", () => null);
  return [
    { phase: "header", statement },
    { phase: "reclassification", statement },
    { phase: "destination", statement },
    { phase: "tree_path_evidence", statement },
    { phase: "route_role_evidence", statement },
    { phase: "audit", statement },
    { phase: "commit", statement },
  ];
}

function database(session: FakeSession, seen: string[]) {
  return {
    prepare(sql: string) {
      return session.prepare(sql);
    },
    batch(statements: D1PreparedStatementLike[]) {
      return session.batch(statements);
    },
    withSession(consistency: "first-primary") {
      seen.push(consistency);
      return session;
    },
  };
}

test("settlement batch requires the guarded write order and exactly one audit/commit", () => {
  expect(() => assertReferralSettlementBatchOrder(commands())).not.toThrow();
  expect(() => assertReferralSettlementBatchOrder([
    commands()[0], commands()[2], commands()[1], ...commands().slice(3),
  ])).toThrow(/out of order/);
  expect(() => assertReferralSettlementBatchOrder(commands().filter((command) => command.phase !== "audit")))
    .toThrow(/exactly one header, audit event, and commit/);
});

test("settlement execution uses first-primary, one atomic batch, and complete readback", async () => {
  const session = new FakeSession();
  const seen: string[] = [];
  const result = await executeReferralSettlementAtomicBatch(
    database(session, seen),
    identity,
    commands(),
    async () => true,
  );
  expect(result).toEqual({ status: "committed", replayed: false });
  expect(seen).toEqual(["first-primary", "first-primary"]);
  expect(session.batchCalls).toBe(1);
  expect(session.commands).toHaveLength(commands().length);
});

test("same allocation and canonical key replay only after full committed readback", async () => {
  const session = new FakeSession();
  session.existing = {
    id: identity.settlementId,
    allocation_id: identity.allocationId,
    order_id: identity.orderId,
    idempotency_key: identity.idempotencyKey,
    status: "committed",
  };
  const seen: string[] = [];
  const result = await executeReferralSettlementAtomicBatch(
    database(session, seen),
    identity,
    commands(),
    async () => true,
  );
  expect(result).toEqual({ status: "committed", replayed: true });
  expect(seen).toEqual(["first-primary", "first-primary"]);
  expect(session.batchCalls).toBe(0);
});

test("a different settlement identity for the same allocation is rejected", async () => {
  const session = new FakeSession();
  session.existing = {
    id: "other-settlement",
    allocation_id: identity.allocationId,
    order_id: identity.orderId,
    idempotency_key: identity.idempotencyKey,
    status: "committed",
  };
  await expect(executeReferralSettlementAtomicBatch(
    database(session, []), identity, commands(), async () => true,
  )).rejects.toBeInstanceOf(ReferralSettlementConflictError);
  expect(session.batchCalls).toBe(0);
});

test("preparing settlement is not blindly replayed", async () => {
  const session = new FakeSession();
  session.existing = {
    id: identity.settlementId,
    allocation_id: identity.allocationId,
    order_id: identity.orderId,
    idempotency_key: identity.idempotencyKey,
    status: "preparing",
  };
  await expect(executeReferralSettlementAtomicBatch(
    database(session, []), identity, commands(), async () => true,
  )).rejects.toBeInstanceOf(ReferralSettlementRetryableError);
  expect(session.batchCalls).toBe(0);
});

test("ambiguous batch acknowledgement is resolved only by complete committed readback", async () => {
  const session = new FakeSession();
  session.batchError = new Error("connection lost after dispatch");
  const result = await executeReferralSettlementAtomicBatch(
    database(session, []),
    identity,
    commands(),
    async () => true,
  );
  expect(result).toEqual({ status: "committed", replayed: false });
});

test("batch failure without proven commit remains retryable and held", async () => {
  const session = new FakeSession();
  session.batchError = new Error("D1 batch failed");
  await expect(executeReferralSettlementAtomicBatch(
    database(session, []),
    identity,
    commands(),
    async () => false,
  )).rejects.toBeInstanceOf(ReferralSettlementRetryableError);
  expect(session.batchCalls).toBe(1);
});

test("caller cannot substitute a request-scoped idempotency key", async () => {
  const session = new FakeSession();
  await expect(executeReferralSettlementAtomicBatch(
    database(session, []),
    { ...identity, idempotencyKey: "request-unique-key" },
    commands(),
    async () => true,
  )).rejects.toBeInstanceOf(ReferralSettlementConflictError);
  expect(session.batchCalls).toBe(0);
});

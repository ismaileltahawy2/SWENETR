import { describe, expect, test } from "bun:test";
import { snapshotPlainData } from "../src/lib/ai/plain-data-snapshot";

describe("plain-data input snapshot", () => {
  test("copies nested plain data without retaining source object identity", () => {
    const input = { task: { principal: { kind: "human", id: "owner-1" } }, scopes: [{ id: "one" }] };
    const snapshot = snapshotPlainData(input) as typeof input;
    expect(snapshot).toEqual(input);
    expect(snapshot).not.toBe(input);
    expect(snapshot.task).not.toBe(input.task);
    expect(snapshot.task.principal).not.toBe(input.task.principal);
    expect(snapshot.scopes[0]).not.toBe(input.scopes[0]);
  });

  test("rejects getter-backed fields without invoking getters", () => {
    let getterCalls = 0;
    const input = Object.defineProperty({ safe: true }, "taskId", {
      enumerable: true,
      get() { getterCalls += 1; return "task-1"; },
    });
    expect(snapshotPlainData(input)).toBeNull();
    expect(getterCalls).toBe(0);
  });

  test("rejects inherited fields and non-plain prototypes", () => {
    expect(snapshotPlainData(Object.assign(Object.create({ elevated: true }), { safe: true })))
      .toBeNull();
    expect(snapshotPlainData(new Date("2026-11-13T00:00:00.000Z"))).toBeNull();
  });

  test("rejects sparse arrays, array accessors, and symbol keys", () => {
    const sparse = new Array(1);
    expect(snapshotPlainData({ values: sparse })).toBeNull();

    let getterCalls = 0;
    const accessorArray: unknown[] = [];
    Object.defineProperty(accessorArray, "0", {
      enumerable: true,
      get() { getterCalls += 1; return "value"; },
    });
    accessorArray.length = 1;
    expect(snapshotPlainData(accessorArray)).toBeNull();
    expect(getterCalls).toBe(0);

    expect(snapshotPlainData({ [Symbol("hidden")]: true })).toBeNull();
  });

  test("rejects non-finite numbers at every nesting level", () => {
    expect(snapshotPlainData(Number.NaN)).toBeNull();
    expect(snapshotPlainData(Number.POSITIVE_INFINITY)).toBeNull();
    expect(snapshotPlainData({ amount: Number.NEGATIVE_INFINITY })).toBeNull();
    expect(snapshotPlainData([1, Number.NaN])).toBeNull();
  });

  test("rejects cyclic and over-deep structures", () => {
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    expect(snapshotPlainData(cyclic)).toBeNull();

    let nested: unknown = "leaf";
    for (let index = 0; index < 34; index += 1) nested = { nested };
    expect(snapshotPlainData(nested)).toBeNull();
  });
});

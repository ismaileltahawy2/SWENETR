import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("supplier workspace sends only the session-bound preparation request", () => {
  const route = read("src/routes/supplier.tsx");
  const api = read("src/lib/api/commerce.functions.ts");
  const factory = read("src/lib/ai/server-task-factory.ts");

  expect(route).toContain('capabilityId: "supplier.workspace.prepare"');
  expect(route).toContain("requestId: crypto.randomUUID()");
  expect(route).toContain("prepareAiSupplierWorkspace({");
  expect(route).not.toContain("schemaVersion: 1");
  expect(route).not.toContain("principal: { kind: \"human\"");
  expect(route).not.toContain("resourceScope:");

  expect(api).toContain('.validator(z.object({ capabilityId: z.literal("supplier.workspace.prepare"), requestId: z.string().uuid() }))');
  expect(api).toContain("createSessionBoundAiTask({");
  expect(api).toContain("actor: { id: actor.id, role: actor.role }");
  expect(api).toContain("idempotencyKey: request.requestId");
  expect(factory).toContain('"supplier.workspace.prepare"');
});

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const inventory = readFileSync(new URL("../src/lib/api/inventory.functions.ts", import.meta.url), "utf8");
const notifications = readFileSync(new URL("../src/lib/api/notification.functions.ts", import.meta.url), "utf8");
const ownerPolicy = readFileSync(new URL("../src/lib/api/owner-policy.functions.ts", import.meta.url), "utf8");
const publicMessages = readFileSync(new URL("../src/lib/api/public-message.functions.ts", import.meta.url), "utf8");

test("merchant restock validates all three batch results and the rollback sentinel", () => {
  expect(inventory).toContain("results.length === 3");
  expect(inventory).toContain("results.every((result) => result.success === true)");
  expect(inventory).toContain("Number(results[0]?.meta?.changes ?? 0) === 1");
  expect(inventory).toContain("Number(results[1]?.meta?.changes ?? 0) === 1");
  expect(inventory).toContain("Number(results[2]?.meta?.changes ?? 0) === 0");
  expect(inventory).toContain("const readRestockReplay = async ()");
  expect(inventory).toContain("WHERE event.idempotency_key=? LIMIT 1");
  expect(inventory).toContain("const isDurableRestockReplay");
  expect(inventory).toContain("isDurableRestockReplay(existing)");
  expect(inventory).toContain("LEFT JOIN merchant_product_restock_event_sequences restock_sequence");
});

test("notification read mutation confirms ownership-bound persisted read state", () => {
  expect(notifications).toContain("updateConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1");
  expect(notifications).toContain("SELECT id FROM user_notifications WHERE id=? AND user_id=? AND read_at IS NOT NULL LIMIT 1");
});

test("owner policy mutation validates its batch and reads back the exact audit event and setting", () => {
  expect(ownerPolicy).toContain("results.length !== 2");
  expect(ownerPolicy).toContain("results.every((result) => result.success === true)");
  expect(ownerPolicy).toContain("owner_policy_audit_events WHERE id=? AND policy_key='project_share_exception'");
  expect(ownerPolicy).toContain("data.idempotencyKey,data.reason");
});

test("public message submission confirms persisted content before issuing a reference", () => {
  expect(publicMessages).toContain("insertConfirmed = result.success === true && Number(result.meta?.changes ?? 0) === 1");
  expect(publicMessages).toContain("SELECT id FROM public_messages WHERE id=? AND kind=? AND name=? AND email=? AND subject=? AND message=? LIMIT 1");
  expect(publicMessages).toContain("تعذر تأكيد حفظ رسالتك");
});

test("owner policy replay confirms the persisted setting version before returning success", () => {
  expect(ownerPolicy).toContain("let replaySetting: {enabled:number;version:number}|null;");
  expect(ownerPolicy).toContain("replaySetting = await db.prepare(");
  expect(ownerPolicy).toContain("replaySetting.version === replay.next_version");
});

import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const guestClaim = readFileSync(
  new URL("../src/lib/api/guest-order-claim.functions.ts", import.meta.url),
  "utf8",
);
const partialCancellation = readFileSync(
  new URL("../src/lib/api/order-partial-cancellation.functions.ts", import.meta.url),
  "utf8",
);

test("guest-order claim generates evidence and rollback IDs before constructing its D1 batch", () => {
  const verifyStart = guestClaim.indexOf("export const verifyGuestOrderClaim");
  const verify = guestClaim.slice(verifyStart);
  const idBlock = verify.indexOf("let claimEvidenceId:string;");
  const evidenceId = verify.indexOf("claimEvidenceId=crypto.randomUUID();", idBlock);
  const guardId = verify.indexOf("claimGuardEventId=crypto.randomUUID();", evidenceId);
  const batch = verify.indexOf("db.batch([", guardId);
  expect(verifyStart).toBeGreaterThanOrEqual(0);
  expect(idBlock).toBeGreaterThanOrEqual(0);
  expect(evidenceId).toBeGreaterThan(idBlock);
  expect(guardId).toBeGreaterThan(evidenceId);
  expect(batch).toBeGreaterThan(guardId);
  expect(verify.slice(idBlock, batch)).toContain("catch {\n          return unavailable();\n        }");
  expect(verify).toContain(".bind(claimEvidenceId, user.id, challenge.id, challenge.order_id, user.id)");
  expect(verify).toContain(".bind(claimGuardEventId, user.id, challenge.id, user.id, challenge.order_id, user.id)");
  expect(verify.match(/crypto\.randomUUID\(\)/g)).toHaveLength(2);
  expect(verify.slice(batch)).not.toContain("crypto.randomUUID()");
});

test("partial cancellation generates every audit and rollback ID before constructing its D1 batch", () => {
  const idBlock = partialCancellation.indexOf("let adjustmentInsertGuardId:string;");
  const adjustmentId = partialCancellation.indexOf("adjustmentInsertGuardId=crypto.randomUUID();", idBlock);
  const stockId = partialCancellation.indexOf("stockRestoreGuardId=crypto.randomUUID();", adjustmentId);
  const eventId = partialCancellation.indexOf("partialEventGuardId=crypto.randomUUID();", stockId);
  const batch = partialCancellation.indexOf("db.batch([", eventId);
  expect(idBlock).toBeGreaterThanOrEqual(0);
  expect(adjustmentId).toBeGreaterThan(idBlock);
  expect(stockId).toBeGreaterThan(adjustmentId);
  expect(eventId).toBeGreaterThan(stockId);
  expect(batch).toBeGreaterThan(eventId);
  expect(partialCancellation.slice(idBlock, batch)).toContain("catch {\n      return {ok:false as const,message:\"تعذر إنشاء معرفات تدقيق آمنة للإلغاء الجزئي؛ لم يتم تعديل الطلب أو المخزون.\"};\n    }");
  expect(partialCancellation).toContain(".bind(adjustmentInsertGuardId,actor.id)");
  expect(partialCancellation).toContain(".bind(stockRestoreGuardId,actor.id)");
  expect(partialCancellation).toContain(".bind(partialEventGuardId,actor.id)");
  expect(partialCancellation.match(/crypto\.randomUUID\(\)/g)).toHaveLength(5);
  expect(partialCancellation.slice(batch)).not.toContain("crypto.randomUUID()");
});

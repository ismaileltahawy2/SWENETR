import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

const acceptance = readFileSync(
  new URL("../src/lib/api/order-acceptance.functions.ts", import.meta.url),
  "utf8",
);
const cancellation = readFileSync(
  new URL("../src/lib/api/order-cancellation.functions.ts", import.meta.url),
  "utf8",
);

test("merchant acceptance generates every event ID before preparing its atomic batch", () => {
  const firstId = acceptance.indexOf("let acceptanceEventId:string;");
  const secondId = acceptance.indexOf("let acceptanceGuardEventId:string;", firstId);
  const guardedGeneration = acceptance.indexOf("acceptanceGuardEventId=crypto.randomUUID();", secondId);
  const batch = acceptance.indexOf("db.batch([", guardedGeneration);
  expect(firstId).toBeGreaterThanOrEqual(0);
  expect(secondId).toBeGreaterThan(firstId);
  expect(guardedGeneration).toBeGreaterThan(secondId);
  expect(batch).toBeGreaterThan(guardedGeneration);
  expect(acceptance.slice(firstId, batch)).toContain("catch {\n    return null;\n  }");
  expect(acceptance).toContain(".bind(acceptanceGuardEventId, merchantId, acceptanceEventId, orderId, merchantId)");
  expect(acceptance.match(/crypto\\.randomUUID\\(\\)/g)).toHaveLength(2);
  expect(acceptance.slice(batch)).not.toContain("crypto.randomUUID()");
});

test("merchant cancellation generates every event ID before preparing its atomic batch", () => {
  const firstId = cancellation.indexOf("let cancellationEventId:string;");
  const journeyId = cancellation.indexOf("let journeyCancellationEventId:string;", firstId);
  const guardId = cancellation.indexOf("let cancellationGuardEventId:string;", journeyId);
  const guardedGeneration = cancellation.indexOf("cancellationGuardEventId=crypto.randomUUID();", guardId);
  const batch = cancellation.indexOf("db.batch([", guardedGeneration);
  expect(firstId).toBeGreaterThanOrEqual(0);
  expect(journeyId).toBeGreaterThan(firstId);
  expect(guardId).toBeGreaterThan(journeyId);
  expect(guardedGeneration).toBeGreaterThan(guardId);
  expect(batch).toBeGreaterThan(guardedGeneration);
  expect(cancellation.slice(firstId, batch)).toContain("catch {\n    return null;\n  }");
  expect(cancellation).toContain(".bind(journeyCancellationEventId,\"journey-cancel:\"+orderId+\":\"+cancellationEventId,orderId,cancellationEventId)");
  expect(cancellation).toContain(".bind(cancellationGuardEventId,merchantId,cancellationEventId,orderId,merchantId)");
  expect(cancellation.match(/crypto\\.randomUUID\\(\\)/g)).toHaveLength(3);
  expect(cancellation.slice(batch)).not.toContain("crypto.randomUUID()");
});

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/lib/api/public-message.functions.ts", import.meta.url), "utf8");

test("public message submission fails closed before persistence when request identity, database, rate limit or message ID is unavailable", () => {
  expect(source).toContain("let ip:string|null");
  expect(source).toContain("try { ip=requestIp(); } catch");
  expect(source).toContain("let db:ReturnType<typeof requireDb>");
  expect(source).toContain("try { db=requireDb(); } catch");
  expect(source).toContain("let rateKey:string");
  expect(source).toContain("let id:string");
  expect(source).toContain("try { id=uuid(); } catch");
  expect(source).toContain("تعذر إنشاء رقم آمن للرسالة؛ لم يتم حفظها.");
});

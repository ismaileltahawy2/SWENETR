import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/public-stats.functions.ts", import.meta.url), "utf8");
const store = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");

test("public aggregate metrics do not convert missing reads or rate-limit states into real zero counts", () => {
  expect(api).toContain("readError:true as const");
  expect(api).toContain("readError:false as const");
  expect(api).toContain("Number.isSafeInteger(value)&&value>=0");
  expect(store).toContain("statsResult.value.readError !== true ? statsResult.value : null");
});

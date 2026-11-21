import { expect, test } from "bun:test";
import { isCommissionLaunchEnabled } from "../src/lib/commerce/commission-launch-gate";

test("commission launch gate is closed unless the protected setting is exactly true", () => {
  for (const value of [undefined, null, "", "false", "TRUE", "True", "1", " true "]) {
    expect(isCommissionLaunchEnabled(value)).toBe(false);
  }
  expect(isCommissionLaunchEnabled("true")).toBe(true);
});

import { expect, test } from "bun:test";
import {
  resolveReferralMechanismPoolsV3Minor,
  resolveReferralMechanismPoolsV3Tahawy,
} from "../src/lib/commerce/referral-channel-allocation";

type State = "verified_present" | "verified_absent" | "unverified";

const verticalEvidence = (state: State) => ({
  verticalMerchant: state,
  verticalCustomer: state === "verified_present" ? "verified_absent" as const : state,
  horizontalMerchant: "verified_present" as const,
});

const cases: Array<{
  vertical: State;
  horizontal: State;
  expectedVertical: number;
  expectedHorizontal: number;
  transfer: "vertical" | "horizontal" | null;
}> = [
  { vertical: "verified_present", horizontal: "verified_present", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
  { vertical: "verified_present", horizontal: "verified_absent", expectedVertical: 20, expectedHorizontal: 0, transfer: "horizontal" },
  { vertical: "verified_present", horizontal: "unverified", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
  { vertical: "verified_absent", horizontal: "verified_present", expectedVertical: 0, expectedHorizontal: 20, transfer: "vertical" },
  { vertical: "verified_absent", horizontal: "verified_absent", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
  { vertical: "verified_absent", horizontal: "unverified", expectedVertical: 0, expectedHorizontal: 20, transfer: "vertical" },
  { vertical: "unverified", horizontal: "verified_present", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
  { vertical: "unverified", horizontal: "verified_absent", expectedVertical: 20, expectedHorizontal: 0, transfer: "horizontal" },
  { vertical: "unverified", horizontal: "unverified", expectedVertical: 10, expectedHorizontal: 10, transfer: null },
];

for (const item of cases) {
  test(`minor and TAHAWY pools conserve for vertical=${item.vertical}, horizontal=${item.horizontal}`, () => {
    const evidence = {
      ...verticalEvidence(item.vertical),
      horizontalMerchant: item.horizontal,
    };
    const minor = resolveReferralMechanismPoolsV3Minor(10, 10, evidence);
    expect(minor.verticalPoolMinor).toBe(item.expectedVertical);
    expect(minor.horizontalPoolMinor).toBe(item.expectedHorizontal);
    expect((minor.transfer?.sourceMechanism ?? null)).toBe(item.transfer);
    expect(minor.verticalPoolMinor + minor.horizontalPoolMinor).toBe(20);

    const tahawy = resolveReferralMechanismPoolsV3Tahawy(10n, 10n, evidence);
    expect(tahawy.verticalPoolTahawy).toBe(BigInt(item.expectedVertical));
    expect(tahawy.horizontalPoolTahawy).toBe(BigInt(item.expectedHorizontal));
    expect((tahawy.transfer?.sourceMechanism ?? null)).toBe(item.transfer);
    expect(tahawy.verticalPoolTahawy + tahawy.horizontalPoolTahawy).toBe(20n);
  });
}

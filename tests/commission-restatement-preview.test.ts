import { expect, test } from "bun:test";
import {
  calculateCommissionRateRestatementPreview,
  type HistoricalCommissionSource,
} from "../src/lib/commerce/commission-restatement-preview";

const source: HistoricalCommissionSource = {
  allocationId: "historical-allocation",
  orderId: "historical-order",
  currency: "EGP",
  grossMinor: 100_000,
  commissionMinor: 1_000,
  commissionRateRuleVersion: "commission-rate-v1-100bp",
  splitRuleVersion: "commission-split-v1-50-40-10",
};

test("calculates the exact 1% to 2.5% preview without reassigning historical referral beneficiaries", () => {
  const preview = calculateCommissionRateRestatementPreview(source);
  expect(preview).toMatchObject({
    sourceAllocationId: "historical-allocation",
    sourceOrderId: "historical-order",
    currency: "EGP",
    grossMinor: 100_000,
    sourceCommissionMinor: 1_000,
    targetCommissionMinor: 2_500,
    totalDeltaMinor: 1_500,
    precisionProvenance: "legacy_unknown",
    sourceRateRuleVersion: "commission-rate-v1-100bp",
    targetRateRuleVersion: "commission-rate-v2-250bp",
    sourceSplitRuleVersion: "commission-split-v1-50-40-10",
    targetSplitRuleVersion: "commission-split-v2-50-20-20-10",
  });
  expect(preview.components).toEqual([
    { componentKey: "project", reconciliationRole: "aggregate", sourceMinor: 500, targetMinor: 1_250, deltaMinor: 750 },
    { componentKey: "referral_aggregate", reconciliationRole: "aggregate", sourceMinor: 400, targetMinor: 1_000, deltaMinor: 600 },
    { componentKey: "association", reconciliationRole: "aggregate", sourceMinor: 100, targetMinor: 250, deltaMinor: 150 },
    { componentKey: "referral_tree_target", reconciliationRole: "target_detail", sourceMinor: null, targetMinor: 500, deltaMinor: null },
    { componentKey: "transaction_referral_target", reconciliationRole: "target_detail", sourceMinor: null, targetMinor: 500, deltaMinor: null },
  ]);
});

test("uses half-up integer arithmetic at rate boundaries", () => {
  const halfPiastre = calculateCommissionRateRestatementPreview({ ...source, grossMinor: 50, commissionMinor: 1 });
  expect(halfPiastre.sourceCommissionMinor).toBe(1);
  expect(halfPiastre.targetCommissionMinor).toBe(1);
  expect(halfPiastre.totalDeltaMinor).toBe(0);
});

test("rejects a non-v1 rate or split rather than restating a current or unknown source", () => {
  expect(() => calculateCommissionRateRestatementPreview({
    ...source,
    commissionRateRuleVersion: "commission-rate-v2-250bp",
    commissionMinor: 2_500,
  })).toThrow(/only immutable historical 100bp/);
  expect(() => calculateCommissionRateRestatementPreview({
    ...source,
    splitRuleVersion: "commission-split-v2-50-20-20-10",
  })).toThrow(/historical source allocation must use the v1/);
});

test("quarantines mismatched source amounts and invalid currency/amount inputs", () => {
  expect(() => calculateCommissionRateRestatementPreview({ ...source, commissionMinor: 999 }))
    .toThrow(/does not match its 100bp rate snapshot/);
  expect(() => calculateCommissionRateRestatementPreview({ ...source, currency: "usd" }))
    .toThrow(/three-letter uppercase/);
  expect(() => calculateCommissionRateRestatementPreview({ ...source, grossMinor: 0 }))
    .toThrow(RangeError);
  expect(() => calculateCommissionRateRestatementPreview({ ...source, grossMinor: Number.MAX_SAFE_INTEGER + 1 }))
    .toThrow(RangeError);
});

test("conserves component totals for varied safe gross amounts", () => {
  for (let grossMinor = 1; grossMinor <= 20_000; grossMinor += 1) {
    const sourceCommissionMinor = Number((BigInt(grossMinor) * 100n + 5_000n) / 10_000n);
    const preview = calculateCommissionRateRestatementPreview({
      ...source,
      grossMinor,
      commissionMinor: sourceCommissionMinor,
    });
    const aggregate = preview.components.filter((component) => component.reconciliationRole === "aggregate");
    expect(aggregate.reduce((sum, component) => sum + (component.sourceMinor ?? 0), 0))
      .toBe(preview.sourceCommissionMinor);
    expect(aggregate.reduce((sum, component) => sum + component.targetMinor, 0))
      .toBe(preview.targetCommissionMinor);
    expect(aggregate.reduce((sum, component) => sum + (component.deltaMinor ?? 0), 0))
      .toBe(preview.totalDeltaMinor);
  }
});

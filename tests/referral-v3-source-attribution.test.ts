import { expect, test } from "bun:test";
import {
  attributeReferralV3MinorLineOrigins,
  attributeReferralV3TahawyLineOrigins,
  materializeReferralV3SourceAwareLines,
} from "../src/lib/commerce/referral-v3-source-attribution";

test("minor-unit origin attribution splits destination lines across native and transferred pools", () => {
  const result = attributeReferralV3MinorLineOrigins(
    [
      { mechanism: "horizontal", amountMinor: 40 },
      { mechanism: "horizontal", amountMinor: 60 },
    ],
    { vertical: 70, horizontal: 30 },
    { sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 70 },
  );
  expect(result).toEqual([
    { lineIndex: 0, sourceMechanism: "horizontal", amountMinor: 30 },
    { lineIndex: 0, sourceMechanism: "vertical", amountMinor: 10 },
    { lineIndex: 1, sourceMechanism: "vertical", amountMinor: 60 },
  ]);
});

test("TAHAWY origin attribution uses independent BigInt source-pool amounts", () => {
  const result = attributeReferralV3TahawyLineOrigins(
    [
      { mechanism: "vertical", amountTahawy: "25" },
      { mechanism: "vertical", amountTahawy: "75" },
    ],
    { vertical: 25n, horizontal: 75n },
    { sourceMechanism: "horizontal", destinationMechanism: "vertical", amountTahawy: "75" },
  );
  expect(result).toEqual([
    { lineIndex: 0, sourceMechanism: "vertical", amountTahawy: "25" },
    { lineIndex: 1, sourceMechanism: "horizontal", amountTahawy: "75" },
  ]);
});

test("minor and TAHAWY origin attribution reject non-conserving transfer or line plans", () => {
  expect(() => attributeReferralV3MinorLineOrigins(
    [{ mechanism: "horizontal", amountMinor: 100 }],
    { vertical: 70, horizontal: 30 },
    { sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 69 },
  )).toThrow(/complete original source pool/);

  expect(() => attributeReferralV3TahawyLineOrigins(
    [{ mechanism: "vertical", amountTahawy: "99" }],
    { vertical: 25n, horizontal: 75n },
    { sourceMechanism: "horizontal", destinationMechanism: "vertical", amountTahawy: "75" },
  )).toThrow(/do not conserve both original source pools/);
});

test("no-transfer attribution preserves each mechanism's original source identity", () => {
  expect(attributeReferralV3MinorLineOrigins(
    [
      { mechanism: "vertical", amountMinor: 30 },
      { mechanism: "horizontal", amountMinor: 70 },
    ],
    { vertical: 30, horizontal: 70 },
    null,
  )).toEqual([
    { lineIndex: 0, sourceMechanism: "vertical", amountMinor: 30 },
    { lineIndex: 1, sourceMechanism: "horizontal", amountMinor: 70 },
  ]);
});


test("source-aware durable lines cross independent minor and TAHAWY attribution boundaries", () => {
  const lines = materializeReferralV3SourceAwareLines({
    orderId: "order-cross",
    minorLines: [
      { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-b", disposition: "reward", dispositionReason: "eligible_beneficiary", depthFromRoot: null, amountMinor: 40 },
      { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-c", disposition: "reward", dispositionReason: "eligible_beneficiary", depthFromRoot: null, amountMinor: 60 },
    ],
    tahawyLines: [
      { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-b", disposition: "reward", dispositionReason: "eligible_beneficiary", depthFromRoot: null, amountTahawy: "60" },
      { mechanism: "horizontal", subpath: "horizontal_merchant", recipientId: "merchant-c", disposition: "reward", dispositionReason: "eligible_beneficiary", depthFromRoot: null, amountTahawy: "40" },
    ],
    minorPools: { vertical: 70, horizontal: 30 },
    tahawyPools: { vertical: 25n, horizontal: 75n },
    minorTransfer: { sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 70 },
    tahawyTransfer: { sourceMechanism: "vertical", destinationMechanism: "horizontal", amountTahawy: "25" },
  });
  expect(lines).toHaveLength(4);
  expect(lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(100);
  expect(lines.reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(100n);
  expect(lines.filter((line) => line.sourceMechanismMinor === "vertical")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(70);
  expect(lines.filter((line) => line.sourceMechanismMinor === "horizontal")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(30);
  expect(lines.filter((line) => line.sourceMechanismTahawy === "vertical")
    .reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(25n);
  expect(lines.filter((line) => line.sourceMechanismTahawy === "horizontal")
    .reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n)).toBe(75n);
  expect(new Set(lines.map((line) => line.idempotencyKey)).size).toBe(lines.length);
});

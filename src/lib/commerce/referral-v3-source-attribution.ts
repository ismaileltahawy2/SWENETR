export type ReferralV3Mechanism = "vertical" | "horizontal";

export type ReferralV3MinorPlanLine = {
  mechanism: ReferralV3Mechanism;
  amountMinor: number;
};

export type ReferralV3TahawyPlanLine = {
  mechanism: ReferralV3Mechanism;
  amountTahawy: string;
};

export type ReferralV3TransferMinor = {
  sourceMechanism: ReferralV3Mechanism;
  destinationMechanism: ReferralV3Mechanism;
  amountMinor: number;
} | null;

export type ReferralV3TransferTahawy = {
  sourceMechanism: ReferralV3Mechanism;
  destinationMechanism: ReferralV3Mechanism;
  amountTahawy: string;
} | null;

function other(mechanism: ReferralV3Mechanism): ReferralV3Mechanism {
  return mechanism === "vertical" ? "horizontal" : "vertical";
}

export function attributeReferralV3MinorLineOrigins(
  lines: readonly ReferralV3MinorPlanLine[],
  sourcePools: { vertical: number; horizontal: number },
  transfer: ReferralV3TransferMinor,
): Array<{ lineIndex: number; sourceMechanism: ReferralV3Mechanism; amountMinor: number }> {
  for (const amount of [sourcePools.vertical, sourcePools.horizontal]) {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new RangeError("V3 source pools must be non-negative safe integers");
    }
  }
  if (!Number.isSafeInteger(sourcePools.vertical + sourcePools.horizontal)) {
    throw new RangeError("V3 combined source pools must be a safe integer");
  }
  if (transfer && (
    transfer.destinationMechanism !== other(transfer.sourceMechanism)
    || !Number.isSafeInteger(transfer.amountMinor) || transfer.amountMinor <= 0
    || transfer.amountMinor !== sourcePools[transfer.sourceMechanism]
  )) throw new TypeError("V3 minor-unit transfer must equal its complete original source pool");

  const result: Array<{ lineIndex: number; sourceMechanism: ReferralV3Mechanism; amountMinor: number }> = [];
  let nativeRemaining = transfer ? sourcePools[transfer.destinationMechanism] : 0;
  let transferredRemaining = transfer?.amountMinor ?? 0;
  const effectiveDestination = transfer?.destinationMechanism;

  lines.forEach((line, lineIndex) => {
    if (!Number.isSafeInteger(line.amountMinor) || line.amountMinor < 0) {
      throw new RangeError("V3 plan line amount must be a non-negative safe integer");
    }
    if (line.amountMinor === 0) return;
    if (!transfer || line.mechanism !== effectiveDestination) {
      result.push({ lineIndex, sourceMechanism: line.mechanism, amountMinor: line.amountMinor });
      return;
    }
    const nativeAmount = Math.min(line.amountMinor, nativeRemaining);
    if (nativeAmount > 0) {
      result.push({ lineIndex, sourceMechanism: transfer.destinationMechanism, amountMinor: nativeAmount });
      nativeRemaining -= nativeAmount;
    }
    const transferredAmount = line.amountMinor - nativeAmount;
    if (transferredAmount > 0) {
      if (transferredAmount > transferredRemaining) {
        throw new Error("V3 destination lines exceed the original destination and transferred source pools");
      }
      result.push({ lineIndex, sourceMechanism: transfer.sourceMechanism, amountMinor: transferredAmount });
      transferredRemaining -= transferredAmount;
    }
  });
  if (transfer && (nativeRemaining !== 0 || transferredRemaining !== 0)) {
    throw new Error("V3 minor-unit line origins do not conserve both original source pools");
  }
  const totals = {
    vertical: result.filter((item) => item.sourceMechanism === "vertical").reduce((sum, item) => sum + item.amountMinor, 0),
    horizontal: result.filter((item) => item.sourceMechanism === "horizontal").reduce((sum, item) => sum + item.amountMinor, 0),
  };
  if (totals.vertical !== sourcePools.vertical || totals.horizontal !== sourcePools.horizontal) {
    throw new Error("V3 minor-unit line origins do not match the original source pools");
  }
  return result;
}

export function attributeReferralV3TahawyLineOrigins(
  lines: readonly ReferralV3TahawyPlanLine[],
  sourcePools: { vertical: bigint; horizontal: bigint },
  transfer: ReferralV3TransferTahawy,
): Array<{ lineIndex: number; sourceMechanism: ReferralV3Mechanism; amountTahawy: string }> {
  if (typeof sourcePools.vertical !== "bigint" || sourcePools.vertical < 0n
    || typeof sourcePools.horizontal !== "bigint" || sourcePools.horizontal < 0n) {
    throw new RangeError("V3 TAHAWY source pools must be non-negative bigints");
  }
  if (transfer) {
    if (transfer.destinationMechanism !== other(transfer.sourceMechanism)
      || !/^(0|[1-9][0-9]*)$/.test(transfer.amountTahawy)
      || BigInt(transfer.amountTahawy) <= 0n
      || BigInt(transfer.amountTahawy) !== sourcePools[transfer.sourceMechanism]) {
      throw new TypeError("V3 TAHAWY transfer must equal its complete original source pool");
    }
  }
  const result: Array<{ lineIndex: number; sourceMechanism: ReferralV3Mechanism; amountTahawy: string }> = [];
  let nativeRemaining = transfer ? sourcePools[transfer.destinationMechanism] : 0n;
  let transferredRemaining = transfer ? BigInt(transfer.amountTahawy) : 0n;
  lines.forEach((line, lineIndex) => {
    if (!/^(0|[1-9][0-9]*)$/.test(line.amountTahawy)) {
      throw new TypeError("V3 TAHAWY line amounts must be canonical non-negative decimal strings");
    }
    const amount = BigInt(line.amountTahawy);
    if (amount === 0n) return;
    if (!transfer || line.mechanism !== transfer.destinationMechanism) {
      result.push({ lineIndex, sourceMechanism: line.mechanism, amountTahawy: amount.toString() });
      return;
    }
    const nativeAmount = amount < nativeRemaining ? amount : nativeRemaining;
    if (nativeAmount > 0n) {
      result.push({ lineIndex, sourceMechanism: transfer.destinationMechanism, amountTahawy: nativeAmount.toString() });
      nativeRemaining -= nativeAmount;
    }
    const transferredAmount = amount - nativeAmount;
    if (transferredAmount > 0n) {
      if (transferredAmount > transferredRemaining) {
        throw new Error("V3 TAHAWY destination lines exceed the original destination and transferred source pools");
      }
      result.push({ lineIndex, sourceMechanism: transfer.sourceMechanism, amountTahawy: transferredAmount.toString() });
      transferredRemaining -= transferredAmount;
    }
  });
  if (transfer && (nativeRemaining !== 0n || transferredRemaining !== 0n)) {
    throw new Error("V3 TAHAWY line origins do not conserve both original source pools");
  }
  const totals = {
    vertical: result.filter((item) => item.sourceMechanism === "vertical").reduce((sum, item) => sum + BigInt(item.amountTahawy), 0n),
    horizontal: result.filter((item) => item.sourceMechanism === "horizontal").reduce((sum, item) => sum + BigInt(item.amountTahawy), 0n),
  };
  if (totals.vertical !== sourcePools.vertical || totals.horizontal !== sourcePools.horizontal) {
    throw new Error("V3 TAHAWY line origins do not match the original source pools");
  }
  return result;
}

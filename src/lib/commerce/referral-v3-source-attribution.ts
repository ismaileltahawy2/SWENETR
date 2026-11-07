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


export type ReferralV3SourceAwareLine = {
  sourceMechanismMinor: ReferralV3Mechanism;
  sourceMechanismTahawy: ReferralV3Mechanism;
  effectiveMechanism: ReferralV3Mechanism;
  subpath: "vertical_merchant" | "vertical_customer" | "horizontal_merchant" | null;
  recipientId: string | null;
  disposition: "reward" | "budget_surplus" | "held";
  dispositionReason: "eligible_beneficiary" | "verified_absent" | "fractional_remainder" | "evidence_unverified";
  amountMinor: number;
  amountTahawy: string;
  depthFromRoot: number | null;
  idempotencyKey: string;
};

/**
 * Materialize independent minor-unit and TAHAWY source-origin projections into
 * durable rows. Pair each unit's native-then-transferred segments by ordinal;
 * never take a Cartesian product, which would duplicate one unit's amounts.
 */
export function materializeReferralV3SourceAwareLines(input: {
  orderId: string;
  minorLines: readonly (ReferralV3MinorPlanLine & {
    subpath: ReferralV3SourceAwareLine["subpath"];
    recipientId: string | null;
    disposition: ReferralV3SourceAwareLine["disposition"];
    dispositionReason: ReferralV3SourceAwareLine["dispositionReason"];
    depthFromRoot: number | null;
  })[];
  tahawyLines: readonly (ReferralV3TahawyPlanLine & {
    subpath: ReferralV3SourceAwareLine["subpath"];
    recipientId: string | null;
    disposition: ReferralV3SourceAwareLine["disposition"];
    dispositionReason: ReferralV3SourceAwareLine["dispositionReason"];
    depthFromRoot: number | null;
  })[];
  minorPools: { vertical: number; horizontal: number };
  tahawyPools: { vertical: bigint; horizontal: bigint };
  minorTransfer: ReferralV3TransferMinor;
  tahawyTransfer: ReferralV3TransferTahawy;
}): ReferralV3SourceAwareLine[] {
  if (!input.orderId || input.orderId.trim() !== input.orderId) {
    throw new TypeError("V3 source-aware lines require a canonical order identity");
  }
  const semanticKey = (line: {
    mechanism: ReferralV3Mechanism;
    subpath: ReferralV3SourceAwareLine["subpath"];
    recipientId: string | null;
    disposition: ReferralV3SourceAwareLine["disposition"];
    dispositionReason: ReferralV3SourceAwareLine["dispositionReason"];
    depthFromRoot: number | null;
  }) => JSON.stringify([
    line.mechanism, line.subpath, line.recipientId, line.disposition, line.dispositionReason, line.depthFromRoot,
  ]);
  const minorByKey = new Map<string, { line: typeof input.minorLines[number]; index: number }>();
  const tahawyByKey = new Map<string, { line: typeof input.tahawyLines[number]; index: number }>();
  input.minorLines.forEach((line, index) => {
    const key = semanticKey(line);
    if (minorByKey.has(key)) throw new TypeError("V3 minor plan contains duplicate semantic settlement lines");
    minorByKey.set(key, { line, index });
  });
  input.tahawyLines.forEach((line, index) => {
    const key = semanticKey(line);
    if (tahawyByKey.has(key)) throw new TypeError("V3 TAHAWY plan contains duplicate semantic settlement lines");
    tahawyByKey.set(key, { line, index });
  });
  const minorOriginRows = attributeReferralV3MinorLineOrigins(input.minorLines, input.minorPools, input.minorTransfer);
  const tahawyOriginRows = attributeReferralV3TahawyLineOrigins(input.tahawyLines, input.tahawyPools, input.tahawyTransfer);
  const minorOriginsByIndex = new Map<number, Array<{ source: ReferralV3Mechanism; amount: number }>>();
  const tahawyOriginsByIndex = new Map<number, Array<{ source: ReferralV3Mechanism; amount: string }>>();
  for (const origin of minorOriginRows) {
    const rows = minorOriginsByIndex.get(origin.lineIndex) ?? [];
    rows.push({ source: origin.sourceMechanism, amount: origin.amountMinor });
    minorOriginsByIndex.set(origin.lineIndex, rows);
  }
  for (const origin of tahawyOriginRows) {
    const rows = tahawyOriginsByIndex.get(origin.lineIndex) ?? [];
    rows.push({ source: origin.sourceMechanism, amount: origin.amountTahawy });
    tahawyOriginsByIndex.set(origin.lineIndex, rows);
  }
  const keys = [...new Set([...minorByKey.keys(), ...tahawyByKey.keys()])];
  const result: ReferralV3SourceAwareLine[] = [];
  for (const key of keys) {
    const minorEntry = minorByKey.get(key);
    const tahawyEntry = tahawyByKey.get(key);
    const template = minorEntry?.line ?? tahawyEntry!.line;
    const minorAmount = minorEntry?.line.amountMinor ?? 0;
    const tahawyAmount = tahawyEntry?.line.amountTahawy ?? "0";
    const minorOriginSegments = minorEntry ? minorOriginsByIndex.get(minorEntry.index) : undefined;
    const tahawyOriginSegments = tahawyEntry ? tahawyOriginsByIndex.get(tahawyEntry.index) : undefined;
    const minorOrigins = minorOriginSegments?.length
      ? minorOriginSegments : [{ source: template.mechanism, amount: 0 }];
    const tahawyOrigins = tahawyOriginSegments?.length
      ? tahawyOriginSegments : [{ source: template.mechanism, amount: "0" }];
    // Pair the independently ordered native-then-transferred segments. A Cartesian
    // product would duplicate each unit's amount once per segment of the other unit.
    const segmentCount = Math.max(minorOrigins.length, tahawyOrigins.length);
    for (let segmentIndex = 0; segmentIndex < segmentCount; segmentIndex += 1) {
      const minorOrigin = minorOrigins[segmentIndex] ?? { source: template.mechanism, amount: 0 };
      const tahawyOrigin = tahawyOrigins[segmentIndex] ?? { source: template.mechanism, amount: "0" };
      if (minorOrigin.amount === 0 && tahawyOrigin.amount === "0") continue;
      const identity = JSON.stringify([
        input.orderId, key, minorOrigin.source, tahawyOrigin.source, segmentIndex,
      ]);
      result.push({
        sourceMechanismMinor: minorOrigin.source,
        sourceMechanismTahawy: tahawyOrigin.source,
        effectiveMechanism: template.mechanism,
        subpath: template.subpath,
        recipientId: template.recipientId,
        disposition: template.disposition,
        dispositionReason: template.dispositionReason,
        amountMinor: minorOrigin.amount,
        amountTahawy: tahawyOrigin.amount,
        depthFromRoot: template.depthFromRoot,
        idempotencyKey: `referral-v3-line:${identity}`,
      });
    }
    if (!minorEntry && minorAmount !== 0) throw new Error("unreachable minor source projection");
    if (!tahawyEntry && tahawyAmount !== "0") throw new Error("unreachable TAHAWY source projection");
  }
  const minorTotals = {
    vertical: result.filter((line) => line.sourceMechanismMinor === "vertical").reduce((sum, line) => sum + line.amountMinor, 0),
    horizontal: result.filter((line) => line.sourceMechanismMinor === "horizontal").reduce((sum, line) => sum + line.amountMinor, 0),
  };
  const tahawyTotals = {
    vertical: result.filter((line) => line.sourceMechanismTahawy === "vertical").reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n),
    horizontal: result.filter((line) => line.sourceMechanismTahawy === "horizontal").reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n),
  };
  if (minorTotals.vertical !== input.minorPools.vertical || minorTotals.horizontal !== input.minorPools.horizontal
    || tahawyTotals.vertical !== input.tahawyPools.vertical || tahawyTotals.horizontal !== input.tahawyPools.horizontal) {
    throw new Error("V3 source-aware settlement rows do not conserve all four original source pools");
  }
  return result;
}

/** Validate Association TAHAWY projections against their immutable component accrual. */
export function isWithinAssociationTahawyPool(allocationShare: string, serializedAmounts: string): boolean {
  if (!/^(0|[1-9][0-9]*)$/.test(allocationShare)) return false;
  try {
    const amounts: unknown = JSON.parse(serializedAmounts);
    if (!Array.isArray(amounts)) return false;
    let total = 0n;
    for (const amount of amounts) {
      if (typeof amount !== "string" || !/^[1-9][0-9]*$/.test(amount)) return false;
      total += BigInt(amount);
    }
    // Any unprojected balance remains held in the component accrual by design.
    return total <= BigInt(allocationShare);
  } catch {
    return false;
  }
}

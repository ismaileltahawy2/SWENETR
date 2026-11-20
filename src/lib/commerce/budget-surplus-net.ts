export type TahawyNetLedgerRow = {
  allocation_id: string;
  component_key: string;
  currency: string;
  amount_text: string;
  entry_side: "credit" | "reversal";
};

export type TahawyNetTotal = {
  allocation_id: string;
  component_key: string;
  currency: string;
  amount_tahawy: string;
};

export type TahawyNetCalculation =
  | { ok: true; totals: TahawyNetTotal[] }
  | { ok: false; code: "non_canonical_amount" | "negative_net"; message: string };

/**
 * Calculates TAHAWY net surplus using BigInt only. Never coerce TAHAWY values
 * to Number, SQLite INTEGER, or REAL. The final non-negative check is performed
 * after aggregation so correctness does not depend on SQL row-return order.
 */
export function calculateTahawyNetTotals(rows: readonly TahawyNetLedgerRow[]): TahawyNetCalculation {
  const totals = new Map<string, {
    allocation_id: string;
    component_key: string;
    currency: string;
    amount_tahawy: bigint;
  }>();

  for (const row of rows) {
    if (!/^[1-9][0-9]*$/.test(row.amount_text)) {
      return {
        ok: false,
        code: "non_canonical_amount",
        message: "تعذر حساب صافي فائض TAHAWY بدقة بسبب قيمة دفتر غير قياسية؛ أوقف عرض الإجمالي لحين التدقيق.",
      };
    }
    const key = JSON.stringify([row.allocation_id, row.component_key, row.currency]);
    const current = totals.get(key) ?? {
      allocation_id: row.allocation_id,
      component_key: row.component_key,
      currency: row.currency,
      amount_tahawy: 0n,
    };
    const amount = BigInt(row.amount_text);
    current.amount_tahawy += row.entry_side === "credit" ? amount : -amount;
    totals.set(key, current);
  }

  const negativeNet = [...totals.values()].some((row) => row.amount_tahawy < 0n);
  if (negativeNet) {
    return {
      ok: false,
      code: "negative_net",
      message: "صافي فائض TAHAWY أصبح سالبًا؛ أوقف عرض الإجمالي لحين تدقيق القيود العكسية.",
    };
  }

  return {
    ok: true,
    totals: [...totals.values()]
      .map((row) => ({
        allocation_id: row.allocation_id,
        component_key: row.component_key,
        currency: row.currency,
        amount_tahawy: row.amount_tahawy.toString(),
      }))
      .sort((left, right) =>
        left.allocation_id.localeCompare(right.allocation_id) ||
        left.component_key.localeCompare(right.component_key) ||
        left.currency.localeCompare(right.currency)),
  };
}

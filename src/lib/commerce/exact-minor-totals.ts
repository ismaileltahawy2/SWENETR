export type BudgetSurplusMinorSourceRow = {
  currency: string;
  bucket_key: string;
  currency_minor_digits: number | null;
  amount_minor_text: string;
};

export type BudgetSurplusMinorTotal = {
  currency: string;
  bucket_key: string;
  currency_minor_digits: number | null;
  amount_minor_exact: string;
  amount_minor: number | null;
  entries: number;
};

/**
 * Aggregate integer minor units without passing through SQLite SUM or JS
 * floating-point arithmetic. Each source amount is read as decimal text.
 */
export function aggregateBudgetSurplusMinorTotals(
  rows: readonly BudgetSurplusMinorSourceRow[],
): BudgetSurplusMinorTotal[] {
  const groups = new Map<string, {
    currency: string;
    bucket_key: string;
    currency_minor_digits: number | null;
    amount: bigint;
    entries: number;
  }>();

  for (const row of rows) {
    if (!/^[A-Z]{3}$/.test(row.currency)) throw new Error("Invalid Budget Surplus currency");
    if (!row.bucket_key.trim()) throw new Error("Invalid Budget Surplus bucket");
    if (row.currency_minor_digits !== null
      && (!Number.isInteger(row.currency_minor_digits) || row.currency_minor_digits < 0 || row.currency_minor_digits > 4)) {
      throw new Error("Invalid Budget Surplus currency precision");
    }
    if (!/^[1-9]\d*$/.test(row.amount_minor_text)) {
      throw new Error("Invalid Budget Surplus minor-unit amount");
    }

    const key = JSON.stringify([row.currency, row.bucket_key, row.currency_minor_digits]);
    const current = groups.get(key) ?? {
      currency: row.currency,
      bucket_key: row.bucket_key,
      currency_minor_digits: row.currency_minor_digits,
      amount: 0n,
      entries: 0,
    };
    current.amount += BigInt(row.amount_minor_text);
    current.entries += 1;
    groups.set(key, current);
  }

  return [...groups.values()]
    .sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0)
      || (a.bucket_key < b.bucket_key ? -1 : a.bucket_key > b.bucket_key ? 1 : 0)
      || (a.currency_minor_digits ?? -1) - (b.currency_minor_digits ?? -1))
    .map((group) => ({
      currency: group.currency,
      bucket_key: group.bucket_key,
      currency_minor_digits: group.currency_minor_digits,
      amount_minor_exact: group.amount.toString(),
      amount_minor: group.amount <= BigInt(Number.MAX_SAFE_INTEGER)
        ? Number(group.amount)
        : null,
      entries: group.entries,
    }));
}


export type CurrencyMinorSourceRow = {
  currency: string;
  currency_minor_digits: number | null;
  amount_minor_text: string;
};

export type CurrencyMinorTotal = {
  currency: string;
  currency_minor_digits: number | null;
  amount_minor_exact: string;
  amount_minor: number | null;
  entries: number;
};

/**
 * Aggregate currency totals without SQLite SUM or JS floating-point arithmetic.
 * Each source amount is read as decimal text; currency precision remains part
 * of the grouping identity. Zero-digit currencies and unknown legacy precision
 * remain distinct groups.
 */
export class CurrencyMinorTotalAccumulator {
  private readonly groups = new Map<string, {
    currency: string;
    currency_minor_digits: number | null;
    amount: bigint;
    entries: number;
  }>();

  /** Add one bounded page of decimal-text source rows without retaining the page. */
  addRows(rows: readonly CurrencyMinorSourceRow[]): void {
    for (const row of rows) {
      if (!/^[A-Z]{3}$/.test(row.currency)) throw new Error("Invalid currency code");
      if (row.currency_minor_digits !== null
        && (!Number.isInteger(row.currency_minor_digits)
          || row.currency_minor_digits < 0
          || row.currency_minor_digits > 4)) {
        throw new Error("Invalid currency precision");
      }
      if (!/^(0|[1-9]\\d*)$/.test(row.amount_minor_text)) {
        throw new Error("Invalid currency minor-unit amount");
      }

      const key = JSON.stringify([row.currency, row.currency_minor_digits]);
      const current = this.groups.get(key) ?? {
        currency: row.currency,
        currency_minor_digits: row.currency_minor_digits,
        amount: 0n,
        entries: 0,
      };
      current.amount += BigInt(row.amount_minor_text);
      current.entries += 1;
      this.groups.set(key, current);
    }
  }

  /** Return a deterministic exact snapshot; safe numeric values are optional projections only. */
  totals(): CurrencyMinorTotal[] {
    return [...this.groups.values()]
      .sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0)
        || (a.currency_minor_digits ?? -1) - (b.currency_minor_digits ?? -1))
      .map((group) => ({
        currency: group.currency,
        currency_minor_digits: group.currency_minor_digits,
        amount_minor_exact: group.amount.toString(),
        amount_minor: group.amount <= BigInt(Number.MAX_SAFE_INTEGER)
          ? Number(group.amount)
          : null,
        entries: group.entries,
      }));
  }
}

export function aggregateCurrencyMinorTotals(
  rows: readonly CurrencyMinorSourceRow[],
): CurrencyMinorTotal[] {
  const accumulator = new CurrencyMinorTotalAccumulator();
  accumulator.addRows(rows);
  return accumulator.totals();
}

export function formatAiTaskMinorCurrency(
  minorAmount: number,
  currency: string,
  currencyMinorDigits: number | null,
): string {
  if (
    !Number.isSafeInteger(minorAmount) ||
    !Number.isInteger(currencyMinorDigits) ||
    currencyMinorDigits === null ||
    currencyMinorDigits < 0 ||
    currencyMinorDigits > 6
  ) {
    return "القيمة غير متاحة — دقة العملة غير محددة";
  }

  const amount = minorAmount / (10 ** currencyMinorDigits);
  try {
    return currency
      ? new Intl.NumberFormat("ar-EG", {
          style: "currency",
          currency,
          minimumFractionDigits: currencyMinorDigits,
          maximumFractionDigits: currencyMinorDigits,
        }).format(amount)
      : new Intl.NumberFormat("ar-EG", {
          minimumFractionDigits: currencyMinorDigits,
          maximumFractionDigits: currencyMinorDigits,
        }).format(amount);
  } catch {
    return amount.toFixed(currencyMinorDigits) + (currency ? " " + currency : "");
  }
}

export const currencyPrecisionCases = [
  { code: "AFN", sourceMinorDigits: 2, isFund: false },
  { code: "ALL", sourceMinorDigits: 2, isFund: false },
  { code: "IRR", sourceMinorDigits: 2, isFund: false },
  { code: "IQD", sourceMinorDigits: 3, isFund: false },
  { code: "KPW", sourceMinorDigits: 2, isFund: false },
  { code: "LAK", sourceMinorDigits: 2, isFund: false },
  { code: "LBP", sourceMinorDigits: 2, isFund: false },
  { code: "MGA", sourceMinorDigits: 2, isFund: false },
  { code: "MMK", sourceMinorDigits: 2, isFund: false },
  { code: "RSD", sourceMinorDigits: 2, isFund: false },
  { code: "SOS", sourceMinorDigits: 2, isFund: false },
  { code: "SYP", sourceMinorDigits: 2, isFund: false },
  { code: "YER", sourceMinorDigits: 2, isFund: false },
  { code: "EGP", sourceMinorDigits: 2, isFund: false },
  { code: "JPY", sourceMinorDigits: 0, isFund: false },
  { code: "BHD", sourceMinorDigits: 3, isFund: false },
  { code: "CLF", sourceMinorDigits: 4, isFund: true },
  { code: "UYW", sourceMinorDigits: 4, isFund: true },
];

export function collectCurrencyPrecision() {
  let supportedCurrencies = null;
  if (typeof Intl.supportedValuesOf === "function") {
    try {
      supportedCurrencies = new Set(Intl.supportedValuesOf("currency"));
    } catch {
      supportedCurrencies = null;
    }
  }

  return {
    supportedValuesOfAvailable: typeof Intl.supportedValuesOf === "function",
    supportedCurrencyCount: supportedCurrencies?.size ?? null,
    entries: currencyPrecisionCases.map(({ code, sourceMinorDigits, isFund }) => {
      let intlMinorDigits = null;
      let error = null;
      try {
        intlMinorDigits = new Intl.NumberFormat("en", {
          style: "currency",
          currency: code,
        }).resolvedOptions().maximumFractionDigits;
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
      }

      return {
        code,
        sourceMinorDigits,
        isFund,
        intlMinorDigits,
        intlSupportsCode: supportedCurrencies?.has(code) ?? null,
        matchesSource: intlMinorDigits === sourceMinorDigits,
        error,
      };
    }),
  };
}

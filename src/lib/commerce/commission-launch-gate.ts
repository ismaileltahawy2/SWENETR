/**
 * Commission launch is an explicit server-side opt-in. Missing, malformed,
 * or differently-cased values must keep the buyer fee path disabled.
 */
export function isCommissionLaunchEnabled(value: string | null | undefined): boolean {
  return value === "true";
}

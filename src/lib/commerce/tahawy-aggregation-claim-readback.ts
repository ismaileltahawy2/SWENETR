export type TahawyAggregationClaimEvidence = {
  id: string;
  account_user_id: string;
  entry_kind: string;
  route_choice: string;
  source_entitlement_type: string;
  source_entitlement_id: string;
  amount_tahawy: string;
  source_amount_minor: string;
  source_currency: string;
  source_minor_digits: number;
  idempotency_key: string;
};

export type ExpectedTahawyAggregationClaim = Omit<TahawyAggregationClaimEvidence, "entry_kind">;

/** Require exact primary-readback evidence before acknowledging a new claim. */
export function isExactTahawyAggregationClaimReadback(
  actual: TahawyAggregationClaimEvidence | null | undefined,
  expected: ExpectedTahawyAggregationClaim,
): boolean {
  return Boolean(actual
    && actual.id === expected.id
    && actual.account_user_id === expected.account_user_id
    && actual.entry_kind === "claim"
    && actual.route_choice === expected.route_choice
    && actual.source_entitlement_type === expected.source_entitlement_type
    && actual.source_entitlement_id === expected.source_entitlement_id
    && actual.amount_tahawy === expected.amount_tahawy
    && actual.source_amount_minor === expected.source_amount_minor
    && actual.source_currency === expected.source_currency
    && actual.source_minor_digits === expected.source_minor_digits
    && actual.idempotency_key === expected.idempotency_key);
}

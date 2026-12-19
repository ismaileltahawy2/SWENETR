import {
  COMMISSION_PAYER_TAHAWY_RULE_VERSION,
  splitCommissionPayersTahawy,
} from "./commission-payer-tahawy";

type CustomerOrderPayerProjectionInput = {
  commission_payer_tahawy_rule_version: string | null;
  remaining_total_minor: number;
  buyer_commission_minor: number | null;
  buyer_payable_total_minor: number | null;
  remaining_total_commission_minor: number | null;
  remaining_buyer_commission_minor: number | null;
  remaining_buyer_payable_total_minor: number | null;
  remaining_total_commission_tahawy: string | null;
  remaining_buyer_commission_tahawy: string | null;
  remaining_seller_commission_tahawy: string | null;
  remaining_buyer_payable_total_tahawy: string | null;
  remaining_seller_net_tahawy: string | null;
};

const CANONICAL_UNSIGNED = /^(0|[1-9][0-9]*)$/;

export function projectCustomerOrderPayerFields<T extends CustomerOrderPayerProjectionInput>(row: T) {
  const clearMinor = {
    buyer_commission_minor: null,
    buyer_payable_total_minor: null,
    remaining_total_commission_minor: null,
    remaining_buyer_commission_minor: null,
    remaining_buyer_payable_total_minor: null,
  };
  const clearExact = {
    remaining_total_commission_tahawy: null,
    remaining_buyer_commission_tahawy: null,
    remaining_seller_commission_tahawy: null,
    remaining_buyer_payable_total_tahawy: null,
    remaining_seller_net_tahawy: null,
  };

  if (row.commission_payer_tahawy_rule_version === null) {
    const hasUnversionedTahawyData = [
      row.remaining_total_commission_tahawy,
      row.remaining_buyer_commission_tahawy,
      row.remaining_seller_commission_tahawy,
      row.remaining_buyer_payable_total_tahawy,
      row.remaining_seller_net_tahawy,
    ].some((value) => value !== null && value !== undefined);
    return hasUnversionedTahawyData
      ? { ...row, ...clearMinor, ...clearExact }
      : row;
  }

  const masked = { ...row, ...clearMinor };
  if (row.commission_payer_tahawy_rule_version !== COMMISSION_PAYER_TAHAWY_RULE_VERSION) {
    return { ...masked, ...clearExact };
  }

  if (
    !Number.isSafeInteger(row.remaining_total_minor) ||
    row.remaining_total_minor < 0 ||
    row.remaining_total_commission_tahawy === null ||
    row.remaining_buyer_commission_tahawy === null ||
    row.remaining_seller_commission_tahawy === null ||
    !CANONICAL_UNSIGNED.test(row.remaining_total_commission_tahawy) ||
    !CANONICAL_UNSIGNED.test(row.remaining_buyer_commission_tahawy) ||
    !CANONICAL_UNSIGNED.test(row.remaining_seller_commission_tahawy)
  ) {
    return { ...masked, ...clearExact };
  }

  const expected = splitCommissionPayersTahawy(BigInt(row.remaining_total_minor));
  if (
    row.remaining_total_commission_tahawy !== expected.commissionTahawy.toString() ||
    row.remaining_buyer_commission_tahawy !== expected.buyerCommissionTahawy.toString() ||
    row.remaining_seller_commission_tahawy !== expected.sellerCommissionTahawy.toString()
  ) {
    return { ...masked, ...clearExact };
  }

  const grossTahawy = expected.grossMinor * 100_000_000n;
  return {
    ...masked,
    remaining_buyer_payable_total_tahawy: (grossTahawy + expected.buyerCommissionTahawy).toString(),
    remaining_seller_net_tahawy: (grossTahawy - expected.sellerCommissionTahawy).toString(),
  };
}

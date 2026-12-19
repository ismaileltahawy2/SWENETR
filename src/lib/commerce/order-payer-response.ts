import {
  COMMISSION_PAYER_TAHAWY_RULE_VERSION,
  splitCommissionPayersTahawy,
} from "./commission-payer-tahawy";

export type OrderPayerResponseSource = {
  total_minor: number;
  currency_minor_unit_precision: number;
  buyer_commission_minor: number | null;
  seller_commission_minor: number | null;
  buyer_payable_total_minor: number | null;
  commission_payer_tahawy_rule_version: string | null;
  commission_total_tahawy: string | null;
  buyer_commission_tahawy: string | null;
  seller_commission_tahawy: string | null;
};

const CANONICAL_UNSIGNED = /^(0|[1-9][0-9]*)$/;

export function orderPayerResponseFields(row: OrderPayerResponseSource) {
  if (row.commission_payer_tahawy_rule_version !== null) {
    if (row.commission_payer_tahawy_rule_version !== COMMISSION_PAYER_TAHAWY_RULE_VERSION) {
      throw new Error("unsupported TAHAWY payer response version");
    }
    if (
      !Number.isSafeInteger(row.total_minor) ||
      row.total_minor <= 0 ||
      !Number.isInteger(row.currency_minor_unit_precision) ||
      row.currency_minor_unit_precision < 0 ||
      row.currency_minor_unit_precision > 4 ||
      row.commission_total_tahawy === null ||
      row.buyer_commission_tahawy === null ||
      row.seller_commission_tahawy === null ||
      !CANONICAL_UNSIGNED.test(row.commission_total_tahawy) ||
      !CANONICAL_UNSIGNED.test(row.buyer_commission_tahawy) ||
      !CANONICAL_UNSIGNED.test(row.seller_commission_tahawy)
    ) {
      throw new Error("exact TAHAWY payer response is incomplete or noncanonical");
    }

    const expected = splitCommissionPayersTahawy(BigInt(row.total_minor));
    if (
      row.commission_total_tahawy !== expected.commissionTahawy.toString() ||
      row.buyer_commission_tahawy !== expected.buyerCommissionTahawy.toString() ||
      row.seller_commission_tahawy !== expected.sellerCommissionTahawy.toString()
    ) {
      throw new Error("exact TAHAWY payer response failed conservation");
    }

    const grossTahawy = expected.grossMinor * 100_000_000n;
    return {
      currencyMinorUnitPrecision: row.currency_minor_unit_precision,
      buyerCommissionMinor: null,
      sellerCommissionMinor: null,
      buyerPayableTotalMinor: null,
      commissionPayerTahawyRuleVersion: row.commission_payer_tahawy_rule_version,
      commissionTotalTahawy: row.commission_total_tahawy,
      buyerCommissionTahawy: row.buyer_commission_tahawy,
      sellerCommissionTahawy: row.seller_commission_tahawy,
      buyerPayableTotalTahawy: (grossTahawy + expected.buyerCommissionTahawy).toString(),
      sellerNetTahawy: (grossTahawy - expected.sellerCommissionTahawy).toString(),
    };
  }

  if (
    row.commission_total_tahawy !== null ||
    row.buyer_commission_tahawy !== null ||
    row.seller_commission_tahawy !== null
  ) {
    throw new Error("unversioned TAHAWY payer response data");
  }

  return {
    currencyMinorUnitPrecision: row.currency_minor_unit_precision,
    buyerCommissionMinor: row.buyer_commission_minor,
    sellerCommissionMinor: row.seller_commission_minor,
    buyerPayableTotalMinor: row.buyer_payable_total_minor,
    commissionPayerTahawyRuleVersion: null,
    commissionTotalTahawy: null,
    buyerCommissionTahawy: null,
    sellerCommissionTahawy: null,
    buyerPayableTotalTahawy: null,
    sellerNetTahawy: null,
  };
}

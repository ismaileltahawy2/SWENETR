import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  COMMISSION_PAYER_TAHAWY_PER_MINOR_UNIT_RATE,
  COMMISSION_PAYER_TAHAWY_RULE_VERSION,
  splitCommissionPayersTahawy,
  snapshotCommissionPayerTahawyOrderLine,
  reviseCommissionPayerTahawyOrderLine,
} from "../src/lib/commerce/commission-payer-tahawy";

describe("equal commission payer split in TAHAWY", () => {
  test("splits a 25-minor-unit commission equally instead of assigning 13/12", () => {
    const result = splitCommissionPayersTahawy(1_000n);
    expect(result.commissionTahawy).toBe(2_500_000_000n);
    expect(result.buyerCommissionTahawy).toBe(1_250_000_000n);
    expect(result.sellerCommissionTahawy).toBe(1_250_000_000n);
    expect(result.budgetSurplusRemainderTahawy).toBe(0n);
    expect(result.buyerCommissionTahawy).toBe(result.sellerCommissionTahawy);
  });

  test("uses the exact 1.25% coefficient for one and many minor units", () => {
    for (let grossMinor = 0n; grossMinor <= 10_000n; grossMinor += 1n) {
      const result = splitCommissionPayersTahawy(grossMinor);
      const expectedPayerShare = grossMinor * COMMISSION_PAYER_TAHAWY_PER_MINOR_UNIT_RATE;
      expect(result.buyerCommissionTahawy).toBe(expectedPayerShare);
      expect(result.sellerCommissionTahawy).toBe(expectedPayerShare);
      expect(result.commissionTahawy).toBe(expectedPayerShare * 2n);
      expect(result.budgetSurplusRemainderTahawy).toBe(0n);
      expect(
        result.buyerCommissionTahawy
          + result.sellerCommissionTahawy
          + result.budgetSurplusRemainderTahawy,
      ).toBe(result.commissionTahawy);
      expect(result.ruleVersion).toBe(COMMISSION_PAYER_TAHAWY_RULE_VERSION);
    }
  });

  test("does not create a whole-minor-unit Budget Surplus remainder", () => {
    const result = splitCommissionPayersTahawy(20n);
    expect(result.buyerCommissionTahawy).toBe(25_000_000n);
    expect(result.sellerCommissionTahawy).toBe(25_000_000n);
    expect(result.budgetSurplusRemainderTahawy).toBe(0n);
    expect(result.budgetSurplusRemainderTahawy).toBeLessThan(100_000_000n);
  });

  test("accepts zero gross and rejects negative or non-bigint values", () => {
    expect(splitCommissionPayersTahawy(0n).commissionTahawy).toBe(0n);
    expect(() => splitCommissionPayersTahawy(-1n)).toThrow(RangeError);
    expect(() => splitCommissionPayersTahawy(1 as never)).toThrow(RangeError);
  });
});


describe("immutable TAHAWY payer order-line snapshots", () => {
  const base = {
    lineId: "line-odd-commission",
    merchantId: "merchant-1",
    unitPriceMinor: 500,
    quantity: 2,
    currency: "EGP",
    currencyMinorUnitPrecision: 2,
    currencyDefinitionVersionId: "EGP-818-v1",
  };

  test("snapshots exact equal payer amounts when the rounded cash commission is odd", () => {
    const snapshot = snapshotCommissionPayerTahawyOrderLine(base);
    expect(snapshot.grossMinor).toBe(1_000);
    expect(snapshot.commissionTahawy).toBe("2500000000");
    expect(snapshot.buyerCommissionTahawy).toBe("1250000000");
    expect(snapshot.sellerCommissionTahawy).toBe("1250000000");
    expect(snapshot.budgetSurplusRemainderTahawy).toBe("0");
    expect(snapshot.currency).toBe("EGP");
    expect(snapshot.currencyMinorUnitPrecision).toBe(2);
    expect(() => snapshotCommissionPayerTahawyOrderLine({
      ...base,
      currencyMinorUnitPrecision: 5,
    })).toThrow("currency definition snapshot is incomplete or non-canonical");
    expect(snapshot.currencyDefinitionVersionId).toBe("EGP-818-v1");
  });

  test("partial cancellation conserves the original TAHAWY payer snapshot", () => {
    const original = snapshotCommissionPayerTahawyOrderLine(base);
    const revised = reviseCommissionPayerTahawyOrderLine({
      original,
      remainingQuantity: 1,
    });
    expect(revised.cancelledQuantity).toBe(1);
    expect(revised.remaining.grossMinor + revised.cancelledGrossMinor).toBe(original.grossMinor);
    expect(
      BigInt(revised.remaining.commissionTahawy) + BigInt(revised.cancelledCommissionTahawy),
    ).toBe(BigInt(original.commissionTahawy));
    expect(
      BigInt(revised.remaining.buyerCommissionTahawy)
        + BigInt(revised.cancelledBuyerCommissionTahawy),
    ).toBe(BigInt(original.buyerCommissionTahawy));
    expect(
      BigInt(revised.remaining.sellerCommissionTahawy)
        + BigInt(revised.cancelledSellerCommissionTahawy),
    ).toBe(BigInt(original.sellerCommissionTahawy));
    expect(revised.cancelledBuyerCommissionTahawy).toBe(revised.cancelledSellerCommissionTahawy);
  });

  test("rejects altered immutable snapshots and invalid quantity revisions", () => {
    const original = snapshotCommissionPayerTahawyOrderLine(base);
    expect(() => reviseCommissionPayerTahawyOrderLine({
      original: { ...original, buyerCommissionTahawy: "1" },
      remainingQuantity: 1,
    })).toThrow(TypeError);
    expect(() => reviseCommissionPayerTahawyOrderLine({
      original,
      remainingQuantity: 2,
    })).toThrow(RangeError);
    const reordered = Object.fromEntries(Object.entries(original).reverse()) as typeof original;
    expect(reviseCommissionPayerTahawyOrderLine({
      original: reordered,
      remainingQuantity: 1,
    }).cancelledBuyerCommissionTahawy).toBe("625000000");
  });
});



describe("TAHAWY payer order and pending-vault integration contracts", () => {
  const orderSource = readFileSync("src/lib/api/order.functions.ts", "utf8");
  const fulfillmentSource = readFileSync("src/lib/api/order-fulfillment.functions.ts", "utf8");
  const vaultWriterSource = readFileSync("src/lib/commerce/commission-pending-vault-writer.ts", "utf8");
  const cancellationSource = readFileSync("src/lib/api/order-partial-cancellation.functions.ts", "utf8");
  const migrationSource = readFileSync("migrations/0296_exact_tahawy_payer_order_snapshots.sql", "utf8");
  const cancellationMigrationSource = readFileSync("migrations/0297_exact_tahawy_partial_cancellation.sql", "utf8");
  const ledgerReadModelSource = readFileSync("src/lib/api/commission.functions.ts", "utf8");

  test("new idempotent order creation persists the exact immutable TAHAWY snapshot", () => {
    expect(orderSource).toContain("snapshotCommissionOrderPayers");
    expect(orderSource).toContain("payerTahawyOrderSnapshot.grossMinor !== merchantGrossTotalMinor");
    expect(orderSource).toContain("commission_payer_tahawy_snapshot_json");
    expect(orderSource).toContain("commission_payer_tahawy_snapshot_sha256");
    expect(orderSource).toContain("hasValidCommissionPayerTahawyOrderSnapshot(prior)");
    expect(orderSource).toContain("hasValidCommissionPayerTahawyOrderSnapshot(concurrent)");
    expect(orderSource).toContain("o.commission_payer_tahawy_snapshot_sha256 IS NOT NULL");
  });

  test("forward migration preserves legacy rows and makes new payer snapshots immutable", () => {
    expect(migrationSource).toContain("ALTER TABLE orders ADD COLUMN commission_payer_tahawy_rule_version");
    expect(migrationSource).toContain("trg_orders_require_exact_tahawy_payer_snapshot");
    expect(migrationSource).toContain("trg_orders_exact_tahawy_payer_snapshot_immutable");
    expect(migrationSource).toContain("NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-v3-equal-125bp-tahawy'");
    expect(migrationSource).toContain("NEW.buyer_commission_tahawy IS NOT NEW.seller_commission_tahawy");
    expect(migrationSource).toContain("NEW.budget_surplus_remainder_tahawy IS NOT '0'");
  });

  test("pending vault persists and guards the exact payer snapshot separately from destination TAHAWY", () => {
    expect(vaultWriterSource).toContain("payer_commission_total_tahawy");
    expect(vaultWriterSource).toContain("payer_buyer_commission_tahawy");
    expect(vaultWriterSource).toContain("payer_snapshot_json");
    expect(vaultWriterSource).toContain("payer_snapshot_sha256");
    expect(migrationSource).toContain("trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot");
    expect(fulfillmentSource).toContain("payerSnapshotJson:order.commission_payer_tahawy_snapshot_json");
    expect(fulfillmentSource).toContain("payerSnapshotSha256:order.commission_payer_tahawy_snapshot_sha256");
  });

  test("fulfillment revalidates the order payer snapshot and fails closed on tampering", () => {
    expect(fulfillmentSource).toContain("originalPayerTahawySnapshot = snapshotCommissionPayerTahawyOrderLine");
    expect(fulfillmentSource).toContain("commission_payer_tahawy_snapshot_sha256!==await digestHex(expectedPayerJson)");
    expect(fulfillmentSource).toContain("payerSnapshotValid");
    expect(fulfillmentSource).toContain("adjustmentEvidenceValid && payerSnapshotValid && tahawySnapshotValid");
  });

  test("partial cancellation appends exact payer deltas and fulfillment reconstructs the effective remaining snapshot", () => {
    expect(cancellationSource).toContain("reviseCommissionPayerTahawyOrderLine");
    expect(cancellationSource).toContain("adjustmentCancelledPayerCommissionTotalTahawy");
    expect(cancellationSource).toContain("previousRemainingPayerCommissionTotalTahawy");
    expect(cancellationSource).toContain("cancelledPayerCommissionTotalTahawy");
    expect(cancellationMigrationSource).toContain("trg_order_quantity_adjustment_exact_tahawy_payer_guard");
    expect(cancellationMigrationSource).toContain("previous.remaining_payer_commission_total_tahawy IS NEW.previous_remaining_payer_commission_total_tahawy");
    expect(fulfillmentSource).toContain("effectivePayerTahawySnapshot = originalPayerTahawySnapshot");
    expect(fulfillmentSource).toContain("effectiveCommissionPayerTahawySnapshotJson");
    expect(fulfillmentSource).toContain("effectivePayerSnapshotJson");
    expect(vaultWriterSource).toContain("effective_payer_snapshot_json");
    expect(migrationSource).toContain("effective_payer_commission_total_tahawy");
    expect(migrationSource).toContain("trg_commission_ledger_capture_exact_tahawy_payers");
    expect(migrationSource).toContain("commission-hold-tahawy:");
    expect(migrationSource).toContain("commission-buyer-payer-tahawy:");
    expect(migrationSource).toContain("commission-seller-payer-tahawy:");
    expect(migrationSource).toContain("WHERE NEW.payer_commission_tahawy_rule_version IS NULL");
    expect(ledgerReadModelSource).toContain("amount_tahawy");
    expect(ledgerReadModelSource).toContain("unit_domain");
  });

});

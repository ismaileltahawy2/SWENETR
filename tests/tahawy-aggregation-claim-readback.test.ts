import { describe, expect, test } from "bun:test";
import { isExactTahawyAggregationClaimReadback, type ExpectedTahawyAggregationClaim } from "../src/lib/commerce/tahawy-aggregation-claim-readback";

const expected: ExpectedTahawyAggregationClaim = {
  id: "claim-1",
  account_user_id: "merchant-1",
  route_choice: "swenetr_threshold",
  source_entitlement_type: "association_reward_tahawy",
  source_entitlement_id: "reward-1",
  amount_tahawy: "100000000000000000001",
  source_amount_minor: "12345678901234567890",
  source_currency: "EGP",
  source_minor_digits: 2,
  idempotency_key: "aggregate:reward-1",
};

const evidence = {
  ...expected,
  entry_kind: "claim",
};

describe("TAHAWY aggregation claim primary readback", () => {
  test("accepts the exact persisted claim", () => {
    expect(isExactTahawyAggregationClaimReadback(evidence, expected)).toBe(true);
  });

  test("rejects missing evidence and a non-claim entry", () => {
    expect(isExactTahawyAggregationClaimReadback(null, expected)).toBe(false);
    expect(isExactTahawyAggregationClaimReadback({ ...evidence, entry_kind: "reversal" }, expected)).toBe(false);
  });

  test("rejects any identity, ownership, route, amount, currency, precision, or idempotency mismatch", () => {
    const mutations: Array<Partial<typeof evidence>> = [
      { id: "other-id" },
      { account_user_id: "other-user" },
      { route_choice: "direct_live_currency" },
      { source_entitlement_type: "referral_tree_reward" },
      { source_entitlement_id: "other-source" },
      { amount_tahawy: "100000000000000000002" },
      { source_amount_minor: "12345678901234567891" },
      { source_currency: "USD" },
      { source_minor_digits: 3 },
      { idempotency_key: "other-key" },
    ];
    for (const mutation of mutations) {
      expect(isExactTahawyAggregationClaimReadback({ ...evidence, ...mutation }, expected)).toBe(false);
    }
  });
});

import { readFileSync } from "node:fs";

const commerceSource = readFileSync(
  new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
  "utf8",
);

test("the TAHAWY claim endpoint rejects customer accounts before reading or writing an entitlement", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);

  expect(endpoint).toContain('if (actor.role !== "merchant")');
  expect(endpoint).toContain("حساب العميل لا يكتسب عمولة إحالة");
});

test("the claim endpoint reads back the exact inserted primary-ledger row before returning success", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);

  expect(endpoint).toContain('withSession("first-primary")');
  expect(endpoint).toContain("WHERE id=? AND idempotency_key=? LIMIT 1");
  expect(endpoint).toContain("isExactTahawyAggregationClaimReadback(savedClaim");
  expect(endpoint).toContain("amount_tahawy: source.amount_tahawy");
  expect(endpoint).toContain("source_amount_minor: source.amount_minor");
  expect(endpoint).toContain("source_minor_digits: sourceMinorDigits");
  expect(endpoint).toContain("return { ok: true as const, repeated: false as const, entryId");
});

test("idempotent and concurrent retry paths also require exact claim/source evidence", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);

  expect(endpoint).toContain("const replaySource = data.sourceEntitlementType");
  expect(endpoint).toContain("isExactTahawyAggregationClaimReadback(existing");
  expect(endpoint).toContain("isExactTahawyAggregationClaimReadback(retry");
  expect(endpoint).toContain("source_minor_digits: replayMinorDigits");
  expect(endpoint).toContain("source_amount_minor: replaySource.amount_minor");
});

test("TAHAWY claim replay requires the source and its paired Association minor-unit row to remain active", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);

  expect(endpoint).toContain('replaySource.status !== "held"');
  expect(endpoint).toContain('replaySource.order_status !== "fulfilled"');
  expect(endpoint).toContain('replaySource.paired_status !== "held"');
  expect(endpoint).toContain('source.paired_status !== "held"');
  expect(endpoint).toContain("p.status AS paired_status");
});

test("concurrent retry readback selects every field required by the exact-evidence predicate", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);
  const retryStart = endpoint.indexOf("const retry = await db.prepare(");
  const retryEnd = endpoint.indexOf("if (retry &&", retryStart);
  const retryBlock = endpoint.slice(retryStart, retryEnd);

  expect(retryBlock).toContain("entry_kind");
  expect(retryBlock).toContain("source_amount_minor");
  expect(retryBlock).toContain("source_currency");
  expect(retryBlock).toContain("source_minor_digits");
  expect(retryBlock).toContain("idempotency_key");
  expect(endpoint.slice(retryEnd, endpoint.indexOf("const savedClaim", retryEnd)))
    .toContain("source_amount_minor: source.amount_minor");
});

test("claim replay, ambiguous retry, and initial readback all reject a claim with a compensating reversal", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);

  expect(endpoint).toContain("AS has_reversal");
  expect(endpoint).toContain("existing.has_reversal !== 0");
  expect(endpoint).toContain("retry.has_reversal === 0");
  expect(endpoint).toContain("savedClaim?.has_reversal !== 0");
  expect(endpoint).toContain("reversal.compensates_entry_id=e.id");
});


test("ambiguous claim retry re-reads and revalidates active source and paired Association evidence", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);
  const catchStart = endpoint.indexOf("const retry = await db.prepare(");
  const savedStart = endpoint.indexOf("const savedClaim", catchStart);
  const retryBlock = endpoint.slice(catchStart, savedStart);

  expect(retryBlock).toContain("const retrySource = data.sourceEntitlementType");
  expect(retryBlock).toContain('retrySource.status === "held"');
  expect(retryBlock).toContain('retrySource.order_status === "fulfilled"');
  expect(retryBlock).toContain('retrySource.paired_status === "held"');
  expect(retryBlock).toContain("retrySource.beneficiary_user_id === actor.id");
  expect(retryBlock).toContain("source_amount_minor: retrySource.amount_minor");
  expect(retryBlock).toContain("source_minor_digits: retryMinorDigits");
});


import { readFileSync as readText } from "node:fs";

const referralSettlementWriterSource = readText(
  new URL("../src/lib/commerce/referral-settlement-writer.ts", import.meta.url),
  "utf8",
);

test("TAHAWY claims use immutable source-time currency precision rather than recomputing current runtime metadata", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);

  expect(endpoint).toContain("r.currency,r.source_minor_digits");
  expect(endpoint).toContain("source_minor_digits: replaySource.source_minor_digits ?? -1");
  expect(endpoint).toContain("source_minor_digits: retrySource.source_minor_digits ?? -1");
  expect(endpoint).toContain("const sourceMinorDigits = source.source_minor_digits");
  expect(endpoint).not.toContain("getCurrencyMinorDigits(source.currency)");
  expect(endpoint).not.toContain("getCurrencyMinorDigits(replaySource.currency)");
  expect(endpoint).not.toContain("getCurrencyMinorDigits(retrySource.currency)");
});

test("both reward creation paths persist source-time currency precision", () => {
  const associationInsert = commerceSource.slice(
    commerceSource.indexOf("INSERT INTO association_reward_tahawy"),
    commerceSource.indexOf("INSERT INTO association_reward_tahawy") + 1800,
  );
  expect(associationInsert).toContain("currency,source_minor_digits,rule_version");
  expect(associationInsert).toContain("order.currency_minor_digits");

  expect(referralSettlementWriterSource).toContain(
    "source_minor_digits: order.currency_minor_digits",
  );
  expect(referralSettlementWriterSource).toContain("o.currency_minor_digits");
  expect(referralSettlementWriterSource).toContain(
    "amount_minor,currency,source_minor_digits,rule_version",
  );
});

test("migration 0183 keeps historical unknown precision fail-closed and snapshots new source precision immutably", () => {
  const migration = readText(
    new URL("../migrations/0183_tahawy_source_currency_precision_snapshot.sql", import.meta.url),
    "utf8",
  );
  expect(migration).toContain("ADD COLUMN source_minor_digits INTEGER");
  expect(migration).toContain("Existing rows remain NULL");
  expect(migration).toContain("source-time currency precision is immutable");
});


test("Association source and paired minor-unit ledgers carry the same precision snapshot", () => {
  const start = commerceSource.indexOf("export const recordMyTahawyAggregationChoice");
  const end = commerceSource.indexOf("export const createStockoutReferral", start);
  const endpoint = commerceSource.slice(start, end);
  expect(endpoint).toContain("p.source_minor_digits AS paired_minor_digits");
  expect(endpoint).toContain("replaySource.paired_minor_digits !== replaySource.source_minor_digits");
  expect(endpoint).toContain("source.paired_minor_digits !== source.source_minor_digits");
  expect(endpoint).toContain("retrySource.paired_minor_digits === retrySource.source_minor_digits");

  const associationMinorInsert = commerceSource.slice(
    commerceSource.indexOf("INSERT INTO association_pool_rewards"),
    commerceSource.indexOf("INSERT INTO association_pool_rewards") + 2200,
  );
  expect(associationMinorInsert).toContain("currency,source_minor_digits,status");
  expect(associationMinorInsert).toContain("getCurrencyMinorDigits(order.currency)");
});


const workerFaultAdapterSource = readText(
  new URL("../src/lib/bindings.worker-fault-test.ts", import.meta.url),
  "utf8",
);
const httpRpcHarnessSource = readText(
  new URL("../scripts/test-http-rpc-security.mjs", import.meta.url),
  "utf8",
);

test("TAHAWY reversal-before-readback fault is local-only, post-commit, and one-shot", () => {
  const wrapperStart = workerFaultAdapterSource.indexOf("function wrapTahawyClaimStatement");
  const wrapperEnd = workerFaultAdapterSource.indexOf("function wrapBatchTarget", wrapperStart);
  const wrapper = workerFaultAdapterSource.slice(wrapperStart, wrapperEnd);

  expect(wrapper).toContain('"commit-then-throw-local-only"');
  expect(wrapper).toContain('faultMode === "reverse-before-final-readback"');
  expect(wrapper).toContain("!injectedTahawyClaimReverseBeforeReadback");
  expect(wrapper).toContain("await Reflect.apply(value, target, args)");
  expect(wrapper).toContain("if (!boundClaimId)");
  expect(wrapper).toContain("WHERE id=? AND entry_kind='claim' LIMIT 1");
  expect(wrapper).toContain("compensates_entry_id");
  expect(wrapper).toContain('"test-reversal:" + claim.id');
  expect(wrapper).toContain('"test:reversal:" + claim.id');
  expect(wrapper).toContain("injectedTahawyClaimReverseBeforeReadback = true");
  expect(wrapper).not.toMatch(/UPDATE\\s+(?:referral_tree_rewards|association_pool_rewards|association_reward_tahawy)/i);
});

test("HTTP/D1 race harness proves the reversed claim pair remains immutable and replay stays rejected", () => {
  const raceStart = httpRpcHarnessSource.indexOf("const reversalRaceSourceOutput");
  const raceEnd = httpRpcHarnessSource.indexOf("const repeatedAggregationChoice", raceStart);
  const race = httpRpcHarnessSource.slice(raceStart, raceEnd);

  expect(race).toContain("r.status='held'");
  expect(race).toContain("o.status='fulfilled'");
  expect(race).toContain("r.source_minor_digits IS NOT NULL");
  expect(race).toContain('d1StatementFault: "reverse-before-final-readback"');
  expect(race).toContain('reversalRaceState.includes("1|1|held|1")');
  expect(race).toContain('reversalReplayState.includes("1|1")');
  expect(race).toContain("reversedClaimReplay.okValue?.s !== 3");
});

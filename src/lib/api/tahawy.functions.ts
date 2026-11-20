import { createServerFn } from "@tanstack/react-start";
import { currentUser, requireDb } from "../server/identity-context.server";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";

export const getMyTahawyAggregationLedgerStatus = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  if (!actor) {
    return { ok: false as const, message: "سجّل الدخول لعرض سجل تجميع الطحاوي الخاص بك." };
  }
  const rows = await requireDb().prepare(
    "SELECT entry_kind,route_choice,amount_tahawy,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context FROM tahawy_aggregation_book_entries WHERE account_user_id=? ORDER BY created_at,id"
  ).bind(actor.id).all<{
    entry_kind:"claim"|"reversal";
    route_choice:"swenetr_threshold"|"direct_live_currency";
    amount_tahawy:string;
    source_currency:string;
    source_minor_digits:number;
    source_fx_snapshot_id:string|null;
    source_fx_rule_version:string|null;
    source_fx_rate_source:string|null;
    source_fx_effective_at:string|null;
    source_fx_context:string|null;
  }>();

  // Until FX-context-aware aggregation is implemented, never silently drop
  // persisted conversion provenance from the account's balance grouping.
  if ((rows.results ?? []).some((row) =>
    row.source_fx_snapshot_id !== null
    || row.source_fx_rule_version !== null
    || row.source_fx_rate_source !== null
    || row.source_fx_effective_at !== null
    || row.source_fx_context !== null
  )) {
    return { ok: false as const, message: "يحتوي سجل التجميع على سياق تحويل عملة يحتاج إلى مراجعة قبل عرض الإجمالي." };
  }

  let currencyContexts;
  try {
    // Never add TAHAWY totals from different source currencies into one threshold.
    currencyContexts = summarizeTahawyAggregationByCurrencyContext(rows.results ?? []);
  } catch {
    // Fail closed if stored ledger facts are malformed or net to an impossible balance.
    return { ok: false as const, message: "تعذر التحقق من سجل الطحاوي. يلزم تدقيق السجل قبل عرض الرصيد." };
  }
  return {
    ok: true as const,
    currencyContexts: currencyContexts.map(({ sourceCurrency, sourceMinorDigits, summary }) => ({
      sourceCurrency,
      sourceMinorDigits,
      eligibleTahawyTotal: summary.eligibleTahawyTotal.toString(),
      thresholdPathTahawy: summary.thresholdPathTahawy.toString(),
      // Provisional arithmetic only; never present it as an enabled threshold while denomination is unresolved.
      plannedSwenetrUnits: summary.plan.plannedSwenetrUnits.toString(),
      planningOnly: true as const,
      swenetrDenominationReconciled: false as const,
      tahawyRemainder: summary.plan.tahawyRemainder.toString(),
      // Fail closed operationally: the provisional ratio cannot unlock a user choice.
      choiceThresholdReached: false as const,
      recordedLiveCurrencyChoiceTahawy: summary.liveCurrencyChoiceTahawy.toString(),
    })),
    issuanceEnabled: false as const,
    liveCurrencySettlementEnabled: false as const,
    marketTradingEnabled: false as const,
  };
});


/**
 * Record an account holder's explicit TAHAWY aggregation route choice.
 * This is a ledger-choice record only: it never settles cash or issues SWENETR.
 * Source amount/currency and beneficiary are derived server-side, never trusted
 * from client-supplied financial fields.
 */
